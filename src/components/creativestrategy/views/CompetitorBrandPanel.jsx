// The brand view on the Inspiration page: shown when the grid is filtered to
// one tracked brand. A research summary of the brand (expandable), a button to
// research it for this account, and what its stored ads look like at a glance.
// The summary comes from this account's own research on the brand when that
// exists, otherwise from the brand's entry in the product's research scan.
// Data: GET /competitors/:linkId/overview. Styles: the "Inspiration" block.
import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { BadgeCheck, ChevronDown, ExternalLink, Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { creativeApi } from "@/lib/creativeApi";
import { useJobs } from "../JobsContext";
import { humanize } from "../JsonView";
import { TIER_LABEL, adLibraryPageUrl } from "../competitor-labels";
import { BrandLogo } from "./CompetitorAds";

const list = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === "string" && v.trim()) : []);
const text = (value) => (typeof value === "string" ? value.trim() : "");
const when = (value) => (value ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");

function Bullets({ label, items }) {
  if (!items.length) return null;
  return (
    <div className="cs-comp-field">
      <dt>{label}</dt>
      <dd><ul className="cs-comp-bullets">{items.map((item) => <li key={item}>{item}</li>)}</ul></dd>
    </div>
  );
}
Bullets.propTypes = { label: PropTypes.string.isRequired, items: PropTypes.array.isRequired };

function Line({ label, children }) {
  if (!children) return null;
  return <div className="cs-comp-field"><dt>{label}</dt><dd>{children}</dd></div>;
}
Line.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node };

