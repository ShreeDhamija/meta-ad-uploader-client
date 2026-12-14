// Strategy map — pure grouping and verdict logic for StrategyMapView.
// Takes the map payload from GET /monthly-review/map and turns it into the
// coverage grid and a persona's angle lane. No React here.
import { shareShift } from "./insight-metrics";

export const STAGE_LABELS = {
  problem_unaware: "Unaware",
  problem_aware: "Problem aware",
  solution_aware: "Solution aware",
  product_aware: "Product aware",
  most_aware: "Most aware",
};

export const COLUMN_AXES = [
  { key: "hook", label: "Hook style" },
  { key: "angle", label: "Angle" },
  { key: "format", label: "Format" },
  { key: "stage", label: "Awareness stage" },
  { key: "theme", label: "Messaging theme" },
  { key: "pattern", label: "Pattern" },
  { key: "visual", label: "Visual style" },
  { key: "emotion", label: "Emotion" },
  { key: "benefit", label: "Benefit type" },
  { key: "production", label: "Production" },
];
/** Free-text axes: the biggest columns by spend are shown, the rest fold into "Other". */
const FOLDED_AXES = { visual: "visualStyle", emotion: "emotion" };
const FOLD_LIMIT = 8;
const OTHER_VALUE = "__other";
/** Names for the values of the fixed-list axes. */
const VALUE_LABELS = { product_benefit: "Product benefit", emotional_benefit: "Emotional benefit", mixed: "Mixed", hifi: "Polished", lofi: "Lo-fi" };
export const DEFAULT_AXIS = "hook";
/** Angle rows shown before the rest fold into "Other angles". */
export const ANGLE_ROW_LIMIT = 10;
/** Angle rows are one dedicated view, angle × format: the columns are always formats. */
export const columnAxisFor = (axis, rowBy) => (rowBy === "angle" ? "format" : axis);

/** Verdict wording for a ROAS account (ROAS is better when higher). */
export const ROAS_VERDICT_HINTS = {
  work: "ROAS at or above the map's average",
  mixed: "ROAS up to 20% below the average",
  bad: "ROAS more than 20% below the average, or spend with no revenue",
  running: "No revenue tracked on this map, so no verdict",
};
/** A verdict's hint for the account's main metric. */
export const verdictHint = (verdict, kpi = "cpa") => (kpi === "roas" && ROAS_VERDICT_HINTS[verdict]) || VERDICTS[verdict]?.hint;

export const VERDICTS = {
  work: { label: "Working", hint: "CPA at or below the map's average" },
  mixed: { label: "Mixed", hint: "CPA up to 25% above the average" },
  bad: { label: "Not working", hint: "CPA more than 25% above the average, or spend with no conversions" },
  thin: { label: "Barely tested", hint: "Not enough spend to call" },
  running: { label: "Running", hint: "No conversions tracked on this map, so no verdict" },
  idea: { label: "Idea queued", hint: "No ads yet, but Weekly Ideas has a concept for it" },
  none: { label: "Never touched", hint: "No ads and no ideas" },
};

/** Up to this far above the average CPA still counts as "mixed". */
export const MIXED_CEILING = 1.25;
/** A cell needs spend worth about this many average conversions before it gets a verdict. */
export const FLOOR_CONVERSIONS = 3;
export const FLOOR_MIN_SPEND = 300;

const NO_PERSONA = "__none";
const NO_VALUE = "__none";
/** The Angle axis ends with one column of what Research suggests for each persona. */
export const SUGGESTED = "__suggested";

export const money = (v) => (v >= 10000 ? `$${Math.round(v / 1000)}K` : v >= 1000 ? `$${(v / 1000).toFixed(1)}K` : `$${Math.round(v || 0)}`);

