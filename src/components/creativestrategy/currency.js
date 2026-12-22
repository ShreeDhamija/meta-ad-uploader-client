// Money in the selected account's own currency.
//
// Meta reports spend in each ad account's currency and that is what is stored,
// so an amount is always shown as it is, with the account's symbol in front. It
// is never converted for display. A US dollar account, or one whose currency is
// not known, reads exactly as before ("$1,234").
//
// The service puts the currency on each account row (`currency`, an ISO code
// such as "INR", or null), so a view only needs the selected account:
// `const currency = useCurrency()`.

import { createContext, useContext } from "react";

/**
 * The selected account's currency code (or null), provided by
 * CreativeStrategyLayout, so any component can read it without props.
 */
export const CurrencyContext = createContext(null);
export const useCurrency = () => useContext(CurrencyContext);

/** The currency code of an account row, upper case; null when it has none. */
export const currencyOfBrand = (brand) => String(brand?.currency ?? "").trim().toUpperCase() || null;

const symbols = new Map();

/** The symbol to put in front of an amount or an input: "$", "₹", "€". "$" when the currency is unknown. */
export function currencySymbol(currency) {
  const code = String(currency ?? "").trim().toUpperCase();
  if (!code || code === "USD") return "$";
  if (symbols.has(code)) return symbols.get(code);
  let symbol = "$";
  try {
    const parts = new Intl.NumberFormat("en-US", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(0);
    symbol = parts.find((part) => part.type === "currency")?.value || "$";
  } catch {
    // Not a currency code this browser knows: keep "$", as before.
  }
  symbols.set(code, symbol);
  return symbol;
}

const amount = (value) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };

/**
 * An amount with the account's symbol: "$1,234", "₹1,234". Never converted.
 *
 * opts.decimals  digits after the point (default 0), e.g. 2 for "$0.40".
 * opts.compact   short form for tight spots: "$1.2K" from 1,000 and "$12K"
 *                from 10,000. Pass "decimal" to keep one decimal above 10,000
 *                too ("$12.3K").
 */
export function formatMoney(value, currency, opts = {}) {
  const symbol = currencySymbol(currency);
  const n = amount(value);
  if (opts.compact && n >= 1000) {
    return n >= 10000 && opts.compact !== "decimal" ? `${symbol}${Math.round(n / 1000)}K` : `${symbol}${(n / 1000).toFixed(1)}K`;
  }
  const decimals = opts.decimals || 0;
  if (!decimals) return `${symbol}${Math.round(n).toLocaleString()}`;
  return `${symbol}${n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

// Rough US dollar value of one unit of each currency. Mirrors the service's
// table (creative-service/src/shared/currency.ts); keep the two the same.
// Fixed approximations on purpose: they only size cut-offs, never a shown amount.
const USD_PER_UNIT = {
  USD: 1, AUD: 0.65, CAD: 0.73, NZD: 0.6, EUR: 1.08, GBP: 1.27, CHF: 1.13,
  SEK: 0.095, NOK: 0.093, DKK: 0.145, PLN: 0.25, CZK: 0.043, HUF: 0.0027, RON: 0.22,
  INR: 0.012, SGD: 0.74, HKD: 0.128, JPY: 0.0066, KRW: 0.00072, CNY: 0.14, TWD: 0.031,
  MYR: 0.22, THB: 0.028, PHP: 0.017, IDR: 0.000062, VND: 0.00004,
  AED: 0.272, SAR: 0.267, ILS: 0.27, TRY: 0.029, ZAR: 0.054, EGP: 0.02,
  MXN: 0.055, BRL: 0.18, ARS: 0.001, CLP: 0.00105, COP: 0.00024, PEN: 0.27,
};

/**
 * A fixed dollar cut-off in the account's currency, rounded to two significant
 * figures (100 dollars is about 8,300 rupees). Unknown currency: the dollar
 * figure itself, as before.
 */
export function minInCurrency(usd, currency) {
  const rate = USD_PER_UNIT[String(currency ?? "").trim().toUpperCase()];
  if (!rate || !Number.isFinite(usd)) return usd;
  const local = usd / rate;
  if (local <= 0) return 0;
  const magnitude = 10 ** Math.max(0, Math.floor(Math.log10(local)) - 1);
  return Math.round(local / magnitude) * magnitude;
}
