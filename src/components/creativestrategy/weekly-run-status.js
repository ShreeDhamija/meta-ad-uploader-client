// What went wrong in a brand's last weekly strategy run, as one line for the
// weekly page. Null when the run finished normally or hasn't run yet.
export function runProblemText(run) {
  const summary = run?.summary;
  if (!summary || (summary.status !== "failed" && summary.status !== "partial")) return null;
  const reason = summary.error ? ` ${String(summary.error).replace(/\s*\(\d+ concepts? saved before it stopped\)$/, "")}.` : "";
  if (summary.status === "failed") return `Last run failed and saved no concepts.${reason} Run Strategy again to retry.`;
  const kept = summary.generated?.total ?? summary.saved;
  return `Last run stopped early${kept ? `; ${kept} concept${kept === 1 ? " was" : "s were"} kept` : ""}.${reason} Run Strategy again for a full batch.`;
}
