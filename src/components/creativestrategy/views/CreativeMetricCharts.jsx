// Overview charts: the analyzed ads grouped by one tag (angle, hook style,
// theme, pattern, persona…) against the account's key metrics, in a 2×2 grid.
// Each chart pairs only metrics that share a unit, so no chart needs a second
// axis; hovering a column shows the group's full set of numbers, and clicking
// it hands the group to onSelectGroup (the map opens its ads in a side panel).
// Grouping and the rate maths: buildMetricGroups in ../strategy-map.js.
// Styles: "Overview metric charts" in creative-strategy.css and paper/overview.css.
import { useMemo, useState } from "react";
import PropTypes from "prop-types";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
// Renamed: recharts has its own Tooltip (the hover card over the bars).
import { Tooltip as UiTooltip, TooltipContent as UiTooltipContent, TooltipProvider, TooltipTrigger as UiTooltipTrigger } from "@/components/ui/tooltip";
import { KPI_LABEL, formatKpi, useKpi } from "../kpi";
import { usePaperLook } from "../theme";
import { PaperSection } from "../paper/parts";
import { CHART_AXES, DEFAULT_CHART_AXIS, buildMetricGroups, cpaDelta, money } from "../strategy-map";

// Two validated series colors (the Overview winners chart's first two slots:
// light-surface CVD ΔE 24.7, normal-vision ΔE 33.6).
const BLUE = "#2a78d6";
const ORANGE = "#eb6834";
const GRID = "#e7e5e4";

const pct = (v, digits = 1) => (v == null ? "—" : `${(v * 100).toFixed(digits)}%`);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ── Fitting a column label into its column ──────────────────────────────────

const ELLIPSIS = "…";

/** `text` cut to fit `maxWidth`, ending in "…" when anything was dropped. */
function ellipsize(text, maxWidth, measure) {
  if (measure(text) <= maxWidth) return text;
  let kept = text;
  while (kept.length > 1 && measure(`${kept.trimEnd()}${ELLIPSIS}`) > maxWidth) kept = kept.slice(0, -1);
  return `${kept.trimEnd()}${ELLIPSIS}`;
}

/**
 * { lines, cut }: the label wrapped to at most `maxLines` lines of
 * `maxWidth` pixels, "…" where it still doesn't fit, and whether any of it
 * was cut (so the full name can be offered on hover).
 */
function fitLabel(text, maxWidth, measure, maxLines = 2) {
  // A line can break at a space or right after a hyphen ("Face-to-|camera").
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean).flatMap((w) => w.split(/(?<=-)(?=.)/));
  const join = (parts) => parts.reduce((s, part, i) => (i === 0 ? part : s.endsWith("-") ? s + part : `${s} ${part}`), "");
  const lines = [];
  let rest = words;
  // Greedy: each line takes as many words as fit (always at least one).
  while (rest.length && lines.length < maxLines) {
    let n = 1;
    while (n < rest.length && measure(join(rest.slice(0, n + 1))) <= maxWidth) n++;
    // One word too wide for a line ends the label there ("Headlin…"), rather
    // than leaving a cut word above the rest ("Headlin…" / "led").
    if (measure(join(rest.slice(0, n))) > maxWidth) n = rest.length;
    lines.push(join(rest.slice(0, n)));
    rest = rest.slice(n);
  }
  // Words left over join the last line, which is then cut to fit with "…".
  if (rest.length) lines[lines.length - 1] = join([lines[lines.length - 1], ...rest]);
  const fitted = lines.map((line) => ellipsize(line, maxWidth, measure));
  return { lines: fitted, cut: fitted.some((line, i) => line !== lines[i]) };
}

let canvas = null;
const widths = new Map();
/** Rendered width of `text` in the page's font at `fontSize` px (cached). */
function measureText(text, fontSize) {
  const key = `${fontSize}|${text}`;
  if (widths.has(key)) return widths.get(key);
  canvas ??= document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return text.length * fontSize * 0.58;
  ctx.font = `${fontSize}px ${getComputedStyle(document.body).fontFamily || "sans-serif"}`;
  const width = ctx.measureText(text).width;
  widths.set(key, width);
  return width;
}