/** Lowercase, drop a leading article and punctuation: how two angle names are compared. */
export const angleKey = (s) => String(s ?? "").toLowerCase().replace(/^(the|a|an)\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Totals for a group of creatives. `metric` is the account's main metric for
 * the group: blended CPA, or blended ROAS for a ROAS account (`kpi`).
 */
export function summarize(creatives, kpi = "cpa") {
  const spend = creatives.reduce((s, c) => s + (c.spend || 0), 0);
  const conversions = creatives.reduce((s, c) => s + (c.conversions || 0), 0);
  const value = creatives.reduce((s, c) => s + (c.value || 0), 0);
  const cpa = conversions > 0 ? spend / conversions : null;
  const roas = spend > 0 && value > 0 ? value / spend : null;
  return { count: creatives.length, spend, conversions, value, cpa, roas, kpi, metric: kpi === "roas" ? roas : cpa };
}

/**
 * The yardstick for one map: the average CPA across everything on it, and the
 * spend a group needs before it gets a verdict. Both scale with the account,
 * so a $200-CPA brand and a $600-CPA brand are judged the same way.
 */
export function verdictRules(totals, kpi = "cpa") {
  // The spend floor is always sized from CPA (about three conversions' worth).
  const cpa = totals?.cpa > 0 ? totals.cpa : null;
  const floor = cpa ? Math.max(FLOOR_MIN_SPEND, cpa * FLOOR_CONVERSIONS) : FLOOR_MIN_SPEND;
  if (kpi === "roas") return { kpi, baseline: totals?.roas > 0 ? totals.roas : null, floor };
  return { kpi: "cpa", baseline: cpa, floor };
}

export function verdictOf(stats, rules) {
  if (!stats.count) return "none";
  if (!rules.baseline) return "running";
  if (stats.spend < rules.floor) return "thin";
  if (rules.kpi === "roas") {
    // Higher is better: at or above average works; within 1/1.25 (20% below) is mixed.
    if (stats.roas == null) return "bad";
    if (stats.roas >= rules.baseline) return "work";
    return stats.roas >= rules.baseline / MIXED_CEILING ? "mixed" : "bad";
  }
  if (stats.cpa == null) return "bad";
  if (stats.cpa <= rules.baseline) return "work";
  return stats.cpa <= rules.baseline * MIXED_CEILING ? "mixed" : "bad";
}

/** "12% above" / "at average" / "8% below", against the map's average CPA. */
export function cpaDelta(cpa, baseline) {
  if (cpa == null || !baseline) return null;
  const pct = Math.round((cpa / baseline - 1) * 100);
  return pct === 0 ? "at average" : pct > 0 ? `${pct}% above` : `${-pct}% below`;
}

const inMonth = (map, month) => (month ? map.creatives.filter((c) => c.month === month) : map.creatives);

// The column(s) a creative sits in. Theme and pattern come from the Insights
// audit; an ad has one theme but can match several patterns, so on the pattern
// axis it appears in each of them (and column shares can add up to over 100%).
// `kept` (free-text axes only) is the set of values that keep their own column.
function columnValues(creative, axis, kept = null) {
  if (FOLDED_AXES[axis]) {
    // The analysis writes these freely, so "Polished studio" and "polished studio" are one value.
    const value = String(creative[FOLDED_AXES[axis]] || "").trim().toLowerCase();
    return [!value ? NO_VALUE : kept && !kept.has(value) ? OTHER_VALUE : value];
  }
  if (axis === "benefit") return [creative.benefitType || NO_VALUE];
  if (axis === "production") return [creative.productionQuality || NO_VALUE];
  if (axis === "pattern") return creative.patterns?.length ? creative.patterns : [NO_VALUE];
  if (axis === "stage") return [creative.stage || NO_VALUE];
  if (axis === "hook") return [creative.hookStyle || NO_VALUE];
  if (axis === "angle") return [creative.angle || NO_VALUE];
  if (axis === "theme") return [creative.theme || NO_VALUE];
  return [creative.format || NO_VALUE];
}
const UNTAGGED = { hook: "Statics", format: "No format", angle: "No angle", stage: "No stage", theme: "No theme", pattern: "No pattern",
  visual: "No visual style", emotion: "No emotion", benefit: "No benefit type", production: "No production tag" };

/** For a free-text axis, the values (by spend) that get their own column; null for every other axis. */
function keptValues(creatives, axis) {
  if (!FOLDED_AXES[axis]) return null;
  const spend = new Map();
  for (const c of creatives) { const [key] = columnValues(c, axis); if (key !== NO_VALUE) spend.set(key, (spend.get(key) || 0) + c.spend); }
  return new Set([...spend].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, FOLD_LIMIT).map(([key]) => key));
}

