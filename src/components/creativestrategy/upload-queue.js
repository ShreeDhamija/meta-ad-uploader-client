// The reference files being uploaded from the swipe file. The list lives outside
// any view, so uploads carry on (and can still be seen and cancelled) after a
// change of tab, account or product.
import { useSyncExternalStore } from "react";
import { checkReferenceFile, uploadReference } from "@/lib/referenceUpload";

/** How many files upload at once; a video also sends a few parts at a time. */
const UPLOADS_AT_ONCE = 2;

// entries: { id, name, size, fileType, scope, status, share, error }
//   status  waiting | uploading | saving (all sent, being put together) | done | failed
//           done files stay listed until the rest have ended, so the overall progress only grows
//   share   0 to 1 of the file sent; null when it is not known (an image goes in one piece)
// finished: how many uploads have ended, so a view knows when to read its list again.
let state = { entries: [], finished: 0 };
const jobs = new Map(); // id → { file, details, controller }
const listeners = new Set();
let nextId = 1;

function set(change) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}
const patch = (id, change) => set({ entries: state.entries.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)) });
export const isActive = (entry) => ["waiting", "uploading", "saving"].includes(entry.status);
/** Take the finished files off the list once nothing beside them is still under way. */
function clearDone() {
  const busy = new Set(state.entries.filter(isActive).map((entry) => entry.scope));
  set({ entries: state.entries.filter((entry) => entry.status !== "done" || busy.has(entry.scope)) });
}

async function run(id) {
  const { file, details, controller } = jobs.get(id);
  const isVideo = checkReferenceFile(file).fileType === "video";
  patch(id, { status: "uploading", share: isVideo ? 0 : null });
  try {
    const result = await uploadReference(file, details, {
      signal: controller.signal,
      onProgress: (share) => { if (!controller.signal.aborted) patch(id, share >= 1 ? { status: "saving", share: 1 } : { share }); },
    });
    patch(id, result.error ? { status: "failed", error: result.error } : { status: "done", share: 1 });
  } catch (error) {
    // A cancelled one has already left the list, so this changes nothing for it.
    patch(id, { status: "failed", error: error?.message || "Could not be read" });
  }
  jobs.delete(id);
  clearDone();
  set({ finished: state.finished + 1 });
  startWaiting();
}

function startWaiting() {
  const running = state.entries.filter((entry) => ["uploading", "saving"].includes(entry.status)).length;
  state.entries.filter((entry) => entry.status === "waiting").slice(0, Math.max(0, UPLOADS_AT_ONCE - running)).forEach((entry) => run(entry.id));
}

/** Queue picked files. One that cannot be used is listed with the reason and never holds up the rest. */
export function addUploads(files, scope, details) {
  const added = files.map((file) => {
    const id = nextId;
    nextId += 1;
    const { fileType, problem } = checkReferenceFile(file);
    if (!problem) jobs.set(id, { file, details, controller: new AbortController() });
    return { id, name: file.name, size: file.size, fileType, scope, share: 0, status: problem ? "failed" : "waiting", error: problem ? `Not added: ${problem}` : null };
  });
  set({ entries: [...state.entries, ...added] });
  startWaiting();
}

/** Stop an upload, or take a failed one off the list. One being saved can no longer be stopped. */
export function cancelUpload(id) {
  const entry = state.entries.find((item) => item.id === id);
  if (!entry || entry.status === "saving" || entry.status === "done") return;
  // A running one leaves the list at once; run() cleans up behind it.
  if (entry.status === "uploading") jobs.get(id)?.controller.abort(); else jobs.delete(id);
  set({ entries: state.entries.filter((item) => item.id !== id) });
  clearDone();
}

const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const useUploadQueue = () => useSyncExternalStore(subscribe, () => state);
