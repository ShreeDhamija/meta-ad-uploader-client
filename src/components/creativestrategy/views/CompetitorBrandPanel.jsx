// The brand view on the Inspiration page: shown when one tracked brand is
// selected. A two-line research summary that opens the full research in a
// popup (the same card the Research page uses for a competitor), a button to
// research the brand for this account (until it has been), a brand report
// (CompetitorBrandReport: format mix, top, longest-running and newest ads, and
// what its analyzed ads lean on), and its stored ads at a glance.
// The summary comes from this account's own research on the brand when that
// exists, otherwise from the brand's entry in the product's research scan.
// Data: GET /competitors/:linkId/overview. Styles: the "Inspiration" block.
import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { BadgeCheck, ExternalLink, FileText, Loader2, Maximize2, Sparkles, X } from "../icons";
import { Facebook, Instagram } from "@mynaui/icons-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { toast } from "@/components/ui/toast";
import { creativeApi } from "@/lib/creativeApi";
import { useJobs } from "../JobsContext";
import { TIER_LABEL, adLibraryPageUrl } from "../competitor-labels";
import { BrandLogo } from "./CompetitorAds";
import { CompetitorCard } from "./ResearchSections";
import CompetitorBrandReport from "./CompetitorBrandReport";
import { usePaperLook } from "../theme";
import "../paper/inspiration.css";

