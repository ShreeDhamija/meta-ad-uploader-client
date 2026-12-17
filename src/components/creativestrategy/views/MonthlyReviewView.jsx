// Monthly Review (= the source app's Product Intelligence "Monthly Review" tab).
// Reads the product's stored snapshot (built by the monthly_review job: one
// Meta pull + stored analysis; rebuilt weekly by the cron or the Refresh
// button). The six-month "what's winning" chart comes first: months along the
// bottom, one bar per value of the chosen tag (persona, angle, hook style…)
// in each month (or one line per value: the chart has a bar / line switch). Month
// pills below it switch the month: its scorecards, summary, and each concept
// tested (a batch of ad variants) with its winning variant highlighted.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { CalendarRange, ChevronDown, Filter, Layers, Loader2, Play, Trophy, X, Zap } from "../icons";
import { ChartColumn, ChartLine, Grid as GridIcon } from "@mynaui/icons-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { creativeApi, peekCached } from "@/lib/creativeApi";
import { toast } from "@/components/ui/toast";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CsScrollArea, EmptyState, ErrorBanner, ProgressiveSection } from "../ui";
import { useJobRunner } from "../JobsContext";
import RunBy from "../run-by";
import { KPI_LABEL, formatKpi, kpiFromTotals, kpiTone, useKpi } from "../kpi";
import StrategyMapView from "./StrategyMapView";
import AdDetailDrawer from "./AdDetailDrawer";
import { AdMediaProvider } from "../meta-media";
import PromoPill from "../PromoPill";
import { usePaperLook } from "../theme";
import { formatMoney, minInCurrency, useCurrency } from "../currency";
import { PaperFacts, PaperSection, SectionNav, StatTiles } from "../paper/parts";
import "../paper/overview.css";

// The map is the default; the original review (leaderboard + concepts per
// launch month) stays as its own tab.
// eslint-disable-next-line no-unused-vars -- kept for the hidden tab switch below
const REVIEW_TABS = [
  { key: "map", label: "Strategy map", hint: "What exists, what's working, and where the gaps are." },
  { key: "months", label: "Month by month", hint: "Every concept launched each month and the variant that won it." },
];

/** Short spend, in the account's currency: "$850", "$1.2K". */
const money = (v, currency) => formatMoney(v, currency, { compact: "decimal" });
const NAME_FILTER_MAX = 100;

const DIMENSIONS = [
  { key: "persona", label: "Persona", plural: "personas" },
  { key: "primary_angle", label: "Angle", plural: "angles" },
  { key: "messaging_theme", label: "Messaging theme", plural: "themes" },
  { key: "hook_style", label: "Hook style", plural: "hook styles" },
  { key: "emotional_trigger", label: "Emotion", plural: "emotions" },
  { key: "visual_style", label: "Visual style", plural: "visual styles" },
  { key: "awareness_stage", label: "Awareness stage", plural: "awareness stages" },
  { key: "format", label: "Format", plural: "formats" },
];
const LEADERBOARD_TOP = 10;

// Chart series: the top values in fixed categorical order (validated palette:
// adjacent CVD ΔE ≥ 9.1, normal-vision ΔE ≥ 19.6 on a light surface), then
// "Other" and "Not analyzed" in neutral grays. Colors follow the value's rank
// for the chosen dimension over the whole six months, so a month never
// repaints a value.
const SERIES_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300"];
const OTHER = { key: "__other", label: "Other", color: "#a8a29e" };
const UNTAGGED = { key: "__untagged", label: "Not analyzed yet", color: "#dcd9d4" };

/** The ad name without its campaign / format / month prefix when a name filter is set. */
function creativeName(name, token) {
  if (!token || !name) return name;
  const parts = name.split("__");
  const i = parts.findIndex((p) => p.toLowerCase().includes(token.toLowerCase()));
  if (i < 0 || i === parts.length - 1) return name;
  return parts.slice(i + 1).map((p) => p.trim()).filter(Boolean).join("__") || name;
}