const TICK_FONT = 10.5;
const TICK_LINE = 12;
/** Space kept clear between neighbouring column labels. */
const TICK_GAP = 8;

/**
 * Column labels: the group's name fitted to its column (two lines at most,
 * "…" where it is cut), then its ad count. A cut name shows in full on hover.
 */
function GroupTick({ x, y, payload, groups, width, visibleTicksCount, paper }) {
  const group = groups.find((g) => g.key === payload.value);
  if (!group) return null;
  // Each column gets an equal share of the axis.
  const band = width > 0 && visibleTicksCount > 0 ? width / visibleTicksCount : 60;
  const maxWidth = Math.max(24, band - TICK_GAP);
  const { lines, cut } = fitLabel(group.label, maxWidth, (text) => measureText(text, TICK_FONT));
  const label = (
    <g transform={`translate(${x},${y + 10})`} style={cut ? { cursor: "default" } : undefined}>
      {/* A clear backing so the whole label area, not just the glyphs, opens the tooltip. */}
      {cut && <rect x={-maxWidth / 2} y={-TICK_FONT} width={maxWidth} height={TICK_LINE * (lines.length + 1) + 4} fill="transparent" />}
      {/* recharts-text: the dark look recolours chart text by this class. */}
      <text className="recharts-text" textAnchor="middle" fontSize={TICK_FONT} fill="#57534e">
        {lines.map((line, i) => <tspan key={i} x={0} dy={i === 0 ? 0 : TICK_LINE}>{line}</tspan>)}
        <tspan x={0} dy={TICK_LINE} fillOpacity={0.6}>{plural(group.ads, "ad")}</tspan>
      </text>
    </g>
  );
  if (!cut) return label;
  return (
    <UiTooltip>
      <UiTooltipTrigger asChild>{label}</UiTooltipTrigger>
      {/* Same look as the strategy map's cut column names. */}
      <UiTooltipContent side="bottom" className={paper ? "csp-scope csp-ov-tip" : "cs-sm-colhead__tip"}>{group.label}</UiTooltipContent>
    </UiTooltip>
  );
}
GroupTick.propTypes = {
  x: PropTypes.number, y: PropTypes.number, payload: PropTypes.object, groups: PropTypes.array.isRequired,
  width: PropTypes.number, visibleTicksCount: PropTypes.number, paper: PropTypes.bool,
};

