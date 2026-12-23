// Intelligence (= the source app's "Insights" tab). The detailed sections use
// creative_strategy_audit aggregates plus per-ad ad_creative_insights evidence.
import { plainTranscript } from "./TimedTranscript";
import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { AlertTriangle, ChevronDown, ChevronRight, Info, Loader2, Settings2, Zap } from "../icons";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { matchInsightAds, funnelBuckets, funnelStageAds, shareShift } from "../insight-metrics";
import { creativeApi, peekCached } from "@/lib/creativeApi";
import RunModelControls from "../RunModelControls";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { humanize } from "../JsonView";
import { CsScrollArea } from "../ui";
import { useJobRunner, useJobs } from "../JobsContext";
import { toast } from "@/components/ui/toast";
import { PerformerCard, SpendCpaChart, TopPerformers } from "./InsightsPerformance";
import { StrategyMapBoard, StrategyMapCharts, StrategyMapProvider } from "./StrategyMapView";
import { AdMediaProvider } from "../meta-media";
import RunBy from "../run-by";
import { AdScopeControl } from "../AdScopeFields";
import { KpiContext, KPI_LABEL, formatKpi, kpiFromTotals, useKpi } from "../kpi";
import AdDetailDrawer, { computeAccountAverages } from "./AdDetailDrawer";
import { useGenerateFromOwnAd } from "../useGenerateFromOwnAd";
import GenerateInputsDialog from "../GenerateInputsDialog";
import { setOnly } from "../brief-inputs";
import { cn } from "@/lib/utils";
import { formatMoney, useCurrency } from "../currency";
import { PaperEmpty, PaperSection, SectionNav, StatTiles } from "../paper/parts";
import { HOOKS_SHOWN, PaperAdTile, PaperClusters, PaperHookList, SectionSkeleton } from "../paper/insights-parts";
import "../paper/insights.css";

const money = (n, currency) => formatMoney(n, currency);
const mean = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);

// Hidden for now: the "Analysis settings" button beside Run Analysis (ads to
// analyze, AI models, coverage). Its panel and state are untouched: set this to
// true to bring it back.
const SHOW_ANALYSIS_SETTINGS = false;

