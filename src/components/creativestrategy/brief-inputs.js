// The inputs a script or video brief can be given, in one place: the option
// lists, labels and help text shared by the "Generate" popup
// (GenerateInputsDialog) and the Generate tab's "Start new brief" popup (StartBriefDialog), so the two
// never word the same choice differently. No React here.
import { creativeApi } from "@/lib/creativeApi";

/** The value every select uses for "let the writer decide". */
export const AUTO = "auto";

/** Field labels, as shown above (or inside) each control. */
export const FIELD_LABELS = {
  basedOn: "Based on",
  persona: "Persona",
  style: "Format",
  length: "Length",
  goal: "Goal",
  remake: "How to use this ad",
  offer: "Offer or call to action",
  mustSay: "Must say",
  neverSay: "Never say",
  notes: "Notes",
};

/** How the video is made. "auto" is left out of the request. */
export const STYLE_OPTIONS = [
  { key: AUTO, label: "Auto" },
  { key: "talking_head", label: "Talking head" },
  { key: "screen_demo", label: "Screen demo" },
  { key: "voiceover", label: "Voiceover with footage" },
  { key: "text_only", label: "On-screen text only (no voice)" },
];
export const STYLE_HELP = "Auto lets the writer choose, and follows the reference ad when there is one. On-screen text only: nothing is said and the text on screen carries the ad.";
/** Shown when the source ad has no voice and "On-screen text only" was preselected for it. */
export const SILENT_STYLE_HINT = "This ad has no voice, so the new one is written the same way. Change it if you want a spoken script.";

const LENGTHS = [15, 30, 45, 60, 90];
/** Length choices; Auto names the length it would land on when the defaults know it. */
export const lengthOptions = (autoSeconds = null, autoLabel = null) => [
  { key: AUTO, label: autoLabel || (Number(autoSeconds) > 0 ? `Auto (about ${Number(autoSeconds)} seconds)` : "Auto") },
  ...LENGTHS.map((seconds) => ({ key: String(seconds), label: `${seconds} seconds` })),
];
/** What Auto length means when the usual "about N seconds" would be wrong: a shorter cut, or an idea with its own plan. */
export const autoLengthLabel = (goal, planned = false) => (goal === "shorter" ? "Auto (one step shorter than the ad)" : planned ? "Auto (from the idea's plan)" : null);
/** The source ad's own offer, said under the offer field. Nothing is prefilled: typing one replaces it. */
export const offerHint = (defaults, goal = null) => {
  if (!defaults?.sourceOffer) return null;
  // The goal the run will use: the one chosen, or on Auto the one the numbers point to.
  const effective = goal && goal !== AUTO ? goal : defaults.goal?.key;
  return effective === "offer_cta"
    ? `The ad's offer now: "${defaults.sourceOffer}". Type the offer to use, or leave this empty to keep it and change how it is put.`
    : `The ad's own offer is kept unless you type another: "${defaults.sourceOffer}"`;
};
export const LENGTH_HELP = "Auto follows the reference ad's length, or about 30 seconds without one.";

/** Goal choices for a new version of your own ad; Auto names the goal the numbers point to. */
export const goalOptions = (defaults) => {
  const goals = defaults?.goals || [];
  const picked = goals.find((goal) => goal.key === defaults?.goal?.key);
  return [{ key: AUTO, label: picked ? `Suggested: ${picked.label}` : "Auto" }, ...goals.map((goal) => ({ key: goal.key, label: goal.label }))];
};
/** Why Auto lands on its goal, or what the picked goal does. */
const goalLead = (defaults, goal) => (goal === AUTO ? defaults?.goal?.reason : (defaults?.goals || []).find((item) => item.key === goal)?.hint) || null;
/** The lines under the Goal select: the reason (or what the picked goal does), then the ad's numbers. */
export const goalHint = (defaults, goal) => [goalLead(defaults, goal), ...(defaults?.performance || [])].filter(Boolean);
/** The same as one line, for a tooltip. */
export const goalHintText = (defaults, goal) => [goalLead(defaults, goal), (defaults?.performance || []).join(" · ")].filter(Boolean).join(" ") || null;

