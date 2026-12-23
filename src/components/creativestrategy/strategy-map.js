// Strategy map — pure grouping and verdict logic for StrategyMapView.
// Takes the map payload from GET /monthly-review/map and turns it into the
// coverage grid and a persona's angle lane. No React here.
import { shareShift } from "./insight-metrics";
import { formatMoney } from "./currency";
import { KPI_LABEL, formatKpi } from "./kpi";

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

// ── Verdicts ────────────────────────────────────────────────────────────────
// A verdict says how far a group has been tested and whether spend followed,
// not how its CPA or ROAS compares with the average. Two things decide it:
//
//   ads tested — the creatives in the group
//   spend index — the group's spend per ad ÷ the map's spend per ad (the same
//                 as its share of spend ÷ its share of ads). 1.0 means its ads
//                 draw an average ad's spend; the account kept paying for them.
//
// The spend floor (about three conversions' worth, see verdictRules) still
// says whether there is enough spend to read at all.
//
//   (An ad counts toward MIN_ADS_TESTED once it has been live MIN_AGE_DAYS_TESTED days.)
//   Barely tested — fewer than MIN_ADS_TESTED ads, and under the floor or an index under MIXED_INDEX
//   Working       — past the floor, index WORKING_INDEX or more
//   Mixed         — past the floor, index MIXED_INDEX up to WORKING_INDEX
//   Not working   — MIN_ADS_TESTED or more ads, and under the floor or an index under MIXED_INDEX
//
// CPA / ROAS is one exception, for clear outliers past the floor only:
// OUTLIER_MIXED times worse than the map's average turns Working into Mixed;
// OUTLIER_BAD times worse, or no conversions (revenue) at all, is Not working.

/** A verdict's hint for the account's main metric. */
export const verdictHint = (verdict, kpi = "cpa") => (kpi === "roas" && ROAS_VERDICT_HINTS[verdict]) || VERDICTS[verdict]?.hint;

export const VERDICTS = {
  work: { label: "Working", hint: "Enough spend to read, and its ads draw at least an average ad's spend" },
  mixed: { label: "Mixed", hint: "Its ads draw half to all of an average ad's spend, or spend is strong but CPA is 50% or more above the average" },
  bad: { label: "Not working", hint: "3 or more ads live a week or more and spend never followed; or CPA is twice the average, or there are no conversions" },
  thin: { label: "Barely tested", hint: "Fewer than 3 ads live a week or more, and too little spend to call" },
  // No longer given: a map with no conversions tracked is still read on ads and spend.
  running: { label: "Running", hint: "No conversions tracked on this map" },
  idea: { label: "Idea queued", hint: "No ads yet, but Weekly Ideas has a concept for it" },
  none: { label: "Never touched", hint: "No ads and no ideas" },
};
/** Verdict wording for a ROAS account (ROAS is better when higher). */
export const ROAS_VERDICT_HINTS = {
  mixed: "Its ads draw half to all of an average ad's spend, or spend is strong but ROAS is a third or more below the average",
  bad: "3 or more ads live a week or more and spend never followed; or ROAS is half the average or less, or there is no revenue",
  running: "No revenue tracked on this map",
};

/** A group needs this many ads before low spend counts against it. */
export const MIN_ADS_TESTED = 3;
/** An ad counts as tested once it has been live this many days: a new ad has not had time to draw spend. */
export const MIN_AGE_DAYS_TESTED = 7;
/** Live long enough to count as tested. An unknown launch date counts. */
const isSettled = (creative, now = Date.now()) => {
  const launched = creative.launchedAt ? new Date(creative.launchedAt).getTime() : NaN;
  return Number.isNaN(launched) || launched <= now - MIN_AGE_DAYS_TESTED * 86400000;
};
/** Spend per ad against the map's: at or above this is working, down to MIXED_INDEX is mixed. */
export const WORKING_INDEX = 1;
export const MIXED_INDEX = 0.5;
/** The CPA / ROAS exception: this many times worse than the map's average. */
export const OUTLIER_MIXED = 1.5;
export const OUTLIER_BAD = 2;
/** A group needs spend worth about this many average conversions before it is read. */
export const FLOOR_CONVERSIONS = 3;
/** The floor's minimum, in US dollars; the service sends it in the account's currency (map.floorMin). */
export const FLOOR_MIN_SPEND = 300;

