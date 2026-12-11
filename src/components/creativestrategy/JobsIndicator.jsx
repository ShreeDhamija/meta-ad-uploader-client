// Persistent database-backed history, shared by every creative-strategy view.
// Jobs come in three kinds, each drawn differently:
//   - a product setup: one card with its steps in the order they run
//   - a weekly auto-run: the same kind of card, marked Automatic
//   - one-off work a person started (statics, briefs, re-runs): a single row
// Setup and weekly steps carry the run they belong to (job.run, set by the
// backend), so grouping never guesses. Run cards can always be opened to see
// each step and its errors. Running jobs can be cancelled (their chained steps
// are cancelled with them); finished jobs link to the tab that shows what they made.
import { useState, useRef, useEffect, useLayoutEffect } from "react";
import PropTypes from "prop-types";
import { Loader2, CheckCircle2, AlertTriangle, ArrowRight, Ban, Calendar, Check, ChevronDown, History, Clock, X, PackagePlus, CalendarClock } from "./icons";
import { useJobs, describeJob, jobOutcome, jobTitle, dependentSteps } from "./JobsContext";
import { ScrollArea } from "@/components/ui/scroll-area";
import RunBy from "./run-by";
import { groupTrackerJobs, isPendingJob as PENDING, startedTime, lastActivity } from "./job-groups.js";

const ACTIVE = (status) => status === "queued" || status === "running" || status == null;
const dateLabel = (value) => value ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Time unavailable";
const dayLabel = (value) => value ? new Date(value).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "";
const isPlaceholder = (job) => String(job.id).startsWith("waiting:");
const listSteps = (steps) => steps.length <= 2 ? steps.join(" and ") : `${steps.slice(0, -1).join(", ")} and ${steps[steps.length - 1]}`;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

function StatusIcon({ job }) {
  const outcome = jobOutcome(job);
  if (outcome === "completed") return <span className="cs-job-ok mt-0.5" aria-label="Completed"><Check /></span>;
  if (outcome === "failed") return <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-red-600" />;
  if (outcome === "cancelled") return <Ban className="h-4 w-4 mt-0.5 shrink-0 text-stone-400" />;
  if (job.status === "waiting") return <Clock className="h-4 w-4 mt-0.5 shrink-0 text-stone-400" />;
  return <Loader2 className="h-4 w-4 mt-0.5 shrink-0 animate-spin text-blue-600" />;
}
StatusIcon.propTypes = { job: PropTypes.object.isRequired };