function columnsFor(map, creatives, axis, kept = null) {
  const total = creatives.reduce((s, c) => s + c.spend, 0);
  // Week-over-week move in each column's share of spend (newest 7 days of data vs the 7 before).
  const shiftOf = shareShift(creatives);
  const column = (key, label) => {
    const inColumn = creatives.filter((c) => columnValues(c, axis, kept).includes(key));
    const spend = inColumn.reduce((s, c) => s + c.spend, 0);
    return { key, label, spend, share: total > 0 ? spend / total : 0, shift: shiftOf(inColumn) };
  };
  // Only video ads get a hook style, so the ads without one are the statics.
  const untagged = UNTAGGED[axis] || "No value";
  if (axis === "stage") {
    const cols = map.stages.map((s) => column(s, STAGE_LABELS[s] || s));
    return creatives.some((c) => !c.stage) ? [...cols, column(NO_VALUE, untagged)] : cols;
  }
  // Hook style, angle, format, theme and pattern have no fixed list: the values in use, biggest first.
  const keys = [...new Set(creatives.flatMap((c) => columnValues(c, axis, kept)))];
  // "Other" and the untagged column close the row, in that order.
  const last = (key) => (key === NO_VALUE ? 2 : key === OTHER_VALUE ? 1 : 0);
  const cols = keys.map((k) => column(k, k === NO_VALUE ? untagged : k === OTHER_VALUE ? "Other" : VALUE_LABELS[k] || k.charAt(0).toUpperCase() + k.slice(1)))
    .sort((a, b) => last(a.key) - last(b.key) || b.spend - a.spend);
  // Format and hook style come from preset lists, so the ones this account
  // has never run close the row as open columns, after a divider.
  // The service sends only the ones that suit the account's brand type.
  if (axis === "format" || axis === "hook") {
    const used = new Set(keys.map((k) => k.toLowerCase()));
    const unused = ((axis === "format" ? map.formats : map.hookStyles) || []).filter((f) => !used.has(f.toLowerCase()))
      .map((f, i) => ({ key: f, label: f.charAt(0).toUpperCase() + f.slice(1), spend: 0, share: 0, isUnused: true, startsUnused: i === 0 }));
    return [...cols, ...unused];
  }
  // Ad angles and Research angles are named independently, so Research gets
  // its own closing column instead of being matched into the running ones.
  return axis === "angle" && map.personas.some((p) => p.angles.length > 0) ? [...cols, { key: SUGGESTED, label: "Suggested by Research", spend: 0, share: 0, isSuggested: true }] : cols;
}

/**
 * Angle rows: the top ANGLE_ROW_LIMIT angles by spend, then everything else as
 * one "Other angles" row, then the ads with no angle. Angle names are compared
 * as written; the ads name them, so there is no list to match against.
 */
function angleRows(creatives) {
  const spendBy = new Map();
  for (const c of creatives) spendBy.set(c.angle || NO_VALUE, (spendBy.get(c.angle || NO_VALUE) || 0) + c.spend);
  const named = [...spendBy].filter(([k]) => k !== NO_VALUE).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const rows = named.slice(0, ANGLE_ROW_LIMIT).map((angle) => ({ key: "angle|" + angle, name: angle, description: null, match: (c) => c.angle === angle }));
  const rest = named.slice(ANGLE_ROW_LIMIT);
  if (rest.length) {
    const others = new Set(rest);
    rows.push({ key: "angle|__other", name: "Other angles", description: rest.length + " angles with less spend: " + rest.join(", "), match: (c) => others.has(c.angle) });
  }
  if (spendBy.has(NO_VALUE)) rows.push({ key: "angle|" + NO_VALUE, name: "No angle", description: null, match: (c) => !c.angle });
  return rows.map((r) => ({ ...r, source: "angle", angles: [], isPersona: false }));
}

/**
 * The coverage grid: one row per persona, one column per value of `axis`.
 * The audit's gaps carry a persona and an awareness stage, so they sit in
 * cells only on the stage axis. Queued ideas sit in cells on the stage axis
 * (by stage) and the angle axis (by angle name); elsewhere they stay on the row.
 *
 * `rowBy: "angle"` lays the same ads out by angle (see angleRows). Queued ideas
 * and audit gaps belong to personas, so that layout shows neither.
 */
