// Insights performance views ported from the source app's Insights tab:
//   SpendCpaChart  — "Spend vs CPA" bubble chart ("Spend vs ROAS" on a ROAS account) (PerformanceCharts.tsx)
//   TopPerformers  — every matching ad as one horizontally scrolling row of
//                    vertical cards, rendered 50 at a time (WinnersSpotlight.tsx)
// Both read the same per-ad rows the rest of Insights uses (camelCase fields).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { ScatterChart, Scatter, AreaChart, Area, XAxis, YAxis, ZAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from "recharts";
import { AlertTriangle, ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Flame, Play, Rocket, Search, SlidersHorizontal, X, Zap } from "../icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CsScrollArea } from "../ui";
import { AdThumbImg } from "../meta-media";
import PromoPill from "../PromoPill";
import { usePaperLook } from "../theme";
import { formatMoney, minInCurrency, useCurrency } from "../currency";
import { PaperSection } from "../paper/parts";

const VIDEO_COLOR = "#2563eb";
const STATIC_COLOR = "#f59e0b";

const isVideoAd = (ad) => String(ad.mediaType || "").toLowerCase() === "video";
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const thumbOf = (ad) => ad.imageUrl || ad.thumbnailUrl || null;

// Amounts are in the account's currency (`currency`, from useCurrency()); "$" when it isn't given.
function fmt$(v, currency) {
  return formatMoney(v, currency, { compact: "decimal" });
}
function fmtCents(v, currency) {
  return v >= 100 ? fmt$(v, currency) : formatMoney(v, currency, { decimals: 2 });
}
/** Spend under $1 keeps its cents, so a $0.40 ad doesn't read as "$0". */
function fmtSpend(v, currency) {
  return v > 0 && v < 1 ? formatMoney(v, currency, { decimals: 2 }) : fmt$(v, currency);
}
const cpaOf = (ad) => num(ad.costPerPurchase) || (num(ad.purchases) > 0 ? num(ad.spend) / num(ad.purchases) : null);
const roasOf = (ad) => num(ad.roas) || (num(ad.purchaseValue) > 0 && num(ad.spend) > 0 ? num(ad.purchaseValue) / num(ad.spend) : null);

/** Spend-weighted CPA across ads (total spend ÷ total conversions). */
function blendedCpa(ads) {
  let spend = 0; let conversions = 0;
  for (const ad of ads) { spend += num(ad.spend); conversions += num(ad.purchases); }
  return conversions > 0 ? spend / conversions : null;
}

/** Spend-weighted ROAS across ads (total revenue ÷ total spend). */
function blendedRoas(ads) {
  let spend = 0; let revenue = 0;
  for (const ad of ads) {
    const value = num(ad.purchaseValue) || num(ad.roas) * num(ad.spend);
    if (value > 0) { spend += num(ad.spend); revenue += value; }
  }
  return spend > 0 && revenue > 0 ? revenue / spend : null;
}

/**
 * The account's main metric (account setup → optimization goal): cost per
 * conversion, or return on ad spend. Everything that scores an ad here (the
 * headline number, its tone against the account average, the "best" sort and
 * the chart's vertical axis) reads this, so CPA and ROAS accounts share one view.
 */
const KPIS = {
  cpa: { key: "cpa", label: "CPA", of: cpaOf, blended: blendedCpa, format: (v, currency) => fmt$(v, currency), lowerIsBetter: true, bestSort: "Lowest CPA" },
  roas: { key: "roas", label: "ROAS", of: roasOf, blended: blendedRoas, format: (v) => `${v.toFixed(2)}x`, lowerIsBetter: false, bestSort: "Highest ROAS" },
};
const kpiFor = (kpi) => KPIS[kpi] || KPIS.cpa;

export function Section({ id, title, actions, children, noDivider = false, card = false }) {
  // In a tab laid out for the paper look the heading sits on the canvas; `card` puts the content in a white card.
  const paper = usePaperLook();
  if (paper) return <PaperSection id={id} title={title} actions={actions} card={card}>{children}</PaperSection>;
  return (
    <section id={id} className={`cs-intel-insight ${noDivider ? "is-no-divider" : ""}`}>
      <header><h2>{title}</h2>{actions}</header>
      <div className="cs-intel-insight__body">{children}</div>
    </section>
  );
}
Section.propTypes = { id: PropTypes.string, card: PropTypes.bool, title: PropTypes.string.isRequired, actions: PropTypes.node, children: PropTypes.node, noDivider: PropTypes.bool };

// ── Spend vs CPA ─────────────────────────────────────────────────────────────

function ScatterTooltip({ active, payload }) {
  const currency = useCurrency();
  if (!active || !payload?.[0]) return null;
  const d = payload[0].payload;
  return (
    <div className="flex max-w-[340px] gap-2.5 rounded-lg border border-neutral-200 bg-white p-2 text-xs shadow-md">
      <AdThumbImg ad={d} src={d.thumb} className="h-20 w-14 shrink-0 rounded object-cover bg-neutral-100"
        fallback={<div className="grid h-20 w-14 shrink-0 place-items-center rounded bg-neutral-100 text-neutral-400"><Zap className="h-4 w-4" /></div>} />
      <div className="min-w-0">
        {/* Full name, wrapped — ad names are long and often differ only at the end. */}
        <p className="break-words font-medium text-neutral-800">{d.name}</p>
        <p className="mt-1 text-neutral-500">Spend: {fmt$(d.spend, currency)}</p>
        <p className="text-neutral-500">{d.kpiLabel}: {d.kpiText}</p>
        <p className="text-neutral-500">Conversions: {d.conversions}</p>
      </div>
    </div>
  );
}
ScatterTooltip.propTypes = { active: PropTypes.bool, payload: PropTypes.array };

