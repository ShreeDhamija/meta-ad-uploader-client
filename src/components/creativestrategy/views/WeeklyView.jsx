// Weekly Strategy — generate, filter, review, and brief strategist concepts.
// The existing weekly APIs are retained behind the shared Creative Strategy UI.
import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { ClipboardList, ImagePlus, Loader2, MousePointerClick } from "../icons";
import { toast } from "@/components/ui/toast";
import { creativeApi, peekCached } from "@/lib/creativeApi";
import { AdMediaProvider } from "../meta-media";
import AdDetailDrawer from "./AdDetailDrawer";
import WeeklyBoard from "../paper/WeeklyBoard";
import {
  AnchorAdLead, Brief, CONCEPT_GROUPS, ConceptDecision, ConceptStatics, IDEA_TAGS, PRODUCTION_NOTES, STATUSES, TIERS, UGC_FILTER, WEEK_TIME_ZONE,
  conceptGroupOf, competitorGapOf, formatTier, groupByWeek, isAnalysisIdea, whyTheseAdsOf, isUgcShoot, productionKey, tagKey, tierGroupOf, weekStartOf,
} from "./weekly-parts";
import RunModelControls from "../RunModelControls";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { CARD_LEAVE_MS, EmptyState, ErrorBanner, PartialResultsNotice, ProgressiveSection } from "../ui";
import { useJobRunner, useJobs } from "../JobsContext";
import RunBy from "../run-by";
import { FactWarnings } from "../FactWarnings";
import { runProblemText } from "../weekly-run-status";

const isActive = (job) => job.status == null || job.status === "queued" || job.status === "running";

// A filter is "all", one value (classic look) or a list of values (paper look).
const pickedOf = (value) => (Array.isArray(value) ? value : value === "all" || value == null ? [] : [value]);
const ALL_FILTERS = { persona: "all", angle: "all", format: "all", awareness: "all", production: "all", ...Object.fromEntries(IDEA_TAGS.map((tag) => [tag.key, "all"])) };
const IDEA_PAGE = 200;

