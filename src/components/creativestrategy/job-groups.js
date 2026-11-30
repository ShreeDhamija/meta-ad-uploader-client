// Groups the job tracker's list: steps of a product setup or weekly auto-run
// (tagged with job.run by the backend) become one entry in run order; every
// other job stays on its own. Entries are split into in progress and earlier.
const ACTIVE = (status) => status === "queued" || status === "running" || status == null;
export const isPendingJob = (job) => ACTIVE(job.status) || job.status === "waiting";
export const startedTime = (job) => new Date(job.executionStartedAt || job.createdAt || job.startedAt || 0).getTime();
export const lastActivity = (job) => Math.max(job.finishedAt || 0, startedTime(job));

/**
 * Splits the tracker's jobs into run cards (setup / weekly, steps in the order
 * they run) and single jobs, then into "in progress" and "earlier" (newest first).
 */
export function groupTrackerJobs(list) {
  const runs = new Map();
  const entries = [];
  for (const job of list) {
    const runId = job.run?.id;
    if (!runId) { entries.push({ key: job.id, job }); continue; }
    if (!runs.has(runId)) {
      const entry = { key: `run:${runId}`, run: job.run, steps: [] };
      runs.set(runId, entry);
      entries.push(entry);
    }
    runs.get(runId).steps.push(job);
  }
  for (const entry of runs.values()) {
    // Real steps in the order they were created (the chain order), then the
    // steps still waiting, in the order they will start.
    entry.steps.sort((a, b) => Number(a.status === "waiting") - Number(b.status === "waiting")
      || (a.status === "waiting" ? (a.startedAt - b.startedAt) || (a.waitingOrder ?? 0) - (b.waitingOrder ?? 0) : startedTime(a) - startedTime(b)));
  }
  const isActive = (entry) => entry.job ? isPendingJob(entry.job) : entry.steps.some(isPendingJob);
  const latest = (entry) => entry.job ? lastActivity(entry.job) : Math.max(...entry.steps.map(lastActivity));
  const newestFirst = (a, b) => latest(b) - latest(a);
  return {
    active: entries.filter(isActive).sort(newestFirst),
    earlier: entries.filter((entry) => !isActive(entry)).sort(newestFirst),
  };
}

