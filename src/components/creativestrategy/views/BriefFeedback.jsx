// Thumbs up / thumbs down on one generated script or brief, with an optional
// note. Same look and flow as the thumbs on a generated static (RatingButton in
// GenerateView): the thumb saves at once, then a small popup asks why. The
// brand's recent thumbs and notes shape later scripts and briefs (the backend's
// buildTextFeedbackBlock).
//
//   <BriefFeedback batchId={entry.batchId} itemIndex={entry.index} initial={entry.feedback} />
//
// `initial` is this user's saved feedback, { rating: "up" | "down", note } or
// null for none. Leave it out (undefined) and the component loads it itself.
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Loader2, ThumbsDown, ThumbsUp } from "../icons";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { creativeApi } from "@/lib/creativeApi";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/AuthContext";
import "../paper/generate.css";

// What this session last saved, by "userId:batchId:itemIndex", so a card that is
// drawn again (a popup reopened, a list reloaded from an older answer) shows
// the thumb just given, not the one it was first loaded with.
const savedHere = new Map();
const keyOf = (userId, batchId, itemIndex) => `${userId || ""}:${batchId}:${Number(itemIndex) || 0}`;

// Cards that load their own state ask together: one request for every batch
// that asked within the same moment, not one each.
const waiting = new Map(); // batchId → [resolve]
let flushTimer = null;
const ASK_LIMIT = 100; // the server's cap on ids per request

async function flushWaiting() {
  flushTimer = null;
  const asked = new Map(waiting);
  waiting.clear();
  const ids = [...asked.keys()];
  for (let start = 0; start < ids.length; start += ASK_LIMIT) {
    const chunk = ids.slice(start, start + ASK_LIMIT);
    let feedback = {};
    try {
      feedback = (await creativeApi.getTextFeedback(chunk))?.feedback || {};
    } catch { /* Shown as not rated yet; a click still saves. */ }
    chunk.forEach((id) => asked.get(id).forEach((resolve) => resolve(feedback[id] || {})));
  }
}

/** This user's saved feedback on one batch: { [itemIndex]: { rating, note } }. */
function loadSaved(batchId) {
  return new Promise((resolve) => {
    waiting.set(batchId, [...(waiting.get(batchId) || []), resolve]);
    if (!flushTimer) flushTimer = setTimeout(flushWaiting, 30);
  });
}

const clean = (value) => (value?.rating === "up" || value?.rating === "down" ? { rating: value.rating, note: value.note || null } : null);

