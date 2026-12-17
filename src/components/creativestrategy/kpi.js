// The account's main metric (account setup → optimization goal).
//
// A ROAS account shows and ranks on ROAS everywhere a CPA account shows CPA:
// Insights, the ad drawer, Monthly Review, the strategy map, the weekly board,
// the reference pickers. Every view reads the metric through these helpers so
// the two kinds of account share one set of screens.
//
// The service copies the goal onto each brand row (`optimizationMode`), so a
// view only needs the selected brand: `kpiOfBrand(ctx.selectedBrand)`.

import { createContext, useContext } from "react";
import { formatMoney } from "./currency";

/**
 * The selected account's main metric, provided by CreativeStrategyLayout, so
 * any component can read it without props: `const kpi = useKpi()`.
 */
export const KpiContext = createContext("cpa");
export const useKpi = () => useContext(KpiContext);

/** "roas" for a ROAS account; "cpa" for a CPA account or one with no goal chosen. */
export const kpiOfBrand = (brand) => (brand?.optimizationMode === "roas" ? "roas" : "cpa");

const num = (value) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };

export const KPI_LABEL = { cpa: "CPA", roas: "ROAS" };

/** Formats a value of the metric: "$23" or "2.40x". `currency` is the account's (useCurrency()); without it CPA reads in "$". */
export const formatKpi = (kpi, value, currency) => (kpi === "roas" ? `${num(value).toFixed(2)}x` : formatMoney(num(value), currency));

/**
 * The metric from totals. CPA = spend ÷ conversions; ROAS = revenue ÷ spend.
 * Null when it can't be computed (no conversions, or no revenue tracked).
 */
export function kpiFromTotals(kpi, { spend, conversions, value }) {
  if (kpi === "roas") return num(spend) > 0 && num(value) > 0 ? num(value) / num(spend) : null;
  return num(conversions) > 0 ? num(spend) / num(conversions) : null;
}

/** The metric of one item that already carries it (`cpa` / `costPerPurchase`, `roas`). Null when missing. */
export function kpiOfItem(kpi, item) {
  const value = kpi === "roas" ? num(item?.roas) : num(item?.cpa ?? item?.costPerPurchase);
  return value > 0 ? value : null;
}

/** "ROAS 2.40x" / "CPA $23" for a pill or caption; null when the item has no value. */
export function kpiPill(kpi, item, currency) {
  const value = kpiOfItem(kpi, item);
  return value == null ? null : `${formatKpi(kpi, value, currency)} ${KPI_LABEL[kpi]}`;
}

/** True when `value` is better than `other` on this metric (lower CPA, higher ROAS). */
export const kpiBetter = (kpi, value, other) => (kpi === "roas" ? value > other : value < other);

/**
 * Tone against an average: within ±10% is neutral. Returns "is-good", "is-bad" or "".
 * Lower is better for CPA, higher for ROAS.
 */
export function kpiTone(kpi, value, average) {
  if (value == null || !average) return "";
  const ratio = value / average;
  if (ratio <= 0.9) return kpi === "roas" ? "is-bad" : "is-good";
  if (ratio >= 1.1) return kpi === "roas" ? "is-good" : "is-bad";
  return "";
}
