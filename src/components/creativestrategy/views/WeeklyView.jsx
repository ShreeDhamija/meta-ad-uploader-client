// Weekly Ideas: the state and actions behind the board (paper/WeeklyBoard draws it).
import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { toast } from "@/components/ui/toast";
import { creativeApi, peekCached } from "@/lib/creativeApi";
import { AdMediaProvider } from "../meta-media";
import AdDetailDrawer from "./AdDetailDrawer";
import GenerateInputsDialog from "../GenerateInputsDialog";
import { ideaAsksFirst, ideaBriefInputs, ideaBriefRequest } from "../brief-inputs";
import WeeklyBoard from "../paper/WeeklyBoard";
import {
  CONCEPT_GROUPS, IDEA_TAGS, PRODUCTION_NOTES, TIERS, UGC_FILTER, WEEK_TIME_ZONE,
  conceptGroupOf, groupByWeek, isUgcShoot, productionKey, tagKey, tierGroupOf, weekStartOf,
} from "./weekly-parts";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { CARD_LEAVE_MS } from "../ui";
import { useJobRunner, useJobs } from "../JobsContext";

const isActive = (job) => job.status == null || job.status === "queued" || job.status === "running";

// A filter is "all" or a list of values.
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

  // A concept another tab asked for (the Strategy map's "View full details"):
  // the board moves to the tab and status that hold it, scrolls to its card and
  // outlines it for a few seconds.
  const [focusId, setFocusId] = useState(() => ctx.peekFocusIdea?.() || null);
  useEffect(() => { ctx.clearFocusIdea?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [focusedId, setFocusedId] = useState(null);
  const focusTries = useRef(0);
  useEffect(() => {
    if (!focusId || !selectedBrandId || loadedFor !== selectedBrandId || loadingMore) return;
    const idea = ideas.find((item) => item.id === focusId);
    if (!idea) {
      // Not among the concepts loaded so far: look a few pages back before giving up.
      if (hasMore && focusTries.current < 3) { focusTries.current += 1; loadOlder(); return; }
      setFocusId(null);
      toast.error("That concept is no longer in Weekly Ideas");
      return;
    }
    const ideaStatus = idea.status ?? "pending";
    setStatusFilter(ideaStatus === "sent_to_inspo" ? "approved" : ideaStatus);
    setFilters(ALL_FILTERS);
    setProductFilter("all");
    setGroup(conceptGroupOf(idea));
    setTier("all");
    setFocusedId(idea.id);
    setFocusId(null);
  }, [focusId, ideas, loadedFor, selectedBrandId, hasMore, loadingMore]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!focusedId) return undefined;
    // After the board has drawn the tab the card is on.
    const scroll = window.setTimeout(() => {
      document.querySelector(`[data-idea-id="${window.CSS?.escape ? window.CSS.escape(focusedId) : focusedId}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 120);
    const clear = window.setTimeout(() => setFocusedId(null), 6000);
    return () => { window.clearTimeout(scroll); window.clearTimeout(clear); };
  }, [focusedId]);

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
  // Dismisses every concept of a past week that is still to review, in one go.
  const dismissAll = async (ids) => {
    const wanted = new Set(ids);
    const targets = ideas.filter((item) => wanted.has(item.id) && (item.status ?? "pending") === "pending");
    if (targets.length === 0) return;
    const targetIds = new Set(targets.map((item) => item.id));
    setErr(null);
    if (targets.some((item) => !inStatus({ ...item, status: "rejected" }))) {
      setLeaving((current) => new Set([...current, ...targetIds]));
      await new Promise((resolve) => { window.setTimeout(resolve, CARD_LEAVE_MS); });
    }
    targets.forEach((item) => deciding.current.set(item.id, "rejected"));
    setIdeas((current) => current.map((item) => (targetIds.has(item.id) ? { ...item, status: "rejected" } : item)));
    setLeaving((current) => new Set([...current].filter((id) => !targetIds.has(id))));
    const results = await Promise.allSettled(targets.map((item) => creativeApi.setIdeaStatus(item.id, "rejected")));
    shownRequest.current = loadRequest.current;
    targets.forEach((item) => { if (deciding.current.get(item.id) === "rejected") deciding.current.delete(item.id); });
    const failed = new Map(targets.filter((_, index) => results[index].status === "rejected").map((item) => [item.id, item.status]));
    if (failed.size > 0) {
      setIdeas((current) => current.map((item) => (failed.has(item.id) ? { ...item, status: failed.get(item.id) } : item)));
      setErr(`${failed.size} concept${failed.size === 1 ? "" : "s"} could not be dismissed. Try again.`);
    }
    load(selectedBrandId, { silent: true });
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

  // A video idea first opens the Generate popup (length, format, must say, notes); a static idea starts at once.
  const [briefAsk, setBriefAsk] = useState(null);
  const makeBrief = (id, idea = null) => (ideaAsksFirst(idea) ? setBriefAsk(idea) : startBrief(id));
  const startBrief = async (id, inputs = {}) => {
    setErr(null);
    setStartingBrief(id);
    try {
      const { jobId } = await creativeApi.generateBrief(id, chosenProductId, models.forRun(RUN_OPERATIONS.weeklyBrief), inputs);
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
  // The status dropdown counts the open tab with the filters on, the same
  // concepts "All types" counts, so the two agree.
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
  const nextRunAt = schedule?.nextRunAt;
  // On the user's own clock, e.g. "Dec 28, 9:00 AM".
  const nextRunLabel = nextRunAt ? new Date(nextRunAt).toLocaleString(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }) : null;
  const filtersActive = Object.values(filters).some((value) => pickedOf(value).length > 0) || Boolean(activeProduct);
  const clearFilters = () => { setFilters(ALL_FILTERS); setProductFilter("all"); };
  const unassigned = showProductFilter ? ideas.filter((idea) => !(idea.productIds || []).length).length : 0;
  const weeklyPhase = weeklyJob?.progress?.phase;

  // The board draws everything from this state (paper/WeeklyBoard).
  return (
    <AdMediaProvider key={selectedProductId || "none"} productId={selectedProductId}>
      <WeeklyBoard board={{
        selectedBrandId, selectedProductId, adAccountId, renderHeaderActions, models,
        ideas, inProduct, shown, weeks, latestWeek, latestWeekIdeas, loading: loading || (Boolean(selectedBrandId) && loadedFor !== selectedBrandId), err, jobActive: Boolean(jobActive), weeklyPhase,
        conceptTabs, activeGroup, setGroup: pickGroup, groupTiers, hasMore, loadingMore, loadOlder,
        status, setStatus: setStatusFilter, statusCounts: tabStatusCounts, tier: activeTier, setTier, tierCounts,
        filters, setFilters, options, pageOptions, pageProducts, filtersActive, clearFilters,
        products, showProductFilter, activeProduct, setProductFilter, unassigned,
        run, schedule, nextRunAt, nextRunLabel,
        runStrategy, approve, updateStatus, dismissAll, makeBrief, makeStatic,
        briefing, generatingStatics, leaving, startingBrief, startingStatic, focusedId,
        openAnchor: selectedProductId ? openAnchor : null, openingAnchor,
      }} />
      <AdDetailDrawer
        ad={anchorDrawerAd}
        onClose={() => setAnchorDrawerAd(null)}
        productId={selectedProductId}
        sourceAd={anchorDrawerAd}
        adAccountId={adAccountId}
      />
      <GenerateInputsDialog request={briefAsk ? ideaBriefRequest(briefAsk) : null} productId={chosenProductId || selectedProductId || undefined}
        onClose={() => setBriefAsk(null)} onConfirm={(inputs) => { const idea = briefAsk; setBriefAsk(null); startBrief(idea.id, ideaBriefInputs(inputs)); }} />
    </AdMediaProvider>
  );
}

WeeklyView.propTypes = { ctx: PropTypes.object.isRequired };