export default function BriefFeedback({ batchId, itemIndex = 0, initial, onSaved = null, className = "" }) {
  // Keyed by who is signed in: one person's thumbs are never shown to the next.
  const { userId } = useAuth();
  const key = keyOf(userId, batchId, itemIndex);
  const [feedback, setFeedback] = useState(() => (savedHere.has(key) ? savedHere.get(key) : clean(initial)));
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  // Requests for one item go out one after another, so a quick thumb-then-note
  // can never land out of order.
  const queue = useRef(Promise.resolve());
  const current = useRef(feedback);
  current.current = feedback;

  // Follow the saved state: what this session saved, else `initial`, else
  // (no `initial` given) ask the server.
  const selfLoad = initial === undefined;
  const initialRating = initial?.rating ?? null;
  const initialNote = initial?.note ?? null;
  // A different script or brief in the same slot: the note popup was for the old one.
  useEffect(() => { setOpen(false); }, [key]);
  useEffect(() => {
    let active = true;
    if (savedHere.has(key)) { setFeedback(savedHere.get(key)); return undefined; }
    if (!selfLoad) { setFeedback(clean({ rating: initialRating, note: initialNote })); return undefined; }
    setFeedback(null);
    if (batchId) loadSaved(batchId).then((byIndex) => { if (active && !savedHere.has(key)) setFeedback(clean(byIndex[Number(itemIndex) || 0])); });
    return () => { active = false; };
  }, [key, batchId, itemIndex, selfLoad, initialRating, initialNote]);

  const apply = (next) => {
    savedHere.set(key, next);
    setFeedback(next);
    onSaved?.(next, { batchId, itemIndex: Number(itemIndex) || 0 });
  };

  // Sends one change after any still in flight. → true when it saved.
  const send = (call, onDone) => {
    const run = queue.current.then(async () => {
      try {
        const response = await call();
        onDone(response);
        return true;
      } catch (error) {
        toast.error(error.message || "Couldn't save that. Try again.");
        return false;
      }
    });
    queue.current = run;
    return run;
  };

  const pick = async (rating) => {
    const before = current.current;
    if (before?.rating === rating) {
      // The active thumb again: take the reaction (and its note) back.
      setOpen(false);
      setFeedback(null);
      const ok = await send(() => creativeApi.unrateText(batchId, itemIndex), () => apply(null));
      if (!ok) setFeedback(before);
      return;
    }
    // A new thumb saves at once; the note is asked for after.
    setFeedback({ rating, note: null });
    setNote("");
    setOpen(true);
    const ok = await send(() => creativeApi.rateText(batchId, itemIndex, rating), (response) => apply(clean(response?.feedback) || { rating, note: null }));
    if (!ok) { setFeedback(before); setOpen(false); }
  };

  const saveNote = async (event) => {
    event?.preventDefault();
    const rating = current.current?.rating;
    if (!rating) return;
    const text = note.trim();
    setSaving(true);
    const ok = await send(() => creativeApi.rateText(batchId, itemIndex, rating, text), (response) => apply(clean(response?.feedback) || { rating, note: text || null }));
    setSaving(false);
    if (ok) { setOpen(false); if (text) toast.success("Thanks. Future scripts and briefs will take that into account."); }
  };

  const editNote = () => { setNote(feedback?.note || ""); setOpen(true); };

  const up = feedback?.rating === "up";
  const rated = Boolean(feedback);
  const thumb = (rating, Icon, label) => {
    const active = feedback?.rating === rating;
    return (
      <button type="button" onClick={() => pick(rating)} className={cn("csp-gn-fab", `is-${rating}`, active && "is-active")}
        aria-pressed={active} aria-label={active ? `${label}. Press to take it back` : label} title={active ? `${label}. Click to take it back` : label}>
        <Icon className="h-3.5 w-3.5" />
      </button>
    );
  };

  return (
    // Stops a click here from also opening a card the thumbs sit on.
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)} onClick={(event) => event.stopPropagation()}>
      <Popover open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
        <PopoverAnchor asChild>
          <span className="inline-flex shrink-0 items-center gap-2">
            {thumb("up", ThumbsUp, "Thumbs up")}
            {thumb("down", ThumbsDown, "Thumbs down")}
          </span>
        </PopoverAnchor>
        <PopoverContent side="top" align="start" sideOffset={10} collisionPadding={12} className="csp-scope csp-gn-note is-rating">
          <form onSubmit={saveNote}>
            <textarea autoFocus rows={4} maxLength={500} value={note} disabled={saving} aria-label={up ? "What worked" : "What's off"}
              placeholder={up ? "What worked? Optional, but it helps future scripts and briefs repeat it." : "What's off? Optional, but it helps future scripts and briefs avoid it."}
              onChange={(event) => setNote(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) saveNote(event); }} />
            <div className="csp-gn-note__foot">
              <button type="button" className="csp-btn is-quiet is-small" onClick={() => setOpen(false)} disabled={saving}>{feedback?.note ? "Cancel" : "Skip"}</button>
              <button type="submit" className="csp-btn is-primary is-small csp-gn-note__apply" disabled={saving || (!note.trim() && !feedback?.note)}>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save note"}
              </button>
            </div>
          </form>
        </PopoverContent>
      </Popover>
      {rated && (
        <button type="button" className="csp-hint min-w-0 max-w-[280px] cursor-pointer truncate text-left underline-offset-2 hover:underline" onClick={editNote}
          title={feedback.note ? `Your note: ${feedback.note}. Click to change it.` : "Say why. It helps future scripts and briefs."}>
          {feedback.note ? `“${feedback.note}”` : "Add a note"}
        </button>
      )}
    </span>
  );
}

BriefFeedback.propTypes = {
  batchId: PropTypes.string.isRequired,
  itemIndex: PropTypes.number,
  initial: PropTypes.shape({ rating: PropTypes.oneOf(["up", "down"]), note: PropTypes.string }),
  onSaved: PropTypes.func,
  className: PropTypes.string,
};