export default function CompetitorBrandPanel({ brand, clientId, productId = null, onClose }) {
  const { track } = useJobs();
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(false);
  const [waitingSince, setWaitingSince] = useState(null);
  const current = useRef(brand.linkId);
  current.current = brand.linkId;

  const load = useCallback(async () => {
    const linkId = brand.linkId;
    try {
      const r = await creativeApi.getCompetitorOverview(linkId, productId);
      if (current.current === linkId) setOverview(r);
      return r;
    } catch (e) { if (current.current === linkId) setError(e.message); return null; }
  }, [brand.linkId, productId]);

  useEffect(() => { setOverview(null); setError(null); setOpen(false); setWaitingSince(null); load(); }, [load]);

  // Research is a background job: look again until a newer summary lands (give up after 5 minutes).
  useEffect(() => {
    if (!waitingSince) return undefined;
    const timer = setInterval(async () => {
      const r = await load();
      const at = r?.research?.source === "brand_research" && r.research.at ? new Date(r.research.at).getTime() : 0;
      if (at >= waitingSince) { setWaitingSince(null); setOpen(true); toast.success(`Research on ${brand.name} is ready`); }
      else if (Date.now() - waitingSince > 5 * 60_000) setWaitingSince(null);
    }, 8000);
    return () => clearInterval(timer);
  }, [waitingSince, load, brand.name]);

  const research = async () => {
    try {
      const { jobId } = await creativeApi.researchCompetitor(brand.linkId, productId || undefined);
      track(jobId, { kind: "competitor_research", brandId: clientId, productId, label: `Research on ${brand.name}` });
      setWaitingSince(Date.now() - 1000);
      toast.success(`Researching ${brand.name}. This takes about a minute.`);
    } catch (e) { toast.error(e.message); }
  };

  const blurb = overview?.research || null;
  const data = blurb?.data || {};
  const own = blurb?.source === "brand_research";
  const tiers = (overview?.mix?.tiers || []).filter((t) => t.value && t.value !== "unranked");
  const formats = (overview?.mix?.formats || []).slice(0, 3);
  const landings = (overview?.mix?.landings || []).slice(0, 2);
  const topAds = Array.isArray(data.top_ads) ? data.top_ads.slice(0, 5) : [];
  const copy = data.copy_patterns && typeof data.copy_patterns === "object" ? data.copy_patterns : {};

  return (
    <section className="cs-intel-panel">
      <header className="cs-intel-panel__header">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo url={brand.logoUrl} name={brand.name} size={40} />
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5">{brand.name}{brand.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-sky-500" />}</h2>
            <p className="cs-intel-panel__subheader">
              {[brand.domain, brand.activeAdCount != null && `${brand.activeAdCount.toLocaleString()} ads running`,
                overview?.counts && `${overview.counts.stored} stored, ${overview.counts.analyzed} analyzed`].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={adLibraryPageUrl(brand.pageId)} target="_blank" rel="noopener noreferrer" className="cs-ad-drawer__manager-link">Ad Library <ExternalLink className="h-3 w-3" /></a>
          <button type="button" className="cs-weekly-static-button" onClick={research} disabled={Boolean(waitingSince)}>
            {waitingSince ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {waitingSince ? "Researching…" : own ? "Refresh research" : "Research this brand"}
          </button>
          <button type="button" className="cs-ad-drawer__close" onClick={onClose} aria-label={`Show every brand, not just ${brand.name}`}><X className="h-4 w-4" /></button>
        </div>
      </header>
      <div className="cs-intel-panel__body cs-comp">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {!overview && !error && <p className="flex items-center gap-2 text-sm text-neutral-500"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>}

        {overview && (blurb ? (
          <div className="cs-comp-research">
            <button type="button" className="cs-comp-research__toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
              <span className="min-w-0">
                <span className="cs-comp-research__eyebrow">
                  {own ? `Your research on this brand · ${when(blurb.at)}` : `From your product research · ${when(blurb.at)}`}
                </span>
                <span className={`cs-comp-research__summary ${open ? "" : "is-clamped"}`}>{text(data.summary) || text(data.patterns_and_takeaways) || "Research summary"}</span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
            {open && (
              <dl className="cs-comp-research__body">
                <Bullets label="How to differ from them" items={list(data.how_to_differentiate)} />
                <Line label="What they do well, and their gaps">{text(data.patterns_and_takeaways)}</Line>
                <Bullets label="Angles they use" items={list(data.angles)} />
                <Bullets label="Hooks on screen" items={list(data.text_hooks)} />
                <Bullets label="How their ads open" items={list(data.visual_hooks)} />
                <Bullets label="Offers" items={list(data.offers)} />
                <div className="cs-comp-fields">
                  <Line label="Creative types">{list(data.creative_types).map(humanize).join(", ")}</Line>
                  <Line label="Awareness stages">{list(data.awareness_stages_targeted).map(humanize).join(", ")}</Line>
                  <Line label="Who appears">{text(data.creators)}</Line>
                  <Line label="Editing">{text(data.editing_style)}</Line>
                  <Line label="How often they launch">{text(data.creative_velocity) && humanize(text(data.creative_velocity))}</Line>
                  <Line label="Emotions">{list(data.emotions).join(", ")}</Line>
                </div>
                <Line label="Primary text pattern">{text(copy.primary_text)}</Line>
                <Line label="Headline pattern">{text(copy.headlines)}</Line>
                {topAds.length > 0 && (
                  <div className="cs-comp-field">
                    <dt>Ads the research singled out</dt>
                    <dd className="grid gap-2">
                      {topAds.map((ad, index) => (
                        <div key={index} className="cs-comp-research__ad">
                          <strong>{[text(ad.format) && humanize(text(ad.format)), ad.running_days != null && `${ad.running_days}d`, text(ad.angle)].filter(Boolean).join(" · ")}</strong>
                          {text(ad.text_hook) && <span>{text(ad.text_hook)}</span>}
                          {text(ad.why_it_works) && <span className="cs-comp-note">{text(ad.why_it_works)}</span>}
                        </div>
                      ))}
                    </dd>
                  </div>
                )}
                <p className="cs-comp-note">
                  {own
                    ? `Written from ${data.ads_used || 0} of this brand's analyzed ads${data.homepage_read ? " and its website" : ""}. Ad Library data has no spend or results, so "works" here means long-running, high-ranked or much-duplicated.`
                    : "This is the brand's entry in your product research. Research it here for a read based on its tracked ads."}
                </p>
              </dl>
            )}
          </div>
        ) : (
          <p className="cs-comp-note">
            No research on {brand.name} yet. {overview.counts?.analyzed > 0
              ? "Research it to get a summary of how it advertises and how your ads can differ."
              : "Its ads are still being fetched and analyzed; research works best once that finishes."}
          </p>
        ))}

        {overview && (tiers.length > 0 || formats.length > 0 || landings.length > 0) && (
          <div className="cs-comp-card__tags">
            {tiers.map((t) => <span key={t.value} className="cs-comp-tag" data-tier={t.value}>{t.count} {TIER_LABEL[t.value] || t.value}</span>)}
            {formats.map((f) => <span key={f.value} className="cs-comp-tag">{f.count} {f.value}</span>)}
            {landings.map((l) => <span key={l.value} className="cs-comp-tag">→ {l.value}</span>)}
          </div>
        )}
      </div>
    </section>
  );
}
CompetitorBrandPanel.propTypes = { brand: PropTypes.object.isRequired, clientId: PropTypes.string.isRequired, productId: PropTypes.string, onClose: PropTypes.func.isRequired };