function CancelConfirm({ title, message, error, busy, confirmLabel, onKeep, onConfirm }) {
  return (
    <div className="cs-job-confirm" role="alertdialog" aria-label={`Cancel ${title}?`}>
      <p><strong>Cancel {title}?</strong> {message}</p>
      {error && <p className="text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onKeep} disabled={busy} className="cs-job-action is-quiet">Keep running</button>
        <button type="button" onClick={onConfirm} disabled={busy} className="cs-job-action is-danger">
          {busy && <Loader2 className="h-3 w-3 animate-spin" />}{confirmLabel}
        </button>
      </div>
    </div>
  );
}
CancelConfirm.propTypes = {
  title: PropTypes.string.isRequired, message: PropTypes.node, error: PropTypes.string, busy: PropTypes.bool,
  confirmLabel: PropTypes.string.isRequired, onKeep: PropTypes.func.isRequired, onConfirm: PropTypes.func.isRequired,
};

/** Account · product line under a job or run title. */
function Scope({ meta, showProduct = true }) {
  return (
    <div className="mt-1 flex min-w-0 items-center gap-1 text-xs text-stone-600">
      <span className="truncate" title={meta?.accountName}>{meta?.accountName || (meta?.brandId ? `Account ${meta.brandId.slice(0, 8)}` : "Account unavailable")}</span>
      {showProduct && meta?.productId && <><span aria-hidden="true">·</span><span className="truncate text-stone-500" title={meta.productName}>{meta.productName || `Product ${meta.productId.slice(0, 8)}`}</span></>}
    </div>
  );
}
Scope.propTypes = { meta: PropTypes.object, showProduct: PropTypes.bool };

/**
 * One job: a standalone row (its own card, with Cancel), or a step inside a
 * run card (no border; the run's header holds Cancel).
 */
function JobRow({ job, step = false, showProduct = true, resultTabFor, onViewResult, cancelProps }) {
  const description = describeJob(job);
  const outcome = jobOutcome(job);
  const failed = outcome === "failed";
  const done = outcome === "completed";
  const cancelled = outcome === "cancelled";
  const isWaiting = job.status === "waiting";
  const resultTab = (done || (failed && job.status === "completed")) ? resultTabFor?.(job) : null;
  const canCancel = !step && ACTIVE(job.status) && !isPlaceholder(job);
  const confirming = cancelProps?.confirming === job.id;
  const steps = dependentSteps(job);
  const finished = done || failed || cancelled;
  return (
    <article className={step ? "cs-job-step" : "cs-job-card rounded-xl border border-neutral-200 bg-stone-50 p-3"}>
      <div className="flex items-start gap-2">
        <StatusIcon job={job} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className={`text-sm font-semibold ${isWaiting ? "text-stone-500" : "text-stone-800"}`}>{description.title}</p>
            {canCancel && !confirming && (
              <button type="button" onClick={() => cancelProps.onAsk(job.id)} className="cs-job-action is-quiet">Cancel</button>
            )}
            {resultTab && (
              <button type="button" onClick={() => onViewResult(job, resultTab)} className="cs-job-action">
                View results<ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {!step && <Scope meta={job.meta} />}
          {step && showProduct && job.meta?.productName && <p className="mt-0.5 truncate text-xs text-stone-500">{job.meta.productName}</p>}
          {/* Waiting steps inside a run read from their position; skip the filler line. */}
          {!(step && isWaiting) && <p className={`mt-1 text-xs break-words ${failed ? "text-red-700" : "text-stone-600"}`}>{description.detail}</p>}
          {!step && (
            <p className="cs-job-date mt-2">
              {!isWaiting && job.executionStartedAt ? <><Calendar aria-hidden="true" />{dateLabel(job.executionStartedAt)}</> : "Not started yet"}{" "}<RunBy uid={job.byUid || null} auto={!!job.byAuto} prefix={isWaiting || !job.executionStartedAt ? "· queued by" : "by"} />
              {!finished && description.eta && <> · {description.eta}</>}
            </p>
          )}
          {step && !isWaiting && !finished && description.eta && <p className="mt-1 text-[11px] text-stone-400">{description.eta}</p>}
          {description.pct != null && !finished && <div className="mt-2 h-1 rounded-full bg-stone-200 overflow-hidden"><div className="h-full bg-blue-500 transition-[width] duration-700" style={{ width: `${description.pct}%` }} /></div>}
          {confirming && (
            <CancelConfirm
              title={description.title.toLowerCase()}
              message={<>
                {steps.length > 0
                  ? <>The {steps.length === 1 ? "step" : `${steps.length} steps`} waiting on it ({listSteps(steps)}) will be cancelled too.</>
                  : "Nothing else is waiting on it."}
                {job.status === "running" && " Work it has already saved stays."}
              </>}
              error={cancelProps.error}
              busy={cancelProps.busy === job.id}
              confirmLabel={steps.length ? "Cancel all" : "Cancel job"}
              onKeep={cancelProps.onKeep}
              onConfirm={() => cancelProps.onConfirm([job])}
            />
          )}
        </div>
      </div>
    </article>
  );
}
JobRow.propTypes = {
  job: PropTypes.object.isRequired, step: PropTypes.bool, showProduct: PropTypes.bool,
  resultTabFor: PropTypes.func, onViewResult: PropTypes.func.isRequired, cancelProps: PropTypes.object,
};

/** A product setup or weekly auto-run: a header that opens to its steps. */
function RunCard({ entry, expanded, onToggle, resultTabFor, onViewResult, cancelProps }) {
  const { run, steps } = entry;
  const weekly = run.kind === "weekly";
  const active = steps.some(PENDING);
  const running = steps.filter((job) => ACTIVE(job.status) && !isPlaceholder(job));
  const failedSteps = steps.filter((job) => jobOutcome(job) === "failed");
  const doneCount = steps.filter((job) => jobOutcome(job) === "completed").length;
  const cancelledRun = !active && steps.some((job) => jobOutcome(job) === "cancelled");
  const meta = steps.find((job) => job.meta?.accountName)?.meta || steps[0]?.meta;
  const productName = steps.find((job) => job.meta?.productName)?.meta.productName || "new product";
  const current = steps.find((job) => ACTIVE(job.status)) || steps.find((job) => job.status === "waiting");
  const confirming = cancelProps.confirming === entry.key;

  const title = weekly
    ? `Weekly auto-run${run.scheduledFor ? ` · ${dayLabel(run.scheduledFor)}` : ""}`
    : active ? `Setting up ${productName}`
    : cancelledRun ? `${productName} setup cancelled`
    : failedSteps.length ? `${productName} setup stopped` : `${productName} set up`;
  const status = active
    ? `Step ${Math.min(doneCount + 1, steps.length)} of ${steps.length}${current ? ` · ${describeJob(current).title}` : ""}`
    : `${plural(steps.length, "step")} · Finished ${dateLabel(Math.max(...steps.map(lastActivity)))}`;
  const Icon = weekly ? CalendarClock : PackagePlus;
  const startedBy = steps.find((job) => !isPlaceholder(job));

  return (
    <article className={`cs-job-run ${failedSteps.length ? "has-error" : ""}`}>
      <div className="flex items-start gap-2">
        <span className={`cs-job-run__icon ${weekly ? "is-weekly" : ""}`} aria-hidden="true"><Icon className="h-3.5 w-3.5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <button type="button" onClick={onToggle} aria-expanded={expanded} className="cs-job-run__toggle">
              <span className="truncate">{title}</span>
              {weekly && <span className="cs-job-run__tag">Automatic</span>}
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
            </button>
            {active && running.length > 0 && !confirming && (
              <button type="button" onClick={() => cancelProps.onAsk(entry.key)} className="cs-job-action is-quiet">Cancel</button>
            )}
          </div>
          <Scope meta={meta} showProduct={false} />
          <p className="mt-1 flex items-center gap-1.5 text-xs text-stone-600">
            {active && <Loader2 className="h-3 w-3 shrink-0 animate-spin text-blue-600" />}
            <span>{status}</span>
          </p>
          {failedSteps.length > 0 && (
            <button type="button" onClick={onToggle} className="mt-1 text-left text-xs font-medium text-red-700 hover:underline">
              {plural(failedSteps.length, "step")} failed{expanded ? "" : " · show details"}
            </button>
          )}
          {active && <div className="mt-2 h-1 rounded-full bg-stone-200 overflow-hidden"><div className="h-full bg-blue-500 transition-[width] duration-700" style={{ width: `${(doneCount / Math.max(steps.length, 1)) * 100}%` }} /></div>}
          {!weekly && startedBy && <p className="cs-job-date mt-2"><Calendar aria-hidden="true" />{dateLabel(startedBy.executionStartedAt || startedBy.startedAt)} <RunBy uid={startedBy.byUid || null} auto={!!startedBy.byAuto} prefix="by" /></p>}
          {confirming && (
            <CancelConfirm
              title={weekly ? "this weekly run" : "this setup"}
              message={`The running ${running.length === 1 ? "step stops" : "steps stop"} and the steps after ${running.length === 1 ? "it" : "them"} won't start. Work already saved stays.`}
              error={cancelProps.error}
              busy={running.some((job) => cancelProps.busy === job.id) || cancelProps.busy === entry.key}
              confirmLabel={weekly ? "Cancel run" : "Cancel setup"}
              onKeep={cancelProps.onKeep}
              onConfirm={() => cancelProps.onConfirm(running, entry.key)}
            />
          )}
        </div>
      </div>
      {expanded && (
        <ol className="cs-job-run__steps">
          {steps.map((job) => (
            <li key={job.id}>
              <JobRow job={job} step showProduct={weekly} resultTabFor={resultTabFor} onViewResult={onViewResult} />
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}
RunCard.propTypes = {
  entry: PropTypes.object.isRequired, expanded: PropTypes.bool, onToggle: PropTypes.func.isRequired,
  resultTabFor: PropTypes.func, onViewResult: PropTypes.func.isRequired, cancelProps: PropTypes.object.isRequired,
};

export default function JobsIndicator({ resultTabFor, onOpenResult }) {
  const { trackerJobs: jobs, clearHistory, historyLoading, historyError, nextOffset, loadMore, refreshHistory, unreadStatus, unreadErrors, markResultsRead, cancel, setResultOpener } = useJobs();
  // The finish toast's View button opens a result the same way this tracker does.
  useEffect(() => { setResultOpener?.({ resultTabFor, onOpenResult }); }, [setResultOpener, resultTabFor, onOpenResult]);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [cancelError, setCancelError] = useState(null);
  const [attention, setAttention] = useState(false);
  // Run cards the user opened or closed; others open while running.
  const [expandedRuns, setExpandedRuns] = useState({});
  const ref = useRef(null);
  const trigger = useRef(null);
  // A job that just started: the trigger widens to name it for a moment, then settles back.
  const [announcing, setAnnouncing] = useState(null);
  const knownJobs = useRef(null);
  useEffect(() => {
    const real = Object.values(jobs).filter((job) => !isPlaceholder(job));
    // The first list is history, not news.
    if (knownJobs.current === null) {
      if (historyLoading) return undefined;
      knownJobs.current = new Set(real.map((job) => job.id));
      return undefined;
    }
    const fresh = real.filter((job) => !knownJobs.current.has(job.id));
    for (const job of fresh) knownJobs.current.add(job.id);
    const started = fresh.filter((job) => ACTIVE(job.status) && Date.now() - (job.startedAt || 0) < 30000).pop();
    if (!started) return undefined;
    setAnnouncing(jobTitle(started));
    return undefined;
  }, [jobs, historyLoading]);
  useEffect(() => {
    if (!announcing) return undefined;
    const timer = window.setTimeout(() => setAnnouncing(null), 3600);
    return () => window.clearTimeout(timer);
  }, [announcing]);

  useEffect(() => { if (open) markResultsRead(); }, [open, markResultsRead]);

  // The label's width follows its text, so the trigger glides wider and back instead of jumping.
  const labelText = useRef(null);
  const [labelWidth, setLabelWidth] = useState(null);
  const labelFor = announcing ? `Starting: ${announcing}` : null;
  useLayoutEffect(() => {
    const width = labelText.current?.getBoundingClientRect().width;
    if (width) setLabelWidth(Math.min(Math.ceil(width) + 1, announcing ? 420 : 230));
  });
  useEffect(() => { if (!open) { setConfirming(null); setCancelError(null); } }, [open]);

  // Product setup asks the tracker to draw the eye to itself for a moment.
  useEffect(() => {
    let timer = null;
    const onAttention = () => {
      setAttention(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setAttention(false), 9000);
    };
    window.addEventListener("cs-jobs-attention", onAttention);
    return () => { window.removeEventListener("cs-jobs-attention", onAttention); window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onClick = (event) => { if (ref.current && !ref.current.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("mousedown", onClick); document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onClick); document.removeEventListener("keydown", onKey); };
  }, [open]);

  // Cancels one job, or every running step of a run (their chains go with them).
  const confirmCancel = async (targets, key = targets[0]?.id) => {
    setCancelling(key); setCancelError(null);
    try { await Promise.all(targets.map((job) => cancel(job.id))); setConfirming(null); }
    catch (error) { setCancelError(error.message); await refreshHistory(); }
    finally { setCancelling(null); }
  };
  const cancelProps = {
    confirming, busy: cancelling, error: cancelError,
    onAsk: (key) => { setConfirming(key); setCancelError(null); },
    onKeep: () => setConfirming(null),
    onConfirm: confirmCancel,
  };
  const onViewResult = (job, tab) => { setOpen(false); onOpenResult?.(job, tab); };

  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const list = Object.values(jobs).filter((job) => job.status === "waiting" || startedTime(job) >= cutoff);
  const groups = groupTrackerJobs(list);
  const active = Object.values(jobs).filter((job) => ACTIVE(job.status));
  const waiting = Object.values(jobs).filter((job) => job.status === "waiting");
  // e.g. "1 running · 3 waiting · 1 error"; falls back to the single states.
  const summary = [
    active.length && `${active.length} running`,
    waiting.length && `${waiting.length} waiting`,
    unreadErrors && `${unreadErrors} error${unreadErrors === 1 ? "" : "s"}`,
  ].filter(Boolean).join(" · ") || (unreadStatus === "completed" ? "Job success" : "Job history");

  const renderEntry = (entry, inProgress) => entry.run
    ? <RunCard key={entry.key} entry={entry}
        expanded={expandedRuns[entry.key] ?? inProgress}
        onToggle={() => setExpandedRuns((current) => ({ ...current, [entry.key]: !(current[entry.key] ?? inProgress) }))}
        resultTabFor={resultTabFor} onViewResult={onViewResult} cancelProps={cancelProps} />
    : <JobRow key={entry.key} job={entry.job} resultTabFor={resultTabFor} onViewResult={onViewResult} cancelProps={cancelProps} />;

  return <div className="relative" ref={ref}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls="cs-job-history" onClick={() => { setOpen((value) => !value); setAttention(false); if (!open) refreshHistory(); }}
      className={`cs-compact-control cs-job-trigger ${announcing ? "is-announcing" : unreadStatus === "failed" ? "has-error" : unreadStatus === "completed" ? "has-success" : ""} ${attention ? "is-attention" : ""} flex items-center justify-center gap-2 px-4 text-xs max-md:px-3`}>
      {announcing || active.length ? <Loader2 className="h-4 w-4 animate-spin text-blue-600" /> : unreadStatus === "failed" ? <AlertTriangle className="h-4 w-4" /> : unreadStatus === "completed" ? <CheckCircle2 className="h-4 w-4" /> : <History className="h-4 w-4 text-[#854413]" />}
      <span className="cs-job-trigger__label font-medium" aria-live="polite" style={labelWidth ? { width: labelWidth } : undefined}><span ref={labelText}>{labelFor || summary}</span></span>
      <ChevronDown className={`cs-job-trigger__chevron h-3.5 w-3.5 text-neutral-400 ${open ? "rotate-180" : ""}`} />
    </button>
    {attention && !open && <div className="cs-job-attention-tip" role="status">Setup is running here. Click to follow each step.</div>}
    {open && <section id="cs-job-history" aria-label="Job history" className="absolute right-0 mt-2 w-[420px] max-w-[85vw] max-h-[520px] overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-lg p-4 z-50">
      <div className="mb-3 flex h-5 items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-semibold text-stone-800">Job history</h2>
          <span className="text-xs text-stone-500">Last 7 days</span>
        </div>
        <button type="button" onClick={clearHistory} disabled={!list.some((job) => !PENDING(job))}
          className="cs-job-clear inline-flex h-5 items-center gap-1 rounded-full border border-red-500 bg-white px-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:cursor-default disabled:border-stone-200 disabled:text-stone-300 disabled:hover:bg-white">
          <X className="h-3 w-3" aria-hidden="true" />Clear
        </button>
      </div>
      <ScrollArea viewportClassName="!h-auto max-h-[min(454px,calc(100dvh-166px))]">
      <div className="cs-job-list space-y-3 pr-3">
        {historyError && <div className="text-xs text-red-700">{historyError} <button type="button" onClick={refreshHistory} className="underline">Retry</button></div>}
        {groups.active.length > 0 && <h3 className="cs-job-section">In progress</h3>}
        {groups.active.map((entry) => renderEntry(entry, true))}
        {groups.earlier.length > 0 && <h3 className="cs-job-section">Earlier</h3>}
        {groups.earlier.map((entry) => renderEntry(entry, false))}
        {!list.length && <p className="py-6 text-center text-xs text-stone-500">{historyLoading ? "Loading history…" : "No jobs to show."}</p>}
        {nextOffset != null && <button type="button" onClick={loadMore} disabled={historyLoading} className="cs-library-action w-full">{historyLoading ? "Loading…" : "Load more jobs"}</button>}
      </div>
      </ScrollArea>
    </section>}
  </div>;
}
JobsIndicator.propTypes = { resultTabFor: PropTypes.func, onOpenResult: PropTypes.func };