/** How an outside ad (an upload or a tracked brand's ad) is used. */
export const DEFAULT_REMAKE = "close";
export const remakeOptions = (defaults) => (defaults?.remakeModes || []).map((mode) => ({ key: mode.key, label: mode.label }));
export const remakeHint = (defaults, remake) => (defaults?.remakeModes || []).find((mode) => mode.key === remake)?.hint || null;
/** The mode a popup or form starts on: "Remake closely" when it is offered. */
export const startingRemake = (defaults) => {
  const modes = defaults?.remakeModes || [];
  return modes.some((mode) => mode.key === DEFAULT_REMAKE) ? DEFAULT_REMAKE : modes[0]?.key || DEFAULT_REMAKE;
};

export const OFFER_MAX = 200;
export const OFFER_PLACEHOLDER = "e.g. 20% off your first order, ends Sunday";

export const MUST_SAY_HELP = "One per line. Each line is used word for word, and checked after writing.";
export const NEVER_SAY_HELP = "One per line. Words or phrases that must not appear.";
export const MUST_SAY_PLACEHOLDER = "e.g. Free returns for 60 days";
export const NEVER_SAY_PLACEHOLDER = "e.g. guaranteed results";

export const NO_SOURCE = "Nothing: a fresh concept";

/** A typed list, one line each → what the request carries (undefined when empty). */
export const linesOf = (text) => {
  const lines = String(text || "").split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.length ? lines : undefined;
};

/** What the popup and the form fall back to when the defaults can't be read: everything on Auto. */
export const EMPTY_DEFAULTS = { basedOn: null, persona: null, lengthSeconds: null, style: null, offer: null, sourceOffer: null, goals: [], goal: null, remakeModes: [], performance: [] };

const STYLE_KEYS = new Set(STYLE_OPTIONS.map((option) => option.key).filter((key) => key !== AUTO));
const DEFAULTS_TIMEOUT_MS = 8000;

/**
 * GET /generate/brief-defaults, tidied. Never throws: a failed or slow call
 * answers with EMPTY_DEFAULTS so the popup still works with everything on Auto.
 * `reference` carries at most one of referenceAdId, referenceFileId, competitorAdId.
 */
export async function loadBriefDefaults(productId, reference = {}) {
  if (!productId) return EMPTY_DEFAULTS;
  const params = { productId };
  for (const key of ["referenceAdId", "referenceFileId", "competitorAdId"]) {
    if (reference[key]) { params[key] = reference[key]; break; }
  }
  try {
    const response = await Promise.race([
      creativeApi.getBriefDefaults(params),
      new Promise((resolve) => { setTimeout(() => resolve(null), DEFAULTS_TIMEOUT_MS); }),
    ]);
    if (!response || typeof response !== "object") return EMPTY_DEFAULTS;
    const list = (value) => (Array.isArray(value) ? value : []);
    const goals = list(response.goals).filter((goal) => goal?.key && goal?.label);
    return {
      basedOn: response.basedOn?.name ? response.basedOn : null,
      persona: response.persona || null,
      lengthSeconds: Number(response.lengthSeconds) > 0 ? Number(response.lengthSeconds) : null,
      style: STYLE_KEYS.has(response.style) ? response.style : null,
      offer: null,
      sourceOffer: response.sourceOffer ? String(response.sourceOffer).slice(0, OFFER_MAX) : null,
      goals,
      goal: response.goal?.key && goals.some((goal) => goal.key === response.goal.key) ? response.goal : null,
      remakeModes: list(response.remakeModes).filter((mode) => mode?.key && mode?.label),
      performance: list(response.performance).filter((line) => typeof line === "string" && line.trim()),
    };
  } catch {
    return EMPTY_DEFAULTS;
  }
}

/** Only the keys that carry something, so a request never sends an empty field. */
export const setOnly = (fields) => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null && value !== ""));

// ── Weekly ideas ─────────────────────────────────────────────────────────────
/** A video idea asks first (length, format, must say…); a static idea still starts in one click. */
export const ideaAsksFirst = (idea) => Boolean(idea) && idea.format !== "static";
/** The popup for a weekly idea's script. The idea already fixes who it is for, its goal and its offer. */
export const ideaBriefRequest = (idea) => ({ title: "Script for this idea", kind: "video", basedOn: `Weekly idea: ${idea.title || "Untitled"}`, hide: ["persona", "goal", "offer"], planned: true });
/** What the popup's answers add to POST /weekly/ideas/:id/brief. */
export const ideaBriefInputs = (inputs = {}) => setOnly({ lengthSeconds: inputs.lengthSeconds, style: inputs.style, mustSay: inputs.mustSay, neverSay: inputs.neverSay, notes: inputs.notes });