/** The hover card: everything known about one group, this chart's own rows first. */
function GroupTooltip({ active, payload, focus, kpi, average, rules, clickable }) {
  if (!active || !payload?.length) return null;
  const g = payload[0].payload.group;
  const r = g.recent;
  const metric = g.stats.metric;
  const delta = cpaDelta(metric, rules.baseline);
  const thin = g.verdict === "thin";
  const rows = {
    spend: ["Spend (6 mo)", `${money(g.stats.spend)} · ${pct(g.spendShare, 0)} of total`],
    result: kpi === "roas"
      ? ["Revenue (6 mo)", `${money(g.stats.value)} · ${pct(g.resultShare, 0)} of total`]
      : ["Conversions (6 mo)", `${g.stats.conversions} · ${pct(g.resultShare, 0)} of total`],
    kpi: [KPI_LABEL[kpi], metric != null ? `${formatKpi(kpi, metric)}${delta ? ` · ${delta}` : ""}${thin ? " · barely tested" : ""}` : kpi === "roas" ? "no revenue" : "no conversions"],
    hook: ["Hook rate", r.hookRate != null ? `${pct(r.hookRate)} (avg ${pct(average.hookRate)})` : r.videoCount ? "too few impressions" : "no video ads"],
    hold: ["Hold rate", r.holdRate != null ? `${pct(r.holdRate)} (avg ${pct(average.holdRate)})` : "—"],
    ctr: ["Link CTR", r.ctr != null ? `${pct(r.ctr, 2)} (avg ${pct(average.ctr, 2)})` : "too few impressions"],
    cvr: ["Conv. rate", r.cvr != null ? `${pct(r.cvr)} (avg ${pct(average.cvr)})` : "too few clicks"],
    cpm: ["CPM", r.cpm != null ? `$${r.cpm.toFixed(2)} (avg ${average.cpm != null ? `$${average.cpm.toFixed(2)}` : "—"})` : "—"],
  };
  const six = ["spend", "result", "kpi"];
  const thirty = ["hook", "hold", "ctr", "cvr", "cpm"];
  const row = (key) => (
    <li key={key} className={focus.includes(key) ? "is-focus" : undefined}>
      <span>{rows[key][0]}</span><strong>{rows[key][1]}</strong>
    </li>
  );
  return (
    <div className="cs-monthly-tooltip cs-mx-tooltip">
      <p><strong>{g.label}</strong></p>
      <p className="cs-mx-tooltip__meta">
        {plural(g.count, "creative")}{g.ads !== g.count ? ` (${plural(g.ads, "ad")})` : ""}
        {g.winners > 0 ? ` · ${plural(g.winners, "winning variant")}` : ""}
      </p>
      {g.folded.length > 0 && <p className="cs-mx-tooltip__meta">{g.folded.slice(0, 6).join(", ")}{g.folded.length > 6 ? `, +${g.folded.length - 6} more` : ""}</p>}
      <ul>{six.map(row)}</ul>
      <p className="cs-mx-tooltip__head">Last 30 days{r.impressions > 0 ? ` · ${Math.round(r.impressions).toLocaleString()} impressions` : ""}</p>
      <ul>{thirty.map(row)}</ul>
      {clickable && <p className="cs-mx-tooltip__click">Click the column to see its ads</p>}
    </div>
  );
}
GroupTooltip.propTypes = { clickable: PropTypes.bool, active: PropTypes.bool, payload: PropTypes.array, focus: PropTypes.array.isRequired, kpi: PropTypes.string.isRequired, average: PropTypes.object.isRequired, rules: PropTypes.object.isRequired };

/** One chart card: a title, what it shows, a legend for two series, and the plot. */
function ChartCard({ title, hint, series, empty, children }) {
  const paper = usePaperLook();
  return (
    <figure className={paper ? "csp-card csp-ov-chart cs-mx-card" : "cs-intel-content-card cs-mx-card"}>
      <figcaption>
        <h3 className={paper ? "csp-subhead" : "cs-intel-subsection-title"}>{title}</h3>
        <p>{hint}</p>
      </figcaption>
      {series.length > 1 && (
        <div className={paper ? "csp-ov-legend is-chart" : "cs-monthly-legend"} aria-label="Chart legend">
          {series.map((s) => <span key={s.label}><i style={{ background: s.color }} />{s.label}</span>)}
        </div>
      )}
      {empty ? <p className="cs-mx-empty">{empty}</p> : <div role="img" aria-label={title}>{children}</div>}
    </figure>
  );
}
ChartCard.propTypes = { title: PropTypes.string.isRequired, hint: PropTypes.node, series: PropTypes.array.isRequired, empty: PropTypes.node, children: PropTypes.node };

