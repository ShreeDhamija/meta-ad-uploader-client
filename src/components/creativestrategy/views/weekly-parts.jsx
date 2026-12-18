// Pieces of a weekly concept shared by the classic card (WeeklyView) and the
// paper board (paper/WeeklyBoard): labels, filters, the ad a concept builds on,
// its generated statics and its brief.
import PropTypes from "prop-types";
import { ChevronRight, ExternalLink, Loader2, Play, RotateCcw, Star, X, Zap } from "../icons";
import { StarSolid } from "@mynaui/icons-react";
import { kpiPill, useKpi } from "../kpi";
import { formatMoney, useCurrency } from "../currency";
import { AdThumbImg } from "../meta-media";
import { adsManagerAdUrl } from "./AdDetailDrawer";

// Production shape from the strategist (required on every concept): who has
// to make it, and does it need a camera? Ported from the source app.
export const PRODUCTION_NOTES = {
  edit_only: { label: "Edit only", hint: "Makeable from footage and assets we already have — no creator needed." },
  partial_reshoot: { label: "Partial reshoot", hint: "Mostly existing material, but one new beat has to be captured." },
  new_shoot: { label: "New shoot", hint: "Needs a content creator to film new footage before editing." },
};
export const UGC_FILTER = "__ugc__";
export const productionKey = (value) => String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
/** "UGC" = a new shoot whose output isn't a static (a creator in front of a camera). */
export const isUgcShoot = (idea) => productionKey(idea.productionNote) === "new_shoot" && !/static|image|carousel/i.test(idea.format ?? "");

export const TIERS = [
  { key: "all", label: "All" },
  { key: "iteration", label: "Iterations" },
  { key: "format_transformation", label: "Format Flips" },
  { key: "inspired", label: "Inspired" },
  { key: "big_swing", label: "Big Swings" },
  { key: "net_new", label: "Net-new" },
];

/** Fresh concepts developed from an ad-analysis gap idea cite "seed:<name>". */
export const isAnalysisIdea = (idea) => /^seed:/i.test(String(idea.referenceSource ?? ""));

/**
 * A fresh concept built on something tracked brands run and this brand does not
 * (a format, hook style or angle). Returns the pill's hover text, or null.
 */
export const competitorGapOf = (idea) => {
  const evidence = idea.sourceEvidence || {};
  if (!evidence.competitor_gap) return null;
  const what = evidence.competitor_gap_label || String(evidence.competitor_gap).replace(/^gap:(format|hook|angle)=/i, (_, kind) => `${kind === "hook" ? "Hook style" : kind[0].toUpperCase() + kind.slice(1)}: `);
  return `Built on something the brands you track run and your ads do not. ${what}`;
};

/** "Why these ads": the account read this week's concepts were written from (null on runs from before it was kept). */
export const whyTheseAdsOf = (run) => {
  const why = run?.summary?.why_these_ads;
  return why?.brief ? { brief: why.brief, paragraphs: String(why.detail || "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean), days: why.window_days || 14 } : null;
};

// The tags a concept shares with ads (the ones the Strategy map groups ads by),
// in the order the card lists them. `key` is the filter's name, `field` the
// concept's property. Concepts written before the tags existed have none.
export const IDEA_TAGS = [
  { key: "creativeFormat", field: "conceptClassification", label: "Creative format" },
  { key: "hook", field: "hookStyle", label: "Hook style" },
  { key: "emotion", field: "emotionalTrigger", label: "Emotion" },
  { key: "theme", field: "messagingTheme", label: "Messaging theme" },
  { key: "visual", field: "visualStyle", label: "Visual style" },
  { key: "benefit", field: "benefitType", label: "Benefit type" },
];
/** A tag as written, for matching: "Social Proof" and "social proof" are one value. */
export const tagKey = (value) => String(value ?? "").trim().toLowerCase();
/** A tag for reading: "product_benefit" → "Product benefit". */
export const tagLabel = (value) => String(value ?? "").trim().replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());
/** The tags this concept has, as [{ key, label, value }]. */
export const ideaTags = (idea) => IDEA_TAGS.map((tag) => ({ ...tag, value: String(idea?.[tag.field] ?? "").trim() })).filter((tag) => tag.value);

/** A concept built on an under-spent winner: something efficient for its funnel stage on little spend. */
export const isScaleTest = (idea) => /^sleeper:/i.test(String(idea.referenceSource ?? "")) || tagKey(idea.testType) === "scale test";
/** What a scale test is testing, in words ("hook style: authority"), when it cites a tag value. */
export const scaleTestOf = (idea) => {
  const ref = String(idea.referenceSource ?? "");
  if (!/^sleeper:/i.test(ref)) return "";
  return ref.replace(/^sleeper:\s*/i, "").split("+").map((part) => {
    const [name, ...rest] = part.split("=");
    return `${name.replace(/_/g, " ").trim()}: ${rest.join("=").trim()}`;
  }).join(", ");
};

export const STATUSES = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Starred" },
  { key: "rejected", label: "Dismissed" },
  // Set by the server: pending concepts nobody reviewed within 4 weeks.
  { key: "archived", label: "Archived", hint: "Concepts left pending for 4 weeks move here. Restore one to put it back on the list." },
];

