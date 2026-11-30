import { test } from "node:test";
import assert from "node:assert/strict";
import { groupTrackerJobs } from "./job-groups.js";

const setup = { id: "run-1", kind: "setup", productId: "p1" };
const at = (minutes) => new Date(Date.UTC(2026, 10, 30, 10, minutes)).toISOString();

test("a setup's steps form one card in run order, ahead of older history", () => {
  const list = [
    { id: "old-static", type: "generate_ad", status: "completed", createdAt: at(0), finishedAt: Date.parse(at(1)) },
    { id: "research", type: "research", status: "running", run: setup, createdAt: at(30) },
    { id: "ingest", type: "ingest_context", status: "completed", run: setup, createdAt: at(10), finishedAt: Date.parse(at(20)) },
    { id: "waiting:research:1", type: "generate_library", status: "waiting", run: setup, waitingOrder: 1, startedAt: Date.parse(at(30)) },
    { id: "waiting:research:0", type: "analyze_ads", status: "waiting", run: setup, waitingOrder: 0, startedAt: Date.parse(at(30)) },
    { id: "analyze", type: "analyze_ads", status: "completed", run: setup, createdAt: at(20), finishedAt: Date.parse(at(29)) },
  ];
  const { active, earlier } = groupTrackerJobs(list);
  assert.equal(active.length, 1);
  assert.deepEqual(active[0].steps.map((job) => job.id), ["ingest", "analyze", "research", "waiting:research:0", "waiting:research:1"]);
  assert.deepEqual(earlier.map((entry) => entry.key), ["old-static"]);
});

test("untagged jobs stay single rows and finished runs move to earlier", () => {
  const weekly = { id: "run-2", kind: "weekly", scheduledFor: "2026-11-30" };
  const { active, earlier } = groupTrackerJobs([
    { id: "brief", type: "generate_brief", status: "running", createdAt: at(40) },
    { id: "w1", type: "analyze_ads", status: "failed", run: weekly, createdAt: at(5), finishedAt: Date.parse(at(6)) },
    { id: "w2", type: "weekly_strategy", status: "completed", run: weekly, createdAt: at(7), finishedAt: Date.parse(at(9)) },
  ]);
  assert.deepEqual(active.map((entry) => entry.key), ["brief"]);
  assert.equal(earlier.length, 1);
  assert.equal(earlier[0].run.kind, "weekly");
  assert.deepEqual(earlier[0].steps.map((job) => job.id), ["w1", "w2"]);
});
