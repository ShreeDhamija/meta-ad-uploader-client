// Strategy map (Monthly Review). One surface for what Insights, Research and
// Weekly Strategy each know about a product: every analyzed ad laid out by
// persona (coverage grid, with a choice of columns). Ads keep their Monthly
// Review batch, so a winner opens into
// the variants it beat, and any ad opens the Insights drawer.
// Data: GET /monthly-review/map. Grouping and verdict rules: ../strategy-map.js.
// Styles: the "Monthly Review: Strategy map" block in creative-strategy.css.
//
// The map is in three parts that share one load and one set of pickers:
// StrategyMapProvider (data, pickers, the cell panel and the ad drawer),
// StrategyMapBoard (toolbar + grid) and StrategyMapCharts (the metric charts).
// StrategyMapView puts them together; Insights places the board at the top of
// the page and the charts further down.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { AlertCircle, ChevronDown, Info, Loader2, Play, Plus, Trophy, X, Zap } from "../icons";
import { toast } from "@/components/ui/toast";
import { creativeApi, peekCached } from "@/lib/creativeApi";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CsScrollArea, EmptyState, ErrorBanner, ProgressiveSection } from "../ui";
import { useJobs } from "../JobsContext";
import { AdMediaProvider, AdThumbImg } from "../meta-media";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import AdDetailDrawer from "./AdDetailDrawer";
import CompetitorMatrix from "./CompetitorMatrix";
import CreativeMetricCharts from "./CreativeMetricCharts";
import { KPI_LABEL, formatKpi, kpiOfItem, kpiTone, useKpi } from "../kpi";
import { recentRates, sleeperHint, verdictHint } from "../strategy-map";
import PromoPill from "../PromoPill";
import { usePaperLook } from "../theme";
import { CurrencyContext, useCurrency } from "../currency";
import { PaperFacts, PaperSection } from "../paper/parts";
import { ShiftTag } from "../paper/insights-parts";
import { COLUMN_AXES, DEFAULT_AXIS, STAGE_LABELS, columnAxisFor, VERDICTS, briefNotes, buildGrid, cpaDelta, mapCurrency, money, monthOptions } from "../strategy-map";
import "../paper/overview.css";

const LEGEND = ["work", "mixed", "bad", "thin", "idea", "none"];
const SOURCE_LABEL = { research: "Research", ad_derived: "From ads", custom: "Added by you", client: "From the client", none: "Needs grouping" };
// A research, custom or client persona the latest audit found live ads for: the
// same "Validated by ads" the Research tab shows. ("From ads" personas say it already.)
const isAdValidated = (persona) => Boolean(persona?.adValidated) && ["research", "custom", "client"].includes(persona.source);
const VALIDATED_HINT = "The latest Insights audit found live ads reaching this persona";

/**
 * Hovering a persona's row head: its description and, when the latest audit
 * found live ads for it, the "Validated by ads" tag. Rows with neither (an
 * angle row with no description) get no tooltip. Needs a TooltipProvider above.
 */
function PersonaTip({ persona, className, children }) {
  const validated = isAdValidated(persona);
  if (!persona?.description && !validated) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" align="start" sideOffset={8} className={`${className} cs-persona-tip`}>
        {persona.description && <p>{persona.description}</p>}
        {validated && <span className="cs-persona-tip__tag" title={VALIDATED_HINT}>Validated by ads</span>}
      </TooltipContent>
    </Tooltip>
  );
}
PersonaTip.propTypes = { persona: PropTypes.object, className: PropTypes.string, children: PropTypes.element.isRequired };
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const tierLabel = (idea) => [idea.tier?.replace(/_/g, " "), idea.format].filter(Boolean).join(" · ");
const isVideo = (mediaType) => String(mediaType || "").toLowerCase().includes("video");

/** Stats carry the account's main metric (`stats.kpi`, `stats.metric`): CPA, or ROAS. */
function statLine(stats, baseline, currency) {
  const kpi = stats.kpi || "cpa";
  const delta = cpaDelta(stats.metric, baseline);
  return [plural(stats.count, "ad"), stats.metric != null ? `${KPI_LABEL[kpi]} ${formatKpi(kpi, stats.metric, currency)}` : stats.count ? (kpi === "roas" ? "no revenue" : "no conversions") : null, delta].filter(Boolean).join(" · ");
}

/** Paper look: the tag tone for each verdict and for where a persona came from. */
const VERDICT_TONE = { work: "is-good", mixed: "is-warn", bad: "is-hot", thin: "", running: "is-video", idea: "is-accent", none: "is-outline" };
const SOURCE_TONE = { research: "is-video", ad_derived: "is-warn", custom: "is-accent", client: "is-accent", none: "is-hot" };

/** The dropdown's value for the angle × format layout (not a column axis). */
const ANGLE_VIEW = "__angle_format";

const StrategyMapContext = createContext(null);
const useStrategyMap = () => useContext(StrategyMapContext);

/**
 * Loads the map once and holds what its parts share: whose ads, the layout and
 * launch-month pickers, the cell panel and the ad drawer. `withMedia` wraps
 * the parts in their own thumbnail provider; leave it off on a page that
 * already has one (Insights).
 */