export const ANCHOR_LABELS = { iteration: "Iterates on", format_transformation: "Format flip of", big_swing: "Big swing on" };

// The board's two tabs: concepts that trace back to a running ad, and fresh
// ones with no ad behind them (the latest analysis's gap ideas land here).
export const CONCEPT_GROUPS = [
  { key: "ads", title: "Built on your ads", hint: "Iterations, format flips and big swings on ads already running. Each one traces back to a real ad and its results." },
  { key: "fresh", title: "Fresh concepts to test", hint: "New ideas with no existing ad behind them: gaps found in the latest ad analysis, empty persona × awareness cells and borrowed inspiration. Lower confidence, more upside." },
];
const AD_BASED_TIERS = new Set(["iteration", "format_transformation", "big_swing"]);
/** Which tab a concept type belongs to. */
export const tierGroupOf = (tier) => (AD_BASED_TIERS.has(tier) ? "ads" : "fresh");
export const conceptGroupOf = (idea) => (idea.tier ? tierGroupOf(idea.tier) : idea.conceptType === "iteration" ? "ads" : "fresh");

// Weekly runs are scheduled for Monday morning, Sydney time, so a week runs
// Monday to Sunday there. Manual re-runs join the week they were made in.
export const WEEK_TIME_ZONE = "Australia/Sydney";
const DAY_MS = 86_400_000;

/** The Monday (YYYY-MM-DD, in `timeZone`) of the week a date falls in. */
export function weekStartOf(value, timeZone = WEEK_TIME_ZONE) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(date).map((part) => [part.type, part.value]));
  const day = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

function weekLabel(key, thisWeek) {
  if (!key) return { label: "Earlier", date: null };
  const ago = thisWeek ? Math.round((Date.parse(thisWeek) - Date.parse(key)) / (7 * DAY_MS)) : 0;
  const label = ago <= 0 ? "This week" : ago === 1 ? "Last week" : `${ago} weeks ago`;
  const sameYear = thisWeek && key.slice(0, 4) === thisWeek.slice(0, 4);
  const start = new Date(`${key}T00:00:00Z`).toLocaleDateString(undefined, {
    timeZone: "UTC", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }),
  });
  return { label, date: `Week of ${start}` };
}

/**
 * Concepts split by the week they were written, newest week first, each
 * labelled against today ("This week", "Last week", "3 weeks ago").
 * Concepts keep their order inside a week.
 */
export function groupByWeek(items, timeZone = WEEK_TIME_ZONE, now = new Date()) {
  const thisWeek = weekStartOf(now, timeZone);
  const weeks = new Map();
  for (const item of items) {
    const key = weekStartOf(item.createdAt, timeZone);
    if (!weeks.has(key)) weeks.set(key, []);
    weeks.get(key).push(item);
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => (a === b ? 0 : !a ? 1 : !b ? -1 : b.localeCompare(a)))
    .map(([key, list]) => ({ key: key || "earlier", items: list, ...weekLabel(key, thisWeek) }));
}
const anchorMoney = (n, currency) => formatMoney(n, currency);

/**
 * The ad an anchored concept builds on, by its real Meta ad name. Opens that
 * ad's full analysis in the Insights drawer; an ad no longer in Insights
 * keeps its saved name and links to Ads Manager instead.
 */