const NO_PERSONA = "__none";
const NO_VALUE = "__none";
/** The Angle axis ends with one column of what Research suggests for each persona. */
export const SUGGESTED = "__suggested";

/** Short spend for the map: "$850", "$1.2K", "$12K", with the account's currency symbol ("$" when none is given). */
export const money = (v, currency) => formatMoney(v, currency, { compact: true });

/** The currency the map's amounts are in: the one the service sends with the map, else the selected account's. */
export const mapCurrency = (map, accountCurrency) => map?.currency || accountCurrency || null;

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
  // `settled`: the ads live long enough to count as tested (see MIN_AGE_DAYS_TESTED).
  return { count: creatives.length, settled: creatives.filter((c) => isSettled(c)).length, spend, conversions, value, cpa, roas, kpi, metric: kpi === "roas" ? roas : cpa };
}

/**
 * The yardsticks for one map, all from the account's own numbers:
 *   spendPerAd — the map's spend ÷ its creatives, what a group's ads are measured against
 *   floor      — spend a group needs before it is read (about three conversions' worth)
 *   baseline   — the map's average CPA (ROAS), used only for the outlier exception
 * `floorMin` is the floor's minimum in the account's currency (map.floorMin).
 */
export function verdictRules(totals, kpi = "cpa", floorMin = FLOOR_MIN_SPEND) {
  // The spend floor is always sized from CPA (about three conversions' worth).
  const cpa = totals?.cpa > 0 ? totals.cpa : null;
  const min = floorMin > 0 ? floorMin : FLOOR_MIN_SPEND;
  const floor = cpa ? Math.max(min, cpa * FLOOR_CONVERSIONS) : min;
  const spendPerAd = totals?.creatives > 0 && totals?.spend > 0 ? totals.spend / totals.creatives : null;
  const baseline = kpi === "roas" ? (totals?.roas > 0 ? totals.roas : null) : cpa;
  return { kpi: kpi === "roas" ? "roas" : "cpa", baseline, floor, spendPerAd };
}

/** A group's spend per ad ÷ the map's spend per ad; null when the map has no spend. */
export function spendIndex(stats, rules) {
  return stats.count > 0 && rules.spendPerAd ? stats.spend / stats.count / rules.spendPerAd : null;
}

/** How many times worse than the map's average the group's CPA (ROAS) is; Infinity with no result, null when it can't be read. */
function timesWorse(stats, rules) {
  if (!rules.baseline) return null;
  if (rules.kpi === "roas") return stats.roas == null ? Infinity : rules.baseline / stats.roas;
  return stats.cpa == null ? Infinity : stats.cpa / rules.baseline;
}