export function StrategyMapProvider({ ctx, refreshKey = null, onOpenMonth = null, withMedia = true, children }) {
  const { selectedProductId, selectedBrandId, selectedBrand, goTo } = ctx;
  const { track } = useJobs();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);
  const [chosenAxis, setAxis] = useState(DEFAULT_AXIS);
  // Rows are personas, except in the one angle × format view.
  const [rowBy, setRowBy] = useState("persona");
  const axis = columnAxisFor(chosenAxis, rowBy);
  const [month, setMonth] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  // A column clicked in the metric charts below the grid: its ads, in the same panel as a cell's.
  const [chartDetail, setChartDetail] = useState(null);
  const [busy, setBusy] = useState(null);
  const [drawerAd, setDrawerAd] = useState(null);
  const [openingAd, setOpeningAd] = useState(null);
  // Whose ads the grid lays out: this product's own, or the brands the account tracks.
  const [scope, setScope] = useState("own");
  // The paper look lays the map out differently (see the paper branches below); the data is the same.
  const paper = usePaperLook();
  const [showNotes, setShowNotes] = useState(false);
  const currentProduct = useRef(selectedProductId);
  currentProduct.current = selectedProductId;

  const load = useCallback(async (pid) => {
    if (!pid) return;
    // Opened before this session: draw the last answer at once, then refresh it quietly.
    const seen = peekCached(() => creativeApi.getStrategyMap(pid));
    if (seen) setData(seen); else setLoading(true);
    setErr(null);
    try {
      const response = await creativeApi.getStrategyMap(pid);
      if (currentProduct.current === pid) setData(response);
    } catch (e) {
      if (currentProduct.current === pid) setErr(e.message);
    } finally {
      if (currentProduct.current === pid) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setData(null); setMonth(null); setSelectedId(null); setChartDetail(null); setErr(null); setDrawerAd(null);
    if (selectedProductId) load(selectedProductId);
  }, [load, selectedProductId]);
  // The review was rebuilt (or its winners analyzed): read the map again.
  useEffect(() => { if (refreshKey && selectedProductId) load(selectedProductId); }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const map = data?.map || null;
  const media = data?.media || {};
  const months = useMemo(() => (map ? monthOptions(map) : []), [map]);
  // The account's main metric decides what a verdict compares: CPA, or ROAS.
  const kpi = useKpi();
  // Amounts on the map are in the currency the service sends with it, else the selected account's.
  const currency = mapCurrency(map, useCurrency());
  const grid = useMemo(() => (map ? buildGrid(map, { axis, month, kpi, rowBy }) : null), [map, axis, month, kpi, rowBy]);
  const baseline = grid?.rules.baseline ?? null;

  // Everything clickable on the map, by id → what the detail panel shows for it.
  const details = useMemo(() => {
    const out = new Map();
    if (!map || !grid) return out;
    const axisLabel = COLUMN_AXES.find((a) => a.key === axis)?.label.toLowerCase();
    for (const row of grid.rows) for (const cell of row.cells) {
      if (cell.isSuggested) {
        out.set(cell.id, {
          eyebrow: "Suggested by Research", title: `${row.persona.name} · angles to build on`, verdict: cell.verdict,
          creatives: [], ideas: cell.ideas, suggested: cell.suggested, persona: row.persona.name,
          note: "Research proposed these angles for this persona. They are not matched to the ad angles in the other columns, so one of them may already be running under a different name. Check the columns to the left before treating it as untested.",
        });
        continue;
      }
      const stage = axis === "stage" && STAGE_LABELS[cell.colKey] ? cell.colKey : null;
      const angle = axis === "angle" && cell.colKey !== "__none" ? cell.colKey : null;
      const format = axis === "format" && cell.colKey !== "__none" ? cell.colKey : null;
      const hookStyle = axis === "hook" && cell.colKey !== "__none" ? cell.colKey : null;
      const theme = axis === "theme" && cell.colKey !== "__none" ? cell.colKey : null;
      const pattern = axis === "pattern" && cell.colKey !== "__none" ? cell.colKey : null;
      out.set(cell.id, {
        eyebrow: `${rowBy === "angle" ? "Angle" : "Persona"} × ${axisLabel}`, title: `${row.persona.name} × ${cell.colLabel}`, verdict: cell.verdict, stats: cell.stats,
        creatives: cell.creatives, ideas: cell.ideas, gap: cell.gap,
        create: row.persona.isPersona ? { persona: row.persona.name, stage, angle, format, hookStyle, theme, pattern, direction: cell.gap?.direction, why: cell.gap?.why } : null,
      });
    }
    return out;
  }, [map, grid, axis, rowBy]);

  // Nothing is open until something is picked, and a pick that a filter removed closes.
  const activeId = selectedId && details.has(selectedId) ? selectedId : null;
  const detail = activeId ? details.get(activeId) : chartDetail;
  const detailKey = activeId || chartDetail?.key;
  const select = (id) => { setChartDetail(null); setSelectedId((current) => (current === id ? null : id)); };
  const closeDetail = () => { setSelectedId(null); setChartDetail(null); };
  const openChartGroup = (group, dim) => {
    setSelectedId(null);
    setChartDetail({
      key: `chart|${dim.key}|${group.key}`, eyebrow: `By ${dim.label.toLowerCase()} · ${plural(group.count, "creative")}`, title: group.label,
      verdict: group.verdict, stats: group.stats, creatives: group.creatives, ideas: [], rates: true,
      note: group.folded.length ? `Together here: ${group.folded.join(", ")}.` : null,
    });
  };

  const openAd = async (adId) => {
    if (!selectedProductId || !adId || openingAd) return;
    setOpeningAd(adId);
    try {
      const { ad } = await creativeApi.getInsightAd(selectedProductId, adId);
      setDrawerAd(ad);
    } catch (error) {
      toast.error(error.message || "Couldn't load that ad");
    } finally {
      setOpeningAd(null);
    }
  };

  const run = async (key, work) => {
    if (busy) return;
    setBusy(key);
    try { await work(); } catch (error) { toast.error(error.message || "That didn't start"); } finally { setBusy(null); }
  };
  const newBrief = (create, format, key) => run(key, async () => {
    const { jobId } = await creativeApi.generateConceptBrief({ productId: selectedProductId, format, count: 1, persona: create.persona, notes: briefNotes(create) || undefined });
    track(jobId, { kind: "generate_brief", brandId: selectedBrandId, productId: selectedProductId, label: `${format === "video" ? "Video" : "Static"} brief · ${create.persona}` });
  });
  const ideaBrief = (idea) => run(`brief|${idea.id}`, async () => {
    const { jobId } = await creativeApi.generateBrief(idea.id, selectedProductId);
    track(jobId, { kind: "weekly_brief", brandId: selectedBrandId, ideaId: idea.id });
    toast.success("Brief started", { description: "It will be on this concept in Weekly Ideas when it finishes.", action: { label: "Open Weekly", onClick: () => goTo("weekly") } });
  });
  const ideaStatic = (idea) => run(`static|${idea.id}`, async () => {
    const { jobId, productId } = await creativeApi.generateIdeaStatic(idea.id, selectedProductId);
    track(jobId, { kind: "generate_ad", brandId: selectedBrandId, productId, ideaId: idea.id });
    toast.success("Static started", { description: "It will be on this concept in Weekly Ideas when it finishes.", action: { label: "Open Weekly", onClick: () => goTo("weekly") } });
  });
  const actions = { busy, newBrief, ideaBrief, ideaStatic };

  // The cell's detail opens over the page, like the ad drawer, instead of squeezing the grid.
  const detailDialog = (
        <DialogPrimitive.Root open={Boolean(detail)} onOpenChange={(open) => { if (!open) closeDetail(); }}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className={paper ? "csp-adp-overlay" : "cs-ad-drawer-overlay"} />
            <DialogPrimitive.Content className={paper ? "csp-scope csp-adp csp-ov-panel" : "cs-ad-drawer is-narrow"} aria-describedby={undefined}>
              <DialogPrimitive.Title className="sr-only">{detail?.title || "Details"}</DialogPrimitive.Title>
              {/* cs-sm scopes the verdict colours; the media provider serves the thumbnails. */}
              {detail && (
                <AdMediaProvider productId={selectedProductId}>
                  <div className={paper ? "csp-ov-detail" : "cs-sm min-h-0 flex-1 overflow-hidden"}>
                    <DetailPanel detail={detail} baseline={baseline} media={media} actions={actions} onOpenAd={openAd} openingAd={openingAd} onClose={closeDetail} key={detailKey} />
                  </div>
                </AdMediaProvider>
              )}
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
  );
  const adDrawer = <AdDetailDrawer ad={drawerAd} onClose={() => setDrawerAd(null)} productId={selectedProductId} adAccountId={selectedBrand?.metaAdAccountId || null} sourceAd={drawerAd} />;

  const value = {
    ctx, data, map, media, loading, err, kpi, grid, baseline, axis, rowBy, month, months, activeId, scope, showNotes, onOpenMonth,
    setAxis, setRowBy, setMonth, setSelectedId, setScope, setShowNotes, select, openChartGroup,
  };
  const body = <>{children}{detailDialog}{adDrawer}</>;
  return (
    <StrategyMapContext.Provider value={value}>
      <CurrencyContext.Provider value={currency}>
        {withMedia ? <AdMediaProvider productId={selectedProductId} key={selectedProductId}>{body}</AdMediaProvider> : body}
      </CurrencyContext.Provider>
    </StrategyMapContext.Provider>
  );
}
StrategyMapProvider.propTypes = { ctx: PropTypes.object.isRequired, refreshKey: PropTypes.string, onOpenMonth: PropTypes.func, withMedia: PropTypes.bool, children: PropTypes.node };

/**
 * The grid and its toolbar (whose ads, layout, launch month, notes), plus the
 * picked month's facts. `after` goes under the grid, inside the same column.
 * `embedded` (Insights): the toolbar doesn't stick, and with nothing to map
 * the board shows nothing instead of its own empty state.
 */
export function StrategyMapBoard({ embedded = false, id, after = null }) {
  const {
    ctx, data, map, media, loading, err, kpi, grid, axis, rowBy, month, months, activeId, scope, onOpenMonth,
    setAxis, setRowBy, setMonth, setSelectedId, setScope, select,
  } = useStrategyMap();
  const { selectedProductId, goTo } = ctx;
  const paper = usePaperLook();
  const currency = useCurrency();
  const baseline = grid?.rules.baseline ?? null;
  const wrapClass = paper ? `csp-ov-map${embedded ? " is-embedded" : ""}` : `cs-sm${embedded ? " is-embedded" : ""}`;

  const scopeSwitch = paper ? (
    <div className="csp-pills" role="tablist" aria-label="Whose ads">
      {[["own", "Your ads"], ["competitors", "Competitors"]].map(([key, label]) => (
        <button key={key} type="button" role="tab" aria-selected={scope === key} onClick={() => { setScope(key); setSelectedId(null); }} className={`csp-pill ${scope === key ? "is-active" : ""}`}>{label}</button>
      ))}
    </div>
  ) : (
    <div className="cs-weekly-switcher" role="tablist" aria-label="Whose ads">
      {[["own", "Your ads"], ["competitors", "Competitors"]].map(([key, label]) => (
        <button key={key} type="button" role="tab" aria-selected={scope === key} onClick={() => { setScope(key); setSelectedId(null); }} className={`cs-weekly-switcher__item ${scope === key ? "is-active" : ""}`}>{label}</button>
      ))}
    </div>
  );
  // The competitor matrix has brands for rows and no spend, so none of the map's own controls apply.
  if (scope === "competitors") {
    if (paper) {
      // The switch sits in the matrix's own header, beside its picker.
      return (
        <div id={id} className={wrapClass}>
          <CompetitorMatrix ctx={ctx} title="Strategy map" scopeSwitch={scopeSwitch} />
        </div>
      );
    }
    return (
      <div id={id} className={wrapClass}>
        <div className="cs-sm-toolbar">{scopeSwitch}</div>
        <CompetitorMatrix ctx={ctx} />
      </div>
    );
  }

  if (!selectedProductId) return embedded ? null : <EmptyState icon={Zap} title="No product selected" hint="Select a product above to see its strategy map." className="min-h-[420px]" />;
  if (loading && !data) return <ProgressiveSection title="Strategy map" description="Reading saved analysis, research and concepts…" active cards={4} />;
  if (err && !map) return <ErrorBanner message={err} />;
  if (!map) return null;
  if (map.creatives.length === 0) {
    if (embedded) return null;
    return (
      <div className={wrapClass}>
      <div className={paper ? "csp-toolbar" : "cs-sm-toolbar"}>{scopeSwitch}</div>
      <EmptyState
        icon={Zap}
        title="No analyzed ads to map yet"
        hint={data.adNameFilter ? `No analyzed ad matches this product's ad filter (${data.adNameFilter}). Run Insights for this product, or change the filter.` : "The map is built from ads Insights has analyzed. Run Insights for this product first."}
        action={<button type="button" className="cs-primary-button mt-2" onClick={() => goTo("intelligence")}>Go to Insights</button>}
        className="min-h-[420px]"
      />
      </div>
    );
  }

  const topColumn = grid.kpis.topColumn;
  const activeMonth = month ? map.months.find((m) => m.month === month) : null;
  const recentOnly = map.creatives.filter((c) => c.window !== "6mo").length;
  // What the map covers and leaves out: behind the alert icon, not on the page.
  const notes = [
    `${plural(map.totals.creatives, "creative")} from ${plural(map.totals.ads, "analyzed ad")}${data.adNameFilter ? ` matching this product's ad filter (${data.adNameFilter})` : ""}. Spend and ${KPI_LABEL[kpi]} are for the last six months${recentOnly > 0 ? `; ${plural(recentOnly, "ad")} the review doesn't hold ${recentOnly === 1 ? "uses its" : "use their"} last 30 days instead` : ""}.`,
    `Verdicts come from how many ads were tested and how much spend they drew: a group needs ${money(grid.rules.floor, currency)} of spend to be read${grid.rules.spendPerAd ? `, and its ads are measured against the map's ${money(grid.rules.spendPerAd, currency)} of spend per ad` : ""}.${baseline ? ` ${KPI_LABEL[kpi]} changes a verdict only when it is far from the map's ${formatKpi(kpi, baseline, currency)} average.` : ""}`,
    grid.kpis.sleepers > 0 && map.sleepers?.rules && `"Sleeper" marks a column that takes ${Math.round(map.sleepers.rules.maxSpendShare * 100)}% or less of the last 30 days' spend while its ads bring in at least ${map.sleepers.rules.minIndex}× what that spend earns on average at their own funnel stage. Weekly Ideas writes scale tests from the same list.`,
    map.untaggedWinners > 0 && `${plural(map.untaggedWinners, "winning variant")} from the last six months ${map.untaggedWinners === 1 ? "hasn't" : "haven't"} been analyzed, so ${map.untaggedWinners === 1 ? "it isn't" : "they aren't"} on the map. Refresh Review analyzes them.`,
    map.stalePersonas.length > 0 && `Left out: ${map.stalePersonas.join(", ")}. ${map.stalePersonas.length === 1 ? "This persona was" : "These personas were"} found in ads that are no longer in this product's scope${map.ideasOutsideProduct > 0 ? `, and ${plural(map.ideasOutsideProduct, "queued idea")} written for them ${map.ideasOutsideProduct === 1 ? "is" : "are"} hidden too` : ""}.`,
  ].filter(Boolean);

  // The layout and launch-month pickers, shared by both looks.
  // Paper: the trigger names only the columns ("Hook style") and the month; the full "Persona × hook style" heads the grid.
  const triggerClass = paper ? "csp-pick" : "cs-weekly-filter-select cs-panel-select";
  const pickers = (
    <>
          {/* One dropdown for the layout: personas against any tag, or angles against formats. */}
          <Select value={rowBy === "angle" ? ANGLE_VIEW : axis} onValueChange={(value) => {
            setSelectedId(null);
            if (value === ANGLE_VIEW) setRowBy("angle"); else { setAxis(value); setRowBy("persona"); }
          }}>
            <SelectTrigger className={triggerClass} aria-label="Compare by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="cs-select-content bg-white">
              {COLUMN_AXES.map((a) => <SelectItem key={a.key} value={a.key}>{paper ? a.label : `Persona × ${a.label.toLowerCase()}`}</SelectItem>)}
              <SelectItem value={ANGLE_VIEW}>{paper ? "Angle × Format" : "Angle × format"}</SelectItem>
            </SelectContent>
          </Select>
          {months.length > 0 && (
            <Select value={month || "all"} onValueChange={(value) => setMonth(value === "all" ? null : value)}>
              <SelectTrigger className={triggerClass} aria-label="Launch month">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="cs-select-content bg-white">
                <SelectItem value="all">{paper ? "All months" : `Launched: all months (${map.creatives.length})`}</SelectItem>
                {months.map((m) => <SelectItem key={m.month} value={m.month}>{paper ? m.label : `Launched: ${m.label} (${m.mapped})`}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
    </>
  );

  const rowLabel = rowBy === "angle" ? "Angle" : "Persona";

  if (paper) {
    const axisLabel = COLUMN_AXES.find((a) => a.key === axis)?.label.toLowerCase() || "tag";
    return (
        <div id={id} className={wrapClass}>
          <ErrorBanner message={err} />
          <div className="csp-sections">
            {/* Everything about the map sits under one heading: whose ads, the layout and month pickers, and the guide. */}
            <PaperSection
              id="cs-ov-grid" title="Strategy map"
              description="An overview of the angles, hooks and formats your top ads cover, and where the empty gaps are. Open a card to see its ads."
              actions={(
                <div className="csp-ov-controls">
                  {scopeSwitch}
                  {pickers}
                  {/* What the colours mean and what the map covers: a small popup in place. */}
                  <Popover>
                    <PopoverTrigger asChild>
                      <button type="button" className="csp-icon-btn csp-ov-about__trigger" aria-label="About this map" title="About this map"><Info /></button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="csp-scope csp-ov-pop csp-ov-about w-[440px]">
                      <div>
                        <p className="csp-label">What the colours mean</p>
                        <ul className="csp-ov-about__legend">
                          {LEGEND.map((v) => (
                            <li key={v}><span className={`csp-tag ${VERDICT_TONE[v]}`}>{VERDICTS[v].label}</span><span>{verdictHint(v, kpi)}</span></li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="csp-label">What this map covers</p>
                        {notes.map((note) => <p key={note} className="csp-muted">{note}</p>)}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              )}
            >
              <div className="csp-card csp-ov-board">
                <h3 className="csp-subhead csp-ov-board__title">{rowLabel} × {axisLabel}</h3>
                <Grid key={`${rowBy}|${axis}`} grid={grid} axis={axis} rowLabel={rowLabel} media={media} activeId={activeId} onSelect={select} />
              </div>
            </PaperSection>

            {activeMonth && (
              <PaperSection
                id="cs-ov-month" title={`Launched in ${activeMonth.label}`} description={activeMonth.headline || undefined}
                actions={onOpenMonth ? <button type="button" className="csp-btn is-outline" onClick={() => onOpenMonth(activeMonth.month)}>See every concept from {activeMonth.label.split(" ")[0]}</button> : undefined}
              >
                <div className="csp-card csp-ov-month">
                  <dl className="csp-ov-facts">
                    <div><dt>Concepts launched</dt><dd>{activeMonth.concepts}</dd></div>
                    <div><dt>Variants tested</dt><dd>{activeMonth.variants}</dd></div>
                    <div><dt>Spend</dt><dd>{money(activeMonth.spend, currency)}</dd></div>
                    <div><dt>{KPI_LABEL[kpi]}</dt><dd>{kpiOfItem(kpi, activeMonth) != null ? formatKpi(kpi, kpiOfItem(kpi, activeMonth), currency) : "—"}</dd></div>
                    <div><dt>Winners on the map</dt><dd>{activeMonth.mapped} of {activeMonth.winners}</dd></div>
                  </dl>
                </div>
              </PaperSection>
            )}

            {after}

          </div>
        </div>
    );
  }

  return (
      <div id={id} className={wrapClass}>
        <ErrorBanner message={err} />

        <div className="cs-sm-toolbar">
          {scopeSwitch}
          {pickers}
          <div className="cs-sm-summary">
            <TooltipProvider delayDuration={100}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" className="cs-sm-alert" aria-label="What this map covers and leaves out"><AlertCircle className="h-4 w-4" /></button>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="end" className="cs-sm-alert__content">
                  {notes.map((note) => <p key={note}>{note}</p>)}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </div>

        {topColumn && <p className="cs-sm-topspend">Most spend: <strong>{Math.round(topColumn.share * 100)}% {topColumn.label}</strong></p>}

        {activeMonth && (
          <div className="cs-sm-month">
            <div className="min-w-0 flex-1">
              <h3>Launched in {activeMonth.label}</h3>
              {activeMonth.headline && <p>{activeMonth.headline}</p>}
              <dl>
                <div><dt>Concepts launched</dt><dd>{activeMonth.concepts}</dd></div>
                <div><dt>Variants tested</dt><dd>{activeMonth.variants}</dd></div>
                <div><dt>Spend</dt><dd>{money(activeMonth.spend, currency)}</dd></div>
                <div><dt>{KPI_LABEL[kpi]}</dt><dd>{kpiOfItem(kpi, activeMonth) != null ? formatKpi(kpi, kpiOfItem(kpi, activeMonth), currency) : "—"}</dd></div>
                <div><dt>Winners on the map</dt><dd>{activeMonth.mapped} of {activeMonth.winners}</dd></div>
              </dl>
            </div>
            {onOpenMonth && <button type="button" className="cs-weekly-static-button" onClick={() => onOpenMonth(activeMonth.month)}>See every concept from {activeMonth.label.split(" ")[0]}</button>}
          </div>
        )}

        <div className="cs-sm-legend" aria-label="Legend">
          {LEGEND.map((v) => <span key={v} data-verdict={v} title={verdictHint(v, kpi)}><i />{VERDICTS[v].label}</span>)}
        </div>

        <div className="cs-sm-layout">
          <div className="min-w-0">
            <Grid key={`${rowBy}|${axis}`} grid={grid} axis={axis} rowLabel={rowLabel} media={media} activeId={activeId} onSelect={select} />
          </div>
        </div>

        {after}

      </div>
  );
}
StrategyMapBoard.propTypes = { embedded: PropTypes.bool, id: PropTypes.string, after: PropTypes.node };

/** The metric charts (performance by angle, hook, …), filtered to the board's launch month; a column opens its ads in the board's panel. */
export function StrategyMapCharts() {
  const { map, month, openChartGroup } = useStrategyMap();
  if (!map || map.creatives.length === 0) return null;
  return <CreativeMetricCharts map={map} month={month} onSelectGroup={openChartGroup} />;
}

/** The whole map on one page: the board with its charts under the grid. */
export default function StrategyMapView({ ctx, refreshKey = null, onOpenMonth = null }) {
  return (
    <StrategyMapProvider ctx={ctx} refreshKey={refreshKey} onOpenMonth={onOpenMonth}>
      <StrategyMapBoard after={<StrategyMapCharts />} />
    </StrategyMapProvider>
  );
}
StrategyMapView.propTypes = { ctx: PropTypes.object.isRequired, refreshKey: PropTypes.string, onOpenMonth: PropTypes.func };

const actionsShape = PropTypes.shape({ busy: PropTypes.string, newBrief: PropTypes.func, ideaBrief: PropTypes.func, ideaStatic: PropTypes.func });

function Thumb({ creative, media, className }) {
  return (
    <AdThumbImg
      ad={{ adId: creative.adId, imageUrl: (creative.storagePath && media[creative.storagePath]) || creative.thumbnailUrl || null }}
      className={className} loading="lazy" fallback={<Zap className="h-3 w-3" />}
    />
  );
}
Thumb.propTypes = { creative: PropTypes.object.isRequired, media: PropTypes.object.isRequired, className: PropTypes.string };

function Thumbs({ creatives, media, max = 3 }) {
  const paper = usePaperLook();
  if (!creatives.length) return null;
  return (
    <span className={paper ? "csp-ov-thumbs" : "cs-sm-thumbs"}>
      {creatives.slice(0, max).map((c) => <span key={c.id}><Thumb creative={c} media={media} /></span>)}
      {creatives.length > max && <small>+{creatives.length - max}</small>}
    </span>
  );
}
Thumbs.propTypes = { creatives: PropTypes.array.isRequired, media: PropTypes.object.isRequired, max: PropTypes.number };

function IdeaChip({ count }) {
  const paper = usePaperLook();
  return count > 0 ? <span className={paper ? "csp-tag is-accent" : "cs-sm-chip"}>{plural(count, "idea")} queued</span> : null;
}
IdeaChip.propTypes = { count: PropTypes.number.isRequired };

function Grid({ grid, axis, rowLabel = "Persona", media, activeId, onSelect }) {
  const kpi = useKpi();
  const currency = useCurrency();
  // Scrolled sideways: the pinned persona column casts a shadow on what passes under it.
  const [scrolled, setScrolled] = useState(false);
  const split = grid.columns.findIndex((col) => col.startsUnused);
  const style = { "--sm-cols": grid.columns.length, "--sm-split": split };
  const paper = usePaperLook();
  // Paper: rows on one white card with hairlines between them; each tile leads with its verdict tag.
  if (paper) {
    return (
      <TooltipProvider delayDuration={100}>
        <CsScrollArea axis="x" type="always" className="csp-ov-scroll" viewportProps={{ onScroll: (event) => setScrolled(event.currentTarget.scrollLeft > 0) }}>
          <div className={`csp-ov-grid ${scrolled ? "is-scrolled" : ""}`} style={style}>
            {split > 0 && <i className="csp-ov-split" aria-hidden="true" />}
            <div className="csp-ov-row is-head" aria-hidden="true">
              <div className="csp-ov-colhead csp-ov-pin"><span>{rowLabel}</span></div>
              {grid.columns.map((col) => (
                <div key={col.key} className="csp-ov-colhead">
                  {/* Efficient for its funnel stage on a small share of spend: worth more budget. */}
                  {col.sleeper && (
                    <Tooltip>
                      <TooltipTrigger asChild><span className="csp-tag is-good csp-ov-sleeper">Sleeper</span></TooltipTrigger>
                      <TooltipContent side="top" className="csp-scope csp-ov-tip">{sleeperHint(col.sleeper, kpi, currency)}</TooltipContent>
                    </Tooltip>
                  )}
                  <Tooltip>
                    <TooltipTrigger asChild><strong>{col.label}</strong></TooltipTrigger>
                    <TooltipContent side="top" className="csp-scope csp-ov-tip">{col.label}</TooltipContent>
                  </Tooltip>
                  {col.isSuggested ? <span>Not matched to the ad angles</span> : col.isUnused ? <span>Not used yet</span> : (
                    <>
                      <span className="csp-meter"><i style={{ width: `${Math.round(col.share * 100)}%` }} /></span>
                      <span className="csp-ov-colhead__stat">{money(col.spend, currency)} · {Math.round(col.share * 100)}%{col.shift && <ShiftTag shift={col.shift} />}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
            {grid.rows.map((row) => {
              return (
                <div key={row.persona.key} className="csp-ov-row">
                  <PersonaTip persona={row.persona} className="csp-scope csp-ov-tip">
                  <div className="csp-ov-rowhead csp-ov-pin">
                    <h3>{row.persona.name}</h3>
                    {row.persona.source !== "angle" && <span className={`csp-tag ${SOURCE_TONE[row.persona.source] || "is-video"}`}>{SOURCE_LABEL[row.persona.source] || "Research"}</span>}
                    <p>
                      {row.stats.count ? <>{money(row.stats.spend, currency)} · {statLine(row.stats, null, currency)}</> : "No ads yet"}
                    </p>
                  </div>
                  </PersonaTip>
                  {row.cells.map((cell) => (
                    <button
                      key={cell.id} type="button" data-verdict={cell.verdict} onClick={() => onSelect(cell.id)}
                      className={`csp-ov-cell ${activeId === cell.id ? "is-selected" : ""}`}
                      aria-label={`${row.persona.name}, ${cell.colLabel}: ${VERDICTS[cell.verdict].label}`} aria-pressed={activeId === cell.id}
                    >
                      {cell.isSuggested ? (
                        <>
                          <span className="csp-ov-cell__top"><span className="csp-tag is-accent">{plural(cell.suggested.length, "angle")}</span></span>
                          <span className="csp-ov-cell__hint">{cell.suggested.slice(0, 3).map((s) => s.angle).join(", ")}{cell.suggested.length > 3 ? ` +${cell.suggested.length - 3}` : ""}</span>
                        </>
                      ) : (
                        <>
                          <span className="csp-ov-cell__top">
                            <span className={`csp-tag ${VERDICT_TONE[cell.verdict] || ""}`}>{VERDICTS[cell.verdict].label}</span>
                            {cell.gap && <span className="csp-tag is-hot">Suggested</span>}
                            {cell.sleeper && <span className="csp-tag is-good" title={sleeperHint(cell.sleeper, kpi, currency)}>Sleeper</span>}
                          </span>
                          {cell.stats.count > 0 ? (
                            <>
                              <span className="csp-ov-cell__num">{money(cell.stats.spend, currency)}</span>
                              <span className="csp-ov-cell__stat">{plural(cell.stats.count, "ad")}{cell.stats.metric != null ? ` · ${KPI_LABEL[kpi]} ${formatKpi(kpi, cell.stats.metric, currency)}` : ""}</span>
                            </>
                          ) : (
                            <span className="csp-ov-cell__hint">{cell.gap ? "The audit flags this as a priority gap" : cell.ideas.length ? "No ads yet" : ""}</span>
                          )}
                        </>
                      )}
                      <span className="csp-ov-cell__foot">
                        {cell.stats.count > 0 ? <Thumbs creatives={cell.creatives} media={media} /> : row.persona.isPersona && <span className="csp-ov-cell__add"><Plus />{cell.isSuggested ? "Build on one" : "Add here"}</span>}
                        <IdeaChip count={cell.ideas.length} />
                      </span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </CsScrollArea>
      </TooltipProvider>
    );
  }
  return (
    <TooltipProvider delayDuration={100}>
    <CsScrollArea axis="x" className="cs-sm-scroll" viewportProps={{ onScroll: (event) => setScrolled(event.currentTarget.scrollLeft > 0) }}>
      <div className={`cs-sm-grid ${scrolled ? "is-scrolled" : ""}`} style={style}>
        {split > 0 && <i className="cs-sm-divider" aria-hidden="true" />}
        <div className="cs-sm-row" aria-hidden="true">
          <div className="cs-sm-colhead">{rowLabel === "Angle" ? <strong>{rowLabel}</strong> : <span>{rowLabel}</span>}</div>
          {grid.columns.map((col) => (
            <div key={col.key} className="cs-sm-colhead">
              {/* Long names are cut short in the column: the full one shows on hover. */}
              <Tooltip>
                <TooltipTrigger asChild><strong>{col.label}</strong></TooltipTrigger>
                <TooltipContent side="top" className="cs-sm-colhead__tip">{col.label}</TooltipContent>
              </Tooltip>
              {col.isSuggested ? <span>Not matched to the ad angles</span> : col.isUnused ? <span>Not used yet</span> : (
                <>
                  <div className="cs-sm-bar"><i style={{ width: `${Math.round(col.share * 100)}%` }} /></div>
                  <span>{money(col.spend, currency)} · {Math.round(col.share * 100)}%</span>
                </>
              )}
            </div>
          ))}
        </div>
        {grid.rows.map((row) => {
          return (
            <div key={row.persona.key} className="cs-sm-row">
              {/* The pinned column: a plain white backing, so nothing shows around the card's corners. */}
              <div className="cs-sm-pin">
              <PersonaTip persona={row.persona} className="cs-sm-colhead__tip">
              <div className="cs-sm-rowhead">
                {row.persona.source !== "angle" && <span className={`cs-sm-source is-${row.persona.source}`}>{SOURCE_LABEL[row.persona.source] || "Research"}</span>}
                <h3>{row.persona.name}</h3>
                <div className="cs-sm-rowhead__stats">
                  {row.stats.count ? <>{money(row.stats.spend, currency)} · {statLine(row.stats, null, currency)}</> : "No ads yet"}
                </div>
              </div>
              </PersonaTip>
              </div>
              {row.cells.map((cell) => (
                <button
                  key={cell.id} type="button" data-verdict={cell.verdict} onClick={() => onSelect(cell.id)}
                  className={`cs-sm-cell ${activeId === cell.id ? "is-selected" : ""}`}
                  aria-label={`${row.persona.name}, ${cell.colLabel}: ${VERDICTS[cell.verdict].label}`} aria-pressed={activeId === cell.id}
                >
                  {cell.isSuggested ? (
                    <>
                      <span className="cs-sm-cell__label">{plural(cell.suggested.length, "angle")}</span>
                      <span className="cs-sm-cell__hint">{cell.suggested.slice(0, 3).map((s) => s.angle).join(", ")}{cell.suggested.length > 3 ? ` +${cell.suggested.length - 3}` : ""}</span>
                    </>
                  ) : (
                    <>
                      <span className="cs-sm-cell__label">
                        {VERDICTS[cell.verdict].label}
                        {cell.gap && <span className="cs-sm-suggested">Suggested</span>}
                      </span>
                      {cell.stats.count > 0 ? (
                        <>
                          <span className="cs-sm-cell__spend">{money(cell.stats.spend, currency)}</span>
                          <span className="cs-sm-cell__stat">{plural(cell.stats.count, "ad")}{cell.stats.metric != null ? ` · ${KPI_LABEL[kpi]} ${formatKpi(kpi, cell.stats.metric, currency)}` : ""}</span>
                        </>
                      ) : (
                        <span className="cs-sm-cell__hint">{cell.gap ? "The audit flags this as a priority gap" : cell.ideas.length ? "No ads yet" : ""}</span>
                      )}
                    </>
                  )}
                  <span className="cs-sm-cell__foot">
                    {cell.stats.count > 0 ? <Thumbs creatives={cell.creatives} media={media} /> : row.persona.isPersona && <span className="cs-sm-cell__add"><Plus className="h-3 w-3" />{cell.isSuggested ? "Build on one" : "Add here"}</span>}
                    <IdeaChip count={cell.ideas.length} />
                  </span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </CsScrollArea>
    </TooltipProvider>
  );
}
Grid.propTypes = { grid: PropTypes.object.isRequired, axis: PropTypes.string.isRequired, rowLabel: PropTypes.string, media: PropTypes.object.isRequired, activeId: PropTypes.string, onSelect: PropTypes.func.isRequired };

function BusyButton({ busy, children, ...props }) {
  return <button type="button" {...props}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{children}</button>;
}
BusyButton.propTypes = { busy: PropTypes.bool, children: PropTypes.node };

function CreateButtons({ create, actions, idPrefix, compact = false }) {
  const paper = usePaperLook();
  return (
    <div className={paper ? "csp-ov-actions" : "cs-sm-actions"}>
      {["video", "static"].map((format) => {
        const key = `new|${idPrefix}|${format}`;
        return (
          <BusyButton key={format} className={paper ? "csp-btn is-outline is-small" : format === "video" ? "cs-weekly-brief-button" : "cs-weekly-static-button"} busy={actions.busy === key} disabled={Boolean(actions.busy)} onClick={() => actions.newBrief(create, format, key)}>
            {compact ? (format === "video" ? "Video brief" : "Static brief") : format === "video" ? "New video brief" : "New static brief"}
          </BusyButton>
        );
      })}
    </div>
  );
}
CreateButtons.propTypes = { create: PropTypes.object.isRequired, actions: actionsShape.isRequired, idPrefix: PropTypes.string.isRequired, compact: PropTypes.bool };

function IdeaCard({ idea, actions }) {
  const paper = usePaperLook();
  if (paper) {
    return (
      <div className="csp-ov-idea">
        <h4>{idea.title}</h4>
        <p>{[tierLabel(idea), idea.angle].filter(Boolean).join(" · ")}</p>
        <div className="csp-ov-actions">
          <BusyButton className="csp-btn is-outline is-small" busy={actions.busy === `brief|${idea.id}`} disabled={Boolean(actions.busy)} onClick={() => actions.ideaBrief(idea)}>Write brief</BusyButton>
          {idea.format === "static" && <BusyButton className="csp-btn is-outline is-small" busy={actions.busy === `static|${idea.id}`} disabled={Boolean(actions.busy)} onClick={() => actions.ideaStatic(idea)}>Make static</BusyButton>}
        </div>
      </div>
    );
  }
  return (
    <div className="cs-sm-idea">
      <h4>{idea.title}</h4>
      <p>{[tierLabel(idea), idea.angle].filter(Boolean).join(" · ")}</p>
      <div className="cs-sm-actions">
        <BusyButton className="cs-weekly-brief-button" busy={actions.busy === `brief|${idea.id}`} disabled={Boolean(actions.busy)} onClick={() => actions.ideaBrief(idea)}>Write brief</BusyButton>
        {idea.format === "static" && <BusyButton className="cs-weekly-static-button" busy={actions.busy === `static|${idea.id}`} disabled={Boolean(actions.busy)} onClick={() => actions.ideaStatic(idea)}>Make static</BusyButton>}
      </div>
    </div>
  );
}
IdeaCard.propTypes = { idea: PropTypes.object.isRequired, actions: actionsShape.isRequired };

function DetailPanel({ detail, baseline, media, actions, onOpenAd, openingAd, onClose }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const creatives = detail.creatives;
  const filled = [detail.create?.persona && "persona", detail.create?.stage && "awareness stage", detail.create?.angle && "angle", detail.create?.format && "format", detail.create?.hookStyle && "hook style", detail.create?.theme && "messaging theme", detail.create?.pattern && "pattern", detail.create?.direction && "the audit's direction"].filter(Boolean);
  // On the Research column the ideas are listed under their angle; the rest follow below.
  const listed = new Set((detail.suggested || []).flatMap((s) => s.ideas.map((i) => i.id)));
  const ideas = detail.ideas.filter((i) => !listed.has(i.id));
  const paper = usePaperLook();
  // Paper: the ad panel's layout (tags and title up top, then titled sections).
  if (paper) {
    return (
      <aside className="csp-ov-detail" aria-live="polite">
        <header className="csp-adp__header">
          <div className="csp-adp__bar">
            <div className="csp-tagrow">
              <span className={`csp-tag ${VERDICT_TONE[detail.verdict] || ""}`} title={verdictHint(detail.verdict, kpi)}>{VERDICTS[detail.verdict].label}</span>
              <span className="csp-muted">{detail.eyebrow}</span>
            </div>
            <button type="button" className="csp-icon-btn" onClick={onClose} aria-label="Close"><X /></button>
          </div>
          <h2 className="csp-adp__title">{detail.title}</h2>
          {detail.stats?.count > 0 && <PaperFacts items={[money(detail.stats.spend, currency), ...statLine(detail.stats, baseline, currency).split(" · ")]} />}
        </header>
        <CsScrollArea className="min-h-0 flex-1" viewportClassName="h-full">
          <div className="csp-adp__body">
            {detail.gap?.direction && (
              <div className="csp-ov-suggest">
                <strong>Suggested by the audit</strong>
                <p>{detail.gap.direction}</p>
                {detail.gap.why && <p className="csp-muted">{detail.gap.why}</p>}
              </div>
            )}
            {detail.note && <p className="csp-adp__note">{detail.note}</p>}

            {detail.suggested?.length > 0 && (
              <section className="csp-adp__section">
                <h3>Angles to build on</h3>
                {detail.suggested.map((s) => (
                  <div key={s.angle} className="csp-ov-angle">
                    <h4>{s.angle}</h4>
                    {s.ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} actions={actions} />)}
                    <CreateButtons create={{ persona: detail.persona, angle: s.angle }} actions={actions} idPrefix={`angle|${s.angle}`} compact />
                  </div>
                ))}
              </section>
            )}

            {detail.creatives.length > 0 && (
              <section className="csp-adp__section">
                <h3>Ads here</h3>
                {creatives.map((c) => <CreativeCard key={c.id} creative={c} baseline={baseline} media={media} onOpenAd={onOpenAd} opening={openingAd === c.adId} rates={Boolean(detail.rates)} />)}
              </section>
            )}

            {ideas.length > 0 && (
              <section className="csp-adp__section">
                <h3>{detail.suggested ? "Queued on other angles" : "Queued from Weekly Ideas"}</h3>
                {ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} actions={actions} />)}
              </section>
            )}

            {detail.create && (
              <section className="csp-adp__section">
                <h3>Add something new here</h3>
                <CreateButtons create={detail.create} actions={actions} idPrefix="detail" />
                <p className="csp-hint">One click starts a brief with the {filled.join(", ")} filled in. It lands in Generate, under Briefs.</p>
              </section>
            )}
          </div>
        </CsScrollArea>
      </aside>
    );
  }
  return (
    <aside className="cs-sm-detail h-full" aria-live="polite">
      <CsScrollArea className="h-full" viewportClassName="cs-sm-detail__viewport h-full">
        <div className="cs-sm-detail__body">
          <header className="cs-sm-detail__head">
            <div className="min-w-0">
              <p className="cs-sm-detail__eyebrow">{detail.eyebrow}</p>
              <h2 className="cs-sm-detail__title">{detail.title}</h2>
              <div className="cs-sm-detail__meta">
                <span className="cs-sm-pill" data-verdict={detail.verdict} title={verdictHint(detail.verdict, kpi)}>{VERDICTS[detail.verdict].label}</span>
                {detail.stats?.count > 0 && <span>{money(detail.stats.spend, currency)} · {statLine(detail.stats, baseline, currency)}</span>}
              </div>
            </div>
            <button type="button" className="cs-sm-detail__close" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
          </header>

          {detail.gap?.direction && (
            <div className="cs-sm-suggestion">
              <strong>Suggested by the audit</strong>
              <span>{detail.gap.direction}</span>
              {detail.gap.why && <span className="text-[11.5px] text-neutral-500">{detail.gap.why}</span>}
            </div>
          )}
          {detail.note && <p className="cs-sm-note"><Info className="h-3.5 w-3.5" /><span>{detail.note}</span></p>}

          {detail.suggested?.length > 0 && (
            <section className="cs-sm-section">
              <h3 className="cs-intel-subsection-title">Angles to build on</h3>
              {detail.suggested.map((s) => (
                <div key={s.angle} className="cs-sm-angle">
                  <h4>{s.angle}</h4>
                  {s.ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} actions={actions} />)}
                  <CreateButtons create={{ persona: detail.persona, angle: s.angle }} actions={actions} idPrefix={`angle|${s.angle}`} compact />
                </div>
              ))}
            </section>
          )}

          {detail.creatives.length > 0 && (
            <section className="cs-sm-section">
              <h3 className="cs-intel-subsection-title">Ads here</h3>
              {creatives.map((c) => <CreativeCard key={c.id} creative={c} baseline={baseline} media={media} onOpenAd={onOpenAd} opening={openingAd === c.adId} rates={Boolean(detail.rates)} />)}
            </section>
          )}

          {ideas.length > 0 && (
            <section className="cs-sm-section">
              <h3 className="cs-intel-subsection-title">{detail.suggested ? "Queued on other angles" : "Queued from Weekly Ideas"}</h3>
              {ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} actions={actions} />)}
            </section>
          )}

          {detail.create && (
            <section className="cs-sm-section">
              <h3 className="cs-intel-subsection-title">Add something new here</h3>
              <CreateButtons create={detail.create} actions={actions} idPrefix="detail" />
              <p className="!text-[10.5px] !text-neutral-500">One click starts a brief with the {filled.join(", ")} filled in. It lands in Generate, under Briefs.</p>
            </section>
          )}
        </div>
      </CsScrollArea>
    </aside>
  );
}
DetailPanel.propTypes = { detail: PropTypes.object.isRequired, baseline: PropTypes.number, media: PropTypes.object.isRequired, actions: actionsShape.isRequired, onOpenAd: PropTypes.func.isRequired, openingAd: PropTypes.string, onClose: PropTypes.func.isRequired };

/** One creative: thumbnail and name open the Insights drawer; a winner opens into the batch it beat. */
function CreativeCard({ creative, baseline, media, onOpenAd, opening, rates = false }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const [open, setOpen] = useState(false);
  const batch = creative.batch;
  const own = batch?.variants.find((v) => v.isSelf);
  const name = batch ? [batch.concept, own?.label].filter(Boolean).join(" · ") : creative.adName;
  const others = batch ? batch.variantCount - 1 : 0;
  const metric = kpiOfItem(kpi, creative);
  const tone = kpiTone(kpi, metric, baseline);
  const paper = usePaperLook();
  const rateLine = rates ? <RateLine creative={creative} className={paper ? "csp-ov-ad__rates" : "cs-sm-ad__rates"} /> : null;
  if (paper) {
    return (
      <article className="csp-ov-ad">
        <div className="csp-ov-ad__main">
          <button type="button" className={`csp-ov-ad__thumb ${batch?.isWinner && others > 0 ? "is-winner" : ""}`} onClick={() => onOpenAd(creative.adId)} title="Open this ad's full analysis" aria-label={`Open the analysis of ${name}`}>
            {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <Thumb creative={creative} media={media} />}
            {!opening && isVideo(creative.mediaType) && <span className="csp-ov-play"><Play /></span>}
          </button>
          <div className="csp-ov-ad__body">
            <button type="button" className="csp-ov-ad__name" title={creative.adName} onClick={() => onOpenAd(creative.adId)}>{name}</button>
            {creative.opener && <p className="csp-ov-ad__opener">“{creative.opener}”</p>}
            <span className="csp-factline">
              <span>{money(creative.spend, currency)}</span>
              <span>{creative.conversions || "No"} conv.</span>
              <span className={`csp-ov-tone ${tone}`}>{metric != null ? `${KPI_LABEL[kpi]} ${formatKpi(kpi, metric, currency)}` : `${KPI_LABEL[kpi]} —`}</span>
              {creative.window === "30d" && <span title="This ad isn't in the six-month review, so these are its last 30 days">last 30 days</span>}
            </span>
            {rateLine}
            <div className="csp-tagrow">
              {creative.isPromo && <PromoPill offer={creative.offer} />}
              {batch && <span className="csp-tag">Launched {batch.monthLabel}</span>}
              {creative.angle && <span className="csp-tag" title="Angle, as Insights tagged this ad">{creative.angle}</span>}
              {creative.hookStyle && <span className="csp-tag" title="Hook style">{creative.hookStyle}</span>}
              {creative.adIds.length > 1 && <span className="csp-tag is-outline" title="The same creative relaunched under other ad names, counted once">{creative.adIds.length} ads merged</span>}
            </div>
          </div>
        </div>
        {batch && others > 0 && (
          <button type="button" className="csp-ov-ad__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <span>
              {batch.isWinner ? <Trophy /> : null}
              {batch.isWinner ? `Winner · beat ${plural(others, "other variant")}` : `1 of ${batch.variantCount} variants · not the winner`}
            </span>
            <ChevronDown />
          </button>
        )}
        {open && batch && (
          <ol className="csp-ov-variants">
            {batch.variants.map((v, i) => {
              const url = v.storagePath ? media[v.storagePath] : null;
              return (
                <li key={v.key} className={v.isSelf ? "is-self" : ""}>
                  <span className="csp-ov-variants__thumb">{url ? <img src={url} alt="" loading="lazy" /> : v.isWinner ? <Trophy /> : i + 1}</span>
                  <div className="csp-ov-variants__name">
                    <p title={v.adName}>{v.label || v.adName}</p>
                    <small>{v.isWinner ? "Winner · " : ""}{Math.round((v.spendShare || 0) * 100)}% of the batch&apos;s spend{v.adIds.length > 1 ? ` · ${v.adIds.length} ads merged` : ""}</small>
                  </div>
                  <span className="csp-ov-variants__num">{money(v.spend, currency)}<small>{kpiOfItem(kpi, v) != null ? `${KPI_LABEL[kpi]} ${formatKpi(kpi, kpiOfItem(kpi, v), currency)}` : `${v.conversions || 0} conv.`}</small></span>
                </li>
              );
            })}
            {batch.variantCount > batch.variants.length && <li><span /><div className="csp-ov-variants__name"><small>and {batch.variantCount - batch.variants.length} smaller variants</small></div><span /></li>}
          </ol>
        )}
      </article>
    );
  }
  return (
    <article className="cs-sm-ad">
      <div className="cs-sm-ad__main">
        <button type="button" className={`cs-sm-ad__thumb ${batch?.isWinner && others > 0 ? "is-winner" : ""}`} onClick={() => onOpenAd(creative.adId)} title="Open this ad's full analysis" aria-label={`Open the analysis of ${name}`}>
          {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <Thumb creative={creative} media={media} />}
          {!opening && isVideo(creative.mediaType) && <span className="cs-mc__play"><Play className="h-2.5 w-2.5 fill-white" /></span>}
        </button>
        <div className="cs-sm-ad__body">
          <button type="button" className="cs-sm-ad__name" title={creative.adName} onClick={() => onOpenAd(creative.adId)}>{name}</button>
          {creative.opener && <p className="cs-sm-ad__opener">“{creative.opener}”</p>}
          <div className="cs-sm-ad__stats">
            <span>{money(creative.spend, currency)}</span>
            <span>{creative.conversions || "No"} conv.</span>
            <span className={tone}>{metric != null ? `${KPI_LABEL[kpi]} ${formatKpi(kpi, metric, currency)}` : `${KPI_LABEL[kpi]} —`}</span>
            {creative.window === "30d" && <span title="This ad isn't in the six-month review, so these are its last 30 days">last 30 days</span>}
          </div>
          {rateLine}
          <div className="cs-sm-ad__tags">
            {creative.isPromo && <PromoPill offer={creative.offer} />}
            {batch && <span>Launched {batch.monthLabel}</span>}
            {creative.angle && <span title="Angle, as Insights tagged this ad">{creative.angle}</span>}
            {creative.hookStyle && <span title="Hook style">{creative.hookStyle}</span>}
            {creative.adIds.length > 1 && <span title="The same creative relaunched under other ad names, counted once">{creative.adIds.length} ads merged</span>}
          </div>
        </div>
      </div>
      {batch && others > 0 && (
        <button type="button" className="cs-mc__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span>
            {batch.isWinner ? <Trophy className="h-3.5 w-3.5" /> : null}
            {batch.isWinner ? `Winner · beat ${plural(others, "other variant")}` : `1 of ${batch.variantCount} variants · not the winner`}
          </span>
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}
      {open && batch && (
        <ol className="cs-sm-variants">
          {batch.variants.map((v, i) => {
            const url = v.storagePath ? media[v.storagePath] : null;
            return (
              <li key={v.key} className={v.isSelf ? "is-self" : ""}>
                <span className="cs-sm-variants__thumb">{url ? <img src={url} alt="" loading="lazy" /> : v.isWinner ? <Trophy className="h-3 w-3" /> : i + 1}</span>
                <div className="cs-sm-variants__name">
                  <p title={v.adName}>{v.label || v.adName}</p>
                  <small>{v.isWinner ? "Winner · " : ""}{Math.round((v.spendShare || 0) * 100)}% of the batch&apos;s spend{v.adIds.length > 1 ? ` · ${v.adIds.length} ads merged` : ""}</small>
                </div>
                <span className="cs-sm-variants__num">{money(v.spend, currency)}<small>{kpiOfItem(kpi, v) != null ? `${KPI_LABEL[kpi]} ${formatKpi(kpi, kpiOfItem(kpi, v), currency)}` : `${v.conversions || 0} conv.`}</small></span>
              </li>
            );
          })}
          {batch.variantCount > batch.variants.length && <li><span /><div className="cs-sm-variants__name"><small>and {batch.variantCount - batch.variants.length} smaller variants</small></div><span /></li>}
        </ol>
      )}
    </article>
  );
}
CreativeCard.propTypes = { rates: PropTypes.bool, creative: PropTypes.object.isRequired, baseline: PropTypes.number, media: PropTypes.object.isRequired, onOpenAd: PropTypes.func.isRequired, opening: PropTypes.bool };

/** The rates the Overview charts plot, for one creative's last 30 days; only those with enough delivery to read. */
function RateLine({ creative, className }) {
  const r = recentRates([creative]);
  const pct = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`;
  const parts = [
    r.hookRate != null && ["Hook", pct(r.hookRate)],
    r.holdRate != null && ["Hold", pct(r.holdRate)],
    r.ctr != null && ["CTR", pct(r.ctr, 2)],
    r.cvr != null && ["Conv. rate", pct(r.cvr)],
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <span className={className} title="Last 30 days">
      {parts.map(([label, value]) => <span key={label}>{label} <b>{value}</b></span>)}
    </span>
  );
}
RateLine.propTypes = { creative: PropTypes.object.isRequired, className: PropTypes.string };

