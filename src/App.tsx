import { useEffect, useMemo, useState } from "react";
import { AnnualCampus, Crosstab } from "./components/Crosstab";
import { CampusBar, FyOverFyChart, ManoaStack, TrendChart } from "./components/Charts";
import { FilterPane } from "./components/FilterPane";
import { FY_CAMPUS_OPTIONS, FY_LINE_COLORS, MANOA_LOCATIONS, applyFilters } from "./lib/aggregate";
import type { Dataset, Filters, TabId } from "./types";

const TABS: { id: TabId; label: string }[] = [
  { id: "detail-kwh", label: "Monthly kWh Usage by Contract" },
  { id: "detail-amount", label: "Monthly Amount $ by Contract" },
  { id: "campus-kwh", label: "Annual Campus Total kWh" },
  { id: "campus-amount", label: "Annual Campus Total Amount $" },
  { id: "bar-wo-manoa", label: "Campus Total kWh Usage w/o Manoa" },
  { id: "bar-manoa", label: "Campus Total kWh Usage Manoa" },
  { id: "fy-over-fy-campus", label: "FY over FY by Campus" },
  { id: "trend", label: "Trend" },
];

function toggleSet(current: Set<string>, value: string | "ALL", allValues: string[]): Set<string> {
  if (value === "ALL") {
    const allOn = allValues.every((v) => current.has(v));
    return new Set(allOn ? [] : allValues);
  }
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

export function App() {
  const [data, setData] = useState<Dataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("detail-kwh");
  const [filters, setFilters] = useState<Filters | null>(null);
  const [fyFilters, setFyFilters] = useState<Filters | null>(null);

  useEffect(() => {
    fetch("./data/bills.json")
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load bills.json (${res.status})`);
        return res.json();
      })
      .then((payload: Dataset) => {
        setData(payload);
        setFilters({
          fiscalYears: new Set(payload.fiscalYears.filter((y) => y === "fy26")),
          campuses: new Set(MANOA_LOCATIONS),
          customers: new Set(payload.customers),
          contracts: null,
        });
        setFyFilters({
          fiscalYears: new Set(payload.fiscalYears.filter((y) => y === "fy24" || y === "fy25" || y === "fy26")),
          campuses: new Set(["UH_Manoa"]),
          customers: new Set(),
          contracts: null,
        });
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  const filtered = useMemo(() => {
    if (!data || !filters) return [];
    return applyFilters(data.rows, filters);
  }, [data, filters]);

  const manoaRows = useMemo(() => {
    if (!data || !filters) return [];
    return applyFilters(data.rows, { ...filters, campuses: new Set() });
  }, [data, filters]);

  const annualRows = useMemo(() => {
    if (!data || !filters) return [];
    return applyFilters(data.rows, { ...filters, campuses: new Set(), customers: new Set() });
  }, [data, filters]);

  const withoutManoaRows = useMemo(() => {
    if (!data || !filters) return [];
    return applyFilters(data.rows, {
      ...filters,
      campuses: new Set(),
      customers: new Set(),
    }).filter((row) => row.campus !== "Manoa");
  }, [data, filters]);

  const fyCampusRows = useMemo(() => {
    if (!data || !fyFilters) return [];
    return applyFilters(data.rows, fyFilters);
  }, [data, fyFilters]);

  const contracts = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.rows.map((r) => r.contract))].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
  }, [data]);

  const title = TABS.find((t) => t.id === tab)?.label ?? "";

  if (error) return <div className="status error">{error}. Run python3 scripts/02_prepare_data.py</div>;
  if (!data || !filters || !fyFilters) return <div className="status">Loading HECO KAM View…</div>;

  const onToggle = (
    key: "fiscalYears" | "campuses" | "customers" | "contracts",
    value: string | "ALL",
  ) => {
    setFilters((prev) => {
      if (!prev) return prev;
      if (key === "contracts") {
        const current = prev.contracts ?? new Set(contracts);
        return { ...prev, contracts: toggleSet(current, value, contracts) };
      }
      if (key === "fiscalYears" && (tab === "bar-manoa" || tab === "bar-wo-manoa" || tab === "campus-kwh")) {
        if (value === "ALL") return { ...prev, fiscalYears: new Set(data.fiscalYears) };
        return { ...prev, fiscalYears: new Set([value]) };
      }
      const allValues =
        key === "fiscalYears" ? data.fiscalYears : key === "campuses" ? [...MANOA_LOCATIONS] : data.customers;
      return { ...prev, [key]: toggleSet(prev[key], value, allValues) };
    });
  };

  const onFyToggle = (key: "fiscalYears" | "campuses" | "customers" | "contracts", value: string | "ALL") => {
    setFyFilters((prev) => {
      if (!prev) return prev;
      if (key === "campuses") {
        if (value === "ALL") return { ...prev, campuses: new Set() };
        return { ...prev, campuses: new Set([value]) };
      }
      if (key === "fiscalYears") {
        return { ...prev, fiscalYears: toggleSet(prev.fiscalYears, value, data.fiscalYears) };
      }
      return prev;
    });
  };

  const activeFilters = tab === "fy-over-fy-campus" ? fyFilters : filters;
  const fyLegend = [...fyFilters.fiscalYears]
    .sort()
    .map((fy) => ({ fy, color: FY_LINE_COLORS[fy] ?? "#888" }));

  return (
    <div className="app">
      <nav className="tab-bar">
        {TABS.map((item) => (
          <button
            key={item.id}
            className={`tab${tab === item.id ? " active" : ""}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <div className="workspace">
        <main className="view">
          <h1>{title}</h1>
          {tab === "detail-kwh" ? (
            <Crosstab rows={filtered} metric="kwh" includeContract monthly />
          ) : null}
          {tab === "detail-amount" ? (
            <Crosstab rows={filtered} metric="amount" includeContract monthly />
          ) : null}
          {tab === "campus-kwh" ? <AnnualCampus rows={annualRows} /> : null}
          {tab === "campus-amount" ? (
            <Crosstab rows={filtered} metric="amount" includeContract={false} monthly={false} />
          ) : null}
          {tab === "bar-wo-manoa" ? <CampusBar rows={withoutManoaRows} /> : null}
          {tab === "bar-manoa" ? <ManoaStack rows={manoaRows} /> : null}
          {tab === "fy-over-fy-campus" ? <FyOverFyChart rows={fyCampusRows} /> : null}
          {tab === "trend" ? <TrendChart rows={filtered} /> : null}
          <div className="toolbar">
            Source: heco_kam_view.csv · {(tab === "bar-wo-manoa" ? withoutManoaRows : tab === "bar-manoa" ? manoaRows : tab === "campus-kwh" ? annualRows : tab === "fy-over-fy-campus" ? fyCampusRows : filtered).length.toLocaleString()} billing rows
          </div>
        </main>
        <FilterPane
          data={data}
          filters={activeFilters}
          showContracts={tab === "trend"}
          yearMode={tab === "bar-manoa" || tab === "bar-wo-manoa" || tab === "campus-kwh" ? "single" : "multi"}
          yearOnly={tab === "bar-wo-manoa" || tab === "campus-kwh"}
          campusMode={tab === "fy-over-fy-campus" ? "single" : "multi"}
          hideCustomers={tab === "fy-over-fy-campus"}
          yearLegend={tab === "fy-over-fy-campus" ? fyLegend : undefined}
          campuses={tab === "fy-over-fy-campus" ? [...FY_CAMPUS_OPTIONS] : [...MANOA_LOCATIONS]}
          contracts={contracts}
          onToggle={tab === "fy-over-fy-campus" ? onFyToggle : onToggle}
        />
      </div>
    </div>
  );
}