const AXIS_LABEL = { fontSize: 11, fill: "#57534e", fontWeight: 600 };

export function SpendCpaChart({ ads, kpi = "cpa" }) {
  const metric = kpiFor(kpi);
  const currency = useCurrency();
  const data = useMemo(() => ads
    .filter((ad) => num(ad.spend) > 0)
    .map((ad) => {
      const value = metric.of(ad);
      if (value == null) return null;
      return { adId: ad.adId, name: ad.adName || "Unnamed", spend: num(ad.spend), cpa: value, kpiLabel: metric.label, kpiText: metric.format(value, currency),
        conversions: num(ad.purchases), thumb: thumbOf(ad), fill: isVideoAd(ad) ? VIDEO_COLOR : STATIC_COLOR };
    })
    .filter(Boolean), [ads, metric, currency]);

  if (data.length < 2) return null;

  return (
    <Section id="cs-in-chart" card title={`Spend vs ${metric.label}`} actions={<span className="text-xs text-neutral-400">bubble size = conversions</span>}>
      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-neutral-500">
        <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: VIDEO_COLOR }} /> Video</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: STATIC_COLOR }} /> Static</span>
        <span className="ml-auto">{data.length} ads with spend and {kpi === "roas" ? "revenue" : "conversions"}</span>
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <ScatterChart margin={{ top: 10, right: 10, bottom: 22, left: 14 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
          <XAxis type="number" dataKey="spend" name="Spend" tickFormatter={(v) => fmt$(v, currency)} tick={{ fontSize: 11, fill: "#78716c" }}
            label={{ ...AXIS_LABEL, value: "Spend (30d)", position: "insideBottom", offset: -14 }} />
          <YAxis type="number" dataKey="cpa" name={metric.label} tickFormatter={(v) => metric.format(v, currency)} tick={{ fontSize: 11, fill: "#78716c" }}
            label={{ ...AXIS_LABEL, value: metric.label, angle: -90, position: "insideLeft", offset: -4, style: { textAnchor: "middle" } }} />
          <ZAxis type="number" dataKey="conversions" range={[40, 400]} name="Conversions" />
          <Tooltip content={<ScatterTooltip />} cursor={{ strokeDasharray: "3 3" }} />
          <Scatter data={data} fillOpacity={0.75}>
            {data.map((point, index) => <Cell key={index} fill={point.fill} />)}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    </Section>
  );
}
SpendCpaChart.propTypes = { ads: PropTypes.array.isRequired, kpi: PropTypes.oneOf(["cpa", "roas"]) };

// ── Top performers ───────────────────────────────────────────────────────────

/** Cards rendered at a time; more are added as the strip nears its end. */
const PAGE_SIZE = 50;
/** "Recent launches": ads created in the last 14 days. */
export const RECENT_DAYS = 14;
const launchedAt = (ad) => (ad.createdTime ? new Date(ad.createdTime).getTime() : NaN);
const isRecentLaunch = (ad, now = Date.now()) => launchedAt(ad) >= now - RECENT_DAYS * 86400000;
const SORTS = {
  spend: { label: "Spend", value: (ad) => num(ad.spend) || null },
  // The account's main metric: "Lowest CPA" or "Highest ROAS" (see sortsFor).
  cpa: { label: "Lowest CPA", value: (ad) => cpaOf(ad), asc: true, minSpend: true, minConversions: true },
  conversions: { label: "Conversions", value: (ad) => num(ad.purchases) || null },
  // Rate sorts (and Lowest CPA above) only rank ads past the spend and
  // conversion floors; small samples make these rates noise. Ads under them
  // sink to the end, ordered by spend.
  ctr: { label: "CTR", value: (ad) => num(ad.ctr) || null, minSpend: true, minConversions: true },
  hook_rate: { label: "Hook rate", value: (ad) => num(ad.hookRate) || null, minSpend: true, minConversions: true },
  // Week-over-week spend growth; ads that only started spending this week
  // ("new") follow the growing ones.
  growth: { label: "Spend growth", value: (ad) => (ad.trend ? (ad.trend.spendDelta ?? 0.0001) : null), trendingOnly: true },
  newest: { label: "Newest", value: (ad) => (Number.isFinite(launchedAt(ad)) ? launchedAt(ad) : null) },
};

/** The sort list for an account: the "best" sort follows its main metric. */
function sortsFor(metric) {
  return { ...SORTS, cpa: { ...SORTS.cpa, label: metric.bestSort, value: (ad) => metric.of(ad), asc: metric.lowerIsBetter } };
}

/**
 * Minimum spend and conversions for an ad to be ranked by the CTR, hook rate and best-CPA / best-ROAS sorts.
 * The spend is a US dollar figure; it is compared in the account's currency (minInCurrency).
 */
const MIN_SORT_SPEND = 100;
const MIN_CONVERSIONS = 5;