export default function WeeklyView({ ctx }) {
  const {
    selectedBrandId, selectedProductId, selectedBrand, renderHeaderActions,
  } = ctx;
  const adAccountId = selectedBrand?.metaAdAccountId || null;
  const models = useRunModels(selectedBrandId);
  const currentBrand = useRef(selectedBrandId);
  currentBrand.current = selectedBrandId;
  const loadRequest = useRef(0);
  const [ideas, setIdeas] = useState([]);
  // How many concepts the board loads (newest first). "Load older concepts"
  // raises it a page at a time; reloads keep it so older weeks stay put.
  const ideaLimit = useRef(IDEA_PAGE);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [run, setRun] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [err, setErr] = useState(null);
  const [tier, setTier] = useState("all");
  // "ads" or "fresh"; null until the user picks a tab, so the board opens on
  // whichever tab has concepts.
  const [group, setGroup] = useState(null);
  const [status, setStatusFilter] = useState("pending");
  const [filters, setFilters] = useState(ALL_FILTERS);
  // The brand's products and the one the board is narrowed to. Concepts are
  // written per brand; the server works out which product(s) each belongs to.
  const [products, setProducts] = useState([]);
  const [productFilter, setProductFilter] = useState("all");
  const [startingBrief, setStartingBrief] = useState(null);
  const [startingStatic, setStartingStatic] = useState(null);
  const [loading, setLoading] = useState(false);
  // The brand whose concepts `ideas` holds. Until it matches the selected brand the
  // paper board shows placeholders, not "No concepts yet", whatever else is loading.
  const [loadedFor, setLoadedFor] = useState(null);
  // The ad a card builds on, opened in the same drawer Insights uses. The card
  // only carries a summary, so the full analyzed row is loaded on click.
  const [anchorDrawerAd, setAnchorDrawerAd] = useState(null);
  const [openingAnchor, setOpeningAnchor] = useState(null);

  // Keyed by the card (idea id): several cards can build on the same ad, and
  // only the one that was clicked shows the spinner.
  const openAnchor = async (adId, ideaId) => {
    if (!selectedProductId || !adId || openingAnchor) return;
    setOpeningAnchor(ideaId);
    try {
      const { ad } = await creativeApi.getInsightAd(selectedProductId, adId);
      setAnchorDrawerAd(ad);
    } catch (error) {
      toast.error(error.message || "Couldn't load that ad");
    } finally {
      setOpeningAnchor(null);
    }
  };

  // The newest read whose answer is on screen.
  const shownRequest = useRef(0);
  // Stars and dismissals being saved right now: idea id → the status it was given.
  const deciding = useRef(new Map());
  const load = useCallback(async (brandId, { silent = false } = {}) => {
    const request = ++loadRequest.current;
    if (!brandId) { setIdeas([]); setRun(null); return; }
    const apply = (response) => {
      // A star or dismiss still being saved wins over what the server last had.
      setIdeas((response.ideas || []).map((item) => (deciding.current.has(item.id) ? { ...item, status: deciding.current.get(item.id) } : item)));
      setHasMore(Boolean(response.hasMore));
      setProducts(response.products || []);
      setRun(response.latestRun || null);
      setSchedule(response.schedule || null);
      setLoadedFor(brandId);
    };
    if (!silent) {
      // Opened before this session: draw the last answer at once, then refresh it quietly.
      const seen = peekCached(() => creativeApi.getWeekly(brandId, ideaLimit.current));
      if (seen) { apply(seen); silent = true; } else setLoading(true);
    }
    try {
      const response = await creativeApi.getWeekly(brandId, ideaLimit.current);
      // Used when it is newer than what is on screen, not only when it is the
      // latest asked for: during a run the page asks again every few seconds,
      // and a slow answer must not be dropped each time a newer question has gone out.
      if (currentBrand.current !== brandId || request <= shownRequest.current) return;
      shownRequest.current = request;
      apply(response);
    } catch (error) {
      if (currentBrand.current === brandId && request === loadRequest.current) { setErr(error.message); setLoadedFor(brandId); }
    } finally {
      if (!silent && currentBrand.current === brandId) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setIdeas([]);
    setProducts([]);
    setProductFilter("all");
    setGroup(null);
    ideaLimit.current = IDEA_PAGE;
    setHasMore(false);
    setRun(null);
    setSchedule(null);
    setErr(null);
    if (selectedBrandId) load(selectedBrandId);
    else { setIdeas([]); setRun(null); }
  }, [load, selectedBrandId]);

  const { job: weeklyJob, starting: weeklyStarting, launch: launchWeekly } = useJobRunner({
    kind: "weekly_strategy",
    brandId: selectedBrandId,
    enabled: Boolean(selectedBrandId),
    skipOldResults: true,
    onComplete: () => load(selectedBrandId),
  });
  // On from the click (weeklyStarting), so the button changes before the server answers.
  const jobActive = weeklyStarting || Boolean(weeklyJob && (weeklyJob.status == null || weeklyJob.status === "queued" || weeklyJob.status === "running"));

  useEffect(() => {
    if (!jobActive || !selectedBrandId) return undefined;
    // One question at a time: a tick is skipped while the last answer is still on its way.
    let waiting = false;
    const poll = async () => {
      if (waiting) return;
      waiting = true;
      try { await load(selectedBrandId, { silent: true }); } finally { waiting = false; }
    };
    const interval = window.setInterval(poll, 2500);
    return () => window.clearInterval(interval);
  }, [jobActive, load, selectedBrandId]);

  const runStrategy = async () => {
    if (!selectedBrandId) return;
    setErr(null);
    try {
      const jobId = await launchWeekly(async () => (await creativeApi.runWeekly(selectedBrandId, models.forRun(RUN_OPERATIONS.weekly))).jobId);
      if (jobId) models.reset(RUN_OPERATIONS.weekly);
    } catch (error) {
      setErr(error.message);
    }
  };

  const loadOlder = async () => {
    if (!selectedBrandId || loadingMore) return;
    ideaLimit.current += IDEA_PAGE;
    setLoadingMore(true);
    try {
      await load(selectedBrandId, { silent: true });
    } finally {
      setLoadingMore(false);
    }
  };

  // Starring and dismissing change the card at once: it animates out of the
  // status view it no longer belongs to, the save runs behind it, and a failed
  // save puts the card back.
  const [leaving, setLeaving] = useState(() => new Set());
  const markLeaving = (id, on) => setLeaving((current) => {
    const next = new Set(current);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  const decide = async (id, nextStatus, save) => {
    const idea = ideas.find((item) => item.id === id);
    if (!idea) return;
    const before = idea.status;
    setErr(null);
    const leavesView = !inStatus({ ...idea, status: nextStatus });
    if (leavesView) {
      markLeaving(id, true);
      await new Promise((resolve) => { window.setTimeout(resolve, CARD_LEAVE_MS); });
    }
    // One source for the count and the cards: from here until the save has
    // landed, no answer from the server may put the old status back. Without
    // this a read that was already on its way (the one after the previous
    // card's save, say) flipped the "reviewed" count back and forth.
    deciding.current.set(id, nextStatus);
    setIdeas((current) => current.map((item) => (item.id === id ? { ...item, status: nextStatus } : item)));
    if (leavesView) markLeaving(id, false);
    try {
      await save();
      // Reads asked before the save finished are out of date: drop their answers.
      shownRequest.current = loadRequest.current;
      if (deciding.current.get(id) === nextStatus) deciding.current.delete(id);
      load(selectedBrandId, { silent: true });
    } catch (error) {
      if (deciding.current.get(id) === nextStatus) deciding.current.delete(id);
      setIdeas((current) => current.map((item) => (item.id === id ? { ...item, status: before } : item)));
      setErr(error.message);
    }
  };
  const approve = (id) => decide(id, "approved", () => creativeApi.approveIdea(id));
  const updateStatus = (id, nextStatus) => decide(id, nextStatus, () => creativeApi.setIdeaStatus(id, nextStatus));

  // Concept briefs run as weekly_brief jobs (progress and results show in the
  // job tracker). Several can run at once; each card shows its own spinner and
  // the board reloads when one finishes, since the brief is saved on the idea.
  const { jobs: allJobs, track } = useJobs();
  const briefJobs = Object.values(allJobs).filter((job) => job.meta?.kind === "weekly_brief" && job.meta?.brandId === selectedBrandId);
  const briefing = new Set(briefJobs.filter(isActive).map((job) => job.ideaId || job.meta?.ideaId).filter(Boolean));
  if (startingBrief) briefing.add(startingBrief);
  // "Generate Static" runs a generate_ad job tied to the concept (job.ideaId),
  // so the image also lands in Generate → Statics for that product.
  const staticJobs = Object.values(allJobs).filter((job) => job.meta?.kind === "generate_ad" && job.meta?.brandId === selectedBrandId && (job.ideaId || job.meta?.ideaId));
  const generatingStatics = new Set(staticJobs.filter(isActive).map((job) => job.ideaId || job.meta?.ideaId));
  if (startingStatic) generatingStatics.add(startingStatic);
  const watchedBriefs = useRef(new Set());
  const conceptJobs = [...briefJobs, ...staticJobs];
  const finishedBriefKey = conceptJobs.filter((job) => !isActive(job) && watchedBriefs.current.has(job.id)).map((job) => job.id).join(",");
  for (const job of conceptJobs) if (isActive(job)) watchedBriefs.current.add(job.id);
  useEffect(() => {
    if (!finishedBriefKey || !selectedBrandId) return;
    for (const id of finishedBriefKey.split(",")) watchedBriefs.current.delete(id);
    load(selectedBrandId, { silent: true });
  }, [finishedBriefKey, load, selectedBrandId]);

  // With a product picked in the filter, briefs and statics are made for it.
  const showProductFilter = products.length > 1;
  const activeProduct = showProductFilter && productFilter !== "all" && products.some((product) => product.id === productFilter) ? productFilter : null;
  const chosenProductId = activeProduct || undefined;

  const makeBrief = async (id) => {
    setErr(null);
    setStartingBrief(id);
    try {
      const { jobId } = await creativeApi.generateBrief(id, chosenProductId, models.forRun(RUN_OPERATIONS.weeklyBrief));
      models.reset(RUN_OPERATIONS.weeklyBrief);
      // The product lets "View results" open the brief under Generate → Briefs for it.
      track(jobId, { kind: "weekly_brief", brandId: selectedBrandId, productId: chosenProductId || selectedProductId || undefined, ideaId: id });
    } catch (error) {
      setErr(error.message);
    } finally {
      setStartingBrief(null);
    }
  };

  const makeStatic = async (id) => {
    setErr(null);
    setStartingStatic(id);
    try {
      const { jobId, productId } = await creativeApi.generateIdeaStatic(id, chosenProductId, models.forRun(RUN_OPERATIONS.weeklyStatic));
      models.reset(RUN_OPERATIONS.weeklyStatic);
      track(jobId, { kind: "generate_ad", brandId: selectedBrandId, productId, ideaId: id });
    } catch (error) {
      setErr(error.message);
    } finally {
      setStartingStatic(null);
    }
  };

  const inProduct = activeProduct ? ideas.filter((idea) => (idea.productIds || []).includes(activeProduct)) : ideas;
  const inStatus = (idea) => (
    status === "pending" ? (idea.status ?? "pending") === "pending"
      : status === "approved" ? idea.status === "approved" || idea.status === "sent_to_inspo"
        : idea.status === status
  );
  const byStatus = inProduct.filter(inStatus);
  const statusCounts = {
    pending: inProduct.filter((idea) => (idea.status ?? "pending") === "pending").length,
    approved: inProduct.filter((idea) => idea.status === "approved" || idea.status === "sent_to_inspo").length,
    rejected: inProduct.filter((idea) => idea.status === "rejected").length,
    archived: inProduct.filter((idea) => idea.status === "archived").length,
  };
  const unique = (key) => [...new Set(inProduct.map((idea) => idea[key]).filter(Boolean))];
  const options = {
    persona: unique("targetPersona"),
    angle: unique("suggestedAngle"),
    format: unique("format"),
    awareness: unique("awarenessStage"),
    production: [...Object.keys(PRODUCTION_NOTES).filter((key) => inProduct.some((idea) => productionKey(idea.productionNote) === key)),
      ...(inProduct.some(isUgcShoot) ? [UGC_FILTER] : [])],
  };
  const filterTests = {
    persona: (idea, value) => idea.targetPersona === value,
    angle: (idea, value) => idea.suggestedAngle === value,
    format: (idea, value) => idea.format === value,
    awareness: (idea, value) => idea.awarenessStage === value,
    production: (idea, value) => (value === UGC_FILTER ? isUgcShoot(idea) : productionKey(idea.productionNote) === value),
    // The tags concepts share with ads (paper filter popup), matched whatever the capitals.
    ...Object.fromEntries(IDEA_TAGS.map((tag) => [tag.key, (idea, value) => tagKey(idea[tag.field]) === tagKey(value)])),
  };
  // `skip` leaves one filter out, to list the values that filter could still pick.
  const passesFilters = (idea, skip = null) => Object.keys(filterTests).every((key) => key === skip || pickedOf(filters[key]).length === 0 || pickedOf(filters[key]).some((value) => filterTests[key](idea, value)));
  const filtered = byStatus.filter((idea) => passesFilters(idea));
  // "Built on your ads" / "Fresh concepts" tabs. Counts follow the status and
  // filters but not the concept type, which lives inside a tab.
  const conceptTabs = CONCEPT_GROUPS.map((item) => ({ ...item, count: filtered.filter((idea) => conceptGroupOf(idea) === item.key).length }));
  const activeGroup = group ?? (conceptTabs[0].count || !conceptTabs[1].count ? "ads" : "fresh");
  const inGroup = filtered.filter((idea) => conceptGroupOf(idea) === activeGroup);
  const groupTiers = TIERS.filter((item) => item.key === "all" || tierGroupOf(item.key) === activeGroup);
  const activeTier = groupTiers.some((item) => item.key === tier) ? tier : "all";
  const tierCounts = groupTiers.reduce((result, item) => {
    result[item.key] = item.key === "all" ? inGroup.length : inGroup.filter((idea) => idea.tier === item.key).length;
    return result;
  }, {});
  const shown = inGroup.filter((idea) => activeTier === "all" || idea.tier === activeTier);
  const pickGroup = (key) => { setGroup(key); setTier("all"); };
  // Paper: the status dropdown counts the open tab with the filters on, the same
  // concepts "All types" counts, so the two agree. (Classic keeps whole-brand counts.)
  const inTab = inProduct.filter((idea) => conceptGroupOf(idea) === activeGroup && passesFilters(idea));
  const tabStatusCounts = {
    pending: inTab.filter((idea) => (idea.status ?? "pending") === "pending").length,
    approved: inTab.filter((idea) => idea.status === "approved" || idea.status === "sent_to_inspo").length,
    rejected: inTab.filter((idea) => idea.status === "rejected").length,
    archived: inTab.filter((idea) => idea.status === "archived").length,
  };
  // Paper filter popup: each dropdown lists only the values found in the
  // concepts on the page (this status, tab and type, and every other filter).
  const onPage = (idea, skip) => inStatus(idea) && conceptGroupOf(idea) === activeGroup && (activeTier === "all" || idea.tier === activeTier) && passesFilters(idea, skip);
  const pageValues = (key, values) => {
    const pool = inProduct.filter((idea) => onPage(idea, key));
    const found = values(pool);
    return [...found, ...pickedOf(filters[key]).filter((value) => !found.includes(value))];
  };
  const uniqueIn = (field) => (pool) => [...new Set(pool.map((idea) => idea[field]).filter(Boolean))];
  // One entry per tag value however it is capitalised, most used first.
  const uniqueTagsIn = (field) => (pool) => {
    const seen = new Map();
    for (const idea of pool) {
      const key = tagKey(idea[field]);
      if (key) seen.set(key, { value: seen.get(key)?.value ?? String(idea[field]).trim(), count: (seen.get(key)?.count ?? 0) + 1 });
    }
    return [...seen.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)).map((entry) => entry.value);
  };
  const pageOptions = {
    persona: pageValues("persona", uniqueIn("targetPersona")),
    angle: pageValues("angle", uniqueIn("suggestedAngle")),
    format: pageValues("format", uniqueIn("format")),
    awareness: pageValues("awareness", uniqueIn("awarenessStage")),
    production: pageValues("production", (pool) => [
      ...Object.keys(PRODUCTION_NOTES).filter((key) => pool.some((idea) => productionKey(idea.productionNote) === key)),
      ...(pool.some(isUgcShoot) ? [UGC_FILTER] : []),
    ]),
    ...Object.fromEntries(IDEA_TAGS.map((tag) => [tag.key, pageValues(tag.key, uniqueTagsIn(tag.field))])),
  };
  const pageIdeas = ideas.filter((idea) => onPage(idea, null));
  const pageProducts = products.filter((product) => product.id === activeProduct || pageIdeas.some((idea) => (idea.productIds || []).includes(product.id)));
  // Each tab's concepts split by the week they were written, newest first.
  const timeZone = schedule?.timeZone || WEEK_TIME_ZONE;
  const weeks = groupByWeek(shown, timeZone);
  // The newest week's review progress (the paper look's summary strip).
  const latestWeekKey = inProduct.length ? weekStartOf(inProduct.reduce((latest, idea) => (String(idea.createdAt) > String(latest.createdAt) ? idea : latest)).createdAt, timeZone) : null;
  const latestWeekIdeas = inProduct.filter((idea) => weekStartOf(idea.createdAt, timeZone) === latestWeekKey);
  const latestWeek = {
    label: groupByWeek(latestWeekIdeas.slice(0, 1), timeZone)[0]?.label || "This week",
    total: latestWeekIdeas.length,
    reviewed: latestWeekIdeas.filter((idea) => (idea.status ?? "pending") !== "pending").length,
  };
  const lastRunAt = run?.startedAt || run?.completedAt;
  const runProblem = runProblemText(run);
  const lastRunDate = lastRunAt ? new Date(lastRunAt) : null;
  const lastRunLabel = lastRunDate && !Number.isNaN(lastRunDate.getTime()) ? lastRunDate.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Not run yet";
  const nextRunAt = schedule?.nextRunAt;
  const nextRunLabel = nextRunAt ? new Date(nextRunAt).toLocaleString("en-AU", {
    timeZone: schedule.timeZone, dateStyle: "medium", timeStyle: "short",
  }) : null;
  const filtersActive = Object.values(filters).some((value) => pickedOf(value).length > 0) || Boolean(activeProduct);
  const clearFilters = () => { setFilters(ALL_FILTERS); setProductFilter("all"); };
  const unassigned = showProductFilter ? ideas.filter((idea) => !(idea.productIds || []).length).length : 0;
  const weeklyPhase = weeklyJob?.progress?.phase;

  // The paper look draws the same board from the same state, in its own layout.
  if (ctx.theme === "paper") {
    return (
      <AdMediaProvider key={selectedProductId || "none"} productId={selectedProductId}>
        <WeeklyBoard board={{
          selectedBrandId, selectedProductId, adAccountId, renderHeaderActions, models,
          ideas, inProduct, shown, weeks, latestWeek, latestWeekIdeas, loading: loading || (Boolean(selectedBrandId) && loadedFor !== selectedBrandId), err, jobActive: Boolean(jobActive), weeklyPhase,
          conceptTabs, activeGroup, setGroup: pickGroup, groupTiers, hasMore, loadingMore, loadOlder,
          status, setStatus: setStatusFilter, statusCounts: tabStatusCounts, tier: activeTier, setTier, tierCounts,
          filters, setFilters, options, pageOptions, pageProducts, filtersActive, clearFilters,
          products, showProductFilter, activeProduct, setProductFilter, unassigned,
          run, schedule, lastRunAt, lastRunLabel, nextRunAt, nextRunLabel,
          runStrategy, approve, updateStatus, makeBrief, makeStatic,
          briefing, generatingStatics, leaving, startingBrief, startingStatic,
          openAnchor: selectedProductId ? openAnchor : null, openingAnchor,
        }} />
        <AdDetailDrawer
          ad={anchorDrawerAd}
          onClose={() => setAnchorDrawerAd(null)}
          productId={selectedProductId}
          sourceAd={anchorDrawerAd}
          adAccountId={adAccountId}
        />
      </AdMediaProvider>
    );
  }

  return (
    <AdMediaProvider key={selectedProductId || "none"} productId={selectedProductId}>
    <div className="space-y-5">
      {renderHeaderActions(
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-col items-end gap-2">
          <button type="button" onClick={runStrategy} disabled={!selectedBrandId || jobActive} className="cs-primary-button">
            {jobActive && <Loader2 className="h-4 w-4 animate-spin" />}
            {jobActive ? "Running Strategy…" : "Run Strategy"}
          </button>
          {selectedBrandId && <div className="space-y-1 text-right text-[11px] text-neutral-500">
            <p>Last run: {lastRunAt ? <time dateTime={lastRunAt}>{lastRunLabel}</time> : lastRunLabel}{lastRunAt && run?.by && <>{" "}<RunBy uid={run.by.uid} auto={run.by.auto} /></>}</p>
            {/* How many concepts this brand's run produced and why (20 to 40, by spend and launch pace). */}
            {run?.summary?.sizing?.reason && <p title="Most brands get 20 concepts a week. Larger accounts that also launch more new ads get up to 40.">{run.summary.sizing.reason}</p>}
            {runProblem && <p className="text-red-600">{runProblem}</p>}
            <p>Next run: {nextRunAt ? <><time dateTime={nextRunAt}>{nextRunLabel}</time> (Sydney time)</> : loading ? "Loading…" : schedule?.enabled === false ? "Not scheduled" : "Unavailable"}</p>
          </div>}
          </div>
        </div>
      )}
      {ideas.length === 0 && !loading && !jobActive && !err && <p className="text-xs font-normal text-neutral-400">Needs analyzed ads and completed research</p>}

      {selectedBrandId && <RunModelControls models={models} operations={RUN_OPERATIONS.weekly} disabled={Boolean(jobActive)} />}
      {ideas.length > 0 && <RunModelControls models={models} operations={RUN_OPERATIONS.weeklyBrief} title="Models for the next idea brief" disabled={Boolean(startingBrief)} />}
      {ideas.some((idea) => idea.format === "static") && <RunModelControls models={models} operations={RUN_OPERATIONS.weeklyStatic} title="Models for the next static" disabled={Boolean(startingStatic)} />}
      <ErrorBanner message={err} />
      <PartialResultsNotice active={Boolean(jobActive)} completed={0} total={1} label="concept board" />
      {/* Why the week's concepts lean the way they do: one sentence from the account's last-14-days read, the full read on request. */}
      {selectedBrandId && ideas.length > 0 && whyTheseAdsOf(run) && (
        <details className="rounded-lg border border-neutral-200 bg-white px-4 py-3 text-xs leading-5 text-[#6d605a]">
          <summary className="cursor-pointer"><strong className="text-[#4f4039]">Why these ads:</strong> {whyTheseAdsOf(run).brief}</summary>
          {whyTheseAdsOf(run).paragraphs.map((paragraph) => <p key={paragraph} className="mt-2">{paragraph}</p>)}
        </details>
      )}

      {!selectedBrandId ? (
        <EmptyState icon={MousePointerClick} title="No account selected" hint="Select an account above to run the weekly strategist." className="min-h-[420px]" />
      ) : (
        <>
          {ideas.length === 0 ? (
            <ProgressiveSection
              title="Concept board"
              description={jobActive ? "Concepts will appear here as soon as the strategist finishes computing them." : "Run Strategy to generate concepts from analyzed ads and research."}
              active={loading || weeklyPhase === "running_strategist" || weeklyPhase === "saving_concepts"}
              cards={6}
            />
          ) : (
            <div className="space-y-4">
              <div className="cs-weekly-filters">
                <div className="cs-weekly-switchers-row">
                  <SegmentedFilter items={STATUSES} value={status} onChange={setStatusFilter} counts={statusCounts} />
                </div>
                <div className={`cs-weekly-dropdown-row ${showProductFilter ? "has-product" : ""}`}>
                  {showProductFilter && (
                    <Select value={activeProduct || "all"} onValueChange={setProductFilter}>
                      <SelectTrigger className="cs-weekly-filter-select w-full px-3" title={unassigned ? `${unassigned} concept${unassigned === 1 ? "" : "s"} could not be matched to one product and show only under All` : undefined}>
                        <SelectValue placeholder="Product" />
                      </SelectTrigger>
                      <SelectContent className="cs-select-content bg-white">
                        <SelectItem value="all">Product: All</SelectItem>
                        {products.map((product) => <SelectItem key={product.id} value={product.id}>{product.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                  {[
                    ["persona", "Persona", options.persona],
                    ["angle", "Angle", options.angle],
                    ["format", "Format", options.format],
                    ["awareness", "Awareness", options.awareness],
                    ["production", "Production", options.production],
                  ].map(([key, label, values]) => (
                    <Select key={key} value={pickedOf(filters[key])[0] ?? "all"} onValueChange={(value) => setFilters((current) => ({ ...current, [key]: value }))}>
                      <SelectTrigger className="cs-weekly-filter-select w-full px-3">
                        <SelectValue placeholder={label} />
                      </SelectTrigger>
                      <SelectContent className="cs-select-content bg-white">
                        <SelectItem value="all">{label}: All</SelectItem>
                        {values.map((value) => <SelectItem key={value} value={value}>{key === "production" ? (value === UGC_FILTER ? "UGC (creator shoot)" : PRODUCTION_NOTES[value]?.label ?? value) : value}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  ))}
                  {filtersActive && (
                    <button type="button" onClick={clearFilters} className="cs-weekly-clear">Clear filters</button>
                  )}
                </div>
              </div>

              {/* Built on your ads / Fresh concepts, then the concept types inside the tab. */}
              <div className="cs-weekly-tabbar">
              <div className="cs-weekly-tabs" role="tablist" aria-label="Concept source">
                {conceptTabs.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={activeGroup === item.key}
                    onClick={() => pickGroup(item.key)}
                    className={`cs-weekly-tabs__item ${activeGroup === item.key ? "is-active" : ""}`}
                  >
                    {item.title} <span>{item.count}</span>
                  </button>
                ))}
              </div>
              <p className="cs-weekly-tabs__hint">{conceptTabs.find((item) => item.key === activeGroup)?.hint}</p>
              <SegmentedFilter items={groupTiers} value={activeTier} onChange={setTier} counts={tierCounts} compact />
              </div>

              {shown.length === 0 ? (
                <EmptyState
                  icon={MousePointerClick}
                  title="Nothing here"
                  hint={filtersActive ? "No concepts match these filters."
                    : inGroup.length ? `No ${STATUSES.find((item) => item.key === status)?.label.toLowerCase()} concepts of this type.`
                      : `No ${STATUSES.find((item) => item.key === status)?.label.toLowerCase()} concepts in this tab.`}
                />
              ) : <div className="cs-weekly-weeks">{weeks.map((week) => (
                <section key={week.key} className="cs-weekly-week" aria-label={week.date ? `${week.label}, ${week.date}` : week.label}>
                  <div className="cs-weekly-week__divider">
                    <h3>{week.label}</h3>
                    {week.date && <span className="cs-weekly-week__date">{week.date}</span>}
                    <span className="cs-weekly-week__count">{week.items.length}</span>
                    <i aria-hidden="true" />
                  </div>
                  <div className="cs-weekly-grid">
                    {[week.items.filter((_, index) => index % 2 === 0), week.items.filter((_, index) => index % 2 === 1)].map((column, columnIndex) => (
                      <div key={columnIndex} className="cs-weekly-grid__column">
                        {column.map((idea) => (
                          <ConceptCard
                            key={idea.id}
                            idea={idea}
                            brief={idea.sourceEvidence?.brief_copy}
                            briefing={briefing}
                            generatingStatics={generatingStatics}
                            leaving={leaving.has(idea.id)}
                            approve={approve}
                            updateStatus={updateStatus}
                            makeBrief={makeBrief}
                            makeStatic={makeStatic}
                            openAnchor={selectedProductId ? openAnchor : null}
                            openingAnchor={openingAnchor}
                            adAccountId={adAccountId}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                </section>
              ))}</div>}
              {hasMore && (
                <div className="cs-weekly-more">
                  <button type="button" onClick={loadOlder} disabled={loadingMore} className="cs-weekly-more__button">
                    {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
                    {loadingMore ? "Loading…" : "Load older concepts"}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      <AdDetailDrawer
        ad={anchorDrawerAd}
        onClose={() => setAnchorDrawerAd(null)}
        productId={selectedProductId}
        sourceAd={anchorDrawerAd}
        adAccountId={adAccountId}
      />
    </div>
    </AdMediaProvider>
  );
}

function SegmentedFilter({ items, value, onChange, counts, compact = false }) {
  return (
    <div className={`cs-weekly-switcher ${compact ? "is-compact" : ""}`}>
      {items.map((item) => (
        <button key={item.key} type="button" title={item.hint} onClick={() => onChange(item.key)} className={`cs-weekly-switcher__item ${value === item.key ? "is-active" : ""}`}>
          {item.label} <span>{counts[item.key] || 0}</span>
        </button>
      ))}
    </div>
  );
}

export function ConceptCard({ idea, brief, briefing, generatingStatics, updating, approve, updateStatus, makeBrief, makeStatic, openAnchor = null, openingAnchor = null, adAccountId = null, leaving = false }) {
  const writing = briefing.has(idea.id);
  const isStatic = idea.format === "static";
  const statics = idea.statics || [];
  const generatingStatic = generatingStatics.has(idea.id);
  const approved = idea.status === "approved" || idea.status === "sent_to_inspo";
  const rejected = idea.status === "rejected";
  const archived = idea.status === "archived";

  return (
    <article className={`cs-weekly-card${leaving ? " cs-card-leaving" : ""}`}>
      <header className="cs-weekly-card__header">
        <h3>{idea.title}</h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className={`cs-weekly-pill is-tier tier-${idea.tier}`}>{formatTier(idea.tier)}</span>
          {isAnalysisIdea(idea) && <span className="cs-weekly-pill" title={`Developed from the ad analysis idea "${String(idea.referenceSource).replace(/^seed:\s*/i, "")}"`}>From ad analysis gap</span>}
          {competitorGapOf(idea) && <span className="cs-weekly-pill" title={competitorGapOf(idea)}>From competitor gap</span>}
          {approved && <span className="cs-weekly-pill is-status is-approved">Starred</span>}
          {rejected && <span className="cs-weekly-pill is-status">Dismissed</span>}
          {archived && <span className="cs-weekly-pill is-status" title="Left pending for 4 weeks">Archived</span>}
        </div>
      </header>

      <div className="cs-weekly-card__body">
        {idea.anchorAdId
          ? <AnchorAdLead idea={idea} onOpen={openAnchor} opening={openingAnchor === idea.id} disabled={Boolean(openingAnchor)} adAccountId={adAccountId}>
            <p className="text-sm font-normal leading-6 text-[#5f524c]">{idea.conceptDescription}</p>
          </AnchorAdLead>
          : <p className="text-sm font-normal leading-6 text-[#5f524c]">{idea.conceptDescription}</p>}
        {idea.anchorAdId && idea.hypothesis && <p className="mt-3 text-xs font-normal leading-5 text-[#6d605a]"><strong className="text-[#4f4039]">Why this ad:</strong> {idea.hypothesis}</p>}
        {idea.suggestedAngle && <p className="mt-4 text-sm text-[#3b2c26]"><strong>Angle:</strong> <span className="underline decoration-[#6c3403]/35 underline-offset-4">{idea.suggestedAngle}</span></p>}
        {!idea.anchorAdId && idea.hypothesis && <p className="mt-3 text-xs font-normal leading-5 text-[#6d605a]"><strong className="text-[#4f4039]">Hypothesis:</strong> {idea.hypothesis}</p>}
        {idea.whyNow && <p className="mt-2 text-xs font-normal leading-5 text-[#6d605a]"><strong className="text-[#4f4039]">Why now:</strong> {idea.whyNow}</p>}

        <div className="mt-4 flex flex-wrap gap-2">
          {idea.format && <span className="cs-weekly-pill">{idea.format}</span>}
          {idea.awarenessStage && <span className="cs-weekly-pill">{idea.awarenessStage}</span>}
          {idea.targetPersona && <span className="cs-weekly-pill">{idea.targetPersona}</span>}
          {PRODUCTION_NOTES[productionKey(idea.productionNote)] && (
            <span className={`cs-weekly-pill is-production is-${productionKey(idea.productionNote)}`} title={PRODUCTION_NOTES[productionKey(idea.productionNote)].hint}>
              {PRODUCTION_NOTES[productionKey(idea.productionNote)].label}
            </span>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {isStatic && (
            <button type="button" onClick={() => makeStatic(idea.id)} disabled={generatingStatic} className="cs-weekly-static-button">
              {generatingStatic ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
              {generatingStatic ? "Generating…" : statics.length ? "New Static" : "Generate Static"}
            </button>
          )}
          <button type="button" onClick={() => makeBrief(idea.id)} disabled={writing} className="cs-weekly-brief-button">
            {writing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardList className="h-4 w-4" />}
            {writing ? "Writing…" : idea.format === "static" ? (brief ? "Regenerate Brief" : "Generate Brief") : (brief ? "Regenerate Script" : "Generate Script")}
          </button>
          <span className="flex-1" />
          {/* Kept together: when they don't fit beside the generate buttons
              they wrap as a pair to the start of the next row. */}
          <ConceptDecision idea={idea} updating={updating} approve={approve} updateStatus={updateStatus} />
        </div>

        {isStatic && (generatingStatic || statics.length > 0) && <ConceptStatics statics={statics} generating={generatingStatic} />}
        {brief && <FactWarnings brief={brief} className="mb-2" />}
        {brief && <Brief brief={brief} />}
      </div>
    </article>
  );
}

WeeklyView.propTypes = { ctx: PropTypes.object.isRequired };
SegmentedFilter.propTypes = { items: PropTypes.array.isRequired, value: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired, counts: PropTypes.object.isRequired, compact: PropTypes.bool };
ConceptCard.propTypes = {
  idea: PropTypes.object.isRequired,
  brief: PropTypes.object,
  briefing: PropTypes.instanceOf(Set).isRequired,
  generatingStatics: PropTypes.instanceOf(Set).isRequired,
  updating: PropTypes.string,
  approve: PropTypes.func.isRequired,
  updateStatus: PropTypes.func.isRequired,
  leaving: PropTypes.bool,
  makeBrief: PropTypes.func.isRequired,
  makeStatic: PropTypes.func.isRequired,
  openAnchor: PropTypes.func,
  openingAnchor: PropTypes.string,
  adAccountId: PropTypes.string,
};
