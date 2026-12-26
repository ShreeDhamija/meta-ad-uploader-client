// Cross-tab job tracking. The worker jobs (research, generate, analyze, weekly,
// …) run on the backend and never stop when the user switches tabs — but the
// per-view pollers used to unmount and lose their progress display. This
// provider lifts polling above the view switch: it tracks job ids centrally,
// polls them every 2s, restores history from the database, and exposes milestone
// labels per job type. No SSE — just resilient polling.
/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Loader2 } from "./icons";
import { toast } from "@/components/ui/toast";
import { creativeApi } from "@/lib/creativeApi";
import { setFaviconDot } from "@/lib/faviconDot";
import { isCurrentSessionResult } from "./job-notifications";
import { timeProgress } from "./job-estimates";

const POLL_MS = 2000;
const JobsContext = createContext(null);
const ACTIVE = (status) => status === "queued" || status === "running" || status == null;
const millis = (value) => value ? new Date(value).getTime() : 0;
// Steps the backend runs on its own between user-visible jobs (e.g. refreshing
// brand learnings between ad analysis and weekly strategy). They're still
// polled, so the jobs chained after them are picked up, but never shown or
// counted as unread. An uploaded reference's analysis is one too: its card in
// the swipe file says when it is analyzing and when that failed.
const BACKGROUND_KINDS = new Set(["learning_truths", "inspo_analyze"]);
const isVisible = (job) => !BACKGROUND_KINDS.has(job.type || job.meta?.kind);

export function jobOutcome(job) {
  if (job.status === "cancelled") return "cancelled";
  if (job.status === "failed") return "failed";
  if (job.status !== "completed") return null;
  return (Array.isArray(job.result?.errors) && job.result.errors.length) || job.result?.failed > 0 || partialErrors(job).length ? "failed" : "completed";
}

// Parts of a finished job that failed while the rest succeeded (research phases
// and the Reddit pass). Reported in the tracker, never in the view.
function partialErrors(job) {
  const result = job.result || {};
  const errors = (Array.isArray(result.phases) ? result.phases : [])
    .filter((phase) => phase && phase.ok === false).map((phase) => `Phase ${phase.phase}: ${phase.error || "failed"}`);
  if (result.reddit?.ok === false) errors.push(`Reddit research: ${result.reddit.error || "failed"}`);
  return errors;
}

function normalizeJob(job) {
  return { ...job, executionStartedAt: job.startedAt, startedAt: millis(job.createdAt), finishedAt: millis(job.completedAt),
    meta: { kind: job.type, brandId: job.clientId, productId: job.productId,
      accountName: job.accountName, productName: job.productName } };
}

