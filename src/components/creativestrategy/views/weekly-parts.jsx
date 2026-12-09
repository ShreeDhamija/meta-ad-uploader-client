// Pieces of a weekly concept shared by the classic card (WeeklyView) and the
// paper board (paper/WeeklyBoard): labels, filters, the ad a concept builds on,
// its generated statics and its brief.
import PropTypes from "prop-types";
import { ChevronRight, ExternalLink, Loader2, Zap } from "lucide-react";
import { kpiPill, useKpi } from "../kpi";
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

export const STATUSES = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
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
const anchorMoney = (n) => `$${Math.round(Number(n) || 0).toLocaleString()}`;

/**
 * The ad an anchored concept builds on, by its real Meta ad name. Opens that
 * ad's full analysis in the Insights drawer; an ad no longer in Insights
 * keeps its saved name and links to Ads Manager instead.
 */
export function AnchorAdRow({ idea, onOpen = null, opening = false, disabled = false, adAccountId = null }) {
  // The account's main metric: ROAS for a ROAS account, else CPA.
  const kpi = useKpi();
  if (!idea.anchorAdId) return null;
  const ad = idea.anchorAd;
  const name = ad?.adName || idea.anchorAdName || "Unnamed ad";
  const label = ANCHOR_LABELS[idea.tier] || "Built on";
  const managerUrl = adsManagerAdUrl(adAccountId, idea.anchorAdId);
  const stats = ad ? [
    Number(ad.spend) > 0 && `${anchorMoney(ad.spend)} spend`,
    kpiPill(kpi, ad),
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

export function formatTier(value) {
  return TIERS.find((tier) => tier.key === value)?.label || value || "Concept";
}

AnchorAdRow.propTypes = { idea: PropTypes.object.isRequired, onOpen: PropTypes.func, opening: PropTypes.bool, disabled: PropTypes.bool, adAccountId: PropTypes.string };
ConceptStatics.propTypes = { statics: PropTypes.array.isRequired, generating: PropTypes.bool.isRequired };
Brief.propTypes = { brief: PropTypes.object.isRequired };
BriefSection.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node.isRequired };