export function verdictOf(stats, rules) {
  if (!stats.count) return "none";
  const pastFloor = stats.spend >= rules.floor;
  // Ads under a week old are not counted: with little spend they read Barely tested, not Not working.
  const tested = (stats.settled ?? stats.count) >= MIN_ADS_TESTED;
  const index = spendIndex(stats, rules);
  // Low spend counts against a group only once enough ads have been tried in it.
  const unfunded = tested ? "bad" : "thin";
  if (!pastFloor) return unfunded;
  const bySpend = index == null || index >= WORKING_INDEX ? "work" : index >= MIXED_INDEX ? "mixed" : unfunded;
  // The one exception: a CPA or ROAS far from the map's average.
  const worse = timesWorse(stats, rules);
  if (worse != null && worse >= OUTLIER_BAD) return "bad";
  if (worse != null && worse >= OUTLIER_MIXED && bySpend === "work") return "mixed";
  return bySpend;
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

// ── Sleepers: efficient for their funnel stage, on a small share of spend ────
// The service works these out (creative-service src/shared/sleepers.ts, the
// same rule the weekly strategist is given) and sends them as `map.sleepers`,
// from the last 30 days. Nothing about the rule lives here: this only looks
// a column up and words the tooltip.

/** The sleepers for this account's main metric: { columns: { axis: { value: stats } }, pairs: [] }. */
const sleepersOf = (map, kpi) => map.sleepers?.[kpi === "roas" ? "roas" : "cpa"] || { columns: {}, pairs: [] };

/** "Sleeper: 2 ads on 4% of the last 30 days' spend, earning 1.6× …" */
export function sleeperHint(sleeper, kpi = "cpa", currency) {
  if (!sleeper) return "";
  const share = sleeper.share < 0.01 ? "under 1%" : `${Math.round(sleeper.share * 100)}%`;
  return `${sleeper.ads} ads on ${share} of the last 30 days' spend (${money(sleeper.spend, currency)}), bringing in ${sleeper.index.toFixed(1)}× the ${kpi === "roas" ? "revenue" : "conversions"} that spend earns on average at the same funnel stage. Sale ads and ads under a week old are left out.`;
}

// The column a queued idea sits in, on the axes where ideas carry the ads' own
// tag. Ideas are tagged by the weekly strategist; older ones have no tags.
const IDEA_AXIS_FIELDS = { hook: "hookStyle", format: "formatBucket", theme: "theme", visual: "visualStyle", emotion: "emotion", benefit: "benefitType" };
function ideaColumnKey(idea, axis, columns, kept) {
  const value = String(idea[IDEA_AXIS_FIELDS[axis]] || "").trim().toLowerCase();
  if (!value) return null;
  const named = columns.find((col) => !col.isSuggested && col.key !== NO_VALUE && col.key !== OTHER_VALUE && String(col.key).toLowerCase() === value);
  if (named) return named.key;
  // A free-text value with no column of its own belongs with the rest, in "Other".
  return FOLDED_AXES[axis] && kept && columns.some((col) => col.key === OTHER_VALUE) ? OTHER_VALUE : null;
}

/**
 * The coverage grid: one row per persona, one column per value of `axis`.
 * The audit's gaps carry a persona and an awareness stage, so they sit in
 * cells only on the stage axis. Queued ideas sit in cells on the stage axis
 * (by stage), the angle axis (by angle name) and, when the idea carries the
 * tag, the hook, format, theme, visual, emotion and benefit axes; the rest
 * stay on the row. A column that is a sleeper (map.sleepers) says so.
 *
 * `rowBy: "angle"` lays the same ads out by angle (see angleRows). Queued ideas
 * and audit gaps belong to personas, so that layout shows neither.
 */
export function buildGrid(map, { axis: wanted = DEFAULT_AXIS, month = null, kpi = "cpa", rowBy = "persona" } = {}) {
  const byAngle = rowBy === "angle";
  const axis = columnAxisFor(wanted, rowBy);
  const creatives = inMonth(map, month);
  const rules = verdictRules(map.totals, kpi, map.floorMin);
  const kept = keptValues(creatives, axis);
  // Sleepers come from every ad's last 30 days, whichever launch month is shown.
  const sleepers = sleepersOf(map, kpi);
  const canSleep = (col) => !col.isSuggested && !col.isUnused && col.key !== NO_VALUE && col.key !== OTHER_VALUE;
  const columns = columnsFor(map, creatives, axis, kept)
    .map((col) => ({ ...col, sleeper: (canSleep(col) && sleepers.columns[axis]?.[col.key]) || null }));
  const onStage = axis === "stage";
  const tagged = Boolean(IDEA_AXIS_FIELDS[axis]);
  const rowDefs = byAngle ? angleRows(creatives) : map.personas.map((p) => ({ ...p, isPersona: true }));
  if (!byAngle && creatives.some((c) => !c.personaKey)) rowDefs.push({ key: NO_PERSONA, name: "No persona yet", source: "none", description: "Analyzed ads that don't clearly speak to any persona on the list.", angles: [], isPersona: false });

  const rows = rowDefs.map((persona) => {
    const mine = byAngle ? creatives.filter(persona.match) : creatives.filter((c) => (c.personaKey || NO_PERSONA) === persona.key);
    const ideas = persona.isPersona ? map.ideas.filter((i) => i.personaKey === persona.key) : [];
    const lane = axis === "angle" && persona.isPersona ? buildLane(map, persona.key, { month }) : null;
    // On a tag axis each idea goes to the column its own tag names.
    const ideaColumns = tagged ? new Map(ideas.map((i) => [i.id, ideaColumnKey(i, axis, columns, kept)])) : null;
    // An angle row × a format column is the one pair also checked for sleepers.
    const namedAngle = byAngle && persona.key !== "angle|__other" && persona.key !== "angle|" + NO_VALUE;
    const cells = columns.map((col) => {
      if (col.isSuggested) {
        const suggested = lane?.suggested || [];
        const waiting = lane ? [...suggested.flatMap((s) => s.ideas), ...lane.otherIdeas] : [];
        return { id: `${persona.key}|${col.key}`, personaKey: persona.key, colKey: col.key, colLabel: col.label, isSuggested: true, suggested, creatives: [], ideas: waiting, gap: null, stats: summarize([]), verdict: waiting.length ? "idea" : "none" };
      }
      const list = mine.filter((c) => columnValues(c, axis, kept).includes(col.key));
      const cellIdeas = onStage ? ideas.filter((i) => i.stage === col.key)
        : lane ? lane.running.find((r) => r.angle === col.key)?.ideas || []
          : ideaColumns ? ideas.filter((i) => ideaColumns.get(i.id) === col.key) : [];
      const sleeper = (namedAngle && canSleep(col) && sleepers.pairs.find((pair) => pair.angle === persona.name && pair.format === col.key)) || null;
      const gap = onStage && persona.isPersona ? map.gaps.find((g) => g.personaKey === persona.key && g.stage === col.key) || null : null;
      const stats = summarize(list, kpi);
      const verdict = stats.count ? verdictOf(stats, rules) : cellIdeas.length ? "idea" : "none";
      return { id: `${persona.key}|${col.key}`, personaKey: persona.key, colKey: col.key, colLabel: col.label, startsUnused: Boolean(col.startsUnused), creatives: list, ideas: cellIdeas, gap, stats, verdict, sleeper };
    });
    const stats = summarize(mine, kpi);
    // Ideas with no cell on this axis (no tag, or a value no column has) are counted on the row.
    const unplacedIdeas = ideaColumns ? ideas.filter((i) => !ideaColumns.get(i.id)).length : ideas.length;
    return { persona, cells, stats, verdict: verdictOf(stats, rules), ideas, unplacedIdeas };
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
      sleepers: columns.filter((col) => col.sleeper).length,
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
  const rules = verdictRules(map.totals, kpi, map.floorMin);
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

// ── Overview charts: each group of ads against the account's key metrics ────

/** What the charts can group by: personas, then every map column axis. */
export const CHART_AXES = [{ key: "persona", label: "Persona" }, ...COLUMN_AXES];
export const DEFAULT_CHART_AXIS = "angle";
/** Groups charted by name (biggest spend first); the rest fold into "Other". */
export const CHART_GROUP_LIMIT = 7;
/** A group needs this many impressions (last 30 days) before its rates are charted. */
export const RATE_MIN_IMPRESSIONS = 1000;
/** …and this many link clicks before its conversion rate is. */
export const CVR_MIN_CLICKS = 30;

const RECENT_KEYS = ["spend", "impressions", "linkClicks", "views3s", "thruPlays", "conversions", "value"];
const isVideoCreative = (c) => String(c.mediaType || "").toLowerCase().includes("video");

/**
 * Rates from summed 30-day counts (never an average of per-ad rates):
 * hook = 3-sec views ÷ video impressions, hold = ThruPlays ÷ 3-sec views
 * (of the people the hook stopped, how many kept watching), CTR = link clicks
 * ÷ impressions, conversion rate = conversions ÷ link clicks, CPM. Null when
 * there is too little delivery to read.
 */
export function recentRates(creatives) {
  const all = Object.fromEntries(RECENT_KEYS.map((k) => [k, 0]));
  const video = { impressions: 0, views3s: 0, thruPlays: 0, count: 0 };
  for (const c of creatives) {
    const r = c.recent || {};
    for (const k of RECENT_KEYS) all[k] += Number(r[k]) || 0;
    if (isVideoCreative(c) && (Number(r.impressions) || 0) > 0) {
      video.impressions += Number(r.impressions) || 0;
      video.views3s += Number(r.views3s) || 0;
      video.thruPlays += Number(r.thruPlays) || 0;
      video.count += 1;
    }
  }
  const enough = all.impressions >= RATE_MIN_IMPRESSIONS;
  const videoEnough = video.impressions >= RATE_MIN_IMPRESSIONS && video.views3s > 0;
  return {
    ...all,
    videoCount: video.count,
    hookRate: videoEnough ? video.views3s / video.impressions : null,
    holdRate: videoEnough ? video.thruPlays / video.views3s : null,
    ctr: enough && all.linkClicks > 0 ? all.linkClicks / all.impressions : null,
    cvr: enough && all.linkClicks >= CVR_MIN_CLICKS ? all.conversions / all.linkClicks : null,
    cpm: enough ? (all.spend / all.impressions) * 1000 : null,
  };
}

function chartLabel(map, axis, key) {
  if (axis === "persona") return key === NO_PERSONA ? "No persona yet" : map.personas.find((p) => p.key === key)?.name || key;
  if (key === NO_VALUE) return UNTAGGED[axis] || "No value";
  if (key === OTHER_VALUE) return "Other";
  if (axis === "stage") return STAGE_LABELS[key] || key;
  return VALUE_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

/**
 * The analyzed ads grouped by one tag, with each group's results and rates,
 * for the Overview charts. Spend, conversions and the account's main metric
 * are the map's own six-month numbers (so they agree with the grid above);
 * hook, hold, CTR, conversion rate and CPM come from Insights' last 30 days,
 * the only window those are stored for. On the pattern axis an ad can sit in
 * several groups, so shares there can add up to more than 100%.
 */
export function buildMetricGroups(map, { axis = DEFAULT_CHART_AXIS, month = null, kpi = "cpa" } = {}) {
  const creatives = inMonth(map, month);
  const rules = verdictRules(map.totals, kpi, map.floorMin);
  const valuesOf = axis === "persona"
    ? (c) => [c.personaKey || NO_PERSONA]
    : (() => { const kept = keptValues(creatives, axis); return (c) => columnValues(c, axis, kept); })();

  const byKey = new Map();
  for (const c of creatives) for (const key of valuesOf(c)) byKey.set(key, [...(byKey.get(key) || []), c]);
  const spendOf = (list) => list.reduce((s, c) => s + (c.spend || 0), 0);
  const named = [...byKey].filter(([k]) => k !== NO_VALUE && k !== NO_PERSONA && k !== OTHER_VALUE)
    .sort((a, b) => spendOf(b[1]) - spendOf(a[1]) || a[0].localeCompare(b[0]));
  const shown = named.slice(0, CHART_GROUP_LIMIT);
  const folded = [...named.slice(CHART_GROUP_LIMIT), ...(byKey.has(OTHER_VALUE) ? [[OTHER_VALUE, byKey.get(OTHER_VALUE)]] : [])];
  const groupsIn = [...shown];
  if (folded.length) groupsIn.push([OTHER_VALUE, [...new Set(folded.flatMap(([, list]) => list))]]);
  // NO_VALUE and NO_PERSONA are the same key: the ads with nothing to group on close the list.
  if (byKey.has(NO_VALUE)) groupsIn.push([NO_VALUE, byKey.get(NO_VALUE)]);

  const total = summarize(creatives, kpi);
  const result = (s) => (kpi === "roas" ? s.value : s.conversions);
  const totalResult = result(total);
  const groups = groupsIn.map(([key, list]) => {
    const stats = summarize(list, kpi);
    return {
      key,
      label: key === OTHER_VALUE && folded.length ? `Other (${folded.length})` : chartLabel(map, axis, key),
      folded: key === OTHER_VALUE ? folded.map(([k]) => chartLabel(map, axis, k)) : [],
      isRest: key === OTHER_VALUE || key === NO_VALUE || key === NO_PERSONA,
      count: list.length,
      ads: list.reduce((s, c) => s + (c.adIds?.length || 1), 0),
      winners: list.filter((c) => c.batch?.isWinner).length,
      stats,
      verdict: verdictOf(stats, rules),
      spendShare: total.spend > 0 ? stats.spend / total.spend : 0,
      resultShare: totalResult > 0 ? result(stats) / totalResult : 0,
      recent: recentRates(list),
      // Biggest spenders first, for the panel a click on the column opens.
      creatives: [...list].sort((a, b) => (b.spend || 0) - (a.spend || 0)),
    };
  });
  return { groups, total, rules, average: recentRates(creatives), creatives: creatives.length };
}

// ── Evidence for a brief started from a cell ────────────────────────────────

const EVIDENCE_MAX_CHARS = 3000;
const EVIDENCE_TOP = 3;
const countOf = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Plain-English account evidence for a brief started from one map cell, one
 * fact per line, read off the grid the view already shows (nothing is fetched
 * or estimated):
 *   - what is working for this persona in the other columns (biggest spend first)
 *   - what is working in this column for the other personas
 *   - the map's average for the account's main metric (CPA or ROAS)
 *   - where this cell stands: no ads yet, or how many with how much spend
 * "Working" is the map's own verdict; a Mixed group is listed after the
 * Working ones and says so. A line whose numbers the grid doesn't have is
 * left out. `create` is the cell's create payload ({ persona, personaKey,
 * colKey, colLabel }); `axisLabel` names the columns ("hook style").
 * Amounts use the map's own short money format and the view's CPA / ROAS formatter.
 */
export function cellEvidence(grid, create, { currency = null, axisLabel = "column" } = {}) {
  if (!grid || !create) return "";
  const kpi = grid.rules?.kpi === "roas" ? "roas" : "cpa";
  const kpiName = KPI_LABEL[kpi];
  const metricText = (value) => formatKpi(kpi, value, currency);
  const row = grid.rows.find((r) => r.persona.key === create.personaKey) || grid.rows.find((r) => r.persona.name === create.persona) || null;
  const personaName = row?.persona.name || create.persona || "this persona";
  const named = (cell) => !cell.isSuggested && cell.colKey !== NO_VALUE && cell.colKey !== OTHER_VALUE;
  const cell = create.colKey != null && row ? row.cells.find((c) => c.colKey === create.colKey && !c.isSuggested) || null : null;

  const results = (stats) => [
    countOf(stats.count, "ad"),
    `${money(stats.spend, currency)} spend`,
    stats.metric != null ? `${kpiName} ${metricText(stats.metric)}` : kpi === "roas" ? "no revenue tracked" : "no conversions yet",
  ].join(", ");
  // The groups the map itself reads as Working, then Mixed, biggest spend first.
  const strongest = (cells) => {
    const bySpend = (a, b) => b.stats.spend - a.stats.spend;
    const withAds = cells.filter((c) => c.stats.count > 0);
    return [...withAds.filter((c) => c.verdict === "work").sort(bySpend), ...withAds.filter((c) => c.verdict === "mixed").sort(bySpend)].slice(0, EVIDENCE_TOP);
  };
  const verdictNote = (c) => (c.verdict === "mixed" ? " (mixed results)" : "");

  const lines = [];
  if (row) {
    const others = strongest(row.cells.filter((c) => named(c) && c !== cell));
    if (others.length) {
      lines.push(`What is working for ${personaName} in other ${axisLabel} columns, biggest spend first:`);
      for (const c of others) lines.push(`- ${c.colLabel}: ${results(c.stats)}${verdictNote(c)}.`);
    }
  }
  if (cell && named(cell)) {
    const others = strongest(grid.rows.filter((r) => r !== row && r.persona.isPersona).map((r) => ({ r, c: r.cells.find((x) => x.colKey === cell.colKey && !x.isSuggested) })).filter((x) => x.c).map((x) => ({ ...x.c, rowName: x.r.persona.name })));
    if (others.length) {
      lines.push(`What is working in "${cell.colLabel}" for other personas, biggest spend first:`);
      for (const c of others) lines.push(`- ${c.rowName}: ${results(c.stats)}${verdictNote(c)}.`);
    }
  }
  if (grid.rules?.baseline) lines.push(`Account average ${kpiName} across the mapped ads: ${metricText(grid.rules.baseline)}.`);
  if (cell) {
    const where = `${personaName} × ${cell.colLabel}`;
    if (!cell.stats.count) lines.push(`This cell (${where}) has no ads yet.`);
    else lines.push(`This cell (${where}) has ${cell.verdict === "thin" ? "only " : ""}${results(cell.stats)} so far${VERDICTS[cell.verdict] ? `; the map reads it as "${VERDICTS[cell.verdict].label}"` : ""}.`);
    if (cell.ideas?.length) lines.push(`${countOf(cell.ideas.length, "idea")} already queued for this cell in Weekly Ideas.`);
  }

  // One fact per line, whole lines only, inside the limit.
  const kept = [];
  let size = 0;
  for (const line of lines) {
    if (size + line.length + 1 > EVIDENCE_MAX_CHARS) break;
    kept.push(line);
    size += line.length + 1;
  }
  return kept.join("\n");
}