const list = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === "string" && v.trim()) : []);
const text = (value) => (typeof value === "string" ? value.trim() : "");
const when = (value) => (value ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");
// Fields the popup shows itself, or that are bookkeeping, so the research card does not repeat them.
const OWN_FIELDS = new Set(["summary", "how_to_differentiate", "generated_at", "product_id", "ads_used", "homepage_read", "complaints"]);

export default function CompetitorBrandPanel({ brand, clientId, productId = null, onClose, onFindAnother = null, onOpenAd = null }) {
  const { track } = useJobs();
  const paper = usePaperLook();
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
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

  useEffect(() => { setOverview(null); setError(null); setOpen(false); setReportOpen(false); setWaitingSince(null); load(); }, [load]);

  // Research is a background job: look again until a newer summary lands (give up after 5 minutes).
  useEffect(() => {
    if (!waitingSince) return undefined;
    const timer = setInterval(async () => {
      const r = await load();
      const at = r?.research?.source === "brand_research" && r.research.at ? new Date(r.research.at).getTime() : 0;
      if (at >= waitingSince) { setWaitingSince(null); toast.success(`Research on ${brand.name} is ready`); }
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
  // The brand's website: its own domain, else where most of its ads send people.
  const site = brand.domain || overview?.mix?.landings?.[0]?.value || null;
  // Synced fine, nothing live: the brand advertises from another page.
  const noAds = brand.syncState === "ok" && brand.storedAds === 0;
  const fetching = brand.syncState === "pending";
  const differ = list(data.how_to_differentiate);
  const card = Object.fromEntries(Object.entries(data).filter(([key]) => !OWN_FIELDS.has(key)));
  const source = own ? `Your research on this brand · ${when(blurb?.at)}` : `From your product research · ${when(blurb?.at)}`;

  // How much the brand runs and how much of it we have read: beside the name in
  // the paper look, in the line under it in the classic one.
  const counts = [
    brand.activeAdCount != null && `${brand.activeAdCount.toLocaleString()} ads running`,
    overview?.counts && `${overview.counts.analyzed} analyzed`,
  ].filter(Boolean).join(" · ");
  const siteLink = site && (
    <a key="site" href={`https://${site.replace(/^https?:\/\//, "")}`} target="_blank" rel="noopener noreferrer" title={`Open ${site}`}>
      {site.replace(/^https?:\/\//, "").replace(/^www\./, "")}<ExternalLink className="h-3 w-3" />
    </a>
  );
  const igLink = brand.igUsername && (
    <a key="ig" href={`https://www.instagram.com/${encodeURIComponent(brand.igUsername)}/`} target="_blank" rel="noopener noreferrer" title="Open on Instagram">
      {paper && <Instagram aria-hidden="true" />}@{brand.igUsername}
    </a>
  );
  // The line under the brand's name. Paper: Instagram, Ad Library, then the website.
  const sublineParts = (paper
    ? [igLink, <a key="library" href={adLibraryPageUrl(brand.pageId)} target="_blank" rel="noopener noreferrer" title="Open in Meta's Ad Library"><Facebook aria-hidden="true" />Ad Library</a>, siteLink]
    : [igLink, counts && <span key="counts">{counts}</span>, siteLink]
  ).filter(Boolean);
  const subline = (
    <>
      {sublineParts.map((part, index) => <span key={part.key}>{index > 0 && " · "}{part}</span>)}
    </>
  );
  const summary = text(data.summary) || text(data.patterns_and_takeaways) || "Research summary";
  const noAdsNote = (
    <>
      We checked Meta&apos;s Ad Library for this page and it has no active ads. Big brands often advertise from a country or product page
      instead of their main one. Remove this one and track the page that runs the ads.
    </>
  );
  const noResearchNote = fetching
    ? `Fetching ${brand.name}'s ads from the Ad Library. This takes a minute or two; research works best once it finishes.`
    : `No research on ${brand.name} yet. Research it for a summary of how it advertises and how your ads can differ.`;
  const gatedNote = overview && overview.gatedAds > 0 ? (
    <>
      {overview.gatedAds} of {overview.counts?.stored ?? overview.gatedAds} stored ads are restricted by Meta: it shows their creative only to logged-in adults (common for health, contraception, alcohol and similar categories).
      {" "}For those we have the primary text but no image, video, headline or landing page, so they cannot be analyzed or used to generate from. Open them in the Ad Library while signed in to Facebook to see them.
    </>
  ) : null;
  const basisNote = own
    ? `Written from ${data.ads_used || 0} of this brand's analyzed ads${data.homepage_read ? " and its website" : ""}. Ad Library data has no spend or results, so a "top" ad here means long-running, high-ranked or much-duplicated.`
    : "This is the brand's entry in your product research. Use Research this brand for a read based on its tracked ads.";

  /* The full research, laid out as the Research page lays out a competitor. Rendered inside the
     page root so the Research styles apply. */
  const researchDialog = (
    <DialogPrimitive.Root open={open && Boolean(blurb)} onOpenChange={setOpen}>
      <DialogPrimitive.Portal container={typeof document !== "undefined" ? document.querySelector(".creative-strategy") : undefined}>
        <DialogPrimitive.Overlay className={paper ? "csp-adp-overlay" : "cs-ad-drawer-overlay"} />
        <DialogPrimitive.Content className={paper ? "csp-dialog csp-is-research-dialog" : "cs-comp-modal"} aria-describedby={undefined}>
          <header className={paper ? "csp-is-dialog-head" : "cs-ad-drawer__header"}>
            <div className="min-w-0">
              <p className={paper ? "csp-eyebrow" : "cs-sm-detail__eyebrow"}>{source}</p>
              <DialogPrimitive.Title className={paper ? undefined : "cs-ad-drawer__title"}>{brand.name}</DialogPrimitive.Title>
            </div>
            <DialogPrimitive.Close className={paper ? "csp-icon-btn" : "cs-ad-drawer__close"} aria-label="Close"><X className="h-4 w-4" /></DialogPrimitive.Close>
          </header>
          <div className={paper ? "csp-is-research-dialog__scroll" : "cs-comp-modal__scroll"}>
            <div className={paper ? "csp-is-research-dialog__body" : "cs-comp-modal__body"}>
              {text(data.summary) && <p className={paper ? "csp-adp__prose" : "cs-comp-modal__summary"}>{text(data.summary)}</p>}
              {differ.length > 0 && (
                <div className={paper ? "csp-is-differ" : "cs-comp-research cs-comp-modal__differ"}>
                  <strong>How your ads can differ</strong>
                  <ul className={paper ? undefined : "cs-comp-bullets"}>{differ.map((item) => <li key={item}>{item}</li>)}</ul>
                </div>
              )}
              <CompetitorCard competitor={{ ...card, name: card.name || brand.name, customer_reviews: own ? data.complaints : undefined }} index={0} full />
              <p className={paper ? "csp-muted" : "cs-comp-note"}>{basisNote}</p>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );

  const reportDialog = onOpenAd && <CompetitorBrandReport brand={brand} open={reportOpen} onOpenChange={setReportOpen} onOpenAd={onOpenAd} />;
  const reportTitle = "Format mix, top, longest-running and newest ads, and what its analyzed ads lean on";

  if (paper) {
    return (
      <section className="csp-card csp-is-panel">
        <header className="csp-is-panel__head">
          <div className="csp-is-panel__id">
            <BrandLogo url={brand.logoUrl} name={brand.name} size={56} />
            <div className="min-w-0">
              <h2>{brand.name}{brand.verified && <BadgeCheck className="h-5 w-5 shrink-0 text-sky-500" />}{counts && <span className="csp-is-panel__counts">({counts})</span>}</h2>
              <p className="csp-is-panel__sub">{subline}</p>
            </div>
          </div>
          <div className="csp-is-panel__actions">
            {onOpenAd && !noAds && (
              <button type="button" className="csp-btn csp-band-orange csp-is-insights" onClick={() => setReportOpen(true)} disabled={fetching} title={reportTitle} aria-haspopup="dialog">
                <FileText />Brand insights
              </button>
            )}
            {!noAds && !own && (
              <button type="button" className="csp-btn is-outline" onClick={research} disabled={Boolean(waitingSince) || fetching}>
                {waitingSince ? <Loader2 className="animate-spin" /> : <Sparkles />}
                {waitingSince ? "Researching…" : "Research this brand"}
              </button>
            )}
          </div>
          {/* Pinned to the panel's corner, so it never moves when the buttons do. */}
          <button type="button" className="csp-is-panel__close" onClick={onClose} aria-label={`Close ${brand.name} and show every brand`}><X /></button>
        </header>

        {error && <p className="csp-is-adp-error" role="alert">{error}</p>}
        {!overview && !error && <div className="csp-skel" style={{ height: 84, borderRadius: 18 }} aria-hidden="true" />}

        {overview && noAds && (
          <div className="csp-is-research">
            <span className="min-w-0">
              <span className="csp-is-research__label">This page is not running any ads</span>
              <span className="csp-is-research__text">{noAdsNote}</span>
            </span>
            {onFindAnother && <button type="button" className="csp-btn is-outline" onClick={onFindAnother}>Find another page</button>}
          </div>
        )}

        {overview && !noAds && (blurb ? (
          <button type="button" className="csp-is-research" onClick={() => setOpen(true)} title="Open the full research" aria-haspopup="dialog">
            <span className="min-w-0">
              <span className="csp-is-research__label">{source}</span>
              <span className="csp-is-research__text is-clamped">{summary}</span>
            </span>
            <Maximize2 />
          </button>
        ) : (
          <p className="csp-muted">{noResearchNote}</p>
        ))}

        {gatedNote && <p className="csp-muted">{gatedNote}</p>}

        {overview && !noAds && (tiers.length > 0 || formats.length > 0) && (
          <div className="csp-tagrow">
            {tiers.map((t) => <span key={t.value} className="csp-tag csp-is-tier" data-tier={t.value}>{t.count} {TIER_LABEL[t.value] || t.value}</span>)}
            {formats.map((f) => <span key={f.value} className="csp-tag">{f.count} {f.value}</span>)}
          </div>
        )}

        {researchDialog}
        {reportDialog}
      </section>
    );
  }

  return (
    <section className="cs-intel-panel cs-comp-brandpanel">
      <header className="cs-comp-brandpanel__head">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo url={brand.logoUrl} name={brand.name} size={40} />
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5">{brand.name}{brand.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-sky-500" />}</h2>
            <p className="cs-intel-panel__subheader cs-comp-brandpanel__sub">
              {subline}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={adLibraryPageUrl(brand.pageId)} target="_blank" rel="noopener noreferrer" className="cs-weekly-static-button">Ad Library <ExternalLink className="h-4 w-4" /></a>
          {onOpenAd && !noAds && (
            <button type="button" className="cs-weekly-static-button" onClick={() => setReportOpen(true)} disabled={fetching} title={reportTitle} aria-haspopup="dialog">
              <FileText className="h-4 w-4" />Brand insights
            </button>
          )}
          {!noAds && !own && (
            <button type="button" className="cs-weekly-static-button" onClick={research} disabled={Boolean(waitingSince) || fetching}>
              {waitingSince ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {waitingSince ? "Researching…" : "Research this brand"}
            </button>
          )}
          <button type="button" className="cs-ad-drawer__close" onClick={onClose} aria-label={`Close ${brand.name} and show every brand`}><X className="h-4 w-4" /></button>
        </div>
      </header>

      <div className="cs-comp">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {!overview && !error && <div className="cs-comp-skel" style={{ height: 62 }} aria-hidden="true" />}

        {overview && noAds && (
          <div className="cs-comp-research">
            <div className="cs-comp-research__toggle" style={{ cursor: "default" }}>
              <span className="min-w-0">
                <span className="cs-comp-research__eyebrow">This page is not running any ads</span>
                <span className="cs-comp-research__summary">{noAdsNote}</span>
              </span>
              {onFindAnother && <button type="button" className="cs-weekly-static-button shrink-0" onClick={onFindAnother}>Find another page</button>}
            </div>
          </div>
        )}

        {overview && !noAds && (blurb ? (
          <div className="cs-comp-research">
            <button type="button" className="cs-comp-research__toggle" onClick={() => setOpen(true)} title="Open the full research">
              <span className="min-w-0">
                <span className="cs-comp-research__eyebrow">{source}</span>
                <span className="cs-comp-research__summary is-clamped">{summary}</span>
              </span>
              <Maximize2 className="h-4 w-4 shrink-0" />
            </button>
          </div>
        ) : (
          <p className="cs-comp-note">{noResearchNote}</p>
        ))}

        {gatedNote && <p className="cs-comp-note">{gatedNote}</p>}

        {overview && !noAds && (tiers.length > 0 || formats.length > 0) && (
          <div className="cs-comp-card__tags">
            {tiers.map((t) => <span key={t.value} className="cs-comp-tag" data-tier={t.value}>{t.count} {TIER_LABEL[t.value] || t.value}</span>)}
            {formats.map((f) => <span key={f.value} className="cs-comp-tag">{f.count} {f.value}</span>)}
          </div>
        )}
      </div>

      {researchDialog}
      {reportDialog}
    </section>
  );
}
CompetitorBrandPanel.propTypes = {
  brand: PropTypes.object.isRequired, clientId: PropTypes.string.isRequired, productId: PropTypes.string,
  onClose: PropTypes.func.isRequired, onFindAnother: PropTypes.func, onOpenAd: PropTypes.func,
};