export default function MonthlyReviewView({ ctx }) {
  const { selectedProductId, selectedBrand, renderHeaderActions } = ctx;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);
  const [month, setMonth] = useState(null);
  const [dimension, setDimension] = useState("persona");
  const [preview, setPreview] = useState(null);
  // The Insights ad drawer, for any analyzed ad on this page; `openingAd` is the ad id loading into it.
  const [drawerAd, setDrawerAd] = useState(null);
  const [openingAd, setOpeningAd] = useState(null);
  // Hidden for now: the Strategy map (copied to Insights to try it there). Its
  // code is untouched; start this at "map" (or bring back the switch below) to show it here again.
  // eslint-disable-next-line no-unused-vars -- setTab is used by the hidden tab switch below
  const [tab, setTab] = useState("months");
  // The paper look lays this tab out differently (see the paper branches); the data is the same.
  const paper = usePaperLook();
  const currentProduct = useRef(selectedProductId);
  currentProduct.current = selectedProductId;

  const load = useCallback(async (pid) => {
    if (!pid) return;
    // Opened before this session: draw the last answer at once, then refresh it quietly.
    const seen = peekCached(() => creativeApi.getMonthlyReview(pid));
    if (seen) setData(seen); else setLoading(true);
    setErr(null);
    try {
      const response = await creativeApi.getMonthlyReview(pid);
      if (currentProduct.current === pid) setData(response);
    } catch (e) {
      if (currentProduct.current === pid) setErr(e.message);
    } finally {
      if (currentProduct.current === pid) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setData(null); setMonth(null); setErr(null); setDrawerAd(null);
    if (selectedProductId) load(selectedProductId);
  }, [load, selectedProductId]);

  const { job, starting, launch } = useJobRunner({ kind: "monthly_review", productId: selectedProductId, skipOldResults: true, onComplete: () => load(selectedProductId), onFail: () => load(selectedProductId) });
  // On from the click (starting), so the button changes before the server answers.
  const jobActive = starting || Boolean(job && (job.status == null || job.status === "queued" || job.status === "running"));
  // Refresh/setup also analyze winners Insights never read (it only covers
  // top spenders), then rebuild the review so they get tags.
  const { job: winnersJob } = useJobRunner({ kind: "analyze_ads", productId: selectedProductId, match: (j) => j.only === "winners", restoreFinished: false });
  const winnersActive = Boolean(winnersJob && (winnersJob.status == null || winnersJob.status === "queued" || winnersJob.status === "running"));

  const run = async () => {
    if (!selectedProductId) return;
    setErr(null);
    try { await launch(async () => (await creativeApi.runMonthlyReview(selectedProductId)).jobId); }
    catch (e) { setErr(e.message); }
  };

  const snapshot = data?.snapshot || null;
  const review = snapshot?.review || null;
  const media = data?.media || {};
  const token = review?.name_token ?? null;
  const months = review?.months || [];
  const activeMonth = months.find((m) => m.month === month) || months.find((m) => m.concepts.length > 0) || months[0] || null;
  // A month clicked in the chart opens below it.
  const pickMonth = (key) => {
    setMonth(key);
    document.getElementById("cs-ov-monthly")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // An ad opens the Insights drawer when it has been analyzed: its stored row is
  // one of the variant's ad ids (relaunches share a creative), tried biggest
  // spender first. One that never was shows its stored creative instead.
  const openVariant = async (variant, concept) => {
    const pid = selectedProductId;
    if (!pid || openingAd) return;
    if (variant.analyzed) {
      setOpeningAd(variant.ad_ids[0]);
      try {
        for (const adId of variant.ad_ids.slice(0, 6)) {
          const ad = await creativeApi.getInsightAd(pid, adId).then((r) => r.ad, () => null);
          if (!ad) continue;
          if (currentProduct.current === pid) setDrawerAd(ad);
          return;
        }
      } finally {
        setOpeningAd(null);
      }
    }
    const url = variant.storage_path ? media[variant.storage_path] : null;
    if (url) {
      setPreview({
        url, isVideo: isVideoVariant(variant, concept), name: creativeName(variant.ad_names[0], token),
        caption: `${variant.is_winner ? "Winning variant" : "Variant"} · not analyzed yet, so there's no full breakdown`,
      });
    } else {
      toast.info("This ad hasn't been analyzed yet", { description: "Refresh Review analyzes the winners Insights skipped, so they get a full breakdown." });
    }
  };

  const saveNameFilter = async (value) => {
    await creativeApi.saveMonthlyReviewNameFilter(selectedProductId, value);
    setData((current) => (current ? { ...current, nameFilter: value } : current));
    await run();
  };

  const computedLabel = snapshot?.computedAt
    ? new Date(snapshot.computedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : null;

  return (
    <div className={paper ? "csp-ov" : "space-y-5"}>
      {renderHeaderActions(
        <div className="flex items-center gap-3">
          <div className="flex flex-col items-end gap-2">
            <button type="button" onClick={run} disabled={!selectedProductId || jobActive} className="cs-primary-button">
              {jobActive && <Loader2 className="h-4 w-4 animate-spin" />}
              {jobActive ? "Pulling from Meta…" : review ? "Refresh Review" : "Build Review"}
            </button>
            <p className="text-[11px] text-neutral-500">Updated: {computedLabel && review ? <time dateTime={snapshot.computedAt}>{computedLabel}</time> : "Not built yet"}{computedLabel && review && snapshot.computedBy && <>{" "}<RunBy uid={snapshot.computedBy.uid} auto={snapshot.computedBy.auto} /></>}</p>
          </div>
        </div>,
      )}
      <ErrorBanner message={err} />

      {/* Hidden for now: the Strategy map / Month by month switch. The month-by-month
          view below is untouched; bring this back to reach it again.
      {selectedProductId && (
        <div className="cs-monthly-tabs">
          <div className="cs-weekly-switchers-row">
            <div className="cs-weekly-switcher" role="tablist" aria-label="Monthly Review view">
              {REVIEW_TABS.map((t) => (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={`cs-weekly-switcher__item ${tab === t.key ? "is-active" : ""}`}>{t.label}</button>
              ))}
            </div>
          </div>
        </div>
      )}
      */}

      {tab === "map" && selectedProductId ? (
        <StrategyMapView ctx={ctx} refreshKey={snapshot?.computedAt ?? null} /* While the switch is hidden there is nowhere to send "see every concept": onOpenMonth={(m) => { setMonth(m); setTab("months"); }} */ />
      ) : !selectedProductId ? (
        <EmptyState icon={CalendarRange} title="No product selected" hint="Select a product above to see its monthly creative review." className="min-h-[420px]" />
      ) : loading && !data ? (
        <ProgressiveSection title="Monthly Review" description="Loading the stored review…" active cards={4} />
      ) : !review ? (
        <EmptyState
          icon={CalendarRange}
          title={snapshot?.status === "no_ad_account" ? "No Meta ad account linked" : snapshot?.status === "error" ? "The last build failed" : "No review built yet"}
          hint={snapshot?.status === "error" ? snapshot.note : snapshot?.status === "no_ad_account" ? snapshot.note : "It rebuilds automatically every week, or click Build Review. Concepts are grouped from your ad names over the last six months."}
          action={<NameFilterControl current={data?.nameFilter ?? null} busy={jobActive} onSave={saveNameFilter} />}
          className="min-h-[420px]"
        />
      ) : (
        // One layout for both looks (it is built for paper; classic gets the same pieces).
        <>
          {/* Hidden for now: the row with the review's facts (window, ad counts) and the ad name filter.
          <div className="csp-ov-meta">
            <ReviewMeta review={review} snapshot={snapshot} nameFilter={data?.nameFilter ?? null} />
            <NameFilterControl current={data?.nameFilter ?? null} busy={jobActive} onSave={saveNameFilter} />
          </div>
          */}

          {winnersActive && (
            <div className="csp-banner is-info" role="status">
              <Loader2 className="animate-spin" />
              <span>Analyzing winning variants that haven&apos;t been analyzed yet, so they get persona, angle and style tags. The review rebuilds on its own when this finishes. Follow it in the job tracker.</span>
            </div>
          )}

          <div className="csp-toolbar">
            <SectionNav label="Review sections" items={[
              { id: "cs-ov-winners", label: "What's winning" },
              { id: "cs-ov-monthly", label: "Month by month" },
              ...(activeMonth ? [{ id: "cs-ov-concepts", label: "Concepts tested" }] : []),
            ]} />
          </div>

          <div className="csp-sections">
            {/* Six-month view first: it doesn't depend on the month picked below. */}
            <WinnersByMonth review={review} dimension={dimension} setDimension={setDimension} token={token} winnersActive={winnersActive} onPickMonth={pickMonth} media={media} onOpen={openVariant} opening={openingAd} />

            <PaperSection id="cs-ov-monthly" title="Month by month" description="Pick a launch month to see what it shipped, how it did, and what to take into the next one.">
              <div className="csp-pills csp-ov-months" role="tablist" aria-label="Launch month">
                {months.map((m) => (
                  <button key={m.month} type="button" role="tab" aria-selected={activeMonth?.month === m.month} onClick={() => setMonth(m.month)} className={`csp-pill ${activeMonth?.month === m.month ? "is-active" : ""}`}>
                    {m.label} <span>{m.concepts.length}</span>
                  </button>
                ))}
              </div>
              {activeMonth && (
                <>
                  {activeMonth.summary
                    ? <MonthSummary summary={activeMonth.summary} label={activeMonth.label} />
                    : activeMonth.concepts.length > 0 && <p className="csp-muted csp-ov-nosummary">No summary for {activeMonth.label} yet. It&apos;s written when the review rebuilds.</p>}
                </>
              )}
            </PaperSection>

            {activeMonth && <ConceptsTested key={activeMonth.month} month={activeMonth} media={media} token={token} windowEnd={review.window_end} reviewKpi={review.kpi} onOpen={openVariant} opening={openingAd} />}
          </div>
        </>
      )}

      <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent disableSlide={paper} className={paper ? "csp-scope csp-dialog csp-ov-preview max-w-md" : "max-w-md bg-white"}>
          <DialogHeader>
            <DialogTitle className={paper ? undefined : "break-words text-sm"}>{preview?.name}</DialogTitle>
            <DialogDescription>{preview?.caption || (preview?.isVideo ? "Video ad · opening frame" : "Static ad")}</DialogDescription>
          </DialogHeader>
          {preview && <img src={preview.url} alt="" className={paper ? undefined : "w-full rounded-xl object-contain"} />}
        </DialogContent>
      </Dialog>
      <AdMediaProvider productId={selectedProductId} key={selectedProductId}>
        <AdDetailDrawer ad={drawerAd} onClose={() => setDrawerAd(null)} productId={selectedProductId} adAccountId={selectedBrand?.metaAdAccountId || null} sourceAd={drawerAd} />
      </AdMediaProvider>
    </div>
  );
}
MonthlyReviewView.propTypes = { ctx: PropTypes.object.isRequired };

// eslint-disable-next-line no-unused-vars -- its row is hidden for now (see above)
function ReviewMeta({ review, snapshot, nameFilter }) {
  const totalConcepts = review.months.reduce((s, m) => s + m.concepts.length, 0);
  const builtWith = review.name_token ?? null;
  const paper = usePaperLook();
  if (paper) {
    return (
      <span className="csp-factline">
        <span>{totalConcepts} concepts</span>
        <span>{review.ads_seen} ads over six months</span>
        {review.parser === "generic" && <span title="No consistent naming convention could be learned, so names are grouped on their non-version parts">Grouped by ad name (no naming convention found)</span>}
        {review.ads_unparsed > 0 && <span>{review.ads_unparsed} ad{review.ads_unparsed === 1 ? "" : "s"} didn&apos;t fit and {review.ads_unparsed === 1 ? "is" : "are"} left out</span>}
        {(nameFilter ?? null) !== builtWith && <span className="is-warn">Name filter changed, refresh to rebuild</span>}
        {snapshot.status === "error" && <span className="is-warn">Last refresh failed ({snapshot.note}), showing the previous build</span>}
        {snapshot.note && snapshot.status !== "error" && <span>{snapshot.note}</span>}
      </span>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
      <span>{totalConcepts} concepts · {review.ads_seen} ads over six months</span>
      {review.parser === "generic" && <span title="No consistent naming convention could be learned, so names are grouped on their non-version parts">Grouped by ad name (no naming convention found)</span>}
      {review.ads_unparsed > 0 && <span>{review.ads_unparsed} ad{review.ads_unparsed === 1 ? "" : "s"} didn&apos;t fit and {review.ads_unparsed === 1 ? "is" : "are"} left out</span>}
      {(nameFilter ?? null) !== builtWith && <span className="text-amber-600">Name filter changed — refresh to rebuild</span>}
      {snapshot.status === "error" && <span className="text-amber-600">Last refresh failed ({snapshot.note}) — showing the previous build</span>}
      {snapshot.note && snapshot.status !== "error" && <span>{snapshot.note}</span>}
    </div>
  );
}
ReviewMeta.propTypes = { review: PropTypes.object.isRequired, snapshot: PropTypes.object.isRequired, nameFilter: PropTypes.string };

/** Everything launched in one month, added up: spend, conversions and revenue (lifetime to date). */
function monthTotals(month) {
  const spend = month.concepts.reduce((s, c) => s + c.spend, 0);
  const conversions = month.concepts.reduce((s, c) => s + c.variants.reduce((t, v) => t + (v.conversions || 0), 0), 0);
  const value = month.concepts.reduce((s, c) => s + c.variants.reduce((t, v) => t + (v.value || 0), 0), 0);
  return { spend, conversions, value };
}

// eslint-disable-next-line no-unused-vars -- hidden: the month scorecards were taken out of Month by month
function MonthKpis({ month }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const variants = month.concepts.reduce((s, c) => s + c.variants.length, 0);
  const { spend, conversions, value: revenue } = monthTotals(month);
  const winners = month.concepts.map((c) => c.variants.find((v) => v.is_winner)).filter(Boolean);
  const blended = kpiFromTotals(kpi, { spend, conversions, value: revenue });
  const kpis = [
    ["Concepts launched", month.concepts.length],
    ["Variants tested", variants],
    ["Avg. variants per concept", month.concepts.length ? (variants / month.concepts.length).toFixed(1) : "—"],
    ["Spend", money(spend, currency)],
    ["Conversions", conversions || "—"],
    [`Blended ${KPI_LABEL[kpi]}`, blended != null ? formatKpi(kpi, blended, currency) : "—"],
  ];
  const paper = usePaperLook();
  if (paper) {
    return (
      <div className="csp-ov-kpis" role="group" aria-label={`${month.label} totals`}>
        <StatTiles items={kpis} />
        <p className="sr-only">{winners.length} concepts have a winner.</p>
      </div>
    );
  }
  return (
    <section className="cs-intel-panel cs-monthly-scorecards" aria-label={`${month.label} totals`}>
      <header className="cs-intel-panel__header"><h2>{month.label} scorecard</h2></header>
      <div className="cs-intel-panel__body">
        <div className="cs-monthly-kpi-grid">
          {kpis.map(([label, value]) => <div key={label} className="cs-intel-kpi"><span>{label}</span><strong>{value}</strong></div>)}
        </div>
        <p className="sr-only">{winners.length} concepts have a winner.</p>
      </div>
    </section>
  );
}
MonthKpis.propTypes = { month: PropTypes.object.isRequired };

function MonthSummary({ summary, label }) {
  const paper = usePaperLook();
  if (paper) {
    return (
      <div className="csp-card csp-ov-summary">
        <h3 className="csp-subhead">{label} summary</h3>
        <p className="csp-ov-summary__lead">{summary.headline}</p>
        {(summary.winning_angles?.length > 0 || summary.learnings?.length > 0) && (
          <div className="csp-ov-summary__cols">
            {summary.winning_angles?.length > 0 && (
              <div>
                <h4 className="csp-subhead">Winning angles</h4>
                <ul>{summary.winning_angles.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </div>
            )}
            {summary.learnings?.length > 0 && (
              <div>
                <h4 className="csp-subhead">Take into next month</h4>
                <ul>{summary.learnings.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
  return (
    <section className="cs-intel-panel">
      <header className="cs-intel-panel__header"><h2>{label} summary</h2></header>
      <div className="cs-intel-panel__body space-y-3">
        <p className="text-[13.5px] font-medium leading-relaxed text-neutral-800">{summary.headline}</p>
        <div className="cs-intel-two-column cs-monthly-summary-boxes">
          {summary.winning_angles?.length > 0 && (
            <div className="cs-intel-content-card">
              <h3 className="cs-intel-subsection-title">Winning angles</h3>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[12.5px] leading-relaxed text-neutral-600">{summary.winning_angles.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </div>
          )}
          {summary.learnings?.length > 0 && (
            <div className="cs-intel-content-card">
              <h3 className="cs-intel-subsection-title">Take into next month</h3>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[12.5px] leading-relaxed text-neutral-600">{summary.learnings.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
MonthSummary.propTypes = { summary: PropTypes.object.isRequired, label: PropTypes.string.isRequired };

// Concepts with less spend than this are small tests: counted, but folded away
// by default so the month reads as its real bets. A US dollar figure; it is
// compared in the account's currency (minInCurrency).
const SMALL_TEST_SPEND = 100;
// `cpa` on a concept or variant here is the account's main metric: CPA, or
// ROAS for a ROAS account (see conceptStats / variantKpi).
const conceptSorts = (kpi) => ({
  spend: { label: "Spend", by: (a, b) => b.spend - a.spend },
  cpa: kpi === "roas"
    ? { label: "Highest ROAS", by: (a, b) => (b.cpa ?? -Infinity) - (a.cpa ?? -Infinity) || b.spend - a.spend }
    : { label: "Lowest CPA", by: (a, b) => (a.cpa ?? Infinity) - (b.cpa ?? Infinity) || b.spend - a.spend },
  variants: { label: "Most variants", by: (a, b) => b.variants.length - a.variants.length || b.spend - a.spend },
});

const conceptStats = (concept, kpi) => {
  const conversions = concept.variants.reduce((s, v) => s + (v.conversions || 0), 0);
  const value = concept.variants.reduce((s, v) => s + (v.value || 0), 0);
  return { ...concept, conversions, cpa: kpiFromTotals(kpi, { spend: concept.spend, conversions, value }) };
};
const variantKpi = (variant, kpi) => (kpi === "roas" ? (variant.roas ?? null) : (variant.cpa ?? null));

// eslint-disable-next-line no-unused-vars -- the previous concept cards, kept hidden (ConceptsTested replaced them)
function ConceptsLaunched({ month, media, token, onPreview }) {
  const [sortKey, setSortKey] = useState("spend");
  const [showSmall, setShowSmall] = useState(false);
  const kpi = useKpi();
  const currency = useCurrency();
  const CONCEPT_SORTS = useMemo(() => conceptSorts(kpi), [kpi]);
  const concepts = useMemo(() => month.concepts.map((c) => conceptStats(c, kpi)), [month, kpi]);
  const totals = useMemo(() => {
    const spend = concepts.reduce((s, c) => s + c.spend, 0);
    const conversions = concepts.reduce((s, c) => s + c.conversions, 0);
    const value = concepts.reduce((s, c) => s + c.variants.reduce((t, v) => t + (v.value || 0), 0), 0);
    return { spend, avgCpa: kpiFromTotals(kpi, { spend, conversions, value }) };
  }, [concepts, kpi]);
  const sorted = useMemo(() => [...concepts].sort(CONCEPT_SORTS[sortKey].by), [concepts, sortKey, CONCEPT_SORTS]);
  const smallTestSpend = minInCurrency(SMALL_TEST_SPEND, currency);
  const main = sorted.filter((c) => c.spend >= smallTestSpend);
  const small = sorted.filter((c) => c.spend < smallTestSpend);
  // A month of nothing but small tests still shows them.
  const visible = main.length === 0 || showSmall ? sorted : main;
  const paper = usePaperLook();

  if (paper) {
    return (
      <PaperSection
        id="cs-ov-concepts" title={`Concepts launched in ${month.label}`}
        description="Each card is one concept: a batch of ad variants (different hooks, edits or cuts) testing the same idea. The winning variant, shown first, is the one Meta put the most spend behind."
        actions={concepts.length > 1 ? (
          <Select value={sortKey} onValueChange={setSortKey}>
            <SelectTrigger className="csp-pick" aria-label="Sort concepts"><span><span className="csp-pick__prefix">Sort</span><SelectValue /></span></SelectTrigger>
            <SelectContent className="cs-select-content bg-white">
              {Object.entries(CONCEPT_SORTS).map(([key, s]) => <SelectItem key={key} value={key}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : undefined}
      >
        {concepts.length === 0 ? (
          <p className="csp-muted">No concepts launched in {month.label}{token ? ` with "${token}" in the name` : ""}.</p>
        ) : (
          <div className="csp-ov-concepts">
            {visible.map((c) => (
              <ConceptCard key={c.key} concept={c} monthSpend={totals.spend} avgCpa={totals.avgCpa} media={media} token={token} onPreview={onPreview} />
            ))}
            {main.length > 0 && small.length > 0 && (
              <button type="button" className="csp-btn is-quiet" aria-expanded={showSmall} onClick={() => setShowSmall((s) => !s)}>
                {showSmall ? "Hide small tests" : `Show ${small.length} small test${small.length === 1 ? "" : "s"} under ${money(smallTestSpend, currency)}`}
                <ChevronDown className={showSmall ? "rotate-180" : ""} />
              </button>
            )}
          </div>
        )}
      </PaperSection>
    );
  }

  return (
    <section className="cs-intel-panel">
      <header className="cs-intel-panel__header">
        <div className="min-w-0">
          <h2>Concepts launched · {month.label}</h2>
          <p className="cs-intel-panel__subheader">
            Each card is one concept: a batch of ad variants (different hooks, edits or cuts) testing the same idea. The winning variant, shown first, is the one Meta put the most spend behind.
          </p>
        </div>
        {concepts.length > 1 && (
          <Select value={sortKey} onValueChange={setSortKey}>
            <SelectTrigger className="cs-weekly-filter-select cs-panel-select" aria-label="Sort concepts"><SelectValue /></SelectTrigger>
            <SelectContent className="cs-select-content bg-white">
              {Object.entries(CONCEPT_SORTS).map(([key, s]) => <SelectItem key={key} value={key}>Sort: {s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </header>
      <div className="cs-intel-panel__body">
        {concepts.length === 0 ? (
          <p className="text-xs text-neutral-500">No concepts launched in {month.label}{token ? ` with "${token}" in the name` : ""}.</p>
        ) : (
          <div className="cs-mc-list">
            {visible.map((c) => (
              <ConceptCard key={c.key} concept={c} monthSpend={totals.spend} avgCpa={totals.avgCpa} media={media} token={token} onPreview={onPreview} />
            ))}
            {main.length > 0 && small.length > 0 && (
              <button type="button" className="cs-research-details-button cs-intel-more-button" aria-expanded={showSmall} onClick={() => setShowSmall((s) => !s)}>
                {showSmall
                  ? <>Hide small tests<ChevronDown className="h-3.5 w-3.5 rotate-180" /></>
                  : <>Show {small.length} small test{small.length === 1 ? "" : "s"} under {money(smallTestSpend, currency)}<ChevronDown className="h-3.5 w-3.5" /></>}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
ConceptsLaunched.propTypes = { month: PropTypes.object.isRequired, media: PropTypes.object.isRequired, token: PropTypes.string, onPreview: PropTypes.func.isRequired };

const isVideoVariant = (variant, concept) => String(variant?.media_type || concept.format || "").toLowerCase().includes("video");

function ConceptCard({ concept, monthSpend, avgCpa, media, token, onPreview }) {
  // The account's main metric; `avgCpa` is the month's blended value of it.
  const kpi = useKpi();
  const currency = useCurrency();
  const cpaTone = (value, average) => kpiTone(kpi, value, average);
  const [open, setOpen] = useState(false);
  const winner = concept.variants.find((v) => v.is_winner);
  const thumb = winner?.storage_path ? media[winner.storage_path] : null;
  const isVideo = isVideoVariant(winner, concept);
  const name = (n) => creativeName(n, token);
  const variants = [...concept.variants].sort((a, b) => b.spend - a.spend);
  const multi = variants.length > 1;
  const share = monthSpend > 0 ? concept.spend / monthSpend : 0;
  // The other variants of the batch that have a stored creative to show.
  const siblings = variants.filter((v) => !v.is_winner && v.storage_path && media[v.storage_path]).slice(0, 4);
  const openVariant = (v) => {
    const url = v.storage_path ? media[v.storage_path] : null;
    if (!url) return;
    const rank = variants.indexOf(v) + 1;
    onPreview({
      url, isVideo: isVideoVariant(v, concept), name: name(v.ad_names[0]),
      caption: `${v.is_winner ? "Winning variant" : `Variant ${rank} of ${variants.length}`} · ${Math.round((v.spend_share || 0) * 100)}% of the batch's spend`,
    });
  };
  const paper = usePaperLook();

  // Paper: one white card; the winner's creative, the concept and its tags, then three figures.
  if (paper) {
    return (
      <article className="csp-card csp-ov-concept">
        <div className="csp-ov-concept__main">
          <button
            type="button" disabled={!thumb} onClick={() => winner && openVariant(winner)} className="csp-ov-concept__thumb"
            title={thumb ? "View the winning variant" : "No stored creative for the winner"} aria-label={thumb ? "View the winning variant" : "No stored creative for the winner"}
          >
            {thumb ? <img src={thumb} alt="" loading="lazy" /> : <Zap />}
            {thumb && isVideo && <span className="csp-ov-play"><Play /></span>}
          </button>

          <div className="csp-ov-concept__body">
            <p className="csp-muted">{multi ? `Concept · batch of ${variants.length} variants` : "Concept · 1 variant"}</p>
            <h3 title={concept.concept}>{concept.concept}</h3>
            {winner && (
              <p className="csp-ov-concept__winner">
                <Trophy />
                <span>{multi ? `Winning variant · beat ${variants.length - 1} other${variants.length === 2 ? "" : "s"} in this batch` : "Only variant in this concept"}</span>
                <em title={winner.ad_names[0]}>{name(winner.ad_names[0])}</em>
              </p>
            )}
            <div className="csp-tagrow">
              {concept.format && <span className="csp-tag">{concept.format}</span>}
              <span className="csp-tag">{Math.round(share * 100)}% of month spend</span>
              {winner?.promo_offer && <PromoPill offer={winner.promo_offer} />}
              {winner?.tags?.persona && <span className="csp-tag is-accent" title="Persona (from the Insights audit)">{winner.tags.persona}</span>}
              {winner?.tags?.primary_angle && <span className="csp-tag is-warn" title="Angle (from the Insights analysis)">{winner.tags.primary_angle}</span>}
              {winner && !winner.analyzed && <span className="csp-muted">Winner not analyzed yet, so no tags</span>}
            </div>
            {siblings.length > 0 && (
              <div className="csp-ov-siblings" aria-label="Other variants in this batch">
                <span>Other variants</span>
                {siblings.map((v) => (
                  <button key={v.key} type="button" onClick={() => openVariant(v)} title={`${name(v.ad_names[0])} · ${money(v.spend, currency)}`} aria-label={`View ${name(v.ad_names[0])}`}>
                    <img src={media[v.storage_path]} alt="" loading="lazy" />
                  </button>
                ))}
                {variants.length - 1 > siblings.length && <span>+{variants.length - 1 - siblings.length}</span>}
              </div>
            )}
          </div>

          <dl className="csp-ov-concept__stats">
            <div><dt>Batch spend</dt><dd>{money(concept.spend, currency)}</dd></div>
            <div><dt>Conv.</dt><dd>{concept.conversions || "—"}</dd></div>
            <div><dt>{KPI_LABEL[kpi]}</dt><dd className={`csp-ov-tone ${cpaTone(concept.cpa, avgCpa)}`}>{concept.cpa != null ? formatKpi(kpi, concept.cpa, currency) : "—"}</dd></div>
          </dl>
        </div>

        {multi && (
          <button type="button" className="csp-ov-ad__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <span>{open ? "Hide the batch" : `See all ${variants.length} variants in this batch`}</span>
            <ChevronDown />
          </button>
        )}

        {open && (
          <ol className="csp-ov-variants">
            {variants.map((v, i) => (
              <li key={v.key} className={v.is_winner ? "is-winner is-self" : ""}>
                <span className="csp-ov-variants__rank">{v.is_winner ? <Trophy /> : i + 1}</span>
                <div className="csp-ov-variants__name">
                  <p title={v.ad_names[0]}>{name(v.ad_names[0])}</p>
                  {v.ad_names.length > 1 && <small>+{v.ad_names.length - 1} duplicate{v.ad_names.length === 2 ? "" : "s"} merged (same creative relaunched)</small>}
                </div>
                <div className="csp-ov-share" title={`${Math.round((v.spend_share || 0) * 100)}% of this batch's spend`}>
                  <span className="csp-meter"><i style={{ width: `${Math.max((v.spend_share || 0) * 100, 2)}%` }} /></span>
                  <span>{Math.round((v.spend_share || 0) * 100)}%</span>
                </div>
                <span className="csp-ov-variants__num">{money(v.spend, currency)}</span>
                <span className="csp-ov-variants__num">{v.conversions || "—"}</span>
                <span className={`csp-ov-variants__num csp-ov-tone ${cpaTone(variantKpi(v, kpi), avgCpa)}`}>{variantKpi(v, kpi) != null ? formatKpi(kpi, variantKpi(v, kpi), currency) : "—"}</span>
              </li>
            ))}
          </ol>
        )}
      </article>
    );
  }

  return (
    <article className={`cs-mc ${open ? "is-open" : ""}`}>
      {/* The winning variant leads the card: it's what the batch produced. */}
      {winner && (
        <div className={`cs-mc__winner-banner ${multi ? "" : "is-solo"}`}>
          <span className="cs-mc__winner-pill">
            <Trophy className="h-3.5 w-3.5" />
            {multi ? `Winning variant · beat ${variants.length - 1} other${variants.length === 2 ? "" : "s"} in this batch` : "Only variant in this concept"}
          </span>
          <span className="cs-mc__winner-banner-name" title={winner.ad_names[0]}>{name(winner.ad_names[0])}</span>
        </div>
      )}
      <div className="cs-mc__main">
        <button
          type="button"
          disabled={!thumb}
          onClick={() => winner && openVariant(winner)}
          className={`cs-mc__thumb ${multi ? "is-batch" : ""}`}
          title={thumb ? "View the winning variant" : "No stored creative for the winner"}
        >
          {thumb ? <img src={thumb} alt="" loading="lazy" /> : <Zap className="h-4 w-4" />}
          {thumb && isVideo && <span className="cs-mc__play"><Play className="h-3 w-3 fill-white" /></span>}
          {winner && <span className="cs-mc__thumb-badge"><Trophy className="h-2.5 w-2.5" />{multi ? "Winner" : "Only variant"}</span>}
        </button>

        <div className="cs-mc__body">
          <p className="cs-mc__eyebrow">
            <Layers className="h-3 w-3" />
            {multi ? `Concept · batch of ${variants.length} variants` : "Concept · 1 variant"}
          </p>
          <div className="cs-mc__title-row">
            <h3 title={concept.concept}>{concept.concept}</h3>
            <div className="cs-mc__chips">
              {concept.format && <span>{concept.format}</span>}
              <span>{Math.round(share * 100)}% of month spend</span>
            </div>
          </div>

          {siblings.length > 0 && (
            <div className="cs-mc__siblings" aria-label="Other variants in this batch">
              <small>Other variants</small>
              {siblings.map((v) => (
                <button key={v.key} type="button" onClick={() => openVariant(v)} title={`${name(v.ad_names[0])} · ${money(v.spend, currency)}`}>
                  <img src={media[v.storage_path]} alt="" loading="lazy" />
                </button>
              ))}
              {variants.length - 1 > siblings.length && <span>+{variants.length - 1 - siblings.length}</span>}
            </div>
          )}

          {winner && (winner.tags?.persona || winner.tags?.primary_angle || winner.promo_offer || !winner.analyzed) && (
            <div className="cs-intel-tag-row">
              {winner.promo_offer && <PromoPill offer={winner.promo_offer} />}
              {winner.tags?.persona && <span className="cs-intel-attribute-pill is-tone-2" title="Persona (from the Insights audit)">{winner.tags.persona}</span>}
              {winner.tags?.primary_angle && <span className="cs-intel-attribute-pill is-tone-1" title="Angle (from the Insights analysis)">{winner.tags.primary_angle}</span>}
              {!winner.analyzed && <span className="text-[11px] text-neutral-500">Winner not analyzed yet, so no tags</span>}
            </div>
          )}
        </div>

        <dl className="cs-mc__stats">
          <div><dt>Batch spend</dt><dd>{money(concept.spend, currency)}</dd></div>
          <div><dt>Conv.</dt><dd>{concept.conversions || "—"}</dd></div>
          <div><dt>{KPI_LABEL[kpi]}</dt><dd className={cpaTone(concept.cpa, avgCpa)}>{concept.cpa != null ? formatKpi(kpi, concept.cpa, currency) : "—"}</dd></div>
        </dl>
      </div>

      {multi && (
        <button type="button" className="cs-mc__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Hide the batch" : `See all ${variants.length} variants in this batch`}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}

      {open && (
        <ol className="cs-mc__variants">
          {variants.map((v, i) => (
            <li key={v.key} className={v.is_winner ? "is-winner" : ""}>
              <span className="cs-mc__rank">{v.is_winner ? <Trophy className="h-3.5 w-3.5" /> : i + 1}</span>
              <div className="cs-mc__variant-name">
                <p title={v.ad_names[0]}>{name(v.ad_names[0])}</p>
                {v.ad_names.length > 1 && <small>+{v.ad_names.length - 1} duplicate{v.ad_names.length === 2 ? "" : "s"} merged (same creative relaunched)</small>}
              </div>
              <div className="cs-mc__share" title={`${Math.round((v.spend_share || 0) * 100)}% of this batch's spend`}>
                <i style={{ width: `${Math.max((v.spend_share || 0) * 100, 2)}%` }} />
                <span>{Math.round((v.spend_share || 0) * 100)}%</span>
              </div>
              <span className="cs-mc__num">{money(v.spend, currency)}</span>
              <span className="cs-mc__num">{v.conversions || "—"}</span>
              <span className={`cs-mc__num ${cpaTone(variantKpi(v, kpi), avgCpa)}`}>{variantKpi(v, kpi) != null ? formatKpi(kpi, variantKpi(v, kpi), currency) : "—"}</span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}
ConceptCard.propTypes = {
  concept: PropTypes.object.isRequired, monthSpend: PropTypes.number.isRequired, avgCpa: PropTypes.number,
  media: PropTypes.object.isRequired, token: PropTypes.string, onPreview: PropTypes.func.isRequired,
};

// ── What's winning, month by month ───────────────────────────────────────────
// Months run along the bottom; each month has one bar per value of the chosen
// tag (how many of that month's winning concepts carried it), so no bar mixes
// months. Winners without the tag (not analyzed yet) are left out. The same
// counts can be drawn as one line per value instead. Hovering a bar (or a
// line's point) lists that value's winning concepts for the month; hovering a
// month name under the chart shows the month's overview.

/** Values of the chosen tag that get their own bars, one series colour each (ranked over six months). */
const TREND_TOP = SERIES_COLORS.length;
/** Winning concepts named in a bar's hover card before "+N more". */
const TIP_CONCEPTS = 6;
/** Winning concepts listed under a ranked value before "Show more". */
const WINNERS_SHOWN = 6;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Grid view: how many values get a cell, and how many winners a cell's popup lists before "View more". */
const GRID_TOP = 12;
const CELL_WINNERS = 3;
/** "2026-11" → "Nov". */
const shortMonth = (month) => {
  const d = new Date(`${String(month || "").slice(0, 7)}-01T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? String(month || "") : d.toLocaleDateString(undefined, { month: "short", timeZone: "UTC" });
};

/** Hover label inside a grid cell's chart: the month and its wins. */
function CellTip({ active, payload }) {
  const point = active && payload?.[0]?.payload;
  if (!point) return null;
  return <div className="csp-ov-wcell__tip"><strong>{point.label}</strong>{plural(point.wins, "win")}</div>;
}
CellTip.propTypes = { active: PropTypes.bool, payload: PropTypes.array };

/**
 * Grid view: one small card per value (persona, angle, hook style…) with its
 * wins per launch month as a filled line. Hovering a card (or pressing it)
 * opens a popup with what the ranked list shows when a row is opened: the
 * value's winning concepts, biggest spenders first.
 */
function WinnersGrid({ cells, max, dim, showDescriptions, winnersByValue, media, token, onOpen, opening }) {
  const currency = useCurrency();
  // The value whose popup is open, and whether it lists every winner.
  const [openValue, setOpenValue] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const timers = useRef({ open: null, close: null });
  const anchors = useRef(new Map());
  const clear = () => { clearTimeout(timers.current.open); clearTimeout(timers.current.close); };
  useEffect(() => clear, []);
  const show = (value) => { setOpenValue(value); setShowAll(false); };
  // A short wait before opening, so crossing the grid does not flash every popup.
  const enter = (value) => { clear(); if (openValue !== value) timers.current.open = setTimeout(() => show(value), openValue ? 90 : 240); };
  // Leaving waits a moment: the mouse may be on its way into the popup.
  const leave = () => { clear(); timers.current.close = setTimeout(() => setOpenValue(null), 220); };

  return (
    <div className="csp-ov-wcells">
      {cells.map((cell, index) => {
        const winners = winnersByValue.get(cell.value) || [];
        const isOpen = openValue === cell.value;
        const gradient = `cs-mr-cell-${index}`;
        return (
          <Popover key={cell.value} open={isOpen} onOpenChange={(next) => { if (!next) { clear(); setOpenValue(null); } }}>
            <PopoverAnchor asChild>
              <div
                ref={(el) => { if (el) anchors.current.set(cell.value, el); else anchors.current.delete(cell.value); }}
                className={cn("csp-ov-wcell", isOpen && "is-open")} role="button" tabIndex={0} aria-expanded={isOpen} aria-haspopup="dialog"
                onMouseEnter={() => enter(cell.value)} onMouseLeave={leave}
                onClick={() => { clear(); show(cell.value); }}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); clear(); if (isOpen) setOpenValue(null); else show(cell.value); } }}
              >
                <div className="csp-ov-wcell__head">
                  <i className="csp-ov-swatch" style={{ background: cell.color }} aria-hidden="true" />
                  <span className="csp-ov-wcell__name" title={cell.value}>{cell.value}</span>
                </div>
                {showDescriptions && cell.description && <p className="csp-ov-wcell__desc" title={cell.description}>{cell.description}</p>}
                <p className="csp-ov-wcell__facts">{plural(cell.wins, "winning concept")} · {money(cell.winning_spend, currency)}</p>
                <div className="csp-ov-wcell__chart" role="img" aria-label={`${cell.value}: ${cell.points.map((p) => `${p.short} ${p.wins}`).join(", ")}`}>
                  <ResponsiveContainer width="100%" height={146}>
                    <AreaChart data={cell.points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer={false}>
                      <defs>
                        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={cell.color} stopOpacity={0.34} />
                          <stop offset="100%" stopColor={cell.color} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} stroke="#e7e5e4" strokeDasharray="2 3" />
                      <XAxis dataKey="short" interval={0} tickLine={false} axisLine={{ stroke: "#d6d3d1" }} tick={{ fontSize: 10.5, fill: "#78716c" }} tickMargin={4} />
                      <YAxis width={24} allowDecimals={false} domain={[0, max]} tickCount={Math.min(max, 4) + 1} tickLine={false} axisLine={{ stroke: "#d6d3d1" }} tick={{ fontSize: 10.5, fill: "#78716c" }} />
                      <Tooltip content={<CellTip />} cursor={{ stroke: cell.color, strokeOpacity: 0.35 }} isAnimationActive={false} />
                      <Area type="monotone" dataKey="wins" stroke={cell.color} strokeWidth={2.25} fill={`url(#${gradient})`} isAnimationActive={false}
                        dot={{ r: 2.5, fill: "#fff", stroke: cell.color, strokeWidth: 1.75 }} activeDot={{ r: 4, fill: "#fff", stroke: cell.color, strokeWidth: 2 }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </PopoverAnchor>
            <PopoverContent
              side="right" align="start" sideOffset={10} collisionPadding={16} className="csp-scope csp-ov-cellpop"
              onOpenAutoFocus={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()}
              onInteractOutside={(e) => { if (anchors.current.get(cell.value)?.contains(e.target)) e.preventDefault(); }}
              onMouseEnter={clear} onMouseLeave={leave} onWheel={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()}
            >
              <header className="csp-ov-cellpop__head">
                <p className="csp-ov-cellpop__title"><i className="csp-ov-swatch" style={{ background: cell.color }} aria-hidden="true" />{cell.value}</p>
                {cell.description && <p className="csp-ov-cellpop__desc">{cell.description}</p>}
                <span className="csp-factline"><span>{plural(cell.wins, "winning concept")}</span><span>{money(cell.winning_spend, currency)} on the winners</span></span>
              </header>
              {winners.length > 0 ? (
                <CsScrollArea className="csp-ov-cellpop__scroll">
                  <div className="csp-ov-cellpop__list">
                    {(showAll ? winners : winners.slice(0, CELL_WINNERS)).map((w) => (
                      <TestedConcept
                        key={`${w.month}|${w.concept.key}`} compact concept={w.concept} monthLabel={w.month} avgKpi={w.avg}
                        media={media} token={token} onOpen={onOpen} opening={opening}
                      />
                    ))}
                  </div>
                </CsScrollArea>
              ) : <p className="csp-muted">No winning concepts to list for this {dim.label.toLowerCase()}.</p>}
              {winners.length > CELL_WINNERS && (
                <button type="button" className="csp-btn is-quiet is-small csp-ov-cellpop__more" aria-expanded={showAll} onClick={() => setShowAll((all) => !all)}>
                  {showAll ? "View fewer" : `View ${winners.length - CELL_WINNERS} more`}
                  <ChevronDown className={showAll ? "rotate-180" : ""} />
                </button>
              )}
            </PopoverContent>
          </Popover>
        );
      })}
    </div>
  );
}
WinnersGrid.propTypes = {
  cells: PropTypes.array.isRequired, max: PropTypes.number.isRequired, dim: PropTypes.object.isRequired, showDescriptions: PropTypes.bool,
  winnersByValue: PropTypes.instanceOf(Map).isRequired, media: PropTypes.object.isRequired, token: PropTypes.string,
  onOpen: PropTypes.func.isRequired, opening: PropTypes.string,
};

/** "2026-11-20" → "Nov 20, 2026". */
function fmtDay(iso) {
  const d = new Date(`${String(iso || "").slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** Hover card for a month name: its winners by value (count and the winners' spend), then the month's own numbers. */
function MonthTip({ row, series, kpi, dim }) {
  const currency = useCurrency();
  const items = series
    .map((s) => ({ ...s, count: row[s.key] || 0, spend: row.spendBy[s.key] || 0 }))
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count || b.spend - a.spend);
  const leftOut = [row.others > 0 && `${row.others} with other ${dim.plural}`, row.untagged > 0 && `${row.untagged} without a tag`].filter(Boolean);
  return (
    <div className="csp-ov-trend__tip">
      <p className="csp-ov-trend__tiphead"><strong>{row.label}</strong>{row.isCurrent ? <span> · month so far</span> : null}</p>
      <p className="csp-ov-trend__tipmeta">{plural(row.winners, "winning concept")}</p>
      {items.length > 0 ? (
        <ul>
          {items.map((s) => (
            <li key={s.key}><i style={{ background: s.color }} /><span>{s.label}</span><strong>{s.count}</strong><em>{money(s.spend, currency)}</em></li>
          ))}
        </ul>
      ) : <p className="csp-ov-trend__tipmeta">None of the charted {dim.plural} won this month.</p>}
      {leftOut.length > 0 && <p className="csp-ov-trend__tipmeta">Not charted: {leftOut.join(", ")}</p>}
      <p className="csp-ov-trend__tipfoot">
        Everything launched: {money(row.spend, currency)} · {(row.conversions || 0).toLocaleString()} conv. · {KPI_LABEL[kpi]} {row.kpi != null ? formatKpi(kpi, row.kpi, currency) : "—"}
      </p>
      <p className="csp-ov-trend__tipclick">Click to open {row.label} below</p>
    </div>
  );
}
MonthTip.propTypes = { row: PropTypes.object.isRequired, series: PropTypes.array.isRequired, kpi: PropTypes.string.isRequired, dim: PropTypes.object.isRequired };

/** Hover card for one bar (or one point of a line): that value's winning concepts in that month. */
function ValueTip({ row, series }) {
  const currency = useCurrency();
  const concepts = row.conceptsBy[series.key] || [];
  const more = concepts.length - TIP_CONCEPTS;
  return (
    <div className="csp-ov-trend__tip is-compact">
      <p className="csp-ov-trend__tiphead"><i style={{ background: series.color }} /><strong>{series.label}</strong></p>
      <p className="csp-ov-trend__tipmeta">{row.label} · {plural(concepts.length, "winning concept")} · {money(row.spendBy[series.key] || 0, currency)}</p>
      <ul>
        {concepts.slice(0, TIP_CONCEPTS).map((c) => <li key={c.key}><span>{c.name}{c.ad && c.ad !== c.name && <small title={c.ad}>{c.ad}</small>}</span><em>{money(c.spend, currency)}</em></li>)}
      </ul>
      {more > 0 && <p className="csp-ov-trend__tipmeta">+{more} more</p>}
    </div>
  );
}
ValueTip.propTypes = { row: PropTypes.object.isRequired, series: PropTypes.object.isRequired };

function WinnersByMonth({ review, dimension, setDimension, token, winnersActive, onPickMonth, media, onOpen, opening }) {
  const kpi = useKpi();
  const currency = useCurrency();
  // Bars (one per value in each month), lines (one per value across the months),
  // or a grid: one small chart per value, which also stands in for the ranked list.
  const [chartType, setChartType] = useState("grid");
  // The hover card: { kind: "month" | "value", row, series, x, y }, placed inside the plot.
  const [tip, setTip] = useState(null);
  const plotRef = useRef(null);
  // Values switched off from the legend; each keeps its colour (colour follows rank).
  const [hidden, setHidden] = useState(() => new Set());
  const [open, setOpen] = useState(null);
  // The ranked value whose winners all show (a long list starts at WINNERS_SHOWN).
  const [showAllFor, setShowAllFor] = useState(null);
  const dim = DIMENSIONS.find((d) => d.key === dimension) || DIMENSIONS[0];
  const ranked = useMemo(() => review.leaderboard?.[dimension] || [], [review, dimension]);
  const descriptions = review.descriptions?.[dimension] || {};
  const monthsOldestFirst = useMemo(() => [...review.months].reverse(), [review]);
  const currentMonth = String(review.window_end || "").slice(0, 7);

  // Every winning variant (the winner of each concept), by launch month.
  const winnersByMonth = useMemo(() => monthsOldestFirst.map((m) => ({
    month: m,
    winners: m.concepts.map((c) => ({ concept: c, winner: c.variants.find((v) => v.is_winner) })).filter((x) => x.winner),
  })), [monthsOldestFirst]);

  // One row per month: a count per charted value, the winners' spend behind each,
  // the winning concepts behind each, what was left out, and the month's blended numbers.
  const { series, data, colorOf, leftOut } = useMemo(() => {
    const top = ranked.slice(0, TREND_TOP);
    const named = top.map((r, i) => ({ key: `v${i}`, label: r.value, color: SERIES_COLORS[i] }));
    const keyOf = new Map(top.map((r, i) => [r.value, `v${i}`]));
    const left = { notAnalyzed: 0, noTag: 0 };
    const rows = winnersByMonth.map(({ month, winners }) => {
      const totals = monthTotals(month);
      const row = {
        month: month.month, label: month.label, isCurrent: month.month === currentMonth,
        winners: winners.length, others: 0, untagged: 0, spendBy: {}, conceptsBy: {},
        spend: totals.spend, conversions: totals.conversions, kpi: kpiFromTotals(kpi, totals),
      };
      for (const s of named) { row[s.key] = 0; row.spendBy[s.key] = 0; row.conceptsBy[s.key] = []; }
      for (const { concept, winner } of winners) {
        const value = winner.tags?.[dimension];
        if (!value) {
          row.untagged += 1;
          if (winner.analyzed) left.noTag += 1; else left.notAnalyzed += 1;
          continue;
        }
        const key = keyOf.get(value);
        if (!key) { row.others += 1; continue; }
        row[key] += 1;
        row.spendBy[key] += winner.spend || 0;
        row.conceptsBy[key].push({ key: concept.key, name: concept.concept || creativeName(winner.ad_names?.[0], token) || "Unnamed concept", ad: creativeName(winner.ad_names?.[0], token) || "", spend: winner.spend || 0 });
      }
      for (const s of named) row.conceptsBy[s.key].sort((a, b) => b.spend - a.spend);
      return row;
    });
    return {
      series: named, data: rows, leftOut: left,
      colorOf: (value) => (keyOf.has(value) ? SERIES_COLORS[top.findIndex((r) => r.value === value)] : OTHER.color),
    };
  }, [ranked, winnersByMonth, dimension, kpi, currentMonth, token]);

  // The winning concepts behind each ranked value, for the list under the chart:
  // each with its launch month and that month's blended number to compare against.
  const winnersByValue = useMemo(() => {
    const map = new Map();
    for (const { month, winners } of winnersByMonth) {
      const avg = kpiFromTotals(kpi, monthTotals(month));
      for (const { concept, winner } of winners) {
        const value = winner.tags?.[dimension];
        if (!value) continue;
        const list = map.get(value) || [];
        list.push({ month: month.label, concept: conceptStats(concept, kpi), avg, spend: winner.spend });
        map.set(value, list);
      }
    }
    for (const list of map.values()) list.sort((a, b) => b.spend - a.spend);
    return map;
  }, [winnersByMonth, dimension, kpi]);

  // Grid view: every ranked value's wins per launch month (not only the charted
  // six), on one shared scale so the cards compare at a glance.
  const { cells, cellMax } = useMemo(() => {
    const list = ranked.slice(0, GRID_TOP).map((r) => ({
      ...r, color: colorOf(r.value), description: descriptions[r.value] || "",
      points: winnersByMonth.map(({ month, winners }) => ({
        label: month.label, short: shortMonth(month.month),
        wins: winners.filter(({ winner }) => winner.tags?.[dimension] === r.value).length,
      })),
    }));
    return { cells: list, cellMax: Math.max(2, ...list.flatMap((cell) => cell.points.map((p) => p.wins))) };
  }, [ranked, winnersByMonth, dimension, colorOf, descriptions]);
  const gridView = chartType === "grid";

  const anyWinners = data.some((row) => row.winners > 0);
  const anyTagged = data.some((row) => series.some((s) => row[s.key] > 0));
  const visible = series.filter((s) => !hidden.has(s.key));
  const toggle = (key) => setHidden((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  // Cards sit above the thing hovered, kept inside the plot's width.
  const showTip = (next) => {
    const width = plotRef.current?.clientWidth || 0;
    const half = next.kind === "month" ? 180 : 140;
    setTip({ ...next, x: width ? Math.max(Math.min(half, width / 2), Math.min(width - half, next.x)) : next.x });
  };
  const hideTip = () => setTip(null);
  const tickLabel = (label) => (data.find((r) => r.label === label)?.isCurrent ? `${label} (so far)` : label);
  const moreValues = Math.max(0, ranked.length - TREND_TOP);

  const winnerRule = review.kpi === "roas" ? "the variant with the best ROAS among those that got real spend" : "the variant that spent the most";
  const description = (
    <>
      Each concept is a batch of variants, and its winner is {winnerRule}. Every month gets one bar per {dim.label.toLowerCase()}: how many of the concepts launched that month it won. Hover a bar for its winning concepts, or a month name for the month&apos;s overview; click either to open the month below.
      {kpi === "roas" && review.kpi !== "roas" ? " This account now optimizes for ROAS: refresh the review to pick winners by ROAS." : ""}
    </>
  );

  const monthTick = ({ x, y, payload }) => {
    const row = data.find((r) => r.label === payload.value);
    return (
      <g
        className="csp-ov-trend__month"
        onMouseEnter={row ? () => showTip({ kind: "month", row, x, y: y - 4 }) : undefined} onMouseLeave={hideTip}
        onClick={row ? () => onPickMonth(row.month) : undefined}
      >
        <rect x={x - 48} y={y - 2} width={96} height={24} fill="transparent" />
        <text x={x} y={y} dy={13} textAnchor="middle" fontSize={12} fill="#57534e">{tickLabel(payload.value)}</text>
      </g>
    );
  };
  // A line's point: hovering one with wins lists them, like a bar.
  const renderPoint = (s, point) => {
    const cx = point.cx, cy = point.cy, payload = point.payload, index = point.index;
    if (cx == null || cy == null) return null;
    const count = payload[s.key] || 0;
    return (
      <g
        key={`${s.key}-${index}`} className="csp-ov-trend__point"
        onMouseEnter={count ? () => showTip({ kind: "value", row: payload, series: s, x: cx, y: cy - 6 }) : undefined} onMouseLeave={count ? hideTip : undefined}
        onClick={() => onPickMonth(payload.month)}
      >
        <circle cx={cx} cy={cy} r={10} fill="transparent" />
        <circle cx={cx} cy={cy} r={count ? 4 : 3} fill="#fff" stroke={s.color} strokeWidth={2} />
      </g>
    );
  };

  const chart = (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={data} margin={{ top: 16, right: 12, bottom: 0, left: 8 }} barCategoryGap="18%" barGap={3} accessibilityLayer={false}>
        {/* No grid line along the top value, only the ones below it. */}
        <CartesianGrid
          vertical={false} stroke="#e7e5e4"
          horizontal={({ key, offset, x1, y1, x2, y2 }) => (y1 <= (offset?.top ?? 16) + 1 ? <g key={key} /> : <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#e7e5e4" />)}
        />
        <XAxis dataKey="label" interval={0} tickLine={false} axisLine={{ stroke: "#d6d3d1" }} tick={monthTick} />
        <YAxis
          yAxisId="wins" allowDecimals={false} tickLine={false} axisLine={{ stroke: "#d6d3d1" }} tick={{ fontSize: 11, fill: "#78716c" }}
          label={{ value: "Winning concepts", angle: -90, position: "insideLeft", offset: 12, style: { fontSize: 11.5, fill: "#78716c", textAnchor: "middle" } }}
        />
        {chartType === "bar" ? visible.map((s) => (
          <Bar
            key={s.key} yAxisId="wins" dataKey={s.key} name={s.label} fill={s.color} maxBarSize={30} radius={[4, 4, 0, 0]} isAnimationActive={false}
            onMouseEnter={(bar) => bar?.payload && showTip({ kind: "value", row: bar.payload, series: s, x: bar.x + bar.width / 2, y: bar.y })}
            onMouseLeave={hideTip}
            onClick={(bar) => bar?.payload && onPickMonth(bar.payload.month)}
          />
        )) : visible.map((s) => (
          <Line key={s.key} yAxisId="wins" type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2.5} isAnimationActive={false} dot={(point) => renderPoint(s, point)} activeDot={false} />
        ))}
      </ComposedChart>
    </ResponsiveContainer>
  );

  return (
    <PaperSection id="cs-ov-winners" title="What's winning, month by month" description={description}>
      <div className="csp-card csp-ov-chart csp-ov-trend">
        <div className="csp-ov-trend__head">
          <h3 className="csp-subhead">Winning concepts per launch month by {dim.label.toLowerCase()}</h3>
          <Select value={dimension} onValueChange={(value) => { setDimension(value); setOpen(null); setHidden(new Set()); setTip(null); }}>
            <SelectTrigger className="csp-pick csp-ov-trend__by" aria-label="Group winning concepts by"><SelectValue /></SelectTrigger>
            <SelectContent className="cs-select-content bg-white">
              {DIMENSIONS.map((d) => <SelectItem key={d.key} value={d.key}>{d.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="csp-ov-trend__type" role="group" aria-label="Chart type">
            {[["grid", "Grid: one chart per value", GridIcon], ["bar", "Bar chart", ChartColumn], ["line", "Line chart", ChartLine]].map(([key, label, Icon]) => (
              <button key={key} type="button" aria-pressed={chartType === key} aria-label={label} title={label} onClick={() => { setChartType(key); setTip(null); }}><Icon /></button>
            ))}
          </div>
        </div>
        {!anyWinners ? (
          <p className="csp-muted">No winning variants in the last six months yet.</p>
        ) : !anyTagged ? (
          <p className="csp-muted">No winners carry a {dim.label.toLowerCase()} tag yet. Tags come from Insights analysis, which covers each account&apos;s top spenders.</p>
        ) : gridView ? (
          <WinnersGrid
            cells={cells} max={cellMax} dim={dim} showDescriptions={dimension === "persona"} winnersByValue={winnersByValue}
            media={media} token={token} onOpen={onOpen} opening={opening}
          />
        ) : (
          <>
            <div className="csp-ov-legend is-chart csp-ov-trend__legend" aria-label="Chart legend">
              {series.map((s) => {
                const off = hidden.has(s.key);
                return (
                  <button key={s.key} type="button" aria-pressed={!off} onClick={() => toggle(s.key)} className={off ? "is-off" : undefined} title={off ? "Show on the chart" : "Hide from the chart"}>
                    <i style={{ background: s.color }} />{s.label}
                  </button>
                );
              })}
            </div>
            <div ref={plotRef} className="csp-ov-trend__plot" role="img" aria-label={`Winning concepts per launch month by ${dim.plural}`} onMouseLeave={hideTip}>
              {chart}
              {tip && (
                <div className="csp-ov-trend__float" style={{ left: tip.x, top: tip.y }}>
                  {tip.kind === "month" ? <MonthTip row={tip.row} series={series} kpi={kpi} dim={dim} /> : <ValueTip row={tip.row} series={tip.series} />}
                </div>
              )}
            </div>
          </>
        )}
        {gridView && anyTagged && (
          <p className="csp-muted csp-ov-foot">
            Each card is one {dim.label.toLowerCase()}: its winning concepts per launch month, all on the same scale. Hover or press a card for the concepts behind it.
            {ranked.length > GRID_TOP ? ` The ${GRID_TOP} with the most wins are shown.` : ""}
          </p>
        )}
        {!gridView && anyTagged && moreValues > 0 && (
          <p className="csp-muted csp-ov-foot">
            The {TREND_TOP} {dim.plural} with the most wins are charted; {plural(moreValues, `less common ${dim.label.toLowerCase()}`)} {moreValues === 1 ? "isn't" : "aren't"}. The ranked list below has more.
          </p>
        )}
        {anyWinners && (leftOut.notAnalyzed > 0 || leftOut.noTag > 0) && (
          <p className="csp-muted csp-ov-foot">
            Left out: {[leftOut.notAnalyzed > 0 && `${plural(leftOut.notAnalyzed, "winning variant")} not analyzed yet`, leftOut.noTag > 0 && `${leftOut.noTag} analyzed without a ${dim.label.toLowerCase()} tag`].filter(Boolean).join(", and ")}.
            {leftOut.notAnalyzed > 0 && !winnersActive ? " Insights only analyzes your top spenders, so Refresh Review analyzes the remaining winners (the Monday refresh does too)." : ""}
          </p>
        )}
      </div>

      {/* The grid's cards open the same winners, so the ranked list would repeat them. */}
      {!gridView && ranked.length > 0 && (
        <div className="csp-card csp-ov-rank">
          <h3 className="csp-subhead">Most winning {dim.plural}, six-month total</h3>
          <p className="csp-muted csp-ov-rank__note">Ranked by number of winning concepts, with ties broken by spend on the winners. Inside each {dim.label.toLowerCase()}, its winning concepts are sorted by spend, highest first.</p>
          <ul className="csp-list">
            {ranked.slice(0, LEADERBOARD_TOP).map((r, index) => {
              const winners = winnersByValue.get(r.value) || [];
              const isOpen = open === r.value;
              return (
                <li key={r.value} className={`csp-item ${isOpen ? "is-open" : ""}`}>
                  <button type="button" className="csp-item__head" onClick={() => setOpen(isOpen ? null : r.value)} aria-expanded={isOpen}>
                    <span className="csp-ov-rank__index">{index + 1}</span>
                    <i className="csp-ov-swatch" style={{ background: colorOf(r.value) }} aria-hidden="true" />
                    <span className="csp-item__main">
                      <span className="csp-item__title" title={r.value}>{r.value}</span>
                      {descriptions[r.value] && <span className="csp-item__desc">{descriptions[r.value]}</span>}
                    </span>
                    <span className="csp-factline"><span>{plural(r.wins, "winning concept")}</span><span>{money(r.winning_spend, currency)} on the winners</span></span>
                    <ChevronDown className="csp-item__chevron" />
                  </button>
                  {isOpen && winners.length > 0 && (
                    <div className="csp-ov-rank__winners">
                      {(showAllFor === r.value ? winners : winners.slice(0, WINNERS_SHOWN)).map((w) => (
                        <TestedConcept
                          key={`${w.month}|${w.concept.key}`} compact concept={w.concept} monthLabel={w.month} avgKpi={w.avg}
                          media={media} token={token} onOpen={onOpen} opening={opening}
                        />
                      ))}
                      {winners.length > WINNERS_SHOWN && (
                        <button type="button" className="csp-btn is-quiet" aria-expanded={showAllFor === r.value} onClick={() => setShowAllFor(showAllFor === r.value ? null : r.value)}>
                          {showAllFor === r.value ? "Show fewer" : `Show ${winners.length - WINNERS_SHOWN} more winning concepts`}
                          <ChevronDown className={showAllFor === r.value ? "rotate-180" : ""} />
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </PaperSection>
  );
}
WinnersByMonth.propTypes = {
  review: PropTypes.object.isRequired, dimension: PropTypes.string.isRequired, setDimension: PropTypes.func.isRequired,
  token: PropTypes.string, winnersActive: PropTypes.bool, onPickMonth: PropTypes.func.isRequired,
  media: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired, opening: PropTypes.string,
};

// ── Concepts tested ──────────────────────────────────────────────────────────
// One card per concept, led by its winning variant (the map's ad card: creative,
// name, numbers, tags), with the rest of the batch folded under "Winner · beat
// N other variants". Every ad opens the Insights drawer.

function ConceptsTested({ month, media, token, windowEnd, reviewKpi, onOpen, opening }) {
  const [sortKey, setSortKey] = useState("spend");
  const [showSmall, setShowSmall] = useState(false);
  const kpi = useKpi();
  const currency = useCurrency();
  const CONCEPT_SORTS = useMemo(() => conceptSorts(kpi), [kpi]);
  const concepts = useMemo(() => month.concepts.map((c) => conceptStats(c, kpi)), [month, kpi]);
  const totals = useMemo(() => {
    const t = monthTotals(month);
    return { spend: t.spend, avg: kpiFromTotals(kpi, t) };
  }, [month, kpi]);
  const sorted = useMemo(() => [...concepts].sort(CONCEPT_SORTS[sortKey].by), [concepts, sortKey, CONCEPT_SORTS]);
  const smallTestSpend = minInCurrency(SMALL_TEST_SPEND, currency);
  const main = sorted.filter((c) => c.spend >= smallTestSpend);
  const small = sorted.filter((c) => c.spend < smallTestSpend);
  // A month of nothing but small tests still shows them.
  const visible = main.length === 0 || showSmall ? sorted : main;
  const variantCount = concepts.reduce((s, c) => s + c.variants.length, 0);
  const winnerRule = reviewKpi === "roas" ? "the best ROAS among the variants that got real spend" : "the one Meta put the most spend behind";

  return (
    <PaperSection
      id="cs-ov-concepts" title={`Concepts tested in ${month.label}`}
      description={<>Each concept is a batch of variants (different hooks, edits or cuts) testing one idea. A card leads with the winning variant, {winnerRule}; open the bar under it for the variants it beat. Click any ad for its full breakdown.{windowEnd ? ` Numbers are lifetime to date, through ${fmtDay(windowEnd)}.` : ""}</>}
      actions={concepts.length > 1 ? (
        <Select value={sortKey} onValueChange={setSortKey}>
          <SelectTrigger className="csp-pick" aria-label="Sort concepts"><span><span className="csp-pick__prefix">Sort</span><SelectValue /></span></SelectTrigger>
          <SelectContent className="cs-select-content bg-white">
            {Object.entries(CONCEPT_SORTS).map(([key, s]) => <SelectItem key={key} value={key}>{s.label}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : undefined}
    >
      {concepts.length === 0 ? (
        <p className="csp-muted">No concepts launched in {month.label}{token ? ` with "${token}" in the name` : ""}.</p>
      ) : (
        <div className="csp-ov-concepts">
          <PaperFacts className="csp-ov-ct-summary" items={[
            plural(concepts.length, "concept"), plural(variantCount, "variant"), `${money(totals.spend, currency)} spend`,
            totals.avg != null && `${KPI_LABEL[kpi]} ${formatKpi(kpi, totals.avg, currency)} across the month`,
          ]} />
          <div className="csp-ov-tc-grid">
            {visible.map((c) => (
              <TestedConcept key={c.key} concept={c} monthSpend={totals.spend} avgKpi={totals.avg} media={media} token={token} onOpen={onOpen} opening={opening} />
            ))}
          </div>
          {main.length > 0 && small.length > 0 && (
            <button type="button" className="csp-btn is-quiet" aria-expanded={showSmall} onClick={() => setShowSmall((s) => !s)}>
              {showSmall ? "Hide small tests" : `Show ${small.length} small test${small.length === 1 ? "" : "s"} under ${money(smallTestSpend, currency)}`}
              <ChevronDown className={showSmall ? "rotate-180" : ""} />
            </button>
          )}
        </div>
      )}
    </PaperSection>
  );
}
ConceptsTested.propTypes = {
  month: PropTypes.object.isRequired, media: PropTypes.object.isRequired, token: PropTypes.string,
  windowEnd: PropTypes.string, reviewKpi: PropTypes.string, onOpen: PropTypes.func.isRequired, opening: PropTypes.string,
};

/**
 * One concept, led by its winning variant: creative, name, numbers and tags,
 * then the variants it beat folded under the toggle. `compact` is the smaller
 * card in the ranked list, which names the launch month instead of the
 * concept's totals. `concept` comes through conceptStats.
 */
function TestedConcept({ concept, monthSpend = null, avgKpi = null, media, token, onOpen, opening = null, monthLabel = null, compact = false }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const [open, setOpen] = useState(false);
  const bySpend = useMemo(() => [...concept.variants].sort((a, b) => b.spend - a.spend), [concept]);
  const winner = bySpend.find((v) => v.is_winner) || null;
  // No winner picked (nothing got real spend): the top spender leads.
  const lead = winner || bySpend[0];
  if (!lead) return null;
  const others = bySpend.filter((v) => v !== lead);
  const thumb = lead.storage_path ? media[lead.storage_path] : null;
  const value = variantKpi(lead, kpi);
  const title = [concept.concept, lead.label].filter(Boolean).join(" · ") || creativeName(lead.ad_names[0], token);
  const leadOpening = opening != null && opening === lead.ad_ids[0];
  const share = monthSpend > 0 ? Math.round((concept.spend / monthSpend) * 100) : null;
  const openTitle = lead.analyzed ? "Open this ad's full breakdown" : "Not analyzed yet: view the creative";

  return (
    <article className={cn("csp-ov-ad csp-ov-tc", compact && "is-compact")}>
      <div className="csp-ov-ad__main">
        <button type="button" className={cn("csp-ov-ad__thumb", winner && "is-winner")} onClick={() => onOpen(lead, concept)} title={openTitle} aria-label={`Open ${title}`}>
          {leadOpening ? <Loader2 className="h-4 w-4 animate-spin" /> : thumb ? <img src={thumb} alt="" loading="lazy" /> : <Zap />}
          {!leadOpening && thumb && isVideoVariant(lead, concept) && <span className="csp-ov-play"><Play /></span>}
        </button>
        <div className="csp-ov-ad__body">
          <button type="button" className="csp-ov-ad__name" title={lead.ad_names[0]} onClick={() => onOpen(lead, concept)}>{title}</button>
          <span className="csp-factline">
            <span>{money(lead.spend, currency)}</span>
            <span>{lead.conversions || "No"} conv.</span>
            <span className={cn("csp-ov-tone", kpiTone(kpi, value, avgKpi))}>{KPI_LABEL[kpi]} {value != null ? formatKpi(kpi, value, currency) : "—"}</span>
          </span>
          <div className="csp-tagrow">
            {winner && <span className="csp-tag is-good csp-ov-tc__win"><Trophy />Winner</span>}
            {monthLabel && <span className="csp-tag">Launched {monthLabel}</span>}
            {lead.promo_offer && <PromoPill offer={lead.promo_offer} />}
            {concept.format && <span className="csp-tag" title="Format">{concept.format}</span>}
            {lead.tags?.persona && <span className="csp-tag" title="Persona">{lead.tags.persona}</span>}
            {lead.tags?.primary_angle && <span className="csp-tag" title="Angle, as Insights tagged this ad">{lead.tags.primary_angle}</span>}
            {!compact && lead.tags?.hook_style && <span className="csp-tag" title="Hook style">{lead.tags.hook_style}</span>}
            {lead.ad_ids.length > 1 && <span className="csp-tag is-outline" title="The same creative relaunched under other ad names, counted once">{lead.ad_ids.length} ads merged</span>}
            {!lead.analyzed && <span className="csp-tag is-outline" title="Refresh Review analyzes the winners Insights skipped">Not analyzed yet</span>}
          </div>
          {!compact && others.length > 0 && (
            <p className="csp-ov-tc__concept">
              Whole concept: {money(concept.spend, currency)}{share != null ? ` (${share}% of the month)` : ""} · {concept.conversions || "no"} conv. · {KPI_LABEL[kpi]}{" "}
              <span className={cn("csp-ov-tone", kpiTone(kpi, concept.cpa, avgKpi))}>{concept.cpa != null ? formatKpi(kpi, concept.cpa, currency) : "—"}</span>
            </p>
          )}
        </div>
      </div>
      {others.length > 0 && (
        <button type="button" className="csp-ov-ad__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span>
            {winner ? <Trophy /> : null}
            {winner ? `Winner · beat ${plural(others.length, "other variant")}` : `Top spender · ${plural(others.length, "other variant")}, no winner picked`}
          </span>
          <ChevronDown />
        </button>
      )}
      {open && (
        <ol className="csp-ov-variants csp-ov-tc__variants">
          {others.map((v) => {
            const url = v.storage_path ? media[v.storage_path] : null;
            const vk = variantKpi(v, kpi);
            const loading = opening != null && opening === v.ad_ids[0];
            return (
              <li key={v.key}>
                <button type="button" className="csp-ov-tc__variant" onClick={() => onOpen(v, concept)} title={v.analyzed ? "Open this ad's full breakdown" : "Not analyzed yet: view the creative"}>
                  <span className="csp-ov-variants__thumb">
                    {loading ? <Loader2 className="animate-spin" /> : url ? <img src={url} alt="" loading="lazy" /> : bySpend.indexOf(v) + 1}
                  </span>
                  <span className="csp-ov-variants__name">
                    <span className="csp-ov-tc__vname" title={v.ad_names[0]}>{v.label || creativeName(v.ad_names[0], token)}</span>
                    <small>
                      {Math.round((v.spend_share || 0) * 100)}% of the batch&apos;s spend{v.ad_ids.length > 1 ? ` · ${v.ad_ids.length} ads merged` : ""}{v.analyzed ? "" : " · not analyzed"}
                    </small>
                  </span>
                  <span className="csp-ov-variants__num">
                    {money(v.spend, currency)}
                    <small className={cn("csp-ov-tone", kpiTone(kpi, vk, avgKpi))}>{vk != null ? `${KPI_LABEL[kpi]} ${formatKpi(kpi, vk, currency)}` : `${v.conversions || 0} conv.`}</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </article>
  );
}
TestedConcept.propTypes = {
  concept: PropTypes.object.isRequired, monthSpend: PropTypes.number, avgKpi: PropTypes.number, media: PropTypes.object.isRequired,
  token: PropTypes.string, onOpen: PropTypes.func.isRequired, opening: PropTypes.string, monthLabel: PropTypes.string, compact: PropTypes.bool,
};

/** Hover card for one month's column: its winners by value, largest first. */
function MonthTooltip({ active, payload, label, series }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const items = series.map((s) => ({ ...s, count: row[s.key] || 0 })).filter((s) => s.count > 0).sort((a, b) => b.count - a.count);
  return (
    <div className="cs-monthly-tooltip">
      <p><strong>{label}</strong> · {row.total} winning concept{row.total === 1 ? "" : "s"}</p>
      <ul>
        {items.map((s) => (
          <li key={s.key}><i style={{ background: s.color }} /><span>{s.label}</span><strong>{s.count}</strong></li>
        ))}
      </ul>
    </div>
  );
}
MonthTooltip.propTypes = { active: PropTypes.bool, payload: PropTypes.array, label: PropTypes.string, series: PropTypes.array.isRequired };

// eslint-disable-next-line no-unused-vars -- the previous stacked chart, kept hidden (WinnersByMonth replaced it)
function Leaderboard({ review, dimension, setDimension, token, winnersActive }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const [open, setOpen] = useState(null);
  const dim = DIMENSIONS.find((d) => d.key === dimension) || DIMENSIONS[0];
  const monthsOldestFirst = useMemo(() => [...review.months].reverse(), [review]);
  const rows = (review.leaderboard?.[dimension] || []).slice(0, LEADERBOARD_TOP);
  const descriptions = review.descriptions?.[dimension] || {};

  // Every winning variant (the top spender of each concept), by month.
  const winnersByMonth = useMemo(() => monthsOldestFirst.map((m) => ({
    month: m,
    winners: m.concepts.map((c) => ({ concept: c, winner: c.variants.find((v) => v.is_winner) })).filter((x) => x.winner),
  })), [monthsOldestFirst]);

  // The top values (ranked over all six months) each get a series color;
  // everything else folds into Other. Winners with no tag for this dimension
  // stay visible as "Not analyzed yet" so each column counts every winner.
  const { series, chartData, colorOf } = useMemo(() => {
    const ranked = (review.leaderboard?.[dimension] || []).map((r) => r.value);
    const top = ranked.slice(0, SERIES_COLORS.length);
    const named = top.map((value, i) => ({ key: `v${i}`, label: value, color: SERIES_COLORS[i] }));
    const keyOf = new Map(top.map((value, i) => [value, `v${i}`]));
    const data = winnersByMonth.map(({ month, winners }) => {
      const row = { label: month.label, total: winners.length };
      for (const { winner } of winners) {
        const value = winner.tags?.[dimension];
        const key = !value ? UNTAGGED.key : keyOf.get(value) || OTHER.key;
        row[key] = (row[key] || 0) + 1;
      }
      return row;
    });
    const used = (key) => data.some((row) => row[key] > 0);
    const shown = [...named, ...(used(OTHER.key) ? [OTHER] : []), ...(used(UNTAGGED.key) ? [UNTAGGED] : [])];
    return {
      series: shown,
      // Every series present in every month (0 when absent), so the stack and
      // its total label always have a top segment to sit on.
      chartData: data.map((row) => ({ ...Object.fromEntries(shown.map((s) => [s.key, 0])), ...row })),
      colorOf: (value) => (keyOf.has(value) ? SERIES_COLORS[top.indexOf(value)] : OTHER.color),
    };
  }, [review, dimension, winnersByMonth]);

  // The winning variants behind each ranked value.
  const winnersByValue = useMemo(() => {
    const map = new Map();
    for (const { month, winners } of winnersByMonth) {
      for (const { concept, winner } of winners) {
        const value = winner.tags?.[dimension];
        if (!value) continue;
        const list = map.get(value) || [];
        list.push({ month: month.label, concept: concept.concept, variants: concept.variants.length, ad: creativeName(winner.ad_names[0], token), spend: winner.spend });
        map.set(value, list);
      }
    }
    for (const list of map.values()) list.sort((a, b) => b.spend - a.spend);
    return map;
  }, [winnersByMonth, dimension, token]);

  const anyWinners = chartData.some((row) => row.total > 0);
  const paper = usePaperLook();
  const intro = <>Every concept you launch is a batch of variants, and {review.kpi === "roas" ? "the variant with the best ROAS among those that got real spend is its winner" : "the variant that spends the most is its winner"}.{kpi === "roas" && review.kpi !== "roas" ? " This account now optimizes for ROAS: refresh the review to pick winners by ROAS." : ""} Each column is a launch month, split by the {dim.plural} of that month&apos;s winners, so you can see what keeps winning and whether it&apos;s shifting. The ranked list below adds up the wins over all six months.</>;
  const chart = (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={chartData} margin={{ top: 18, right: 8, bottom: 0, left: -18 }} barCategoryGap="28%">
                  <CartesianGrid vertical={false} stroke="#e7e5e4" />
                  <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#d6d3d1" }} tick={{ fontSize: 11, fill: "#78716c" }} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#a8a29e" }} />
                  <Tooltip content={<MonthTooltip series={series} />} cursor={{ fill: "rgba(120, 113, 108, 0.08)" }} />
                  {series.map((s, i) => (
                    <Bar key={s.key} dataKey={s.key} name={s.label} stackId="winners" fill={s.color} stroke="#fff" strokeWidth={2}
                      maxBarSize={72} isAnimationActive={false}>
                      {/* Column total above the topmost segment. */}
                      {i === series.length - 1 && <LabelList dataKey="total" position="top" fontSize={11} fill="#57534e" />}
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
  );

  // Paper: the chart on one card, the ranked values as rows on a second.
  if (paper) {
    return (
      <PaperSection
        id="cs-ov-winners" title="What the winners had in common" description={intro}
        actions={(
          <Select value={dimension} onValueChange={(value) => { setDimension(value); setOpen(null); }}>
            <SelectTrigger className="csp-pick" aria-label="Group winners by"><span><span className="csp-pick__prefix">Group by</span><SelectValue /></span></SelectTrigger>
            <SelectContent className="cs-select-content bg-white">
              {DIMENSIONS.map((d) => <SelectItem key={d.key} value={d.key}>{d.label}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      >
        <div className="csp-card csp-ov-chart">
          <h3 className="csp-subhead">Last six months</h3>
          {!anyWinners ? (
            <p className="csp-muted">No winning variants in the last six months yet.</p>
          ) : (
            <>
              <div className="csp-ov-legend is-chart" aria-label="Chart legend">
                {series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}
              </div>
              <div role="img" aria-label={`Winning concepts per launch month, split by ${dim.plural}`}>{chart}</div>
            </>
          )}
          {rows.length === 0 && anyWinners && (
            <p className="csp-muted csp-ov-foot">No winners carry a {dim.label.toLowerCase()} tag yet. Tags come from Insights analysis, which covers each account&apos;s top spenders.</p>
          )}
          {review.untagged_winners > 0 && !winnersActive && (
            <p className="csp-muted csp-ov-foot">
              {review.untagged_winners} winning variant{review.untagged_winners === 1 ? " hasn't" : "s haven't"} been analyzed yet, so they have no tags to group by. Insights only analyzes your top spenders, so Refresh Review analyzes the remaining winners (and the Monday refresh does too). With many winners this can take a while.
            </p>
          )}
        </div>

        {rows.length > 0 && (
          <div className="csp-card csp-ov-rank">
            <h3 className="csp-subhead">Most winning {dim.plural}, six-month total</h3>
            <ul className="csp-list">
              {rows.map((r, index) => {
                const winners = winnersByValue.get(r.value) || [];
                const isOpen = open === r.value;
                return (
                  <li key={r.value} className={`csp-item ${isOpen ? "is-open" : ""}`}>
                    <button type="button" className="csp-item__head" onClick={() => setOpen(isOpen ? null : r.value)} aria-expanded={isOpen}>
                      <span className="csp-ov-rank__index">{index + 1}</span>
                      <i className="csp-ov-swatch" style={{ background: colorOf(r.value) }} aria-hidden="true" />
                      <span className="csp-item__main">
                        <span className="csp-item__title" title={r.value}>{r.value}</span>
                        {descriptions[r.value] && <span className="csp-item__desc">{descriptions[r.value]}</span>}
                      </span>
                      <span className="csp-factline"><span>{r.wins} winning concept{r.wins === 1 ? "" : "s"}</span><span>{money(r.winning_spend, currency)} on the winners</span></span>
                      <ChevronDown className="csp-item__chevron" />
                    </button>
                    {isOpen && winners.length > 0 && (
                      <ul className="csp-item__detail">
                        {winners.slice(0, 8).map((w, i) => (
                          <li key={i}><span className="csp-muted">{w.month} · {w.concept} · winner of {w.variants} variant{w.variants === 1 ? "" : "s"} · {money(w.spend, currency)}</span><p>{w.ad}</p></li>
                        ))}
                        {winners.length > 8 && <li><span className="csp-muted">+{winners.length - 8} more winning ads</span></li>}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </PaperSection>
    );
  }

  return (
    <section className="cs-intel-panel">
      <header className="cs-intel-panel__header">
        <div className="min-w-0">
          <h2>What the winners had in common · last six months</h2>
          <p className="cs-intel-panel__subheader">
            {intro}
          </p>
        </div>
        <Select value={dimension} onValueChange={(value) => { setDimension(value); setOpen(null); }}>
          <SelectTrigger className="cs-weekly-filter-select cs-panel-select" aria-label="Group winners by"><SelectValue /></SelectTrigger>
          <SelectContent className="cs-select-content bg-white">
            {DIMENSIONS.map((d) => <SelectItem key={d.key} value={d.key}>Group by: {d.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </header>
      <div className="cs-intel-panel__body">
        {!anyWinners ? (
          <p className="text-xs text-neutral-500">No winning variants in the last six months yet.</p>
        ) : (
          <>
            <div className="cs-monthly-legend" aria-label="Chart legend">
              {series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}
            </div>
            <div className="cs-monthly-chart" role="img" aria-label={`Winning concepts per launch month, split by ${dim.plural}`}>
              {chart}
            </div>
          </>
        )}

        {rows.length > 0 && (
          <div className="mt-4 space-y-2">
            <h3 className="cs-intel-subsection-title">Most winning {dim.plural} · six-month total</h3>
            {rows.map((r, index) => {
              const winners = winnersByValue.get(r.value) || [];
              const isOpen = open === r.value;
              return (
                <div key={r.value} className="cs-monthly-rank-row">
                  <button type="button" className="cs-monthly-rank-row__trigger" onClick={() => setOpen(isOpen ? null : r.value)} aria-expanded={isOpen}>
                    <span className="cs-monthly-rank-row__index">{index + 1}</span>
                    <i className="cs-monthly-rank-row__swatch" style={{ background: colorOf(r.value) }} aria-hidden="true" />
                    <div className="cs-monthly-rank-row__label">
                      <strong title={r.value}>{r.value}</strong>
                      {descriptions[r.value] && <span title={descriptions[r.value]}>{descriptions[r.value]}</span>}
                    </div>
                    <span className="cs-monthly-rank-row__count">{r.wins} winning concept{r.wins === 1 ? "" : "s"} · {money(r.winning_spend, currency)} on the winners</span>
                    <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                  </button>
                  {isOpen && winners.length > 0 && (
                    <ul className="cs-monthly-bar-row__winners">
                      {winners.slice(0, 8).map((w, i) => (
                        <li key={i}><span>{w.month} · {w.concept} · winner of {w.variants} variant{w.variants === 1 ? "" : "s"} · {money(w.spend, currency)}</span><p>{w.ad}</p></li>
                      ))}
                      {winners.length > 8 && <li><span>+{winners.length - 8} more winning ads</span></li>}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {rows.length === 0 && anyWinners && (
          <p className="mt-3 text-xs text-neutral-500">No winners carry a {dim.label.toLowerCase()} tag yet. Tags come from Insights analysis, which covers each account&apos;s top spenders.</p>
        )}
        {review.untagged_winners > 0 && !winnersActive && (
          <p className="mt-3 text-[11px] text-neutral-500">
            {review.untagged_winners} winning variant{review.untagged_winners === 1 ? " hasn't" : "s haven't"} been analyzed yet, so they have no tags to group by. Insights only analyzes your top spenders, so Refresh Review analyzes the remaining winners (and the Monday refresh does too). With many winners this can take a while.
          </p>
        )}
      </div>
    </section>
  );
}
Leaderboard.propTypes = { review: PropTypes.object.isRequired, dimension: PropTypes.string.isRequired, setDimension: PropTypes.func.isRequired, token: PropTypes.string, winnersActive: PropTypes.bool };

/**
 * Optional "ad name contains" filter, for an account shared by several
 * products or one that mixes unrelated ads. Saving rebuilds the review.
 */
function NameFilterControl({ current, busy, onSave }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const trimmed = draft.trim();

  const save = async (value) => {
    setSaving(true);
    setError(null);
    try { await onSave(value); setOpen(false); }
    catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };
  const paper = usePaperLook();

  // Paper: a quiet button; the popup opens outside the app root, so it carries csp-scope.
  if (paper) {
    return (
      <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) { setDraft(current ?? ""); setError(null); } }}>
        <PopoverTrigger asChild>
          <button type="button" disabled={busy} className={`csp-btn is-quiet ${open ? "is-on" : ""}`}>
            <Filter />
            {current ? <>Name contains <strong>&ldquo;{current}&rdquo;</strong></> : "All ads in account"}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="csp-scope csp-ov-pop w-[360px]">
          <div className="csp-field">
            <p className="csp-label">Ad name filter</p>
            <p className="csp-hint">
              By default the review covers every ad that spent in this account, grouped by your naming convention. If this account runs ads for several products, enter text every ad for this product contains. A month right after it (e.g. ABCJul) sets the launch month; otherwise the ad&apos;s created month is used.
            </p>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); if (trimmed && trimmed !== current) save(trimmed); }}>
            <input autoFocus value={draft} maxLength={NAME_FILTER_MAX} placeholder="e.g. SKU12" aria-label="Ad name contains" onChange={(e) => setDraft(e.target.value)} className="csp-input" />
            <button type="submit" disabled={!trimmed || trimmed === current || saving} className="cs-primary-button !h-11 !px-5">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
            </button>
          </form>
          {current && (
            <button type="button" disabled={saving} onClick={() => save(null)} className="csp-btn is-quiet is-small">
              <X />Clear filter (all ads in account)
            </button>
          )}
          {error && <p className="is-error" role="alert">{error}</p>}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) { setDraft(current ?? ""); setError(null); } }}>
      <PopoverTrigger asChild>
        <button type="button" disabled={busy} className="cs-monthly-filter-button">
          <Filter className="h-3.5 w-3.5" />
          {current ? <>Name contains <strong>&ldquo;{current}&rdquo;</strong></> : "All ads in account"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3 bg-white">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-neutral-800">Ad name filter</p>
          <p className="text-xs leading-relaxed text-neutral-500">
            By default the review covers every ad that spent in this account, grouped by your naming convention. If this account runs ads for several products, enter text every ad for this product contains. A month right after it (e.g. ABCJul) sets the launch month; otherwise the ad&apos;s created month is used.
          </p>
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (trimmed && trimmed !== current) save(trimmed); }}>
          <input
            autoFocus
            value={draft}
            maxLength={NAME_FILTER_MAX}
            placeholder="e.g. SKU12"
            onChange={(e) => setDraft(e.target.value)}
            className="cs-generate-control h-9 min-w-0 flex-1 px-3 text-sm"
          />
          <button type="submit" disabled={!trimmed || trimmed === current || saving} className="cs-primary-button !h-9 !px-4">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
          </button>
        </form>
        {current && (
          <button type="button" disabled={saving} onClick={() => save(null)} className="flex w-full items-center justify-center gap-1.5 text-xs text-neutral-600 hover:text-neutral-900">
            <X className="h-3.5 w-3.5" />Clear filter (all ads in account)
          </button>
        )}
        {error && <p className="text-xs text-red-600">{error}</p>}
      </PopoverContent>
    </Popover>
  );
}
NameFilterControl.propTypes = { current: PropTypes.string, busy: PropTypes.bool, onSave: PropTypes.func.isRequired };