export function AnchorAdRow({ idea, onOpen = null, opening = false, disabled = false, adAccountId = null }) {
  // The account's main metric: ROAS for a ROAS account, else CPA.
  const kpi = useKpi();
  const currency = useCurrency();
  if (!idea.anchorAdId) return null;
  const ad = idea.anchorAd;
  const name = ad?.adName || idea.anchorAdName || "Unnamed ad";
  const label = ANCHOR_LABELS[idea.tier] || "Built on";
  const managerUrl = adsManagerAdUrl(adAccountId, idea.anchorAdId);
  const stats = ad ? [
    Number(ad.spend) > 0 && `${anchorMoney(ad.spend, currency)} spend`,
    kpiPill(kpi, ad, currency),
  ].filter(Boolean) : [];
  const thumb = <AdThumbImg ad={ad} className="cs-weekly-anchor__thumb" fallback={<span className="cs-weekly-anchor__thumb is-empty"><Zap className="h-4 w-4" /></span>} />;
  const text = <span className="min-w-0 flex-1">
    <span className="cs-weekly-anchor__label">{label}</span>
    <span className="cs-weekly-anchor__name" title={name}>{name}</span>
    {ad ? stats.length > 0 && <span className="cs-weekly-anchor__meta">{stats.join(" · ")}</span>
      : <span className="cs-weekly-anchor__meta">No longer in Insights</span>}
  </span>;

  if (ad && onOpen) {
    return <button type="button" className="cs-weekly-anchor is-link" onClick={() => onOpen(idea.anchorAdId, idea.id)} disabled={opening || disabled} title="Open this ad's analysis">
      {thumb}{text}
      {opening ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
    </button>;
  }
  return <div className="cs-weekly-anchor">
    {ad ? thumb : <span className="cs-weekly-anchor__thumb is-empty"><Zap className="h-4 w-4" /></span>}{text}
    {managerUrl && <a href={managerUrl} target="_blank" rel="noopener noreferrer" className="cs-weekly-anchor__external" title="Open in Ads Manager">
      <ExternalLink className="h-4 w-4" />
    </a>}
  </div>;
}

/**
 * The ad an anchored concept builds on, shown large at the top of the card:
 * its creative on the left, then its name and results with the concept's own
 * text (`children`) beside it. The creative opens the ad's full analysis.
 */
export function AnchorAdLead({ idea, onOpen = null, opening = false, disabled = false, adAccountId = null, children = null }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const ad = idea.anchorAd;
  const name = ad?.adName || idea.anchorAdName || "Unnamed ad";
  const label = ANCHOR_LABELS[idea.tier] || "Built on";
  const managerUrl = adsManagerAdUrl(adAccountId, idea.anchorAdId);
  const isVideo = String(ad?.mediaType || "").toLowerCase() === "video";
  const stats = ad ? [
    Number(ad.spend) > 0 && `${anchorMoney(ad.spend, currency)} spend`,
    kpiPill(kpi, ad, currency),
  ].filter(Boolean) : [];
  const empty = <span className="cs-anchor-lead__empty"><Zap className="h-5 w-5" /></span>;
  const picture = <>
    <AdThumbImg ad={ad} fallback={empty} />
    {isVideo && <span className="cs-anchor-lead__play" aria-hidden="true"><Play className="h-4 w-4 fill-white" /></span>}
    <span className="cs-anchor-lead__ref">{opening && <Loader2 className="h-3 w-3 animate-spin" />}Reference ad</span>
  </>;
  const canOpen = Boolean(ad && onOpen);

  return <div className="cs-anchor-lead">
    {canOpen
      ? <button type="button" className="cs-anchor-lead__media is-link" onClick={() => onOpen(idea.anchorAdId, idea.id)} disabled={opening || disabled} title="Open this ad's analysis" aria-label={`Open the analysis of ${name}`}>
        {picture}
      </button>
      : <span className="cs-anchor-lead__media">{ad ? picture : <>{empty}<span className="cs-anchor-lead__ref">Reference ad</span></>}</span>}
    <div className="cs-anchor-lead__text">
      <div className="cs-anchor-lead__ad">
        <span className="cs-anchor-lead__label">{label}</span>
        <span className="cs-anchor-lead__name" title={name}>
          {name}
          {managerUrl && <a href={managerUrl} target="_blank" rel="noopener noreferrer" title="Open in Ads Manager" aria-label="Open in Ads Manager"><ExternalLink className="h-3.5 w-3.5" /></a>}
        </span>
        {ad
          ? stats.length > 0 && <span className="cs-anchor-lead__stats">{stats.map((stat) => <span key={stat}>{stat}</span>)}</span>
          : <span className="cs-anchor-lead__stats"><span>No longer in Insights</span></span>}
      </div>
      {children}
    </div>
  </div>;
}

/** Statics made from this concept (newest first). Each is also in Generate → Statics. */
export function ConceptStatics({ statics, generating }) {
  return (
    <div>
      <div className="cs-weekly-statics">
        {generating && (
          <div className="cs-weekly-static is-pending" role="status">
            <Loader2 className="h-5 w-5 animate-spin" />
            Generating static…
          </div>
        )}
        {statics.map((item) => (
          <a key={item.id} href={item.imageUrl || undefined} target="_blank" rel="noreferrer" className="cs-weekly-static" title="Open full size">
            {item.imageUrl ? <img src={item.imageUrl} alt="Static generated from this concept" loading="lazy" /> : <span className="text-[10.5px] text-[#8a746c]">Image unavailable</span>}
          </a>
        ))}
      </div>
      {statics.length > 0 && <p className="cs-weekly-statics-note">Also saved in Generate → Statics.</p>}
    </div>
  );
}

export function Brief({ brief }) {
  return (
    <div className="cs-weekly-brief-result">
      {brief.hooks?.length > 0 && <BriefSection title="Hooks"><ol className="ml-4 list-decimal">{brief.hooks.map((hook, index) => <li key={index}>{hook}</li>)}</ol></BriefSection>}
      {brief.script && <BriefSection title="Script"><pre className="whitespace-pre-wrap font-sans">{brief.script}</pre></BriefSection>}
      {brief.headlines?.length > 0 && <BriefSection title="Headlines"><ol className="ml-4 list-decimal">{brief.headlines.map((headline, index) => <li key={index}>{headline}</li>)}</ol></BriefSection>}
      {brief.static_brief && <BriefSection title="Static Brief"><pre className="whitespace-pre-wrap font-sans">{brief.static_brief}</pre></BriefSection>}
    </div>
  );
}

function BriefSection({ title, children }) {
  return <div><p className="font-semibold text-[#3b170b]">{title}</p>{children}</div>;
}

// ── What a week's concepts hold: the summary at the top of the board ─────────
const TIER_WORDS = {
  iteration: ["iteration", "iterations"], format_transformation: ["format flip", "format flips"], big_swing: ["big swing", "big swings"],
  inspired: ["inspired", "inspired"], net_new: ["net-new", "net-new"],
};
// The spread worth a glance, most used value first. The last two need the
// tags concepts share with ads, so they are absent on older weeks.
const DIGEST_ROWS = [
  { key: "angle", label: "Angles", field: "suggestedAngle" },
  { key: "persona", label: "Personas", field: "targetPersona" },
  { key: "awareness", label: "Awareness", field: "awarenessStage", readable: true },
  { key: "creativeFormat", label: "Creative formats", field: "conceptClassification", readable: true },
  { key: "hook", label: "Hook styles", field: "hookStyle", readable: true },
];

/**
 * A week's concepts in a few lines: how many of each kind, then how they
 * spread across angles, personas, awareness, creative formats and hook styles.
 * Counted from the concepts themselves, so it always matches the cards below.
 * → { total, lead: [sentence], rows: [{ key, label, values: [{ label, count }] }] }, or null.
 */
export function weekDigest(ideas) {
  const total = ideas?.length || 0;
  if (!total) return null;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const tiersOf = (group) => Object.keys(TIER_WORDS).filter((tier) => tierGroupOf(tier) === group)
    .map((tier) => { const n = ideas.filter((idea) => idea.tier === tier).length; return n ? plural(n, ...TIER_WORDS[tier]) : null; })
    .filter(Boolean).join(", ");
  const part = (n, name, group) => { const tiers = tiersOf(group); return `${n} ${name}${tiers ? ` (${tiers})` : ""}`; };
  const onAds = ideas.filter((idea) => conceptGroupOf(idea) === "ads").length;
  const fresh = total - onAds;
  const video = ideas.filter((idea) => idea.format === "video").length;
  const statics = ideas.filter((idea) => idea.format === "static").length;
  const scaleTests = ideas.filter(isScaleTest).length;

  const lead = [
    `${plural(total, "concept", "concepts")}: ${[onAds > 0 && part(onAds, "built on your ads", "ads"), fresh > 0 && part(fresh, "fresh", "fresh")].filter(Boolean).join(" and ")}.`,
    video + statics > 0 && `${[video > 0 && `${video} video`, statics > 0 && `${statics} static`].filter(Boolean).join(" and ")}.`,
    scaleTests > 0 && `${scaleTests === 1 ? "1 is a scale test" : `${scaleTests} are scale tests`} of under-spent winners.`,
  ].filter(Boolean);

  const rows = DIGEST_ROWS.map((row) => {
    const seen = new Map();
    for (const idea of ideas) {
      const raw = String(idea[row.field] ?? "").trim();
      if (!raw) continue;
      const entry = seen.get(tagKey(raw)) || { label: row.readable ? tagLabel(raw) : raw, count: 0 };
      entry.count += 1;
      seen.set(tagKey(raw), entry);
    }
    return { key: row.key, label: row.label, values: [...seen.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)) };
  }).filter((row) => row.values.length > 0);

  return { total, lead, rows };
}

