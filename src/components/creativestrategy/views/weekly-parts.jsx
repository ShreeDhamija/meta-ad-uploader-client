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
];

export const ANCHOR_LABELS = { iteration: "Iterates on", format_transformation: "Format flip of", big_swing: "Big swing on" };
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