export default function CreativeMetricCharts({ map, month = null, onSelectGroup = null }) {
  const kpi = useKpi();
  const paper = usePaperLook();
  const [axis, setAxis] = useState(DEFAULT_CHART_AXIS);
  // The panel a click opens covers the chart without a mouseleave reaching it,
  // so the hover card is put away on click until the mouse moves over a chart again.
  const [tipHidden, setTipHidden] = useState(false);
  const dim = CHART_AXES.find((a) => a.key === axis) || CHART_AXES[0];
  const { groups, rules, average } = useMemo(() => buildMetricGroups(map, { axis, month, kpi }), [map, axis, month, kpi]);

  // One row per group; every chart reads its own fields from it.
  const data = useMemo(() => groups.map((g) => ({
    key: g.key, group: g,
    spendShare: g.spendShare * 100, resultShare: g.resultShare * 100,
    metric: g.stats.metric,
    hook: g.recent.hookRate != null ? g.recent.hookRate * 100 : null,
    hold: g.recent.holdRate != null ? g.recent.holdRate * 100 : null,
    ctr: g.recent.ctr != null ? g.recent.ctr * 100 : null,
    cvr: g.recent.cvr != null ? g.recent.cvr * 100 : null,
  })), [groups]);

  const tooltip = (focus) => <Tooltip active={tipHidden ? false : undefined} content={<GroupTooltip focus={focus} kpi={kpi} average={average} rules={rules} clickable={Boolean(onSelectGroup)} />} cursor={{ fill: "rgba(120, 113, 108, 0.08)" }} wrapperStyle={{ zIndex: 5 }} />;
  const axes = (unit) => (
    <>
      <CartesianGrid vertical={false} stroke={GRID} />
      <XAxis dataKey="key" interval={0} height={50} tickLine={false} axisLine={{ stroke: "#d6d3d1" }} tick={<GroupTick groups={groups} paper={paper} />} />
      <YAxis tickLine={false} axisLine={false} width={44} tick={{ fontSize: 11, fill: "#a8a29e" }} tickFormatter={unit} />
    </>
  );
  const barProps = { maxBarSize: 26, radius: [4, 4, 0, 0], isAnimationActive: false };
  // A click anywhere in a column's band (not only on a bar) opens that group's ads.
  const openColumn = (state) => {
    const group = groups.find((g) => g.key === state?.activeLabel) ?? groups[Number(state?.activeTooltipIndex)];
    if (!group || !onSelectGroup) return;
    setTipHidden(true);
    onSelectGroup(group, dim);
  };
  const chartProps = { data, margin: { top: 12, right: 4, bottom: 0, left: -6 }, barCategoryGap: "22%", barGap: 2,
    onClick: onSelectGroup ? openColumn : undefined, onMouseMove: tipHidden ? () => setTipHidden(false) : undefined };
  const percentTick = (v) => `${Math.round(v * 10) / 10}%`;
  const resultLabel = kpi === "roas" ? "revenue" : "conversions";
  const anyMetric = data.some((d) => d.metric != null);
  const anyVideo = data.some((d) => d.hook != null);
  const anyClicks = data.some((d) => d.ctr != null);
  const height = 250;

  const grid = (
    <TooltipProvider delayDuration={150}>
    <div className="cs-mx-grid">
      <ChartCard
        title={`Share of spend vs. share of ${resultLabel}`}
        hint={`Six months. Where the orange bar is taller than the blue one, that ${dim.label.toLowerCase()} brings in more than its share of ${resultLabel}.`}
        series={[{ label: "Share of spend", color: BLUE }, { label: `Share of ${resultLabel}`, color: ORANGE }]}
      >
        <ResponsiveContainer width="100%" height={height}>
          <BarChart {...chartProps}>
            {axes(percentTick)}
            {tooltip(["spend", "result"])}
            <Bar dataKey="spendShare" name="Share of spend" fill={BLUE} {...barProps} />
            <Bar dataKey="resultShare" name={`Share of ${resultLabel}`} fill={ORANGE} {...barProps} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title={`${KPI_LABEL[kpi]} by ${dim.label.toLowerCase()}`}
        hint={<>Six months. {kpi === "roas" ? "Higher is better" : "Lower is better"}; the dashed line is the account average{rules.baseline ? ` (${formatKpi(kpi, rules.baseline)})` : ""}. Faded bars had under {money(rules.floor)} of spend, too little to call.</>}
        series={[{ label: KPI_LABEL[kpi], color: BLUE }]}
        empty={anyMetric ? null : kpi === "roas" ? "No revenue tracked on these ads yet." : "No conversions tracked on these ads yet."}
      >
        <ResponsiveContainer width="100%" height={height}>
          <BarChart {...chartProps}>
            {axes((v) => formatKpi(kpi, v))}
            {tooltip(["kpi"])}
            {rules.baseline && <ReferenceLine y={rules.baseline} stroke="#78716c" strokeDasharray="4 4" ifOverflow="extendDomain" />}
            <Bar dataKey="metric" name={KPI_LABEL[kpi]} fill={BLUE} {...barProps}>
              {data.map((d) => <Cell key={d.key} fillOpacity={d.group.verdict === "thin" ? 0.35 : 1} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Hook rate and hold rate"
        hint="Last 30 days, video ads only. Hook: 3-second views ÷ impressions. Hold: ThruPlays ÷ 3-second views, so of the people the hook stopped, how many kept watching."
        series={[{ label: "Hook rate", color: BLUE }, { label: "Hold rate", color: ORANGE }]}
        empty={anyVideo ? null : "No video ads with enough impressions in the last 30 days."}
      >
        <ResponsiveContainer width="100%" height={height}>
          <BarChart {...chartProps}>
            {axes(percentTick)}
            {tooltip(["hook", "hold"])}
            <Bar dataKey="hook" name="Hook rate" fill={BLUE} {...barProps} />
            <Bar dataKey="hold" name="Hold rate" fill={ORANGE} {...barProps} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Click-through and conversion rate"
        hint="Last 30 days. Link CTR: link clicks ÷ impressions. Conversion rate: conversions ÷ link clicks. A high CTR with a low conversion rate points at the offer or landing page, not the ad."
        series={[{ label: "Link CTR", color: BLUE }, { label: "Conversion rate", color: ORANGE }]}
        empty={anyClicks ? null : "No ads with enough impressions in the last 30 days."}
      >
        <ResponsiveContainer width="100%" height={height}>
          <BarChart {...chartProps}>
            {axes(percentTick)}
            {tooltip(["ctr", "cvr", "cpm"])}
            <Bar dataKey="ctr" name="Link CTR" fill={BLUE} {...barProps} />
            <Bar dataKey="cvr" name="Conversion rate" fill={ORANGE} {...barProps} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
    </TooltipProvider>
  );

  const picker = (
    <Select value={axis} onValueChange={setAxis}>
      <SelectTrigger className={paper ? "csp-pick" : "cs-weekly-filter-select cs-panel-select"} aria-label="Group the charts by">
        {paper ? <span><span className="csp-pick__prefix">Group by</span><SelectValue /></span> : <SelectValue />}
      </SelectTrigger>
      <SelectContent className="cs-select-content bg-white">
        {CHART_AXES.map((a) => <SelectItem key={a.key} value={a.key}>{paper ? a.label : `Group by: ${a.label.toLowerCase()}`}</SelectItem>)}
      </SelectContent>
    </Select>
  );
  const description = <>Your analyzed ads grouped by {dim.label.toLowerCase()}, against the numbers that decide a creative: where spend goes and what it returns, then whether the ads stop the scroll, keep attention, get the click and convert. Hover a column for the group&apos;s full numbers{onSelectGroup ? "; click it to see its ads" : ""}.{axis === "pattern" ? " An ad can match several patterns, so shares here can add up to more than 100%." : ""}{month ? " Filtered to the launch month picked above." : ""}</>;

  if (paper) {
    return (
      <PaperSection id="cs-ov-metrics" title={`Performance by ${dim.label.toLowerCase()}`} description={description} actions={picker}>
        {grid}
      </PaperSection>
    );
  }
  return (
    <section className="cs-intel-panel">
      <header className="cs-intel-panel__header">
        <div className="min-w-0">
          <h2>Performance by {dim.label.toLowerCase()}</h2>
          <p className="cs-intel-panel__subheader">{description}</p>
        </div>
        {picker}
      </header>
      <div className="cs-intel-panel__body">{grid}</div>
    </section>
  );
}
CreativeMetricCharts.propTypes = { map: PropTypes.object.isRequired, month: PropTypes.string, onSelectGroup: PropTypes.func };