/** Week-over-week spend change for a trending ad. */
const trendLabel = (trend) => (trend.spendDelta != null ? `Spend +${Math.round(trend.spendDelta * 100)}% this week` : "Started spending this week");
const FORMATS = [{ key: "all", label: "All" }, { key: "video", label: "Video" }, { key: "static", label: "Static" }];

const pct = (v, digits = 1) => `${v.toFixed(digits)}%`;

/** The ad's main metric against the account's blended value: within ±10% is "at average". Lower is better for CPA, higher for ROAS. */
function kpiTone(value, average, lowerIsBetter = true) {
  if (!value || !average) return { tone: "", note: null };
  const ratio = value / average;
  if (ratio <= 0.9) return { tone: lowerIsBetter ? "is-good" : "is-bad", note: `${Math.round((1 - ratio) * 100)}% below avg` };
  if (ratio >= 1.1) return { tone: lowerIsBetter ? "is-bad" : "is-good", note: `${Math.round((ratio - 1) * 100)}% above avg` };
  return { tone: "", note: "at avg" };
}

/** Loads the image only once the card is near the visible part of the strip. */
function LazyThumb({ root, ad, src }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return undefined;
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return undefined; }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setVisible(true); },
      { root, rootMargin: "0px 320px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root, visible]);
  return <div ref={ref} className="h-full w-full">{visible && <AdThumbImg ad={ad} src={src} loading="lazy" className="h-full w-full object-cover"
    fallback={<div className="grid h-full w-full place-items-center text-[#c9a891]"><Zap className="h-5 w-5" /></div>} />}</div>;
}
LazyThumb.propTypes = { root: PropTypes.object, ad: PropTypes.object, src: PropTypes.string.isRequired };