export default function IntelligenceView({ ctx }) {
  const {
    selectedProductId, selectedBrand, renderHeaderActions,
  } = ctx;
  const models = useRunModels(selectedProductId);
  // The paper look lays this tab out differently (see the paper branch below); the data is the same.
  const [showSettings, setShowSettings] = useState(false);
  const [ads, setAds] = useState([]);
  const [audit, setAudit] = useState(null);
  const [err, setErr] = useState(null);
  // On from the first render when there is a product to read, so the placeholders show before the first answer and not the empty state.
  const [loading, setLoading] = useState(() => Boolean(selectedProductId));
  const [angles, setAngles] = useState([]);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [updatedBy, setUpdatedBy] = useState(null);
  const currentProduct = useRef(selectedProductId);
  currentProduct.current = selectedProductId;
  const requestId = useRef(0);
  const [trending, setTrending] = useState(null);
  // { through, hasPreviousRun }: the newest day of spend data, and whether an earlier analysis exists to compare with.
  const [weekly, setWeekly] = useState(null);
  // Which of the account's ads are this product's (name phrases, minimum spend).
  const [adScope, setAdScope] = useState(null);
  // The account's main metric (account setup): "roas" shows ROAS per ad, else CPA.
  const [goal, setGoal] = useState(null);
  // Ads Meta itself flags for creative fatigue, by ad id (the Analytics signal).
  const [fatigue, setFatigue] = useState({ available: true, byAd: new Map() });
  // Ads that are not running now and clearly beat the account while they ran (history).
  const [pausedWinners, setPausedWinners] = useState({ items: [], cpaOnly: false });
  // The ad whose full analysis is open in the right-hand drawer.
  const [drawerAd, setDrawerAd] = useState(null);
  // A script started from a Top performers card (asks first, in the Generate popup).
  const scriptFromAd = useGenerateFromOwnAd(selectedProductId);

  // The newest read whose answer is on screen, for the page and for its angles.
  // An answer is used when it is newer than that, not only when it is the very
  // latest asked for: while an analysis runs the page asks again every few
  // seconds, and a slow answer used to be thrown away each time a newer
  // question had gone out, so nothing showed until the run ended.
  const shownRequest = useRef(0);
  const shownAngles = useRef(0);
  const load = useCallback(async (pid, { silent = false } = {}) => {
    const request = ++requestId.current;
    if (!pid) return;
    const newerThan = (shown) => currentProduct.current === pid && request > shown.current;
    const apply = (r) => {
      setUpdatedAt(r.updatedAt || null);
      setUpdatedBy(r.updatedBy || null);
      setAdScope(r.adScope ?? null);
      setGoal(r.goal ?? null);
      setAds(r.ads || []); setAudit(r.audit || null); setTrending(r.trending || null); setWeekly(r.weekly || null);
    };
    if (!silent) {
      // Opened before this session: draw the last answer at once, then refresh it quietly.
      const seen = peekCached(() => creativeApi.getInsights(pid));
      if (seen) {
        apply(seen);
        setAngles(peekCached(() => creativeApi.getAngles(pid))?.angles || []);
        silent = true;
      } else { setLoading(true); setErr(null); }
    }
    // Angles only feed the Ad angles section near the foot of the page, so the page does not wait for them.
    creativeApi.getAngles(pid).then((ang) => { if (newerThan(shownAngles)) { shownAngles.current = request; setAngles(ang.angles || []); } }).catch(() => {});
    try {
      const r = await creativeApi.getInsights(pid);
      if (!newerThan(shownRequest)) return;
      shownRequest.current = request;
      apply(r);
      setLoading(false);
    } catch (e) { if (!silent && currentProduct.current === pid) setErr(e.message); } finally {
      // Loading ends when an answer is shown (above) or when the newest read
      // fails. A read that a later one overtook never ends it: that used to
      // show "No analysis yet" until the later one answered.
      if (currentProduct.current === pid && request === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setAds([]); setAudit(null); setAngles([]); setTrending(null); setWeekly(null); setUpdatedAt(null); setErr(null); setDrawerAd(null);
    if (selectedProductId) load(selectedProductId);
  }, [load, selectedProductId]);

  // Meta's fatigue flags are read live (they are not part of the saved
  // analysis). If Meta can't be reached the page simply shows none.
  useEffect(() => {
    setFatigue({ available: true, byAd: new Map() });
    if (!selectedProductId) return undefined;
    let cancelled = false;
    creativeApi.getFatigue(selectedProductId)
      .then((r) => { if (!cancelled) setFatigue({ available: r.available !== false, byAd: new Map((r.ads || []).map((ad) => [ad.adId, ad])) }); })
      .catch(() => { if (!cancelled) setFatigue({ available: false, byAd: new Map() }); });
    return () => { cancelled = true; };
  }, [selectedProductId]);

  // Paused winners are worked out when an analysis finishes, so they are read
  // again whenever the analysis on screen changes. A failed read hides the card.
  useEffect(() => {
    setPausedWinners({ items: [], cpaOnly: false });
    if (!selectedProductId) return undefined;
    let cancelled = false;
    creativeApi.getPausedWinners(selectedProductId)
      .then((r) => { if (!cancelled) setPausedWinners({ items: r.items || [], cpaOnly: Boolean(r.cpaOnly) }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [selectedProductId, updatedAt]);

  // Tracked jobs (persist across tab switches + reload on completion).
  const { job: analyzeJob, starting: analyzeStarting, launch: launchAnalyze } = useJobRunner({ kind: "analyze_ads", productId: selectedProductId, match: (j) => j.only !== "winners", skipOldResults: true, onComplete: () => load(selectedProductId) });
  const analyzeActive = isActiveJob(analyzeJob);
  // On from the click, before the server has answered with the job.
  const analyzeBusy = analyzeActive || analyzeStarting;

  useEffect(() => {
    if (!analyzeActive || !selectedProductId) return undefined;
    // One question at a time: a tick is skipped while the last answer is still on its way.
    let waiting = false;
    const poll = async () => {
      if (waiting) return;
      waiting = true;
      try { await load(selectedProductId, { silent: true }); } finally { waiting = false; }
    };
    poll();
    const interval = window.setInterval(poll, 2500);
    return () => window.clearInterval(interval);
  }, [analyzeActive, load, selectedProductId]);

  const run = async () => {
    if (!selectedProductId) return;
    setErr(null);
    try {
      const jobId = await launchAnalyze(async () => (await creativeApi.runInsights(selectedProductId, models.forRun(RUN_OPERATIONS.intelligence))).jobId);
      if (jobId) models.reset(RUN_OPERATIONS.intelligence);
    }
    catch (e) { setErr(e.message); }
  };
  const a = audit || {};
  // From the analysis itself once loaded (it carries the goal it was read
  // with); the selected account's setting until then.
  const accountKpi = useKpi();
  const currency = useCurrency();
  const kpi = goal ? (goal.mode === "roas" ? "roas" : "cpa") : accountKpi;
  // ── Executive KPIs (computed from ads) ──
  const totalSpend = ads.reduce((s, x) => s + (x.spend || 0), 0);
  const analyzedAds = ads.filter(x => x.primaryAngle && x.mediaDescription
    && (x.mediaType !== "video" || (x.transcriptStatus && x.transcriptStatus !== "none" && x.visualHookAnalysis)));
  const spendingAds = ads.filter(x => x.spend > 0);
  const analyzedSpending = analyzedAds.filter(x => x.spend > 0);
  const spendCoverage = totalSpend > 0 ? analyzedSpending.reduce((s, x) => s + x.spend, 0) / totalSpend : 0;
  const kpis = [
    ["Ads analyzed", analyzedAds.length],
    ["Total spend", money(totalSpend, currency)],
    // An account set to CPA sees its blended CPA here; everyone else sees ROAS.
    kpi === "cpa" && goal?.mode === "cpa"
      ? ["Blended CPA", (() => { const conversions = ads.reduce((s, x) => s + (x.purchases || 0), 0); return conversions > 0 ? money(totalSpend / conversions, currency) : "—"; })()]
      : ["Avg ROAS", (() => { const v = mean(ads.map((x) => x.roas).filter((x) => x > 0)); return v ? `${v.toFixed(2)}x` : "—"; })()],
    ["Avg hook rate", (() => { const v = mean(ads.map((x) => x.hookRate).filter((x) => x > 0)); return v ? `${(v * 100).toFixed(0)}%` : "—"; })()],
    ["A/B winners", ads.filter((x) => x.grade === "A" || x.grade === "B").length],
  ];

  const trendingAds = trending?.trending_ads || [];

  const topHooks = deriveHooksFromAds(ads, a.top_hooks);
  // Top hooks as they ranked a week ago (by the 30 days of spend ending then). A hook in
  // today's top list that was not in that one is new this week. The first analysis marks none.
  const savedAdIds = new Set(ads.map((ad) => ad.adId));
  const hooksBefore = weekly?.hasPreviousRun
    ? deriveHooksFromAds(ads.filter((ad) => ad.spendMonthAgo > 0).map((ad) => ({ ...ad, spend: ad.spendMonthAgo })), []).slice(0, HOOKS_SHOWN)
    : [];
  const shownHooks = hooksBefore.length
    ? topHooks.map((hook, index) => (index < HOOKS_SHOWN && savedAdIds.has(hook.adId) && !hooksBefore.some((before) => isSimilarHook(before.hookText, hook.hookText)) ? { ...hook, isNew: true } : hook))
    : topHooks;
  // A top ad opens with the same hook text Top hooks shows for it.
  const hookTextById = new Map(topHooks.map((hook) => [hook.adId, hook.hookText]));
  // openedFrom "hook" leads the drawer with the copy and why the hook works.
  const openAd = (ad, openedFrom = "ad") => setDrawerAd({ ...ad, openedFrom, hookText: ad.hookText || hookTextById.get(ad.adId) || ad.firstSpokenSentence || ad.firstOverlayHeadline || ad.headlineText || "" });
  // "Script" on a Top performers card: the same popup as the ad panel's. A trending card can be a partial copy, so the saved row is used.
  const scriptAd = (ad) => scriptFromAd.ask(ads.find((row) => row.adId === ad.adId) || ad, "script");
  // Scorecard averages for ads without a saved grade (e.g. recent launches).
  const accountAverages = computeAccountAverages(ads);
  const failedDownloads = analyzedAds.filter((x) => !x.storagePath);
  const patterns = Array.isArray(a.patterns) ? [...a.patterns].sort((x, y) =>
    ((y.spend_pct || 0) * 0.6 + (y.ad_count || 0) * 4) - ((x.spend_pct || 0) * 0.6 + (x.ad_count || 0) * 4)) : [];

  const analyzePhase = analyzeJob?.progress?.phase;
  const adWorkActive = analyzeActive && !String(analyzePhase || "").startsWith("audit");
  const auditWorkActive = analyzeActive && String(analyzePhase || "").startsWith("audit");
  const insightReadyCount = [
    ads.length > 0, patterns.length > 0, topHooks.length > 0, Array.isArray(a.messaging_themes) && a.messaging_themes.length > 0,
    Array.isArray(a.persona_ad_mapping) && a.persona_ad_mapping.length > 0, Array.isArray(a.visual_openers) && a.visual_openers.length > 0,
  ].filter(Boolean).length;
  // Angles answer sooner than the rest. Until the page's own data is in they
  // stay back, so the foot of the page does not show up alone above the placeholders.
  const showAngles = angles.length > 0 && (ads.length > 0 || !loading);
  const angleGroups = angles.reduce((groups, angle) => {
    const key = angle.status || "uncategorized";
    if (!groups[key]) groups[key] = [];
    groups[key].push(angle);
    return groups;
  }, {});

  const runButton = (
    <button type="button" onClick={run} disabled={!selectedProductId || analyzeBusy} className="cs-primary-button">
      {analyzeBusy && <Loader2 className="h-4 w-4 animate-spin" />}
      {analyzeBusy ? "Running Analysis…" : "Run Analysis"}
    </button>
  );
  const headerActions = renderHeaderActions(
    <div className="flex items-center gap-3">
    <div className="flex flex-col items-end gap-2">
    <div className="flex items-center gap-2">
      {/* Paper: the settings toggle sits beside Run Analysis; its panel still opens under the stat tiles. */}
      {SHOW_ANALYSIS_SETTINGS && selectedProductId && (
        <button type="button" className={cn("csp-btn is-quiet", showSettings && "is-on")} aria-expanded={showSettings} onClick={() => setShowSettings((value) => !value)}>
          <Settings2 />
          Analysis settings
        </button>
      )}
      {runButton}
    </div>
    <p className="text-[11px] text-neutral-500">Updated: {updatedAt ? <time dateTime={updatedAt}>{new Date(updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time> : "Not analyzed yet"}{updatedAt && updatedBy && <>{" "}<RunBy uid={updatedBy.uid} auto={updatedBy.auto} /></>}</p>
    </div>
    </div>,
  );
  const modelControls = <RunModelControls models={models} operations={RUN_OPERATIONS.intelligence} disabled={Boolean(analyzeActive)} />;
  const scopeControl = (
    <AdScopeControl scope={adScope} busy={Boolean(analyzeActive)} note={adScope ? "Run Analysis to rebuild with this scope." : undefined} onSave={async (scope) => {
      const saved = await creativeApi.saveAdScope(selectedProductId, scope);
      setAdScope(saved.adScope ?? null);
      await load(selectedProductId, { silent: true });
    }} />
  );
  const modelNote = "Model choices apply to new analyses and the next audit. Completed ad analyses are reused.";
  // How much of the account the creative analysis has read.
  const coverageLead = `Creative analysis covers ${analyzedSpending.length} of ${spendingAds.length} spending ads (${Math.round(spendCoverage * 100)}% of spend).`;
  const coverageRest = <>
    {" "}Performance metrics include all saved ads. Each refresh reuses completed analyses and processes remaining spending ads, subject to configured limits and available budget.
    {a.analysis_coverage?.sampled_ads != null && <> Strategy insights use {a.analysis_coverage.sampled_ads} analyzed ads{a.analysis_coverage.sample_method === "spend_and_evidence_diversity" ? ", selected for spend and distinct creative evidence" : ""}.</>}
    {a.analysis_coverage?.cluster_coverage?.persona_ad_mapping?.unassigned_ads > 0 && <p className="mt-1">{a.analysis_coverage.cluster_coverage.persona_ad_mapping.unassigned_ads} ads in the strategy analysis could not be assigned to a supported persona.</p>}
    {a.analysis_coverage?.stale_sections?.length > 0 && <p className="mt-1">Some insight sections are from the previous analysis while their refresh is incomplete.</p>}
  </>;
  const hasOpeners = Array.isArray(a.visual_openers) && a.visual_openers.length > 0;
  const hasThemes = Array.isArray(a.messaging_themes) && a.messaging_themes.length > 0;
  const hasPersonas = Array.isArray(a.persona_ad_mapping) && a.persona_ad_mapping.length > 0;
  // Every section, in page order. Both looks show the same list; the pieces inside adapt to the look.
  const sections = <>
    <FailedDownloadsBanner ads={failedDownloads} total={analyzedAds.length} />
    {/* The Overview's strategy map (being tried here): the grid first, its metric charts under Funnel balance. */}
    {ads.length > 0 && <StrategyMapBoard embedded id="cs-in-map" />}
    {patterns.length > 0 ? <StrategicPatterns patterns={patterns} ads={ads} onOpenAd={openAd} /> : <Pending title="Most common patterns by spend" active={auditWorkActive} />}
    {topHooks.length > 0 ? <TopHooksSection key={`hooks-${selectedProductId}`} hooks={shownHooks} onOpenAd={openAd} /> : <Pending title="Top hooks" active={adWorkActive} cards={2} />}
    {hasOpeners
      ? <VisualOpenersSection openers={a.visual_openers} ads={ads} onOpenAd={openAd} />
      : <Pending title="Visual openers" active={auditWorkActive} cards={2} />}
    {hasThemes
      ? <MessagingThemesSection themes={a.messaging_themes} ads={ads} onOpenAd={openAd} />
      : <Pending title="Messaging themes" active={auditWorkActive} cards={2} />}
    {/* Trending creatives and recent launches live in Top performers as filters, like Fatigued. */}
    {(ads.length > 0 || trendingAds.length > 0) && <TopPerformers key={`top-${selectedProductId}`} ads={ads} trending={trendingAds} trendingRefreshing={analyzeActive} onOpenAd={openAd} onScriptAd={scriptAd} kpi={kpi} fatigue={fatigue.byAd} fatigueAvailable={fatigue.available} />}
    {pausedWinners.items.length > 0 && <PausedWinnersSection winners={pausedWinners.items} cpaOnly={pausedWinners.cpaOnly} ads={ads} onOpenAd={openAd} />}
    {ads.length > 0 ? <FunnelBalanceSection ads={ads} onOpenAd={openAd} /> : <Pending title="Funnel balance" active={adWorkActive} />}
    {ads.length > 0 && <StrategyMapCharts />}
    {ads.length > 0 && <SpendCpaChart ads={ads} kpi={kpi} />}

    {/* The audit's untapped angles and gaps are listed under Ad angles → Untapped. */}

    {showAngles && <AngleSection groups={angleGroups} ads={ads} onOpenAd={openAd} productId={selectedProductId} brandId={ctx.selectedBrandId} />}
    {/* The other tags each ad's analysis carries, laid out like Ad angles. */}
    {AD_TAG_SECTIONS.map((section) => <AdTagSection key={section.id} section={section} ads={ads} onOpenAd={openAd} />)}
    {/* Personas close the page. */}
    {hasPersonas
      ? <PersonaPerformanceSection mappings={a.persona_ad_mapping} ads={ads} onOpenAd={openAd} />
      : <Pending title="Customer persona performance" active={auditWorkActive} cards={2} />}
  </>;
  const drawer = (
    <>
      <AdDetailDrawer
        ad={drawerAd}
        onClose={() => setDrawerAd(null)}
        averages={accountAverages}
        productId={selectedProductId}
        adAccountId={selectedBrand?.metaAdAccountId || null}
        // Trending and hook cards can be partial copies; actions need the saved ad row.
        sourceAd={drawerAd ? ads.find((row) => row.adId === drawerAd.adId) || drawerAd : null}
      />
      {scriptFromAd.dialog}
    </>
  );

  const navItems = [
    ads.length > 0 && { id: "cs-in-map", label: "Strategy map" },
    patterns.length > 0 && { id: "cs-in-patterns", label: "Patterns" },
    topHooks.length > 0 && { id: "cs-in-hooks", label: "Hooks" },
    hasOpeners && { id: "cs-in-openers", label: "Openers" },
    hasThemes && { id: "cs-in-themes", label: "Themes" },
    (ads.length > 0 || trendingAds.length > 0) && { id: "cs-in-top", label: "Top performers" },
    pausedWinners.items.length > 0 && { id: "cs-in-paused", label: "Paused winners" },
    totalSpend > 0 && { id: "cs-in-funnel", label: "Funnel" },
    ads.length > 0 && { id: "cs-ov-metrics", label: "Trends" },
    showAngles && { id: "cs-in-angles", label: "Angles" },
    ...AD_TAG_SECTIONS.filter((section) => ads.some((ad) => [].concat(section.valuesOf(ad) ?? []).some(Boolean))).map((section) => ({ id: section.id, label: section.nav })),
    hasPersonas && { id: "cs-in-personas", label: "Personas" },
  ].filter(Boolean);
  const nothingYet = !ads.length && !loading && !analyzeActive;
  return (
    <KpiContext.Provider value={kpi}>
    <AdMediaProvider key={selectedProductId || "none"} productId={selectedProductId}>
    <div className="csp-insights">
      {headerActions}
      {err && <div className="csp-banner is-error" role="alert">{err}</div>}
      {analyzeActive && (
        <div className="csp-banner is-info" role="status">
          <Loader2 className="animate-spin" />
          <span><strong>{insightReadyCount} of 6</strong> insight sections ready. Finished sections are live; the rest fill in as the analysis runs.</span>
        </div>
      )}

      {!selectedProductId ? (
        <PaperEmpty icon={Zap} title="No product selected" hint="Select a product above to run and view ad analysis." />
      ) : (
        <>
          {ads.length > 0 ? <StatTiles items={kpis} /> : (loading || adWorkActive) && (
            <div className="csp-stats" aria-busy="true">
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className="csp-card csp-stat">
                  <span className="csp-skel" style={{ width: "58%", height: 14 }} />
                  <span className="csp-skel" style={{ width: "44%", height: 34, marginTop: 14 }} />
                </div>
              ))}
            </div>
          )}
          {spendingAds.length > 0 && <p className="csp-caption">{coverageLead}</p>}

          {navItems.length > 0 && (
            <div className="csp-toolbar">
              <SectionNav items={navItems} label="Insight sections" />
            </div>
          )}

          {showSettings && (
            <div className="csp-card csp-settings">
              <div>
                <h3 className="csp-subhead">Ads to analyze</h3>
                {scopeControl}
              </div>
              <div>
                <h3 className="csp-subhead">AI models</h3>
                {modelControls}
                <p className="csp-muted">{modelNote}</p>
              </div>
              {spendingAds.length > 0 && (
                <div>
                  <h3 className="csp-subhead">Coverage</h3>
                  <div className="csp-muted">{coverageLead}{coverageRest}</div>
                </div>
              )}
            </div>
          )}

          {loading && !ads.length && !analyzeActive && <div className="csp-sections"><SectionSkeleton title="Loading insights…" active cards={3} /></div>}
          {nothingYet && <PaperEmpty icon={Zap} title="No analysis yet" hint="Run Analysis to break down this product's top-spending ads: hooks, angles, personas and the patterns they share." action={runButton} />}
          {/* One map load feeds the board and the charts; the page's own media provider serves their thumbnails. */}
          <StrategyMapProvider ctx={ctx} withMedia={false}>
            <div className="csp-sections">{sections}</div>
          </StrategyMapProvider>
        </>
      )}
      {drawer}
    </div>
    </AdMediaProvider>
    </KpiContext.Provider>
  );
}

const HOOK_ERROR_INDICATORS = [
  "unable to extract", "static frame", "error:", "failed to process", "no spoken dialogue",
  "analysis unavailable", "cannot extract", "not available", "could not extract", "insufficient audio", "n/a",
];

function isHookError(text) {
  const value = String(text || "").toLowerCase().trim();
  return !value || value.length < 3 || HOOK_ERROR_INDICATORS.some((indicator) => value.includes(indicator));
}

function isSocialChrome(text) {
  const value = String(text || "").toLowerCase().trim();
  return !value || /^\S{1,25}\s+\d{1,3}[wdhms]\b/.test(value) || /\bby\s+(author|creator)\b/.test(value)
    || (/^(reply|like|share|repost|comment|follow|subscribe|send|save)\b/.test(value) && value.length < 25)
    || (/^[\p{Emoji_Presentation}\p{Emoji}\s]+\s*\d*$/u.test(value))
    || (/^@?\w{1,20}$/.test(value) && !/\s/.test(value) && value.length < 15);
}

function extractHookFromFormula(formula) {
  const pattern = String(formula?.pattern_interrupt || "");
  if (!pattern) return "";
  const quoted = pattern.match(/["“”']([^"“”']{10,})["“”']/);
  if (quoted) return quoted[1].trim();
  return pattern.length < 100 && !/\bover\s+(a|an|the)\b/i.test(pattern) ? pattern.trim() : "";
}

function normalizeHook(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isSimilarHook(first, second) {
  const a = normalizeHook(first);
  const b = normalizeHook(second);
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length / longer.length <= 0.7) return false;
  let differences = 0;
  for (let index = 0; index < longer.length; index += 1) if (shorter[index] !== longer[index]) differences += 1;
  return differences / longer.length < 0.2;
}

export function deriveHooksFromAds(ads, auditHooks) {
  const hooks = [];
  for (const ad of [...ads].sort((x, y) => (y.spend || 0) - (x.spend || 0))) {
    const isVideo = String(ad.mediaType || "").toLowerCase() === "video";
    const throwaway = (text) => {
      const value = String(text || "").toLowerCase().trim();
      return /^(thank you|thanks|hi|hey|hello|okay|ok|so|um|uh|well|right|alright|oh)[.!,\s]?$/i.test(value)
        || value.length < 8 || (/^(hi |hey |hello |thanks |thank you)/i.test(value) && value.length < 20);
    };
    let hookText = "";
    let hookSource = "headline";
    const audioHook = isVideo ? ad.firstSpokenSentence || "" : "";
    const overlayHook = ad.firstOverlayHeadline || "";
    if (audioHook && !isHookError(audioHook) && !throwaway(audioHook)) {
      hookText = audioHook;
      hookSource = "audio";
    } else if (overlayHook && !isHookError(overlayHook) && !isSocialChrome(overlayHook)) {
      hookText = overlayHook;
      hookSource = "overlay";
    } else if (overlayHook && isSocialChrome(overlayHook)) {
      hookText = extractHookFromFormula(ad.hookFormula);
      if (!hookText && isVideo) {
        const overlays = ad.visualHookAnalysis?.opening_text_overlays || [];
        hookText = overlays.slice(1).map((item) => String(item?.text || "").trim())
          .find((text) => text && !isHookError(text) && !isSocialChrome(text)) || "";
      }
      if (hookText) hookSource = "overlay";
    }
    if (!hookText && isVideo && audioHook && throwaway(audioHook) && ad.transcript) {
      const sentences = plainTranscript(ad.transcript).split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 10);
      const fallback = sentences[1] || sentences[0] || "";
      if (fallback && !isHookError(fallback) && !throwaway(fallback)) { hookText = fallback; hookSource = "audio"; }
    }
    if (!hookText && !isVideo && ad.headlineText && !isHookError(ad.headlineText)) hookText = ad.headlineText;
    if (!hookText || isHookError(hookText)) continue;
    if (!hooks.some((prior) => isSimilarHook(prior.hookText, hookText))) hooks.push({ ...ad, hookText, hookSource });
  }

  for (const auditHook of Array.isArray(auditHooks) ? auditHooks : []) {
    const hookText = auditHook?.hook || auditHook?.text || "";
    if (!hookText || isHookError(hookText) || hooks.some((prior) => isSimilarHook(prior.hookText, hookText))) continue;
    hooks.push({
      ...auditHook,
      hookText,
      adName: auditHook.ad_name,
      adId: auditHook.ad_id || `audit-hook-${hooks.length}`,
      mediaType: auditHook.media_type,
      hookSource: auditHook.hook_source,
      costPerPurchase: auditHook.cpa,
      hookRate: auditHook.hook_rate,
      avgWatchTime: auditHook.avg_watch_time,
      primaryAngle: auditHook.primary_angle,
      hookStyle: auditHook.hook_style,
      emotionalTrigger: auditHook.emotional_trigger,
      awarenessStage: auditHook.awareness_stage,
      benefitType: auditHook.benefit_type,
      buildingBlocks: auditHook.building_blocks,
      lifeForce8: auditHook.life_force_8,
      funnelPosition: auditHook.funnel_position,
      frequency: auditHook.avg_frequency,
      whyItWorks: auditHook.why_it_works,
      hookFormula: auditHook.hook_formula,
      adsManagerCopy: { primary_text: auditHook.primary_text, headline: auditHook.headline, cta: auditHook.cta },
    });
  }
  return hooks;
}

/** A section that has no data yet: a skeleton, and only while it is being worked on. */
function Pending(props) {
  return <SectionSkeleton {...props} />;
}

function FailedDownloadsBanner({ ads, total }) {
  const currency = useCurrency();
  const [open, setOpen] = useState(false);
  if (!ads.length) return null;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
      <button type="button" onClick={() => setOpen((value) => !value)} className="flex w-full items-center gap-2 text-left">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
        <span className="flex-1 text-sm font-medium text-amber-900">{ads.length} of {total} ads are missing a saved preview</span>
        {open ? <ChevronDown className="h-4 w-4 text-amber-700" /> : <ChevronRight className="h-4 w-4 text-amber-700" />}
      </button>
      {open && <div className="mt-3 space-y-2 border-t border-amber-200 pt-3">
        {ads.map((ad) => <div key={ad.adId} className="rounded-lg bg-white/70 p-2 text-xs text-amber-900">
          <strong>{ad.adName || "Unnamed ad"}</strong><span className="text-amber-700"> · {money(ad.spend, currency)}</span>
          {Array.isArray(ad.analysisWarnings) && ad.analysisWarnings.length > 0
            ? <ul className="mt-1 list-disc pl-4">{ad.analysisWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
            : <p className="mt-1 text-amber-700">No specific warning was recorded.</p>}
        </div>)}
      </div>}
    </div>
  );
}
FailedDownloadsBanner.propTypes = { ads: PropTypes.array.isRequired, total: PropTypes.number.isRequired };

/**
 * Ads behind an audit cluster: ad_ids when the audit saved them, else the
 * example names (which may carry an "[ad_id=…]" reference from the prompt).
 */
function resolveClusterAds(cluster, ads, nameKeys = ["example_ad_names", "ad_names", "examples"]) {
  const byId = new Map(ads.map((ad) => [ad.adId, ad]));
  const byName = new Map(ads.map((ad) => [ad.adName, ad]));
  const found = new Map();
  const add = (ad) => { if (ad && !found.has(ad.adId)) found.set(ad.adId, ad); };
  for (const id of [...(Array.isArray(cluster?.ad_ids) ? cluster.ad_ids : []), ...(Array.isArray(cluster?.example_ad_ids) ? cluster.example_ad_ids : [])]) add(byId.get(id));
  for (const key of nameKeys) {
    for (const name of Array.isArray(cluster?.[key]) ? cluster[key] : []) {
      const ref = /\[ad_id=([^\]]+)\]/.exec(String(name));
      add(ref ? byId.get(ref[1]) : byName.get(name));
      if (!ref) add(byName.get(String(name).trim()));
    }
  }
  return [...found.values()].sort((x, y) => (y.spend || 0) - (x.spend || 0));
}

/**
 * The "N ads" count. Newer audits list every ad in a pattern / opener
 * (ad_ids), so the count is the ads we can show. Older audits only saved 2-4
 * examples next to the model's own count, so that count is kept for them.
 */
function clusterAdCount(cluster, matched) {
  return Array.isArray(cluster?.ad_ids) && cluster.ad_ids.length ? matched.length : (cluster?.ad_count || matched.length);
}

/**
 * Persona-style expandable rows: a header with title, description, metrics
 * and spend bar; opening it shows extra detail and every ad, each of which
 * opens the ad drawer.
 */
// Patterns, visual openers and messaging themes show their top rows until "Show all" (Top hooks keeps its own count).
const INSIGHT_ROWS_SHOWN = 3;

/** Rows that open to their ads. Only the top `limit` show until "Show all" (0: every row). */
function ExpandableClusters({ items, onOpenAd, limit = 0, noun = "rows", grid = false }) {
  return <PaperClusters items={items} onOpenAd={onOpenAd} limit={limit} noun={noun} grid={grid} />;
}
ExpandableClusters.propTypes = { items: PropTypes.array.isRequired, onOpenAd: PropTypes.func, limit: PropTypes.number, noun: PropTypes.string, grid: PropTypes.bool };


/** learning_sheet_level: the audit's confidence in a pattern (its own call, not the brand's Learnings list). */
const CONFIDENCE_HINT = {
  gospel: "Consistently behind most spend and results; treat as a rule for this account.",
  tested: "Has worked across several ads with real spend.",
  suspected: "Early signal from a few ads or little spend; worth testing, not proven.",
  discredited: "Ads using it are underperforming.",
};

const CONFIDENCE_TONE = { gospel: "good", tested: "accent", suspected: "warn", discredited: "hot" };

const SATURATION_HINT = {
  low: "Little used so far. There is room to make more ads this way.",
  medium: "Used a fair amount. Keep it, but change the execution.",
  high: "Used heavily. More of the same is likely to return less, so pair it with a new angle or format.",
};

/** The "i" beside the patterns heading: what the two labels on each pattern mean. Opens on hover or focus. */
function PatternGuide() {
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" className="csp-icon-btn" aria-label="What confidence and saturation risk mean"><Info /></button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end" className="cs-pattern-guide csp-scope csp-ov-tip">
          <div>
            <strong>Confidence</strong>
            <p>How sure the audit is that the pattern works for this account.</p>
            <dl>
              {["gospel", "tested", "suspected", "discredited"].map((level) => <div key={level}><dt>{humanize(level)}</dt><dd>{CONFIDENCE_HINT[level]}</dd></div>)}
            </dl>
          </div>
          <div>
            <strong>Saturation risk</strong>
            <p>How worn the pattern is: how much your ads already lean on it.</p>
            <dl>
              {["low", "medium", "high"].map((level) => <div key={level}><dt>{humanize(level)}</dt><dd>{SATURATION_HINT[level]}</dd></div>)}
            </dl>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function StrategicPatterns({ patterns, ads, onOpenAd }) {
  if (!patterns.length) return null;
  const shiftOf = shareShift(ads);
  const items = patterns.map((pattern) => {
    const pct = Number(pattern.spend_pct || 0);
    const level = String(pattern.learning_sheet_level || "").toLowerCase();
    const matched = resolveClusterAds(pattern, ads);
    return {
      title: pattern.pattern_name || "Pattern",
      description: pattern.pattern || pattern.insight || "",
      badge: level && <span className="cs-intel-attribute-pill is-tone-1" title={CONFIDENCE_HINT[level] || undefined}>Confidence: {humanize(pattern.learning_sheet_level)}</span>,
      // The same label for the paper look, which draws its own tags.
      tag: level ? { label: `Confidence: ${humanize(pattern.learning_sheet_level)}`, tone: CONFIDENCE_TONE[level] || "accent", title: CONFIDENCE_HINT[level] || undefined } : null,
      pills: [`${pct.toFixed(0)}% of spend`, pattern.emotional_driver && `Driver: ${pattern.emotional_driver}`, `${clusterAdCount(pattern, matched)} ads`, pattern.saturation_risk && `Saturation risk: ${humanize(pattern.saturation_risk)}`],
      sharePct: pct,
      shift: shiftOf(matched),
      ads: matched,
    };
  });
  return <InsightSection id="cs-in-patterns" title="Most common patterns by spend" description="The storytelling moves your ads use most, ranked by how much spend sits behind them. A pattern is how an ad makes its point, not just its topic." actions={<PatternGuide />}>
    <ExpandableClusters items={items} onOpenAd={onOpenAd} limit={INSIGHT_ROWS_SHOWN} noun="patterns" />
  </InsightSection>;
}
StrategicPatterns.propTypes = { patterns: PropTypes.array.isRequired, ads: PropTypes.array.isRequired, onOpenAd: PropTypes.func };


export function TopHooksSection({ hooks, onOpenAd }) {
  if (!hooks.length) return null;
  // Paper: a plain numbered list; every hook opens in the ad panel.
  return <PaperSection id="cs-in-hooks" title="Top hooks" description="The opening lines behind your spend. Similar hooks are combined; ads without usable hook text are left out."
    actions={<span className="csp-muted">{hooks.length} distinct hook{hooks.length === 1 ? "" : "s"}</span>}>
    <PaperHookList hooks={hooks} onOpenAd={onOpenAd} />
  </PaperSection>;
}
TopHooksSection.propTypes = { hooks: PropTypes.array.isRequired, onOpenAd: PropTypes.func.isRequired };

function MessagingThemesSection({ themes, ads, onOpenAd }) {
  const kpi = useKpi();
  const currency = useCurrency();
  if (!Array.isArray(themes) || !themes.length) return null;
  const enriched = themes.map((theme) => {
    const matchedAds = matchInsightAds(theme, ads);
    const spend = matchedAds.reduce((sum, ad) => sum + (ad.spend || 0), 0);
    const purchases = matchedAds.reduce((sum, ad) => sum + (ad.purchases || 0), 0);
    const repAd = matchedAds.find(ad => ad.adId === theme.representative_ad_id) || matchedAds.find(ad => ad.adName === theme.representative_ad_name) || [...matchedAds].sort((x, y) => (y.spend || 0) - (x.spend || 0))[0];
    const value = matchedAds.reduce((sum, ad) => sum + (ad.purchaseValue || 0), 0);
    // `cpa` holds the account's main metric for the theme: blended CPA, or blended ROAS.
    return { ...theme, matchedAds, spend, purchases, cpa: kpiFromTotals(kpi, { spend, conversions: purchases, value }), repAd };
  }).sort((x, y) => y.spend - x.spend);
  const totalSpend = enriched.reduce((sum, theme) => sum + theme.spend, 0);
  const shiftOf = shareShift(ads);
  const items = enriched.map((theme) => ({
    title: theme.theme,
    description: theme.description,
    thumbAd: theme.repAd ?? null,
    badge: theme.proven && <Badge variant="secondary" className="text-[9px] text-emerald-700">Proven</Badge>,
    tag: theme.proven ? { label: "Proven", tone: "good" } : null,
    pills: [`${money(theme.spend, currency)} spend`, `${theme.matchedAds.length} ads`, theme.cpa ? `${formatKpi(kpi, theme.cpa, currency)} ${KPI_LABEL[kpi]}` : null, theme.awareness_level && humanize(theme.awareness_level)],
    sharePct: totalSpend > 0 ? (theme.spend / totalSpend) * 100 : null,
    shift: shiftOf(theme.matchedAds),
    ads: [...theme.matchedAds].sort((x, y) => (y.spend || 0) - (x.spend || 0)),
  }));
  return <InsightSection
    id="cs-in-themes"
    title="Messaging themes"
    description={`The core desire or problem each ad leads with. Each ad sits in one theme; proven themes have 3+ ads, real spend and ${kpi === "roas" ? "ROAS at or above" : "CPA at or below"} your average.`}
  >
    <ExpandableClusters items={items} onOpenAd={onOpenAd} limit={INSIGHT_ROWS_SHOWN} noun="themes" />
  </InsightSection>;
}
MessagingThemesSection.propTypes = { themes: PropTypes.any, ads: PropTypes.array.isRequired, onOpenAd: PropTypes.func };

const FUNNEL_STAGE_NAME = { TOF: "Top of funnel", MOF: "Middle of funnel", BOF: "Bottom of funnel" };

function FunnelBalanceSection({ ads, onOpenAd }) {
  const kpi = useKpi();
  const currency = useCurrency();
  // Paper: the stage whose ads are listed under the bar.
  const [openStage, setOpenStage] = useState(null);
  const buckets = funnelBuckets(ads);
  const stages = Object.keys(buckets);
  const total = stages.reduce((sum, stage) => sum + buckets[stage].spend, 0);
  if (!total) return null;
  const activeStages = stages.filter((stage) => buckets[stage].spend > 0);
  const colors = { TOF: "is-tof", MOF: "is-mof", BOF: "is-bof", Unclassified: "is-unclassified" };
  const shortNote = "Stages are estimated from each ad's CPM and frequency, not from Meta targeting. Ads with unclear signals stay unclassified.";
  const stage = openStage && buckets[openStage]?.spend > 0 ? openStage : null;
  const stageAds = stage ? funnelStageAds(ads, stage) : [];
  return <InsightSection id="cs-in-funnel" title="Funnel balance" card description={`${shortNote} Select a stage to see its ads.`}>
    <div className="cs-intel-funnel-bar">{activeStages.map((name) => <div key={name} className={colors[name]} style={{ width: `${(buckets[name].spend / total) * 100}%` }} />)}</div>
    <div className="cs-intel-funnel-breakdown">{activeStages.map((name) => {
      const bucket = buckets[name]; const cpa = kpiFromTotals(kpi, { spend: bucket.spend, conversions: bucket.purchases, value: bucket.value });
      const open = stage === name;
      return <button key={name} type="button" className={cn("cs-intel-funnel-segment csp-in-funnel-seg", colors[name], open && "is-open")} style={{ width: `${(bucket.spend / total) * 100}%` }}
        aria-expanded={open} title={`${open ? "Hide" : "Show"} ${FUNNEL_STAGE_NAME[name] || name} ads`} onClick={() => setOpenStage(open ? null : name)}>
        <div><strong>{Math.round((bucket.spend / total) * 100)}%</strong><p>{name}</p><small>{bucket.count} ads{cpa ? ` / ${formatKpi(kpi, cpa, currency)} ${KPI_LABEL[kpi]}` : ""}</small></div>
      </button>;
    })}</div>
    {stage && <div className="csp-in-funnel-ads">
      <h3 className="csp-subhead">{FUNNEL_STAGE_NAME[stage] || stage} ads</h3>
      {stageAds.length
        ? <div className="csp-adtiles is-two">{stageAds.map((ad) => <PaperAdTile key={ad.adId} ad={ad} onOpen={onOpenAd} />)}</div>
        : <p className="csp-muted">No saved ads in this stage.</p>}
    </div>}
  </InsightSection>;
}
FunnelBalanceSection.propTypes = { ads: PropTypes.array.isRequired, onOpenAd: PropTypes.func };

/**
 * One card per persona. A cohort the audit matched to a Research persona uses
 * that persona's name (matched_persona_name), and cohorts matched to the same
 * Research persona are merged, so Insights and Research name people the same way.
 */
function mergePersonaCohorts(mappings) {
  const byName = new Map();
  mappings.forEach((mapping, index) => {
    const researchName = mapping.matched_persona_name || null;
    const title = researchName || mapping.persona_short_title || mapping.matched_research_persona || mapping.persona || `Persona ${index + 1}`;
    const key = researchName ? `research:${researchName.toLowerCase()}` : `cohort:${title.toLowerCase()}:${index}`;
    const current = byName.get(key);
    if (!current) { byName.set(key, { ...mapping, title, fromResearch: Boolean(researchName), cohorts: [mapping] }); return; }
    current.cohorts.push(mapping);
    // ad_ids stays unset for name-only (pre-ID) audits, so name matching still applies.
    if (current.ad_ids || mapping.ad_ids) current.ad_ids = [...new Set([...(current.ad_ids || []), ...(mapping.ad_ids || [])])];
    current.ad_names = [...new Set([...(current.ad_names || []), ...(mapping.ad_names || [])])];
    current.top_angles_used = [...new Set([...(current.top_angles_used || []), ...(mapping.top_angles_used || [])])];
    current.angles_not_yet_tested = [...new Set([...(current.angles_not_yet_tested || []), ...(mapping.angles_not_yet_tested || []), ...(mapping.top_unmet_angle ? [mapping.top_unmet_angle] : [])])];
  });
  return [...byName.values()];
}

function PersonaPerformanceSection({ mappings, ads, onOpenAd }) {
  const kpi = useKpi();
  const currency = useCurrency();
  if (!Array.isArray(mappings) || !mappings.length) return null;
  const enriched = mergePersonaCohorts(mappings).map((mapping) => {
    const matchedAds = matchInsightAds(mapping, ads);
    const spend = matchedAds.reduce((sum, ad) => sum + (ad.spend || 0), 0);
    const purchases = matchedAds.reduce((sum, ad) => sum + (ad.purchases || 0), 0);
    const value = matchedAds.reduce((sum, ad) => sum + (ad.purchaseValue || 0), 0);
    return { ...mapping, matchedAds, spend, cpa: kpiFromTotals(kpi, { spend, conversions: purchases, value }) };
  }).sort((x, y) => y.spend - x.spend);
  const coveredAds = new Map(enriched.flatMap(item => item.matchedAds.map(ad => [ad.adId, ad])));
  const total = [...coveredAds.values()].reduce((sum, ad) => sum + (ad.spend || 0), 0);
  const personaShift = shareShift([...coveredAds.values()]);
  // Angles a persona's ads use, and ones the analysis thinks they would respond to that none of their ads use yet.
  const personaAngles = (persona) => {
    const inUse = persona.top_angles_used || [];
    const inUseKeys = new Set(inUse.map((angle) => String(angle).trim().toLowerCase()));
    const untested = (persona.angles_not_yet_tested?.length ? persona.angles_not_yet_tested : persona.top_unmet_angle ? [persona.top_unmet_angle] : [])
      .filter((angle) => !inUseKeys.has(String(angle).trim().toLowerCase()));
    return { inUse, untested };
  };
  const items = enriched.map((persona) => {
    const { inUse, untested } = personaAngles(persona);
    return {
      title: persona.title,
      tag: persona.fromResearch ? { label: "Research persona", tone: "good" } : null,
      description: persona.cohorts.map((cohort) => cohort.persona).filter((text) => text && text !== persona.title)[0],
      pills: [`${persona.matchedAds.length} ads`, `${money(persona.spend, currency)} spend`, persona.cpa ? `${formatKpi(kpi, persona.cpa, currency)} ${KPI_LABEL[kpi]}` : null],
      sharePct: total > 0 ? (persona.spend / total) * 100 : 0,
      shareLabel: "of mapped spend",
      shift: personaShift(persona.matchedAds),
      ads: persona.matchedAds,
      adsTitle: "Supporting ads",
      details: (inUse.length > 0 || untested.length > 0) && <>
        {inUse.length > 0 && <div>
          <h3 className="csp-subhead">Angles in use</h3>
          <div className="csp-tagrow">{inUse.map((angle) => <span key={angle} className="csp-tag">{angle}</span>)}</div>
        </div>}
        {untested.length > 0 && <div>
          <h3 className="csp-subhead">Not tested yet</h3>
          <div className="csp-tagrow">{untested.map((angle) => <span key={angle} className="csp-tag is-outline">{angle}</span>)}</div>
        </div>}
      </>,
    };
  });
  return <PaperSection id="cs-in-personas" title="Customer personas" description="Inferred from ad content and named after the matching Research persona when there is one. An ad can support more than one persona, so shares can add up to more than 100%.">
    <PaperClusters items={items} onOpenAd={onOpenAd} />
  </PaperSection>;
}
PersonaPerformanceSection.propTypes = { mappings: PropTypes.any, ads: PropTypes.array.isRequired, onOpenAd: PropTypes.func };

function VisualOpenersSection({ openers, ads, onOpenAd }) {
  if (!Array.isArray(openers) || !openers.length) return null;
  const shiftOf = shareShift(ads);
  const items = openers.map((opener) => {
    const matched = resolveClusterAds(opener, ads);
    const pct = Number(opener.spend_pct || 0);
    return {
      title: opener.pattern_name || opener.trend_name || "Opener",
      description: opener.visual_description || opener.opening_description,
      thumbAd: matched[0] ?? null,
      pills: [`${clusterAdCount(opener, matched)} ads`, `${Math.round(pct)}% spend`, opener.avg_hook_rate > 0 ? `${(opener.avg_hook_rate * 100).toFixed(1)}% avg hook rate` : null],
      sharePct: pct,
      shift: shiftOf(matched),
      ads: matched,
    };
  });
  return <InsightSection id="cs-in-openers" title="Visual openers" description="Video ads — what appears in the first 2–5 seconds.">
    <ExpandableClusters items={items} onOpenAd={onOpenAd} limit={INSIGHT_ROWS_SHOWN} noun="openers" />
  </InsightSection>;
}
VisualOpenersSection.propTypes = { openers: PropTypes.any, ads: PropTypes.array.isRequired, onOpenAd: PropTypes.func };

/**
 * Paused winners: ads that are not running now and clearly beat the account
 * while they ran, with nothing live using the same angle and hook style. The
 * server decides which ads qualify; this only lays them out. A row opens the
 * ad's saved analysis.
 */
function PausedWinnersSection({ winners, cpaOnly, ads, onOpenAd }) {
  const kpi = useKpi();
  const currency = useCurrency();
  if (!winners.length) return null;
  const day = (value) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" }) : null);
  const items = winners.map((winner) => {
    const saved = ads.find((ad) => ad.adId === winner.adId) || null;
    const fatigued = winner.ended === "fatigued";
    const endedLabel = fatigued ? "Fatigued" : "Paused while performing";
    const endedHint = fatigued
      ? "Its last two weeks were clearly worse than its lifetime average. Worth relaunching as a new version, not as a copy."
      : "It was still performing when it stopped. A close iteration is reasonable.";
    const showRoas = !cpaOnly && (kpi === "roas" || winner.cpaBetter == null);
    const versusAccount = showRoas
      ? winner.roasMultiple != null && `ROAS ${winner.roasMultiple.toFixed(1)}× the account's over the same dates`
      : winner.cpaBetter != null && `CPA ${Math.round(Math.abs(winner.cpaBetter) * 100)}% ${winner.cpaBetter >= 0 ? "better" : "worse"} than the account over the same dates`;
    return {
      title: winner.adName || "Unnamed",
      description: winner.hook ? `“${String(winner.hook).replace(/\s+/g, " ").trim().slice(0, 160)}”` : winner.whyItWorks || "",
      badge: <span className="cs-intel-attribute-pill is-tone-1" title={endedHint}>{endedLabel}</span>,
      tag: { label: endedLabel, tone: fatigued ? "warn" : "good", title: endedHint },
      thumbAd: saved ?? { adId: winner.adId, adName: winner.adName, imageUrl: winner.imageUrl, mediaType: winner.mediaType },
      pills: [
        `${money(winner.lifetime?.spend, currency)} lifetime spend`,
        showRoas
          ? winner.lifetime?.roas != null && `${winner.lifetime.roas.toFixed(2)}x lifetime ROAS`
          : winner.lifetime?.cpa != null && `${money(winner.lifetime.cpa, currency)} lifetime CPA`,
        versusAccount,
        winner.weeks > 0 && `Beat the account in ${winner.weeksWon} of ${winner.weeks} weeks`,
        winner.daysLive > 0 && `Ran ${winner.daysLive} days`,
        day(winner.endedOn) && `Last spent ${day(winner.endedOn)}`,
        winner.primaryAngle && `Angle: ${winner.primaryAngle}`,
        winner.hookStyle && `Hook: ${humanize(winner.hookStyle)}`,
      ],
      // Opens the saved analysis; a row whose ad is outside this product's list has nothing to open.
      onOpen: saved && onOpenAd ? () => onOpenAd(saved) : null,
      ads: [],
    };
  });
  return <InsightSection id="cs-in-paused" title="Paused winners" description="Ads that are not running now and clearly beat the account while they ran, with nothing live using the same angle and hook style. This is history, not current proof: conditions may have changed since.">
    <ExpandableClusters items={items} onOpenAd={onOpenAd} noun="paused winners" />
  </InsightSection>;
}
PausedWinnersSection.propTypes = { winners: PropTypes.array.isRequired, cpaOnly: PropTypes.bool, ads: PropTypes.array.isRequired, onOpenAd: PropTypes.func };

function Block({ title, children, actions, noDivider = false }) {
  return (
    <section className={`cs-intel-panel ${noDivider ? "is-no-divider" : ""}`}>
      <header className="cs-intel-panel__header">
        <h2>{title}</h2>
        {actions}
      </header>
      <div className="cs-intel-panel__body">{children}</div>
    </section>
  );
}
Block.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node, actions: PropTypes.node, noDivider: PropTypes.bool };

function InsightSection({ id, title, description, children, actions, card = false }) {
  return <PaperSection id={id} title={title} description={description} actions={actions} card={card}>{children}</PaperSection>;
}
InsightSection.propTypes = { id: PropTypes.string, card: PropTypes.bool, title: PropTypes.string.isRequired, description: PropTypes.string, children: PropTypes.node, actions: PropTypes.node };

// How each Ad angles bucket is decided (weekly/angle-inventory.ts).
const ANGLE_STATUS_HELP = {
  proven: "The main angle of at least one analyzed ad.",
  in_research: "Listed as an angle for one of your Research personas, but no analyzed ad leads with it yet. Research suggests it should land.",
  untapped: "Flagged as a gap by the ad analysis (an angle a persona responds to, or an awareness stage, that no current ad covers), and not in your Research persona lists. Open an angle to see the reasoning and ideas to test it.",
};

const ANGLE_TABS = ["proven", "in_research", "untapped", "uncategorized"];
const ANGLE_TAB_LABEL = { proven: "Proven", in_research: "In research", untapped: "Untapped", uncategorized: "Other" };

/** A group of ads' totals: spend, the account's main metric (blended CPA or ROAS) and average hook rate. */
function adTotals(groupAds, kpi) {
  const total = (key) => groupAds.reduce((sum, ad) => sum + (ad[key] || 0), 0);
  const spend = total("spend");
  return {
    spend,
    metric: kpiFromTotals(kpi, { spend, conversions: total("purchases"), value: total("purchaseValue") }),
    hookRate: mean(groupAds.map((ad) => ad.hookRate).filter((rate) => rate > 0)),
  };
}

const adGroupPills = (kpi, totals, count, currency) => [
  `${money(totals.spend, currency)} spend`,
  `${count} ad${count === 1 ? "" : "s"}`,
  totals.metric ? `${formatKpi(kpi, totals.metric, currency)} ${KPI_LABEL[kpi]}` : null,
  totals.hookRate ? `${(totals.hookRate * 100).toFixed(1)}% avg hook rate` : null,
];

const bySpend = (x, y) => (y.spend || 0) - (x.spend || 0);

/**
 * Rows like Messaging themes, two across (four show before "Show all"), and a
 * row opens a popup of its ads instead of unfolding. An item that brings its own `onOpen` keeps it (null: nothing to open).
 */
function PopupClusters({ items, ads, onOpenAd, noun, limit = 4 }) {
  const kpi = useKpi();
  const [openItem, setOpenItem] = useState(null);
  const rows = items.map((item) => ("onOpen" in item ? item : { ...item, onOpen: () => setOpenItem(item) }));
  // Account average of the main metric, which each ad card is compared with.
  const average = adTotals(ads, kpi).metric;
  const popupAds = openItem?.ads || [];
  return <>
    <ExpandableClusters items={rows} onOpenAd={onOpenAd} limit={limit} noun={noun} grid />
    <Dialog open={Boolean(openItem)} onOpenChange={(open) => { if (!open) setOpenItem(null); }}>
      <DialogContent disableSlide className={cn("max-w-5xl rounded-[28px] sm:rounded-[28px]", "csp-scope csp-angle-dialog bg-white")} overlayClassName="bg-black/40">
        <DialogHeader><DialogTitle>{openItem?.title}</DialogTitle><DialogDescription>{openItem?.popupDescription || "Ads in this group, highest spend first. Open an ad for its full analysis."}</DialogDescription></DialogHeader>
        <CsScrollArea viewportClassName="max-h-[70vh]"><div className="cs-angle-ads pr-3">
          {popupAds.length ? popupAds.map((ad, index) => {
            const hookLine = ad.firstSpokenSentence || ad.firstOverlayHeadline || ad.headlineText;
            // Spend and CPA, then the hook and why it works, all in one card.
            return <article key={ad.adId} className="cs-angle-ad">
              <PerformerCard ad={ad} rank={index + 1} avgCpa={average} kpi={kpi} onOpen={(item) => onOpenAd(item)} openDetails compact>
                {(ad.whyItWorks || hookLine) && <div className="cs-angle-ad__why">
                  {hookLine && <p className="mb-1.5 text-stone-700">“{hookLine}”</p>}
                  {ad.whyItWorks && <><strong>Why it works</strong>{ad.whyItWorks}</>}
                </div>}
              </PerformerCard>
            </article>;
          }) : <p className="csp-muted">No saved ads available here. Run Analysis to refresh.</p>}
        </div></CsScrollArea>
      </DialogContent>
    </Dialog>
  </>;
}
PopupClusters.propTypes = { items: PropTypes.array.isRequired, ads: PropTypes.array.isRequired, onOpenAd: PropTypes.func.isRequired, noun: PropTypes.string, limit: PropTypes.number };

/** Ad angles: the top ones by spend, with a switcher between Proven, In research and Untapped. */
function AngleSection({ groups, ads, onOpenAd, productId, brandId }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const [tab, setTab] = useState(null);
  const [detailAngle, setDetailAngle] = useState(null);
  const tabs = ANGLE_TABS.filter((key) => groups[key]?.length);
  const status = tabs.includes(tab) ? tab : tabs[0];
  if (!status) return null;

  let items;
  if (status === "proven") {
    const byId = new Map(ads.map((ad) => [ad.adId, ad]));
    const shiftOf = shareShift(ads);
    const enriched = groups.proven.map((angle) => {
      const matched = (angle.adIds || []).map((id) => byId.get(id)).filter(Boolean).sort(bySpend);
      return { angle, matched, totals: adTotals(matched, kpi) };
    }).sort((x, y) => y.totals.spend - x.totals.spend);
    const totalSpend = enriched.reduce((sum, row) => sum + row.totals.spend, 0);
    items = enriched.map(({ angle, matched, totals }) => ({
      title: angle.name,
      thumbAd: matched[0] ?? null,
      pills: adGroupPills(kpi, totals, matched.length || angle.ad_count || 0, currency),
      sharePct: totalSpend > 0 ? (totals.spend / totalSpend) * 100 : null,
      shift: shiftOf(matched),
      ads: matched,
      popupDescription: "Ads using this proven angle, highest spend first. Open an ad for its full analysis.",
    }));
  } else {
    // No ads lead with these yet, so there is no spend to rank by: the ones with the most reasoning and test ideas come first.
    const depth = (angle) => (angle.evidence?.ideas?.length || 0) * 2 + (angle.evidence?.research?.length || 0) + (angle.evidence?.gaps?.length || 0);
    items = [...groups[status]].sort((x, y) => depth(y) - depth(x)).map((angle) => {
      const evidence = angle.evidence || {};
      const personas = [...new Set([...(angle.associated_personas || []), ...(evidence.research || []).map((item) => item.persona), ...(evidence.gaps || []).map((item) => item.persona)].filter(Boolean))];
      const ideas = evidence.ideas?.length || 0;
      return {
        title: angle.name,
        tag: evidence.ideas?.some((idea) => idea.test_first) ? { label: "Test first", tone: "good" } : null,
        pills: [
          personas.length === 1 ? `For ${personas[0]}` : personas.length > 1 ? `${personas.length} personas` : null,
          ideas ? `${ideas} idea${ideas === 1 ? "" : "s"} to test` : null,
        ],
        ads: [],
        // Opens the reasoning and test ideas; an angle without any has nothing to open.
        onOpen: angle.evidence ? () => setDetailAngle(angle) : null,
      };
    });
  }

  const switcher = tabs.length > 1 && (
    <div className="cs-weekly-switcher is-compact" role="group" aria-label="Angle status">
      {tabs.map((key) => (
        <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={status === key} className={`cs-weekly-switcher__item ${status === key ? "is-active" : ""}`}>
          {ANGLE_TAB_LABEL[key]} <span>{groups[key].length}</span>
        </button>
      ))}
    </div>
  );

  return (
    <InsightSection id="cs-in-angles" title="Ad angles" description={ANGLE_STATUS_HELP[status]}>
      {/* The status switcher sits on the left, above the rows. */}
      {switcher && <div className="mb-3 flex justify-start">{switcher}</div>}
      <PopupClusters key={status} items={items} ads={ads} onOpenAd={onOpenAd} noun="angles" />
      <AngleDetailDialog angle={detailAngle} onClose={() => setDetailAngle(null)} productId={productId} brandId={brandId} />
    </InsightSection>
  );
}
AngleSection.propTypes = { groups: PropTypes.object.isRequired, ads: PropTypes.array.isRequired, onOpenAd: PropTypes.func.isRequired, productId: PropTypes.string, brandId: PropTypes.string };

// Sections built from a tag each ad's analysis carries, laid out like Ad angles.
const AD_TAG_SECTIONS = [
  { id: "cs-in-formats", nav: "Formats", title: "Ad formats", noun: "formats", valuesOf: (ad) => ad.conceptClassification,
    description: "The kind of ad each creative is, like a testimonial, a demo or a comparison. Each ad has one format." },
  { id: "cs-in-styles", nav: "Visual styles", title: "Visual styles", noun: "visual styles", valuesOf: (ad) => ad.visualStyle,
    description: "How each ad looks, like a UGC selfie, a studio product shot or a split screen. Each ad has one visual style." },
];

/** "ugc_selfie" → "Ugc selfie"; a label already written out is left as it is. */
const tagLabel = (value) => { const text = String(value).replace(/_/g, " ").trim(); return text.charAt(0).toUpperCase() + text.slice(1); };

/** Ads grouped by a tag's values (spelling and case differences are merged), biggest spend first. Also the ads that carry any value. */
function groupAdsByTag(ads, valuesOf) {
  const groups = new Map();
  const tagged = [];
  for (const ad of ads) {
    const values = [...new Set([].concat(valuesOf(ad) ?? []).map((value) => String(value ?? "").trim()).filter(Boolean))];
    if (!values.length) continue;
    tagged.push(ad);
    for (const value of values) {
      const key = value.toLowerCase().replace(/[_\s]+/g, " ");
      if (!groups.has(key)) groups.set(key, { title: tagLabel(value), ads: [] });
      const group = groups.get(key);
      if (!group.ads.includes(ad)) group.ads.push(ad);
    }
  }
  return { groups: [...groups.values()], tagged };
}

function AdTagSection({ section, ads, onOpenAd }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const { groups, tagged } = groupAdsByTag(ads, section.valuesOf);
  if (!groups.length) return null;
  const totalSpend = tagged.reduce((sum, ad) => sum + (ad.spend || 0), 0);
  const shiftOf = shareShift(tagged);
  const items = groups.map((group) => {
    const groupAds = [...group.ads].sort(bySpend);
    return { title: group.title, groupAds, totals: adTotals(groupAds, kpi) };
  }).sort((x, y) => y.totals.spend - x.totals.spend).map(({ title, groupAds, totals }) => ({
    title,
    thumbAd: groupAds[0] ?? null,
    pills: adGroupPills(kpi, totals, groupAds.length, currency),
    sharePct: totalSpend > 0 ? (totals.spend / totalSpend) * 100 : null,
    shareLabel: section.multi ? "of tagged spend" : undefined,
    shift: shiftOf(groupAds),
    ads: groupAds,
    popupDescription: "Ads in this group, highest spend first. Open an ad for its full analysis.",
  }));
  return (
    <InsightSection id={section.id} title={section.title} description={section.description}>
      <PopupClusters items={items} ads={ads} onOpenAd={onOpenAd} noun={section.noun} />
    </InsightSection>
  );
}
AdTagSection.propTypes = { section: PropTypes.object.isRequired, ads: PropTypes.array.isRequired, onOpenAd: PropTypes.func.isRequired };

/**
 * Why an angle is In research / Untapped, from saved research and the ad
 * analysis (insights /angles `evidence`), plus ideas for using it. The
 * buttons at the foot open the same popup as every other brief (persona,
 * format, length, offer, must say, notes), then write a brief on the angle.
 */

/** The Research persona a brief on this angle is written for; none when Research names nobody for it. */
const anglePersona = (angle) => angle.evidence?.research?.[0]?.persona || angle.associated_personas?.[0] || undefined;

/**
 * What the brief writer is told about the angle. It reads the product's
 * research and ad analysis itself; these notes hold it to this angle and pass
 * on what the popup shows: why the angle is here and, when the analysis has a
 * test idea in the asked-for format, that idea's hook, stage and proof.
 */
function angleBriefNotes(angle, format) {
  const evidence = angle.evidence || {};
  const ideas = (evidence.ideas || []).filter((idea) => !idea.format || new RegExp(format, "i").test(idea.format));
  const idea = ideas.find((item) => item.test_first) || ideas[0] || null;
  const gap = (evidence.gaps || []).find((item) => item.reason);
  return [
    `Build this brief on one angle: ${angle.name}. Keep to this angle; do not swap it for another.`,
    angle.status === "untapped" ? "The ad analysis flagged it as a gap: no current ad leads with it." : "Research lists it for this persona, and no current ad leads with it yet.",
    evidence.research?.[0]?.what_it_looks_like && `What it looks like for the persona: ${evidence.research[0].what_it_looks_like}`,
    gap && `Gap found in the current ads: ${gap.reason}`,
    idea && `A test idea from the ad analysis to build on: "${idea.concept_name}".`,
    idea?.hook && `Hook to open with: "${idea.hook}"`,
    idea?.awareness_stage && `Awareness stage: ${humanize(idea.awareness_stage)}.`,
    idea?.why_this_now && `Why now: ${idea.why_this_now}`,
    idea?.hypothesis && `Hypothesis: ${idea.hypothesis}`,
    idea?.proof && `Proof to use: ${idea.proof}`,
    idea?.success_read && `Call it a winner if: ${idea.success_read}`,
  ].filter(Boolean).join("\n");
}

function AngleDetailDialog({ angle, onClose, productId, brandId }) {
  const { track } = useJobs();
  // The format whose brief is being started.
  const [busy, setBusy] = useState(null);
  // The format the popup is open for, until it is confirmed or closed.
  const [asking, setAsking] = useState(null);
  const writeBrief = async (format, inputs = {}) => {
    if (!angle || !productId || busy) return;
    setBusy(format);
    try {
      // The angle's own notes lead; what was typed in the popup follows.
      const notes = [angleBriefNotes(angle, format), inputs.notes].filter(Boolean).join("\n\n");
      const { jobId } = await creativeApi.generateConceptBrief({ productId, format, count: 1, source: "insights", ...setOnly({
        persona: inputs.persona, notes, style: inputs.style, lengthSeconds: inputs.lengthSeconds, offer: inputs.offer,
        mustSay: inputs.mustSay, neverSay: inputs.neverSay,
      }) });
      track(jobId, { kind: "generate_brief", brandId, productId, label: `${format === "video" ? "Video" : "Static"} brief · ${angle.name}` });
      toast.success(`Writing a ${format} brief on this angle. It'll be in Generate → Briefs.`);
    } catch (error) {
      toast.error(error.message || "Couldn't start that");
    } finally {
      setBusy(null);
    }
  };
  const evidence = angle?.evidence || { research: [], gaps: [], ideas: [] };
  const empty = !evidence.research.length && !evidence.gaps.length && !evidence.ideas.length;
  return (<>
    <Dialog open={Boolean(angle)} onOpenChange={(open) => { if (!open) { setAsking(null); onClose(); } }}>
      <DialogContent disableSlide className={cn("max-w-xl rounded-[28px] sm:rounded-[28px]", "csp-scope csp-angle-dialog bg-white")} overlayClassName="bg-black/40">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2"><DialogTitle>{angle?.name}</DialogTitle>{angle && (<span className={cn("csp-tag", angle.status === "untapped" ? "is-warn" : "is-accent")}>{humanize(angle.status)}</span>)}</div>
          <DialogDescription>{angle && ANGLE_STATUS_HELP[angle.status]?.split(". ")[0]}.</DialogDescription>
        </DialogHeader>
        <CsScrollArea viewportClassName="max-h-[62vh]"><div className="csp-in-angle pr-3">
          {evidence.research.length > 0 && <section>
            <h3 className="csp-subhead">Why research suggests it</h3>
            {evidence.research.map((item) => <div key={item.persona} className="csp-box csp-in-angle__card">
              <p className="csp-in-angle__name">{item.persona}</p>
              {item.persona_description && <p className="csp-in-angle__quiet">{item.persona_description}</p>}
              {item.what_it_looks_like && <><p className="csp-in-angle__label">What it looks like for them</p><p className="csp-in-angle__text">{item.what_it_looks_like}</p></>}
              {item.angles_in_use?.length > 0 && <p className="csp-in-angle__quiet"><strong>Their ads lead with instead:</strong> {item.angles_in_use.join(", ")}</p>}
            </div>)}
          </section>}
          {evidence.gaps.length > 0 && <section>
            <h3 className="csp-subhead">Gap found in your ads</h3>
            {evidence.gaps.map((item, index) => <div key={`${item.persona}-${index}`} className="csp-box csp-in-angle__card">
              <div className="csp-in-angle__head">
                <p className="csp-in-angle__name">{item.persona}</p>
                {item.ad_count ? <span className="csp-tag is-plain">{item.ad_count} ads reach this persona</span> : null}
              </div>
              <p className="csp-in-angle__text">{item.reason || "The analysis lists this as an angle this persona responds to that none of their current ads use."}</p>
              {item.angles_in_use?.length > 0 && <p className="csp-in-angle__quiet"><strong>Angles their ads use today:</strong> {item.angles_in_use.join(", ")}</p>}
            </div>)}
          </section>}
          {evidence.ideas.length > 0 && <section>
            <h3 className="csp-subhead">How to test it</h3>
            {evidence.ideas.map((idea) => <div key={idea.concept_name} className="csp-box csp-in-angle__card">
              <div className="csp-in-angle__head">
                <p className="csp-in-angle__name">{idea.concept_name}</p>
                {idea.test_first && <span className="csp-tag is-good">Test first</span>}
                {idea.format && <span className={cn("csp-tag", /video/i.test(idea.format) ? "is-video" : "is-static")}>{idea.format}</span>}
                {idea.awareness_stage && <span className="csp-tag is-plain">{humanize(idea.awareness_stage)}</span>}
                {idea.persona && <span className="csp-tag is-plain">{idea.persona}</span>}
              </div>
              {idea.hook && <p className="csp-in-angle__hook">“{idea.hook}”</p>}
              {idea.why_this_now && <p className="csp-in-angle__quiet"><strong>Why now:</strong> {idea.why_this_now}</p>}
              {idea.hypothesis && <p className="csp-in-angle__quiet"><strong>Hypothesis:</strong> {idea.hypothesis}</p>}
              {idea.proof && <p className="csp-in-angle__quiet"><strong>Proof to use:</strong> {idea.proof}</p>}
              {idea.success_read && <p className="csp-in-angle__quiet"><strong>Call it a winner if:</strong> {idea.success_read}</p>}
            </div>)}
          </section>}
          {empty && <p className="csp-muted">No saved research or analysis notes mention this angle by name. Run Analysis to refresh.</p>}
        </div></CsScrollArea>
        <div className="flex gap-2">
          {[["video", "Generate video brief"], ["static", "Generate static brief"]].map(([format, label]) => (
            <button key={format} type="button" onClick={() => setAsking(format)} disabled={!productId || busy != null} className="cs-weekly-brief-button flex-1">
              {busy === format && <Loader2 className="h-4 w-4 animate-spin" />}{label}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
    <GenerateInputsDialog
      request={angle && asking ? { title: asking === "video" ? "New video brief" : "New static brief", kind: asking, basedOn: `Angle: ${angle.name}`, lockPersona: anglePersona(angle) } : null}
      productId={productId}
      onClose={() => setAsking(null)}
      onConfirm={(inputs) => { const format = asking; setAsking(null); writeBrief(format, inputs); }}
    />
  </>);
}
AngleDetailDialog.propTypes = { angle: PropTypes.object, onClose: PropTypes.func.isRequired, productId: PropTypes.string, brandId: PropTypes.string };

function isActiveJob(job) {
  return Boolean(job && (job.status == null || job.status === "queued" || job.status === "running"));
}

IntelligenceView.propTypes = { ctx: PropTypes.object.isRequired };