export function JobsProvider({ children, userId, activeTab, resultTabFor }) {
  // The database is the source of truth, including after a browser refresh.
  const [jobs, setJobs] = useState({});
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState(null);
  const [nextOffset, setNextOffset] = useState(null);
  const jobsRef = useRef(jobs);
  const olderLoaded = useRef(false);
  const loadingOlder = useRef(false);
  const sessionStartedAt = useRef(Date.now());
  const sessionJobs = useRef(new Set());
  // Finished jobs up to this moment are hidden from the tracker (per browser).
  const clearedKey = `cs-jobs-cleared:${userId}`;
  const [clearedAt, setClearedAt] = useState(() => {
    try { return Number(localStorage.getItem(clearedKey)) || 0; } catch { return 0; }
  });
  const clearHistory = useCallback(() => {
    const now = Date.now();
    setClearedAt(now);
    try { localStorage.setItem(clearedKey, String(now)); } catch { /* Keep session state. */ }
  }, [clearedKey]);
  const [readResults, setReadResults] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(`cs-read-jobs:${userId}`) || "[]")); } catch { return new Set(); }
  });
  jobsRef.current = jobs;

  const resultKey = (job) => `${job.id}:${jobOutcome(job)}`;
  // A job the user cancelled is not news: it never lights up the tracker.
  const unreadResults = Object.values(jobs).filter((job) =>
    isVisible(job) && jobOutcome(job) && jobOutcome(job) !== "cancelled" && Math.max(job.finishedAt || 0, job.startedAt || 0) > clearedAt && isCurrentSessionResult(job, sessionStartedAt.current, sessionJobs.current) && !readResults.has(resultKey(job)));
  // A finished step of a product setup or weekly run that is still going is not
  // a result yet: the tracker turns green once the whole run is done. Another
  // run or a one-off job finishing meanwhile still counts, and so does a failure.
  const activeRuns = new Set(Object.values(jobs).filter((job) => ACTIVE(job.status) && job.run?.id).map((job) => job.run.id));
  const unreadSuccess = unreadResults.some((job) => jobOutcome(job) === "completed" && !(job.run?.id && activeRuns.has(job.run.id)));
  const unreadStatus = unreadResults.some((job) => jobOutcome(job) === "failed") ? "failed" : unreadSuccess ? "completed" : null;
  // A result that lands while the user is in another window or tab puts a red dot on
  // the browser tab's icon until they come back.
  const news = unreadResults.filter((job) => jobOutcome(job) === "failed" || !(job.run?.id && activeRuns.has(job.run.id))).map(resultKey).sort().join();
  useEffect(() => { if (news && !document.hasFocus()) setFaviconDot(true); }, [news]);
  useEffect(() => {
    const clear = () => setFaviconDot(false);
    window.addEventListener("focus", clear);
    return () => { window.removeEventListener("focus", clear); clear(); };
  }, []);

  // Tabs with results the user has not looked at yet get a red dot in the sidebar.
  // Saved per browser as the finish time of the newest result each tab has shown,
  // so work that finished while they were away counts too. `base` is the newest
  // result there was the first time: everything before it is history, not news.
  const seenKey = `cs-tab-seen:${userId}`;
  const [tabSeen, setTabSeen] = useState(() => {
    try { return JSON.parse(localStorage.getItem(seenKey)) || null; } catch { return null; }
  });
  const newestByTab = useMemo(() => {
    const newest = {};
    for (const job of Object.values(jobs)) {
      const tab = job.status === "completed" && isVisible(job) ? resultTabFor?.(job) : null;
      if (tab) newest[tab] = Math.max(newest[tab] || 0, job.finishedAt || 0);
    }
    return newest;
  }, [jobs, resultTabFor]);
  const unreadTabs = useMemo(() => (tabSeen
    ? Object.fromEntries(Object.entries(newestByTab).filter(([tab, at]) => tab !== activeTab && at > (tabSeen[tab] ?? tabSeen.base)).map(([tab]) => [tab, true]))
    : {}), [tabSeen, newestByTab, activeTab]);
  // Opening a tab, from the sidebar or a job's results, shows its latest results.
  useEffect(() => {
    if (historyLoading || historyError) return;
    const next = tabSeen || { base: Math.max(0, ...Object.values(newestByTab)) };
    const at = newestByTab[activeTab] || 0;
    if (tabSeen && at <= (tabSeen[activeTab] ?? tabSeen.base)) return;
    const saved = at ? { ...next, [activeTab]: at } : next;
    setTabSeen(saved);
    try { localStorage.setItem(seenKey, JSON.stringify(saved)); } catch { /* Keep session state. */ }
  }, [historyLoading, historyError, newestByTab, activeTab, tabSeen, seenKey]);

  const markRead = useCallback((list) => {
    setReadResults((current) => {
      const next = new Set(current);
      for (const job of list) if (jobOutcome(job)) next.add(`${job.id}:${jobOutcome(job)}`);
      if (next.size === current.size) return current;
      try { localStorage.setItem(`cs-read-jobs:${userId}`, JSON.stringify([...next])); } catch { /* Keep session state. */ }
      return next;
    });
  }, [userId]);
  const markResultsRead = useCallback(() => markRead(Object.values(jobs)), [jobs, markRead]);
  // Opening a tab clears its red dot, and its finished jobs from the tracker's
  // "Job success" with it. Results on other tabs keep the message up, and errors
  // stay until the tracker is opened. Finished jobs that have no tab of their own
  // go with the last one that does, or nothing would ever clear them.
  const openedTab = useRef(activeTab);
  useEffect(() => {
    if (openedTab.current === activeTab) return;
    openedTab.current = activeTab;
    const done = unreadResults.filter((job) => jobOutcome(job) === "completed");
    const here = done.filter((job) => resultTabFor?.(job) === activeTab);
    const elsewhere = done.some((job) => ![null, undefined, activeTab].includes(resultTabFor?.(job)));
    if (here.length) markRead(elsewhere ? here : done);
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // The tracker registers how a result opens ({ resultTabFor, onOpenResult }), for the toast's View button.
  const resultOpener = useRef(null);
  const setResultOpener = useCallback((opener) => { resultOpener.current = opener; }, []);
  // Each result that lands during this visit is announced once, as it lands.
  const announced = useRef(new Set());
  useEffect(() => {
    for (const job of unreadResults) {
      const key = resultKey(job);
      if (announced.current.has(key)) continue;
      announced.current.add(key);
      const where = [job.meta?.accountName, job.meta?.productName].filter(Boolean).join(" · ") || undefined;
      if (jobOutcome(job) === "failed") toast.error(`${jobTitle(job)} failed`, { description: where ? `${where}. Details are in Job history.` : "Details are in Job history." });
      else {
        // Same destination as "View results" in the job tracker, when this job has one.
        const tab = resultOpener.current?.resultTabFor?.(job);
        toast.success(`${jobTitle(job)} finished`, {
          description: where,
          ...(tab ? { action: { label: "View", onClick: () => { markRead([job]); resultOpener.current?.onOpenResult?.(job, tab); } } } : {}),
        });
      }
    }
  });
  const mergeJobs = useCallback((rows) => {
    for (const row of rows) if (ACTIVE(row.status)) sessionJobs.current.add(row.id);
    setJobs((previous) => {
      const next = { ...previous };
      for (const row of rows) {
        const current = next[row.id];
        if (current?.updatedAt && millis(current.updatedAt) > millis(row.updatedAt)) continue;
        next[row.id] = { ...current, ...normalizeJob(row) };
      }
      return next;
    });
  }, []);

  const refreshHistory = useCallback(async () => {
    try {
      const response = await creativeApi.getJobHistory();
      mergeJobs([...(response.jobs || []), ...(response.active || [])]);
      if (!olderLoaded.current) setNextOffset(response.nextOffset ?? null);
      setHistoryError(null);
    } catch (error) { setHistoryError(error.message); }
    finally { setHistoryLoading(false); }
  }, [mergeJobs]);

  const loadMore = useCallback(async () => {
    if (nextOffset == null || loadingOlder.current) return;
    loadingOlder.current = true; setHistoryLoading(true);
    try {
      const response = await creativeApi.getJobHistory(nextOffset);
      mergeJobs(response.jobs || []);
      olderLoaded.current = true;
      setNextOffset(response.nextOffset ?? null); setHistoryError(null);
    } catch (error) { setHistoryError(error.message); }
    finally { loadingOlder.current = false; setHistoryLoading(false); }
  }, [nextOffset, mergeJobs]);

  // `extra` seeds a new record's top-level fields (e.g. the run it belongs to)
  // until the first poll fills in the rest.
  const track = useCallback((id, meta = {}, extra = {}) => {
    if (!id) return;
    sessionJobs.current.add(id);
    setJobs((previous) => ({ ...previous, [id]: previous[id]
      ? { ...previous[id], meta: { ...previous[id].meta, ...Object.fromEntries(Object.entries(meta).filter(([, value]) => value != null)) } }
      : { ...extra, id, status: "queued", progress: {}, meta, startedAt: Date.now() } }));
  }, []);

  const refreshRef = useRef(null);
  refreshRef.current = refreshHistory;
  useEffect(() => {
    refreshHistory();
    const interval = setInterval(refreshHistory, 10000);
    return () => clearInterval(interval);
  }, [refreshHistory]);

  // Cancel a queued or running job. The steps chained after it never start,
  // so their "waiting" placeholders disappear with it.
  const cancel = useCallback(async (id) => {
    await creativeApi.cancelJob(id);
    setJobs((previous) => previous[id]
      ? { ...previous, [id]: { ...previous[id], status: "cancelled", upcoming: [], error: "Cancelled by user", finishedAt: Date.now() } }
      : previous);
    await refreshHistory();
  }, [refreshHistory]);

  useEffect(() => {
    let cancelled = false;
    let polling = false;
    const tick = async () => {
      if (polling) return;
      polling = true;
      try {
        await Promise.all(Object.values(jobsRef.current).filter((job) => ACTIVE(job.status)).map(async (current) => {
          try {
            const { job } = await creativeApi.getJob(current.id);
            if (cancelled || !job) return;
            mergeJobs([job]);
            // A run's step can queue more steps itself (winner analysis, a
            // competitor's ads, the starter brief): fetch them now, not on the
            // next 10s refresh, so the run never looks finished in between.
            if (!ACTIVE(job.status) && job.run?.id) refreshRef.current?.();
            for (const next of Array.isArray(job.progress?.nextJobs) ? job.progress.nextJobs : []) {
              track(next.jobId, { kind: next.type, brandId: next.clientId || current.meta?.brandId, productId: next.productId || current.meta?.productId },
                current.run ? { run: current.run } : {});
            }
          } catch { /* Retry transient polling failures. */ }
        }));
      } finally { polling = false; }
    };
    tick();
    const interval = setInterval(tick, POLL_MS);
    return () => { cancelled = true; clearInterval(interval); };
  }, [mergeJobs, track]);

  const visibleJobs = useMemo(() => Object.fromEntries(Object.entries(jobs).filter(([, job]) => isVisible(job))), [jobs]);
  // Steps a running job will start next (e.g. product setup: research → ad
  // analysis → library → weekly strategy), shown as "waiting" so the whole
  // plan is visible from the start. They are replaced by the real jobs as the
  // chain advances, and vanish if a step fails (the chain stops there).
  const waitingJobs = useMemo(() => {
    const out = {};
    const all = Object.values(jobs);
    const realActive = all.filter((job) => ACTIVE(job.status));
    for (const parent of realActive) {
      (Array.isArray(parent.upcoming) ? parent.upcoming : []).forEach((step, index) => {
        if (BACKGROUND_KINDS.has(step.type)) return;
        const sameRunning = realActive.some((job) => job.type === step.type && (job.only || null) === (step.only || null)
          && job.meta?.brandId === parent.meta?.brandId && (step.type === "weekly_strategy" || job.meta?.productId === parent.meta?.productId));
        if (sameRunning) return;
        const id = `waiting:${parent.id}:${index}`;
        out[id] = { id, type: step.type, only: step.only, status: "waiting", progress: {}, waitingOrder: index,
          startedAt: parent.startedAt, run: parent.run || null, meta: { ...parent.meta, kind: step.type } };
      });
    }
    return out;
  }, [jobs]);
  // Same list minus finished jobs the user cleared; active jobs always show.
  const trackerJobs = useMemo(() => ({ ...Object.fromEntries(Object.entries(visibleJobs).filter(([, job]) =>
    ACTIVE(job.status) || Math.max(job.finishedAt || 0, job.startedAt || 0) > clearedAt)), ...waitingJobs }), [visibleJobs, waitingJobs, clearedAt]);
  const unreadErrors = unreadResults.filter((job) => jobOutcome(job) === "failed").length;
  const value = useMemo(() => ({ jobs: visibleJobs, trackerJobs, clearHistory, track, cancel, historyLoading, historyError, nextOffset, loadMore, refreshHistory, unreadStatus, unreadErrors, unreadTabs, markResultsRead, setResultOpener }), [setResultOpener, unreadTabs, visibleJobs, trackerJobs, clearHistory, track, cancel, historyLoading, historyError, nextOffset, loadMore, refreshHistory, unreadStatus, unreadErrors, markResultsRead]);
  return <JobsContext.Provider value={value}>{children}</JobsContext.Provider>;
}
JobsProvider.propTypes = { children: PropTypes.node, userId: PropTypes.string, activeTab: PropTypes.string, resultTabFor: PropTypes.func };

export function useJobs() {
  const ctx = useContext(JobsContext);
  if (!ctx) throw new Error("useJobs must be used within JobsProvider");
  return ctx;
}

// Hook a view uses for ONE job kind+scope. Returns the matched tracked job
// (most recent for this kind/scope) + a `start(jobId)` to track a new run.
// Fires onComplete exactly once when a tracked job finishes successfully — even
// if the job completed while the view was unmounted (the view re-adopts it on
// remount and reloads its data).
// `match` narrows further, e.g. to tell Monthly Review winner analysis apart
// from a regular Insights run (both are analyze_ads).
export function useJobRunner({ kind, brandId, productId, enabled = true, restoreFinished = true, skipOldResults = false, match, onComplete, onFail }) {
  const { jobs, track } = useJobs();
  // When this view began showing this account/product. With `skipOldResults`,
  // a job that had already finished by then does not call onComplete/onFail:
  // the view has just loaded, so that job's result is already in what it read,
  // and reloading would only fetch everything twice. A job seen running here
  // always reports. (A minute's allowance for the browser's and the service's clocks.)
  const scope = `${brandId ?? ""}|${productId ?? ""}`;
  const openedAt = useRef({ scope, at: Date.now() });
  if (openedAt.current.scope !== scope) openedAt.current = { scope, at: Date.now() };
  const firedRef = useRef(null);
  const observedJobs = useRef(new Set());
  const cbRef = useRef({ onComplete, onFail });
  cbRef.current = { onComplete, onFail };
  const matchRef = useRef(match);
  matchRef.current = match;

  const job = useMemo(() => {
    if (!enabled) return null;
    const matches = Object.values(jobs).filter((j) =>
      j.meta?.kind === kind &&
      (brandId == null || j.meta?.brandId === brandId) &&
      (productId == null || j.meta?.productId === productId) &&
      (!matchRef.current || matchRef.current(j)));
    for (const match of matches) if (ACTIVE(match.status)) observedJobs.current.add(match.id);
    matches.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
    return matches.find((match) => restoreFinished || observedJobs.current.has(match.id)) || null;
  }, [jobs, kind, brandId, productId, enabled, restoreFinished]);

  useEffect(() => {
    if (!job) return;
    const key = `${job.id}:${job.status}`;
    if ((job.status === "completed" || job.status === "failed" || job.status === "cancelled") && firedRef.current !== key) {
      firedRef.current = key;
      if (skipOldResults && !observedJobs.current.has(job.id) && job.finishedAt && job.finishedAt < openedAt.current.at - 60_000) return;
      if (job.status === "completed") cbRef.current.onComplete?.(job);
      else cbRef.current.onFail?.(job);
    }
  }, [job]);

  const start = useCallback((jobId) => {
    observedJobs.current.add(jobId);
    track(jobId, { kind, brandId, productId });
  }, [track, kind, brandId, productId]);

  // `launch(request)` flips `starting` on the moment the button is pressed, then
  // tracks the job id `request` resolves to. Starting a job is a round trip
  // (and some kick-offs do real work first), so without this the button looks
  // dead until the server answers. `starting` and the tracked job change in the
  // same render, so the button goes straight from "starting" to "running".
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const launch = useCallback(async (request) => {
    if (startingRef.current) return null;
    startingRef.current = true;
    setStarting(true);
    try {
      const jobId = await request();
      if (jobId) start(jobId);
      return jobId;
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, [start]);
  return { job, start, starting, launch };
}

// ── Milestones ────────────────────────────────────────────────────────────────
const RESEARCH_PHASES = [
  "Studying your brand", "Reading customer reviews", "Researching competitors",
  "Checking customer sentiment", "Writing the research report", "Building personas", "Mapping personas to your ads",
];
// Plain-English step names for the tracker. Unknown steps show "Working on it",
// never the internal phase key.
const PHASE_LABELS = {
  // analyze_ads
  ingest: "Fetching your ads from Meta", fetching_meta: "Fetching your ads from Meta", metrics: "Updating ad results",
  analyze: "Reading each ad's video, copy and hook", audit: "Comparing your ads to find what they share",
  audit_wave_1: "Grouping ads into patterns, themes and personas",
  audit_wave_2: "Finding the gaps and new concept ideas", assigning_personas: "Placing past ads under your personas",
  trending: "Finding trending creatives", curating_hooks: "Saving your best hooks",
  // generate_ad / scripts / briefs
  gathering_context: "Gathering brand context", planning_concepts: "Planning ad concepts", generating: "Creating images",
  picking_concept: "Picking a concept", writing_brief: "Writing the brief", writing_hooks: "Writing hooks",
  writing_script: "Writing the script", saving: "Saving", editing: "Applying your edit",
  // weekly strategy
  refreshing_knowledge: "Updating cross-account patterns", building_briefing: "Reviewing your account", running_strategist: "Writing this week's concepts", saving_concepts: "Saving concepts",
  // copy library
  writing_copy: "Writing hooks, headlines and primary text",
  // competitors
  syncing: "Fetching ads from the Meta Ad Library", researching_brand: "Researching the brand",
  // research / ingestion / inspiration
  mining_reddit: "Reading Reddit discussions", scraping_and_extracting: "Reading your website for features, pricing and reviews",
  collecting_brand_style: "Saving screenshots and brand images from your website",
  analyzing: "Analyzing the reference", analyzing_batch: "Analyzing references",
  // monthly review / cross-account
  reading_analysis: "Matching ads to their saved analysis", learning_naming: "Learning how your ads are named", writing_summaries: "Writing the month-by-month summaries",
  synthesizing_knowledge: "Finding patterns across accounts",
  // ad comments
  selecting_ads: "Choosing ads to read", reading_comments: "Reading comments from Meta", analyzing_comments: "Finding themes in the comments",
};
const KIND_LABEL = {
  research: "Product research", analyze_ads: "Ad analysis",
  generate_ad: "Static ad generation", edit_ad: "Static ad edit", generate_library: "Copy library generation", weekly_strategy: "Weekly strategy",
  ingest_context: "Reading your website", inspo_analyze: "Reference analysis", competitor_sync: "Competitor ads", competitor_analyze: "Competitor ad analysis", competitor_research: "Competitor research", trending_creative: "Trending creatives", ad_comments: "Ad comments",
  monthly_review: "Monthly Review refresh", cross_account_knowledge: "Cross-account learnings",
  generate_scripts: "Video scripts", generate_brief: "Briefs", weekly_brief: "Brief",
};

/** Plain-English name of a job kind, e.g. "Ad analysis". */
// Steps of one kind that do different work, told apart by job.only:
//   analyze_ads  "winners" = analyze the Monthly Review's winning ads (often paused ones)
//                "audit"   = no new ad reads; match the analyzed ads to the personas research just wrote
//   monthly_review "winner_tags" = rebuild the review so the analyzed winners show tags and thumbnails
// (result.auditOnly covers audit steps saved before they carried the name.)
const isPersonaMatch = (job) => job?.only === "audit" || job?.result?.auditOnly === true;
export function jobTitle(job) {
  const type = job?.type || job?.meta?.kind;
  if (type === "research" && job?.only === "cross_map") return "Persona mapping";
  if (type === "analyze_ads" && job?.only === "winners") return "Analyzing Monthly Review winners";
  if (type === "analyze_ads" && isPersonaMatch(job)) return "Matching ads to personas";
  if (type === "monthly_review" && job?.only === "winner_tags") return "Adding winners to Monthly Review";
  if (type === "competitor_sync" && job?.brandName) return `Competitor ads · ${job.brandName}`;
  if (type === "generate_ad" && (job?.ideaId || job?.meta?.ideaId)) return "Concept static";
  if (type === "generate_brief" && job?.only === "script") return "Video script";
  if (type === "generate_brief" && job?.meta?.label) return job.meta.label;
  return KIND_LABEL[type] || job?.meta?.label || "Background task";
}

/** A shorter name for the tracker's one-line status in the top bar. */
export function jobShortTitle(job) {
  const type = job?.type || job?.meta?.kind;
  if (type === "analyze_ads" && job?.only === "winners") return "Winner analysis";
  if (type === "analyze_ads" && isPersonaMatch(job)) return "Persona matching";
  if (type === "monthly_review") return job?.only === "winner_tags" ? "Monthly Review update" : "Monthly Review";
  if (type === "competitor_sync") return "Competitor ads";
  if (type === "generate_library") return "Copy library";
  return jobTitle(job);
}

/** The visible steps that start after this job (its chain), in order. */
export function dependentSteps(job) {
  return (Array.isArray(job?.upcoming) ? job.upcoming : []).filter((step) => !BACKGROUND_KINDS.has(step.type)).map((step) => jobTitle(step));
}

/** What a running job is doing right now, as specifically as its progress allows. */
function runningDetail(job, type, p) {
  const of = (done, total) => ` · ${done ?? 0} of ${total}`;
  const brand = job.brandName || "the competitor";
  if (type === "analyze_ads") {
    if (p.phase === "metrics" && p.total) return `Updating results for ${p.total} ads`;
    if (p.phase === "analyze" && p.total) return `${PHASE_LABELS.analyze}${of(p.done, p.total)}`;
  }
  if (type === "competitor_sync") {
    const which = p.brands > 1 ? ` (brand ${p.brand} of ${p.brands})` : "";
    if (p.phase === "syncing") return `Fetching ${job.brandName ? `${job.brandName}'s` : "competitor"} ads from the Meta Ad Library${which}`;
    if (p.phase === "analyzing") return `Analyzing ${brand}'s top ads${p.total ? of(p.done, p.total) : ""}${which}`;
  }
  if (type === "competitor_analyze" && p.phase === "analyzing") return "Analyzing competitor ads";
  if (type === "generate_library") {
    if (p.phase === "writing_copy" && p.total) return `${PHASE_LABELS.writing_copy} for ${p.personas} persona${p.personas === 1 ? "" : "s"}${of(p.done, p.total)} done`;
    return PHASE_LABELS.writing_copy;
  }
  if (type === "weekly_strategy" && p.phase === "saving_concepts" && p.conceptsReady) return `Saving ${p.conceptsReady} concepts`;
  if (type === "monthly_review" && p.phase === "fetching_meta") return "Fetching your ad history from Meta";
  if (type === "ad_comments" && p.phase === "reading_comments" && p.ads) return `Reading comments on ${p.ads} ads`;
  const count = (type === "generate_scripts" || type === "generate_brief") && p.total > 1 ? of(p.done, p.total) : "";
  return `${PHASE_LABELS[p.phase] || "Working on it"}${count}`;
}

// Returns { title, detail, pct } for a job record. pct is best-effort (null when unknown).
export function describeJob(job) {
  if (!job) return null;
  const type = job.type || job.meta?.kind;
  const title = jobTitle(job);
  const p = job.progress || {};
  const timing = timeProgress(job);
  if (job.status === "waiting") return { title, detail: "Waiting · starts after the step above", pct: null, eta: timeProgress({ ...job, status: "queued" }).label };
  if (job.status === "queued" || job.status == null) return { title, detail: "Queued · starting soon", pct: 0, eta: timing.label };
  if (job.status === "completed") {
    const result = job.result || {};
    const detail = type === "analyze_ads" && isPersonaMatch(job) ? "Completed · your analyzed ads are matched to the research personas"
      : type === "analyze_ads" && job.only === "winners" ? `Completed · ${result.analyzed ?? 0} winners analyzed${result.reused ? ` · ${result.reused} matched an analyzed ad` : ""}${result.failed ? ` · ${result.failed} couldn't be analyzed` : ""}${result.personasAssigned ? ` · ${result.personasAssigned} placed under a persona` : ""}`
      : type === "monthly_review" && job.only === "winner_tags" && result.status === "ok" ? "Completed · winners now show their tags and thumbnails"
      : type === "competitor_sync" && result.adsNew != null ? `Completed · ${result.adsNew} ads saved${result.adsQueued ? ` · top ${result.adsQueued} analyzed` : ""}`
      : type === "generate_library" && result.items_generated ? `Completed · ${result.items_generated.hook ?? 0} hooks, ${result.items_generated.headline ?? 0} headlines, ${result.items_generated.primary_text ?? 0} primary texts`
      : type === "ingest_context" && Array.isArray(result.saved) ? `Completed · ${result.saved.length} sections saved from your website`
      : type === "analyze_ads" ? `Completed · ${result.analyzed ?? 0} ads analyzed${result.reused ? ` · ${result.reused} matched an analyzed ad` : ""}${result.failed ? ` · ${result.failed} couldn't be analyzed` : ""}${result.deferred ? ` · ${result.deferred} left for the next run` : ""}`
      : type === "generate_ad" && result.ideaId ? "Completed · static added to the concept card and Generate → Statics"
      : type === "generate_ad" ? `Completed · ${result.saved ?? 0} ads saved`
      : type === "edit_ad" ? `Completed · saved as version ${result.version ?? 2} of the ad`
      : type === "weekly_strategy" ? `Completed · ${result.ideas_generated ?? 0} concepts`
      : type === "monthly_review" && result.status === "ok" ? `Completed · ${result.concepts ?? 0} concepts`
      : type === "generate_scripts" ? `Completed · ${result.count ?? 0} script${result.count === 1 ? "" : "s"} saved to Scripts`
      : type === "generate_brief" ? (result.format === "ugc" ? "Completed · UGC creator brief saved to Briefs"
        : result.format === "script" ? `Completed · ${result.count ?? 1} video script${result.count === 1 ? "" : "s"} saved to Briefs`
        : result.reference ? `Completed · built on “${result.reference}”, saved to Briefs`
        : `Completed · ${result.count ?? 1} saved to Briefs`)
      : type === "weekly_brief" ? "Completed · brief saved to the concept card and Generate"
      : "Completed";
    // Backend errors may be strings or { client_name, error } objects (weekly strategy).
    const errorText = (item) => typeof item === "string" ? item
      : [item?.client_name, item?.error ?? item?.message].filter(Boolean).join(": ") || "failed";
    const errors = [...(Array.isArray(result.errors) ? result.errors : []).map(errorText), ...partialErrors(job)].join("; ");
    return { title, detail: errors ? `${detail} · ${errors}` : detail, pct: 100 };
  }
  if (job.status === "failed") return { title, detail: job.error || "failed", pct: null };
  if (job.status === "cancelled") return { title, detail: job.error && job.error !== "Cancelled by user" ? job.error : "Cancelled · the steps after it were cancelled too", pct: null };

  // running
  if (type === "research" && typeof p.phase === "number") {
    const total = p.total || 7;
    const done = p.status === "done" ? p.phase : p.phase - 1;
    const name = RESEARCH_PHASES[p.phase - 1] || `Phase ${p.phase}`;
    return { title, detail: `Step ${p.phase} of ${total} · ${name}`, pct: Math.round((done / total) * 100), eta: timing.label };
  }
  // Jobs that report their own percentage (scripts and briefs) win over the
  // time-based estimate; everything else shows elapsed share of its estimate.
  const pct = typeof p.pct === "number" ? p.pct : timing.pct;
  if (type === "generate_ad" && (p.generated != null || p.saved != null)) {
    const of = p.total ? ` · ${p.done ?? 0}/${p.total} variations` : "";
    return { title, detail: `${PHASE_LABELS[p.phase] || "Generating"}${of} · ${p.saved ?? 0} saved`, pct, eta: timing.label };
  }
  return { title, detail: runningDetail(job, type, p), pct, eta: timing.label };
}

// ── Inline badge (used next to a view's Run button) ───────────────────────────
// Only while the job runs: success and error results live in the job tracker,
// so a view never keeps showing an old outcome after it reopens.
export function JobBadge({ job, className = "" }) {
  if (!job || !ACTIVE(job.status)) return null;
  const d = describeJob(job);
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm ${className}`}>
      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
      <span className="text-neutral-600">{d.detail}{d.pct != null ? ` · ${d.pct}%` : ""}</span>
    </span>
  );
}
JobBadge.propTypes = { job: PropTypes.object, className: PropTypes.string };