function Stat({ label, value, muted = false }) {
  return (
    <div className={`cs-top-stat ${muted ? "is-muted" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
Stat.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.string.isRequired, muted: PropTypes.bool };

const fmtCount = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : `${Math.round(v)}`);

// Meta's video_play_curve_actions points: seconds 0–14, then wider ranges.
const RETENTION_LABELS = [
  ...Array.from({ length: 15 }, (_, i) => `${i}s`),
  "15–20s", "20–25s", "25–30s", "30–40s", "40–50s", "50–60s", "60s+",
];
const CHART_COLOR = "#854413";

function RetentionTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-[11px] shadow-sm">
      <div className="text-neutral-500">{point.label}</div>
      <div className="font-medium text-neutral-800">{point.value.toFixed(0)}% of plays</div>
    </div>
  );
}
RetentionTooltip.propTypes = { active: PropTypes.bool, payload: PropTypes.array };

/** Share of video plays still watching at each point (same data as Analytics → Top ads). */
function RetentionCurve({ values, height = 64 }) {
  // Points past the video's end come back as 0 — drop the trailing run.
  const data = useMemo(() => {
    if (!Array.isArray(values) || !values.length) return [];
    let end = values.length;
    while (end > 1 && !values[end - 1]) end--;
    return values.slice(0, end).map((value, i) => ({ label: RETENTION_LABELS[i] || `${i}`, value: num(value) }));
  }, [values]);
  if (data.length < 2) return <div style={{ height }}><div className="cs-top-card__chart-empty">No retention data</div></div>;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 2, bottom: 0, left: 2 }}>
          <XAxis dataKey="label" hide />
          <YAxis domain={[0, 100]} hide />
          <Tooltip content={<RetentionTooltip />} cursor={{ stroke: "#d6c7bf", strokeWidth: 1 }} />
          <Area type="monotone" dataKey="value" stroke={CHART_COLOR} strokeWidth={1.75} fill={CHART_COLOR} fillOpacity={0.1}
            activeDot={{ r: 3, stroke: "#fff", strokeWidth: 1.5 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
RetentionCurve.propTypes = { values: PropTypes.array, height: PropTypes.number };

/** Share of impressions by age band (Meta estimates these). */
function AgeBars({ rows, height = 72 }) {
  if (!Array.isArray(rows) || !rows.length) return <div style={{ height }}><div className="cs-top-card__chart-empty">No age data</div></div>;
  const max = Math.max(...rows.map((r) => num(r.pct)), 1);
  const barMax = height - 26;
  return (
    <div className="cs-top-age" style={{ height }}>
      {rows.map((row) => (
        <div key={row.age} className="cs-top-age__band" title={`${row.age}: ${num(row.pct).toFixed(1)}% · ${fmtCount(num(row.impressions))} impressions`}>
          <b>{Math.round(num(row.pct))}%</b>
          <i style={{ height: `${Math.max((num(row.pct) / max) * barMax, 2)}px` }} />
          <em>{row.age}</em>
        </div>
      ))}
    </div>
  );
}
AgeBars.propTypes = { rows: PropTypes.array, height: PropTypes.number };

// ── Card details (paper look): what each Top performers card shows ──────────
// Picked from the "Card details" menu and remembered per browser. Metrics and
// charts are the card's own; the creative read comes from the ad's analysis
// (the same short values as the ad panel's Creative read and Core desires).
const plainValue = (value) => String(value ?? "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
const CARD_FIELD_GROUPS = [
  { title: "Metrics", fields: [["ctr", "CTR"], ["cpm", "CPM"], ["cpc", "CPC"], ["freq", "Frequency"], ["hook", "Hook rate"], ["watch", "Watch time"], ["hold", "Hold rate"], ["views3s", "3s views"]] },
  { title: "Charts", fields: [["retention", "Retention"], ["age", "Viewer age"]] },
  { title: "Creative read", fields: [["angle", "Angle"], ["hookStyle", "Hook style"], ["emotion", "Emotion"], ["desires", "Core desires"], ["awareness", "Awareness"], ["benefit", "Benefit"], ["bucket", "Bucket"], ["funnel", "Funnel"]] },
];
// Creative read values for one ad, as [label, value] pills. Core desires is a list (two at most).
const READS = {
  angle: (ad) => ad.primaryAngle,
  hookStyle: (ad) => ad.hookStyle && plainValue(ad.hookStyle),
  emotion: (ad) => ad.emotionalTrigger,
  desires: (ad) => (Array.isArray(ad.lifeForce8) ? ad.lifeForce8.slice(0, 2).map(plainValue) : null),
  awareness: (ad) => ad.awarenessStage && plainValue(ad.awarenessStage),
  benefit: (ad) => ad.benefitType && plainValue(ad.benefitType),
  bucket: (ad) => ad.conceptClassification && plainValue(ad.conceptClassification),
  funnel: (ad) => ad.funnelPosition && plainValue(ad.funnelPosition),
};
const READ_LABEL = Object.fromEntries(CARD_FIELD_GROUPS[2].fields);
// By default a card is mostly its creative read: spend and the main metric
// always show, then two delivery metrics and no charts.
const DEFAULT_CARD_FIELDS = ["ctr", "hook", "angle", "hookStyle", "emotion", "desires", "awareness", "benefit"];
// v2: the default changed, so choices saved under the old key are left behind.
const CARD_FIELDS_KEY = "cs-top-card-fields-v2";

function useCardFields() {
  const [fields, setFields] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CARD_FIELDS_KEY) || "null");
      return new Set(Array.isArray(saved) ? saved : DEFAULT_CARD_FIELDS);
    } catch { return new Set(DEFAULT_CARD_FIELDS); }
  });
  const save = useCallback((next) => {
    setFields(next);
    try { localStorage.setItem(CARD_FIELDS_KEY, JSON.stringify([...next])); } catch { /* Keep session state. */ }
  }, []);
  return [fields, save];
}

/** "Card details": a checkbox menu of what the cards show, grouped. */
function CardFieldsMenu({ fields, onChange }) {
  const total = CARD_FIELD_GROUPS.reduce((count, group) => count + group.fields.length, 0);
  const toggle = (key) => { const next = new Set(fields); if (next.has(key)) next.delete(key); else next.add(key); onChange(next); };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="csp-pick csp-is-filter csp-top-fields">
          <SlidersHorizontal /><span>Card details</span>{fields.size < total && <span className="csp-btn__count">{fields.size}</span>}<ChevronDown />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="cs-select-content cs-comp-options csp-is-menu csp-top-fields__menu bg-white" onWheel={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()}>
        <CsScrollArea className="csp-top-fields__scroll" viewportClassName="max-h-80">
        {CARD_FIELD_GROUPS.map((group) => (
          <div key={group.title} role="group" aria-label={group.title}>
            <DropdownMenuLabel className="csp-top-fields__group">{group.title}</DropdownMenuLabel>
            {group.fields.map(([key, label]) => {
              const on = fields.has(key);
              return (
                <DropdownMenuItem key={key} className="cs-comp-option" role="menuitemcheckbox" aria-checked={on} onSelect={(e) => { e.preventDefault(); toggle(key); }}>
                  <span className="csp-checkbox" aria-hidden="true">{on && <Check />}</span>
                  <span className="flex-1">{label}</span>
                  {READS[key] && <span className={`csp-top-fields__dot is-read-${key}`} aria-hidden="true" />}
                </DropdownMenuItem>
              );
            })}
          </div>
        ))}
        </CsScrollArea>
        <DropdownMenuItem className="cs-comp-option is-clear" onSelect={(e) => { e.preventDefault(); onChange(new Set(DEFAULT_CARD_FIELDS)); }}>Reset to default</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
CardFieldsMenu.propTypes = { fields: PropTypes.instanceOf(Set).isRequired, onChange: PropTypes.func.isRequired };

/** The creative read pills a card shows, in menu order. */
function CardReads({ ad, fields }) {
  const pills = CARD_FIELD_GROUPS[2].fields.filter(([key]) => fields.has(key)).flatMap(([key]) => {
    const value = READS[key](ad);
    return (Array.isArray(value) ? value : [value]).filter(Boolean).map((text, index) => ({ key: `${key}-${index}`, kind: key, label: READ_LABEL[key], text }));
  });
  if (!pills.length) return null;
  return (
    <div className="cs-top-card__reads">
      {pills.map((pill) => <span key={pill.key} className={`csp-tag is-read is-read-${pill.kind}`} title={`${pill.label}: ${pill.text}`}><b>{pill.label}</b>{pill.text}</span>)}
    </div>
  );
}
CardReads.propTypes = { ad: PropTypes.object.isRequired, fields: PropTypes.instanceOf(Set).isRequired };

/**
 * `compact` keeps only spend and CPA (no stat grid, charts or badges) and
 * shows `children` at the foot of the same card, e.g. why the ad works.
 */
// `fields` (paper look): which metrics, charts and creative read pills to show (see CARD_FIELD_GROUPS); null shows the full card.
// `highlight` rings a trending card.
export function PerformerCard({ ad, rank, avgCpa, kpi = "cpa", fatigue = null, root, onOpen, openDetails = false, compact = false, children = null, fields = null, highlight = false }) {
  // `avgCpa` is the account average of the main metric (CPA or ROAS).
  const metric = kpiFor(kpi);
  const currency = useCurrency();
  const video = isVideoAd(ad);
  const thumb = thumbOf(ad);
  const spend = num(ad.spend); const cpa = metric.of(ad); const conv = num(ad.purchases);
  const ctr = num(ad.ctr); const cpm = num(ad.cpm); const freq = num(ad.frequency);
  const clicks = num(ad.clicks); const cpc = clicks > 0 ? spend / clicks : null;
  const hook = num(ad.hookRate); const watch = num(ad.avgWatchTime);
  // Hold = ThruPlays ÷ 3s views ("3s → ThruPlay"), as in Analytics → Top ads.
  const views3s = num(ad.video3sViews); const thruplays = num(ad.videoThruPlays);
  const hold = views3s > 0 ? (thruplays / views3s) * 100 : null;
  const { tone, note } = kpiTone(cpa, avgCpa, metric.lowerIsBetter);
  // Meta's own creative-fatigue flag for this ad (null when not flagged).
  const fatigued = Boolean(fatigue);
  const show = (key) => !fields || fields.has(key);
  // Paper Top performers: how this ad's spend moved, newest 7 days of data vs the 7 before.
  const weekNow = num(ad.spendWeek); const weekBefore = num(ad.spendPrevWeek);
  const weekMove = fields && weekBefore > 0 ? Math.round(((weekNow - weekBefore) / weekBefore) * 100) : 0;
  const stats = [
    ["ctr", "CTR", ctr > 0 ? pct(ctr, 2) : "—"],
    ["cpm", "CPM", cpm > 0 ? fmtCents(cpm, currency) : "—"],
    ["cpc", "CPC", cpc != null ? fmtCents(cpc, currency) : "—"],
    ["freq", "Freq.", freq > 0 ? `${freq.toFixed(1)}×` : "—"],
    ["hook", "Hook", video ? (hook > 0 ? pct(hook * 100) : "—") : "n/a", !video],
    ["watch", "Watch", video ? (watch > 0 ? `${Math.round(watch)}s` : "—") : "n/a", !video],
    ["hold", "Hold", video ? (hold != null ? pct(hold) : "—") : "n/a", !video],
    ["views3s", "3s views", video ? (views3s > 0 ? fmtCount(views3s) : "—") : "n/a", !video],
  ].filter(([key]) => show(key));

  // With details, a click anywhere on the card opens the drawer; the buttons
  // inside stay for keyboard users and stop the click reaching the card twice.
  const open = (e) => { e.stopPropagation(); onOpen(ad); };
  return (
    <article className={`cs-top-card ${openDetails ? "is-clickable" : ""} ${highlight ? "is-trending" : ""}`} onClick={openDetails ? () => onOpen(ad) : undefined}>
      <button type="button" onClick={open} disabled={!thumb && !openDetails} className="cs-top-card__media" aria-label={`${openDetails ? "Open details for" : "Preview"} ${ad.adName || "ad"}`}>
        {thumb ? <LazyThumb root={root} ad={ad} src={thumb} /> : <div className="grid h-full w-full place-items-center text-[#c9a891]"><Zap className="h-5 w-5" /></div>}
        {video && thumb && <span className="cs-top-card__play"><Play className="ml-0.5 h-3.5 w-3.5 fill-white text-white" /></span>}
        <span className="cs-top-card__rank">{rank}</span>
        <span className="cs-top-card__format">{video ? "Video" : "Static"}</span>
      </button>

      <div className="cs-top-card__body">
        {openDetails
          ? <button type="button" onClick={open} className="cs-top-card__name is-link" title={`${ad.adName || "Unnamed"} · open details`}>{ad.adName || "Unnamed"}</button>
          : <p className="cs-top-card__name" title={ad.adName || "Unnamed"}>{ad.adName || "Unnamed"}</p>}
        {ad.isPromo && <div><PromoPill offer={ad.offer} /></div>}

        <div className="cs-top-card__headline">
          <div>
            <span>Spend</span>
            {/* The week-over-week move sits beside the spend figure. */}
            <div className="cs-top-card__figure">
              <strong>{fmtSpend(spend, currency)}</strong>
              {weekMove !== 0 && (
                <em className={`csp-item__shift cs-top-card__week ${weekMove > 0 ? "is-up" : "is-down"}`}
                  title={`${fmtSpend(weekNow, currency)} spent in the latest 7 days, ${weekMove > 0 ? "up" : "down"} from ${fmtSpend(weekBefore, currency)} the week before`}>
                  {weekMove > 0 ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />}{Math.abs(weekMove)}%
                </em>
              )}
            </div>
          </div>
          <div className={tone}>
            <span>{metric.label}</span>
            <strong>{cpa ? metric.format(cpa, currency) : "—"}</strong>
          </div>
        </div>
        {compact ? children : <>
        <p className="cs-top-card__sub">
          {conv > 0 ? `${conv.toLocaleString()} conversion${conv === 1 ? "" : "s"}` : "No conversions"}
          {note && <> · <span className={tone}>{note}</span></>}
        </p>
        {fields && <CardReads ad={ad} fields={fields} />}

        {stats.length > 0 && <div className="cs-top-card__stats">
          {stats.map(([key, label, value, muted]) => <Stat key={key} label={label} value={value} muted={muted} />)}
        </div>}

        {video && show("retention") && (
          <div className="cs-top-card__chart" title="Share of video plays still watching at each point. Later points cover wider time ranges.">
            <span>Retention</span>
            <RetentionCurve values={ad.retentionCurve} />
          </div>
        )}
        {show("age") && <div className="cs-top-card__chart" title="Share of impressions by age band. Meta estimates these values.">
          <span>Viewer age</span>
          <AgeBars rows={ad.ageBreakdown} />
        </div>}

        {(ad.trend || fatigued) && (
          <div className="flex flex-wrap gap-1">
            {ad.trend && (
              <span className="cs-top-card__trend" title={`${formatMoney(num(ad.trend.currentSpend), currency)} spent in the last 7 days${ad.trend.previousSpend ? `, up from ${formatMoney(num(ad.trend.previousSpend), currency)} the week before` : ""}`}>
                <Flame className="h-3 w-3" />{trendLabel(ad.trend)}
              </span>
            )}
            {fatigued && (
              <span className="cs-top-card__fatigue" title={fatigue?.message || "Meta flagged this ad for creative fatigue"}>
                <AlertTriangle className="h-3 w-3" />Fatigued (Meta)
              </span>
            )}
          </div>
        )}
        </>}
      </div>
    </article>
  );
}
PerformerCard.propTypes = { ad: PropTypes.object.isRequired, rank: PropTypes.number.isRequired, avgCpa: PropTypes.number, kpi: PropTypes.oneOf(["cpa", "roas"]), fatigue: PropTypes.object, root: PropTypes.object, onOpen: PropTypes.func.isRequired, openDetails: PropTypes.bool, compact: PropTypes.bool, children: PropTypes.node, fields: PropTypes.instanceOf(Set), highlight: PropTypes.bool };

export function TopPerformers({ ads, trending = [], trendingRefreshing = false, onOpenAd, kpi = "cpa", fatigue = null, fatigueAvailable = true }) {
  const paper = usePaperLook();
  const metric = kpiFor(kpi);
  const currency = useCurrency();
  const minSortSpend = minInCurrency(MIN_SORT_SPEND, currency);
  const sorts = useMemo(() => sortsFor(metric), [metric]);
  // Ads Meta flags for creative fatigue, by ad id (Map; empty when none or unavailable).
  const fatigueOf = useCallback((ad) => fatigue?.get?.(ad.adId) || null, [fatigue]);
  const scrollRef = useRef(null);
  const [scrollRoot, setScrollRoot] = useState(null);
  const setStripRef = useCallback((el) => { scrollRef.current = el; setScrollRoot(el); }, []);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("all");
  const [fatiguedOnly, setFatiguedOnly] = useState(false);
  const [trendingOnly, setTrendingOnly] = useState(false);
  const [recentOnly, setRecentOnly] = useState(false);
  const [sortKey, setSortKey] = useState("spend");
  // Paper: what each card shows, picked from "Card details".
  const [cardFields, setCardFields] = useCardFields();
  // How many matching cards are rendered; grows as the strip is scrolled.
  const [shown, setShown] = useState(PAGE_SIZE);
  const matchCountRef = useRef(0);

  const avgCpa = useMemo(() => metric.blended(ads), [ads, metric]);
  // Trending creatives (spend rising week over week, or new this week) are
  // tagged onto the matching saved ad; ones not saved yet join from the
  // trending data alone, so the Trending filter shows every one of them.
  const pool = useMemo(() => {
    const trendById = new Map(trending.filter((t) => t?.adId).map((t) => [t.adId, t]));
    const saved = ads.filter((ad) => num(ad.spend) > 0 || trendById.has(ad.adId))
      .map((ad) => (trendById.has(ad.adId) ? { ...ad, trend: trendById.get(ad.adId) } : ad));
    const savedIds = new Set(saved.map((ad) => ad.adId));
    const unsaved = [...trendById.values()].filter((t) => !savedIds.has(t.adId)).map((t) => ({
      adId: t.adId, adName: t.adName, thumbnailUrl: t.thumbnailUrl, spend: num(t.currentSpend),
      costPerPurchase: t.cpa, ctr: t.ctr, avgWatchTime: t.videoAvgWatchTime, createdTime: t.createdTime,
      mediaType: t.videoAvgWatchTime ? "video" : undefined, trend: t,
    }));
    // Recent launches join even before they spend, so a launch shows up the day it goes live.
    const pooled = new Set([...savedIds, ...unsaved.map((ad) => ad.adId)]);
    const now = Date.now();
    const unspentLaunches = ads.filter((ad) => !pooled.has(ad.adId) && isRecentLaunch(ad, now));
    return [...saved, ...unsaved, ...unspentLaunches];
  }, [ads, trending]);
  // Zero-spend launches only appear under the Recent launches filter.
  const basePool = useMemo(() => (recentOnly ? pool : pool.filter((ad) => num(ad.spend) > 0 || ad.trend)), [pool, recentOnly]);
  const trendingCount = useMemo(() => pool.filter((ad) => ad.trend).length, [pool]);
  const recentCount = useMemo(() => { const now = Date.now(); return pool.filter((ad) => isRecentLaunch(ad, now)).length; }, [pool]);
  const toggleTrending = () => {
    const next = !trendingOnly;
    setTrendingOnly(next);
    // Trending opens ranked by growth; leaving it drops the growth sort.
    if (next) setSortKey("growth");
    else if (sortKey === "growth") setSortKey("spend");
  };
  const toggleRecent = () => {
    const next = !recentOnly;
    setRecentOnly(next);
    // Recent launches open newest first; leaving it goes back to spend.
    if (next) setSortKey("newest");
    else if (sortKey === "newest") setSortKey("spend");
  };
  const formatCounts = useMemo(() => ({
    all: basePool.length, video: basePool.filter(isVideoAd).length, static: basePool.filter((ad) => !isVideoAd(ad)).length,
  }), [basePool]);
  const fatiguedCount = useMemo(() => basePool.filter((ad) => fatigueOf(ad)).length, [basePool, fatigueOf]);

  // Filters and sorting run over every ad; cards then render PAGE_SIZE at a
  // time, with more added as the strip is scrolled toward its end.
  const sortedAds = useMemo(() => {
    const q = query.trim().toLowerCase();
    const { value: rawValue, asc, minSpend, minConversions } = sorts[sortKey];
    const value = (ad) => {
      if (minSpend && num(ad.spend) < minSortSpend) return null;
      if (minConversions && num(ad.purchases) < MIN_CONVERSIONS) return null;
      return rawValue(ad);
    };
    const now = Date.now();
    const matched = basePool.filter((ad) => {
      if (q && !String(ad.adName || "").toLowerCase().includes(q)) return false;
      if (format === "video" && !isVideoAd(ad)) return false;
      if (format === "static" && isVideoAd(ad)) return false;
      if (fatiguedOnly && !fatigueOf(ad)) return false;
      if (trendingOnly && !ad.trend) return false;
      if (recentOnly && !isRecentLaunch(ad, now)) return false;
      return true;
    });
    return [...matched].sort((a, b) => {
      const va = value(a); const vb = value(b);
      // Ads without the metric sink to the end, ordered by spend.
      if (va == null && vb == null) return num(b.spend) - num(a.spend);
      if (va == null) return 1;
      if (vb == null) return -1;
      return asc ? va - vb : vb - va;
    });
  }, [basePool, query, format, fatiguedOnly, trendingOnly, recentOnly, sortKey, sorts, fatigueOf, minSortSpend]);
  const matchCount = sortedAds.length;
  matchCountRef.current = matchCount;
  const displayAds = useMemo(() => sortedAds.slice(0, shown), [sortedAds, shown]);

  const filtersActive = query.trim() !== "" || format !== "all" || fatiguedOnly || trendingOnly || recentOnly;

  useEffect(() => { setShown(PAGE_SIZE); scrollRef.current?.scrollTo({ left: 0 }); }, [query, format, fatiguedOnly, trendingOnly, recentOnly, sortKey]);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    // Within ~3 cards of the end: render the next page.
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 640) {
      setShown((n) => (n < matchCountRef.current ? n + PAGE_SIZE : n));
    }
  }, []);
  useEffect(() => {
    updateScrollState();
    window.addEventListener("resize", updateScrollState);
    return () => window.removeEventListener("resize", updateScrollState);
  }, [updateScrollState, displayAds.length]);

  useEffect(() => {
    if (!expanded) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setExpanded(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  if (!pool.length) return null;
  const scroll = (dir) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(el.clientWidth - 220, 220);
    el.scrollBy({ left: dir === "left" ? -step : step, behavior: "smooth" });
  };
  const floorNote = [sorts[sortKey].minSpend && `${formatMoney(minSortSpend, currency)}+ spend`, sorts[sortKey].minConversions && `${MIN_CONVERSIONS}+ conversions`].filter(Boolean).join(", ");
  const summary = filtersActive
    ? `${matchCount} match${matchCount === 1 ? "" : "es"} · by ${sorts[sortKey].label.toLowerCase()}`
    : `${matchCount} ad${matchCount === 1 ? "" : "s"} · by ${sorts[sortKey].label.toLowerCase()}`;

  return (
    <Section
      id="cs-in-top"
      title={recentOnly ? `Top performers · recent launches (last ${RECENT_DAYS} days)` : trendingOnly ? "Top performers · trending" : "Top performers"}
      noDivider
      actions={(
        <div className="flex items-center gap-2">
          <span className="cs-top-summary" title={floorNote ? `Ads under ${floorNote} are listed last for this sort` : undefined}>
            {summary}{floorNote ? ` (${floorNote})` : ""}{avgCpa ? ` · avg ${metric.label} ${metric.format(avgCpa, currency)}` : ""}
          </span>
          <button type="button" onClick={() => scroll("left")} disabled={!canScrollLeft} aria-label="Scroll left" className={paper ? "cs-top-arrow csp-in-arrow" : "cs-top-arrow"}><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" onClick={() => scroll("right")} disabled={!canScrollRight} aria-label="Scroll right" className={paper ? "cs-top-arrow csp-in-arrow" : "cs-top-arrow"}><ChevronRight className="h-4 w-4" /></button>
        </div>
      )}
    >
      <div className="cs-top-controls">
        <div className="cs-top-search">
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ad name…" className="cs-research-input" aria-label="Search ad name" />
          {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><X className="h-3.5 w-3.5" /></button>}
        </div>
        <div className="cs-weekly-switcher is-compact cs-top-formats" role="group" aria-label="Format">
          {FORMATS.map((item) => (
            <button key={item.key} type="button" onClick={() => setFormat(item.key)} aria-pressed={format === item.key}
              className={`cs-weekly-switcher__item ${format === item.key ? "is-active" : ""}`}>
              {item.label} <span>{formatCounts[item.key]}</span>
            </button>
          ))}
        </div>
        <div className="cs-weekly-switcher is-compact cs-top-toggles">
          <button type="button" onClick={() => setFatiguedOnly((v) => !v)} aria-pressed={fatiguedOnly}
            title={fatigueAvailable ? "Ads Meta itself flags for creative fatigue (the same signal as Analytics)" : "Meta's fatigue flags could not be read for this account right now"}
            className={`cs-weekly-switcher__item ${fatiguedOnly ? "is-active" : ""}`}>
            <AlertTriangle className="h-3 w-3" />Fatigued <span>{fatiguedCount}</span>
          </button>
          <button type="button" onClick={toggleTrending} aria-pressed={trendingOnly}
            title="Ads whose spend is growing fastest week over week, or that started spending in the last 7 days"
            className={`cs-weekly-switcher__item ${trendingOnly ? "is-active" : ""}`}>
            <Flame className="h-3 w-3" />Trending <span>{trendingCount}</span>
          </button>
          <button type="button" onClick={toggleRecent} aria-pressed={recentOnly}
            title={`Ads launched in the last ${RECENT_DAYS} days`}
            className={`cs-weekly-switcher__item ${recentOnly ? "is-active" : ""}`}>
            <Rocket className="h-3 w-3" />Recent launches <span>{recentCount}</span>
          </button>
        </div>
        <Select value={sortKey} onValueChange={setSortKey}>
          {paper
            ? <SelectTrigger className="csp-pick" aria-label="Sort ads"><span><span className="csp-pick__prefix">Sort</span><SelectValue /></span></SelectTrigger>
            : <SelectTrigger className="cs-weekly-filter-select cs-top-sort px-3"><SelectValue /></SelectTrigger>}
          <SelectContent className="cs-select-content bg-white">
            {Object.keys(sorts).filter((key) => !sorts[key].trendingOnly || trendingOnly).map((key) => <SelectItem key={key} value={key}>{paper ? sorts[key].label : `Sort: ${sorts[key].label}`}</SelectItem>)}
          </SelectContent>
        </Select>
        {paper && <CardFieldsMenu fields={cardFields} onChange={setCardFields} />}
        {filtersActive && <button type="button" onClick={() => { setQuery(""); setFormat("all"); setFatiguedOnly(false); setTrendingOnly(false); setRecentOnly(false); if (sortKey === "growth" || sortKey === "newest") setSortKey("spend"); }} className="cs-weekly-clear">Clear filters</button>}
      </div>

      {trendingOnly && displayAds.length > 0 && <p className="mb-2 text-xs text-neutral-500">Ads whose spend grew week over week, or that started spending in the last 7 days.</p>}
      {recentOnly && displayAds.length > 0 && <p className="mb-2 text-xs text-neutral-500">
        Ads launched in the last {RECENT_DAYS} days, with their live metrics.
      </p>}
      {!displayAds.length && <p className="cs-research-muted py-8 text-center">
        {trendingOnly && trendingCount === 0
          ? (trendingRefreshing ? "Refreshing trending creatives with the analysis…" : "No trending creatives in the last 7 days. Run Analysis to refresh.")
          : recentOnly && recentCount === 0
            ? `No ads launched in the last ${RECENT_DAYS} days in the saved analysis. Run Analysis to refresh.`
            : "No ads match these filters."}
      </p>}

      <CsScrollArea
        axis="x"
        className="cs-top-scroll"
        viewportClassName="cs-top-strip-viewport"
        viewportRef={setStripRef}
        viewportProps={{ onScroll: updateScrollState }}
      >
        <div className="cs-top-strip">
          {displayAds.map((ad, idx) => (
            <PerformerCard key={ad.adId || idx} ad={ad} rank={idx + 1} avgCpa={avgCpa} kpi={kpi} fatigue={fatigueOf(ad)} root={scrollRoot} onOpen={onOpenAd || setExpanded} openDetails={Boolean(onOpenAd)}
              fields={paper ? cardFields : null} highlight={paper && Boolean(ad.trend) && !trendingOnly} />
          ))}
        </div>
      </CsScrollArea>

      {expanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setExpanded(null)}>
          <div className="absolute inset-0 bg-black/45 backdrop-blur-[1px]" />
          <div className="cs-top-preview" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={expanded.adName || "Ad preview"}>
            <button type="button" onClick={() => setExpanded(null)} aria-label="Close" className="cs-top-preview__close"><X className="h-4 w-4" /></button>
            <div className="cs-top-preview__media"><AdThumbImg ad={expanded} src={thumbOf(expanded)} /></div>
            <p>{expanded.adName}</p>
          </div>
        </div>
      )}
    </Section>
  );
}
TopPerformers.propTypes = { ads: PropTypes.array.isRequired, trending: PropTypes.array, trendingRefreshing: PropTypes.bool, onOpenAd: PropTypes.func,
  kpi: PropTypes.oneOf(["cpa", "roas"]), fatigue: PropTypes.instanceOf(Map), fatigueAvailable: PropTypes.bool };