export function buildGrid(map, { axis: wanted = DEFAULT_AXIS, month = null, kpi = "cpa", rowBy = "persona" } = {}) {
  const byAngle = rowBy === "angle";
  const axis = columnAxisFor(wanted, rowBy);
  const creatives = inMonth(map, month);
  const rules = verdictRules(map.totals, kpi);
  const kept = keptValues(creatives, axis);
  const columns = columnsFor(map, creatives, axis, kept);
  const onStage = axis === "stage";
  const rowDefs = byAngle ? angleRows(creatives) : map.personas.map((p) => ({ ...p, isPersona: true }));
  if (!byAngle && creatives.some((c) => !c.personaKey)) rowDefs.push({ key: NO_PERSONA, name: "No persona yet", source: "none", description: "Analyzed ads the latest audit didn't group.", angles: [], isPersona: false });

  const rows = rowDefs.map((persona) => {
    const mine = byAngle ? creatives.filter(persona.match) : creatives.filter((c) => (c.personaKey || NO_PERSONA) === persona.key);
    const ideas = persona.isPersona ? map.ideas.filter((i) => i.personaKey === persona.key) : [];
    const lane = axis === "angle" && persona.isPersona ? buildLane(map, persona.key, { month }) : null;
    const cells = columns.map((col) => {
      if (col.isSuggested) {
        const suggested = lane?.suggested || [];
        const waiting = lane ? [...suggested.flatMap((s) => s.ideas), ...lane.otherIdeas] : [];
        return { id: `${persona.key}|${col.key}`, personaKey: persona.key, colKey: col.key, colLabel: col.label, isSuggested: true, suggested, creatives: [], ideas: waiting, gap: null, stats: summarize([]), verdict: waiting.length ? "idea" : "none" };
      }
      const list = mine.filter((c) => columnValues(c, axis, kept).includes(col.key));
      const cellIdeas = onStage ? ideas.filter((i) => i.stage === col.key) : lane ? lane.running.find((r) => r.angle === col.key)?.ideas || [] : [];
      const gap = onStage && persona.isPersona ? map.gaps.find((g) => g.personaKey === persona.key && g.stage === col.key) || null : null;
      const stats = summarize(list, kpi);
      const verdict = stats.count ? verdictOf(stats, rules) : cellIdeas.length ? "idea" : "none";
      return { id: `${persona.key}|${col.key}`, personaKey: persona.key, colKey: col.key, colLabel: col.label, startsUnused: Boolean(col.startsUnused), creatives: list, ideas: cellIdeas, gap, stats, verdict };
    });
    const stats = summarize(mine, kpi);
    return { persona, cells, stats, verdict: verdictOf(stats, rules), ideas };
  });

  const personaCells = rows.filter((r) => byAngle || r.persona.isPersona).flatMap((r) => r.cells).filter((c) => c.colKey !== NO_VALUE && !c.isSuggested);
  const top = [...columns].sort((a, b) => b.spend - a.spend)[0] || null;
  return {
    rules, columns, rows,
    kpis: {
      cells: personaCells.length,
      inUse: personaCells.filter((c) => c.stats.count > 0).length,
      untouched: personaCells.filter((c) => c.verdict === "none").length,
      ideaOnly: personaCells.filter((c) => c.verdict === "idea").length,
      topColumn: top && top.spend > 0 ? top : null,
      ideas: map.ideas.length,
    },
  };
}

/**
 * One persona's angles, as two separate lists. Ads name their angle on their
 * own and Research names its suggestions on its own, so nothing here claims a
 * suggested angle is untested: it is only "suggested", next to what is running.
 */
export function buildLane(map, personaKey, { month = null, kpi = "cpa" } = {}) {
  const persona = map.personas.find((p) => p.key === personaKey);
  const rules = verdictRules(map.totals, kpi);
  const mine = inMonth(map, month).filter((c) => c.personaKey === personaKey);
  const ideas = map.ideas.filter((i) => i.personaKey === personaKey);
  const used = new Set();
  // Each idea sits on one tile: the first angle (running, then suggested) whose name it uses.
  const claim = (key) => (key ? ideas.filter((i) => angleKey(i.angle) === key && !used.has(i.id) && used.add(i.id)) : []);

  const byAngle = new Map();
  for (const c of mine) {
    const name = c.angle || "No angle";
    byAngle.set(name, [...(byAngle.get(name) || []), c]);
  }
  const running = [...byAngle].map(([angle, list]) => {
    const stats = summarize(list, kpi);
    return { angle, creatives: list, stats, verdict: verdictOf(stats, rules), ideas: claim(angleKey(angle)) };
  }).sort((a, b) => b.stats.spend - a.stats.spend);

  const suggested = (persona?.angles || []).map((angle) => ({ angle, ideas: claim(angleKey(angle)) }))
    // Research angles with an idea waiting come first.
    .sort((a, b) => b.ideas.length - a.ideas.length);

  return { persona, running, suggested, otherIdeas: ideas.filter((i) => !used.has(i.id)) };
}

/** Month chips: "All months" plus each review month that has something on the map or launched concepts. */
export function monthOptions(map) {
  return map.months.filter((m) => m.concepts > 0 || m.mapped > 0);
}

/** Everything a one-click brief needs to know about where it was started from. */
export function briefNotes({ stage, angle, format, hookStyle, theme, pattern, direction, why }) {
  return [
    stage && `Awareness stage: ${STAGE_LABELS[stage] || stage}.`,
    angle && `Angle: ${angle}.`,
    format && `Creative format: ${format}.`,
    hookStyle && `Hook style: ${hookStyle}.`,
    theme && `Messaging theme: ${theme}.`,
    pattern && `Creative pattern to follow: ${pattern}.`,
    direction && `Direction from the creative strategy audit: ${direction}`,
    why && `Why this matters: ${why}`,
  ].filter(Boolean).join("\n");
}