export function formatTier(value) {
  return TIERS.find((tier) => tier.key === value)?.label || value || "Concept";
}

AnchorAdRow.propTypes = { idea: PropTypes.object.isRequired, onOpen: PropTypes.func, opening: PropTypes.bool, disabled: PropTypes.bool, adAccountId: PropTypes.string };
AnchorAdLead.propTypes = { ...AnchorAdRow.propTypes, children: PropTypes.node };
ConceptStatics.propTypes = { statics: PropTypes.array.isRequired, generating: PropTypes.bool.isRequired };
Brief.propTypes = { brief: PropTypes.object.isRequired };
BriefSection.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node.isRequired };

/**
 * A concept's review buttons, both looks: an outlined star that fills once
 * approved (pressing it again un-approves), a red cross that dismisses, and
 * Reset / Restore for a dismissed or archived concept.
 */
export function ConceptDecision({ idea, updating = null, approve, updateStatus, className = "" }) {
  const approved = idea.status === "approved" || idea.status === "sent_to_inspo";
  const rejected = idea.status === "rejected";
  const archived = idea.status === "archived";
  const busy = Boolean(updating);
  const starBusy = updating === `${idea.id}:approved` || (approved && updating === `${idea.id}:pending`);
  const rejecting = updating === `${idea.id}:rejected`;
  const resetting = !approved && updating === `${idea.id}:pending`;
  return (
    <div className={`cs-decide ${className}`.trim()}>
      <button
        type="button"
        className={`cs-decide__star${approved ? " is-on" : ""}`}
        onClick={() => (approved ? updateStatus(idea.id, "pending") : approve(idea.id))}
        disabled={busy}
        aria-pressed={approved}
        aria-label={approved ? "Starred. Press to take back" : "Star"}
        title={approved ? "Starred. Click to take it back" : "Star: going into production"}
      >
        {starBusy ? <Loader2 className="animate-spin" /> : approved ? <StarSolid /> : <Star />}
      </button>
      {!rejected && (
        <button type="button" className="cs-decide__cross" onClick={() => updateStatus(idea.id, "rejected")} disabled={busy} aria-label="Dismiss" title="Dismiss: don't suggest this direction again">
          {rejecting ? <Loader2 className="animate-spin" /> : <span className="cs-decide__dot" aria-hidden="true"><X /></span>}
        </button>
      )}
      {(rejected || archived) && (
        <button type="button" className="cs-decide__reset" onClick={() => updateStatus(idea.id, "pending")} disabled={busy}>
          {resetting ? <Loader2 className="animate-spin" /> : <RotateCcw />}
          {archived ? "Restore" : "Reset"}
        </button>
      )}
    </div>
  );
}
ConceptDecision.propTypes = {
  idea: PropTypes.object.isRequired,
  updating: PropTypes.string,
  approve: PropTypes.func.isRequired,
  updateStatus: PropTypes.func.isRequired,
  className: PropTypes.string,
};
