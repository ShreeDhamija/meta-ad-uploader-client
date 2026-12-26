// The brand report: one popup for everything known about a tracked brand. When
// the brand has research, its main takeaways, summary and how your ads can differ open the
// report and the rest of the research (its main takeaways, what its customers
// say, its messaging and creative) closes it. Between them, what it is running: its
// format mix, its 5 strongest ads, its 5 longest-running, its 10 newest, and,
// from the ads that have been analyzed, which hook types, formats, awareness
// stages, emotions and angles it leans on. Everything comes from ads already
// stored (GET /competitors/:linkId/report), so opening it costs nothing.
// Meta publishes no spend for other brands' ads: "top" here is the app's signal
// score (rank by impressions, days running, variants), never results.
import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { BadgeCheck, EyeOff, Play, Trophy, X } from "../icons";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { creativeApi } from "@/lib/creativeApi";
import { humanize } from "../JsonView";
import { MEDIA_LABEL, TIER_LABEL, adHook, isRestricted } from "../competitor-labels";
import { BrandLogo } from "./CompetitorAds";
import { CompetitorCard } from "./ResearchSections";
import { CsScrollArea } from "../ui";
import "../paper/inspiration.css";

const MEDIA_COLOR = { video: "#8b6fd0", image: "#e58442", carousel: "#4a90d6", catalog: "#8d93a0", other: "#c9c2b8" };
const percent = (count, total) => (total ? Math.round((count / total) * 100) : 0);

/** One ad of a report row: its picture, what it opens with and how long it has run. Opens the ad panel. */
function ReportAd({ ad, onOpen }) {
  const tag = "csp-tag";
  return (
    <button type="button" className="cs-rep-ad" onClick={() => onOpen?.(ad.id)} title={onOpen ? "Open this ad" : undefined}>
      <span className="cs-rep-ad__media">
        {ad.thumbnailUrl ? <img src={ad.thumbnailUrl} alt="" loading="lazy" />
          : isRestricted(ad) ? <span className="cs-rep-ad__blank"><EyeOff className="h-4 w-4" />Restricted</span>
            : <span className="cs-rep-ad__blank">No preview</span>}
        {ad.mediaType === "video" && <span className="cs-rep-ad__play"><Play className="h-2.5 w-2.5 fill-current" /></span>}
      </span>
      <span className="cs-rep-ad__tags">
        <span className={tag}>{MEDIA_LABEL[ad.mediaType] || ad.mediaType}</span>
        {ad.winnerTier && ad.winnerTier !== "unranked" && <span className="csp-tag csp-is-tier" data-tier={ad.winnerTier}>{TIER_LABEL[ad.winnerTier] || ad.winnerTier}</span>}
      </span>
      {adHook(ad) && <span className="cs-rep-ad__hook">{adHook(ad)}</span>}
      <span className="cs-rep-ad__meta">
        {ad.daysRunning != null ? `${ad.isActive === false ? "Ran" : "Running"} ${ad.daysRunning}d` : "Start date unknown"}
        {ad.collationCount > 1 && ` · ${ad.collationCount} variants`}
      </span>
    </button>
  );
}
ReportAd.propTypes = { ad: PropTypes.object.isRequired, onOpen: PropTypes.func };

/** A titled row of ads; nothing when the brand has none for it. */
function AdRow({ title, note, ads, onOpen }) {
  if (!ads?.length) return null;
  return (
    <section className="cs-rep-section">
      <header><h3>{title}</h3>{note && <p>{note}</p>}</header>
      <div className="cs-rep-ads">{ads.map((ad) => <ReportAd key={ad.id} ad={ad} onOpen={onOpen} />)}</div>
    </section>
  );
}
AdRow.propTypes = { title: PropTypes.string.isRequired, note: PropTypes.string, ads: PropTypes.array, onOpen: PropTypes.func };

/** Counted values as bars, the most common first. */
function Breakdown({ title, rows, format = humanize }) {
  if (!rows?.length) return null;
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const most = Math.max(...rows.map((row) => row.count));
  return (
    <div className="cs-rep-breakdown">
      <h4>{title}</h4>
      <ul>
        {rows.map((row, index) => (
          <li key={row.value}>
            {/* The list arrives most common first. */}
            {index === 0
              ? <span className="cs-rep-breakdown__label is-top" title={`${format(row.value)} · the most common`}><Trophy className="cs-rep-medal" aria-hidden="true" /><span>{format(row.value)}</span></span>
              : <span className="cs-rep-breakdown__label" title={format(row.value)}>{format(row.value)}</span>}
            <span className="cs-rep-breakdown__bar"><i style={{ width: `${Math.max(6, (row.count / most) * 100)}%` }} /></span>
            <span className="cs-rep-breakdown__count">{row.count}<small>{percent(row.count, total)}%</small></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
Breakdown.propTypes = { title: PropTypes.string.isRequired, rows: PropTypes.array, format: PropTypes.func };

function ReportSkeleton() {
  const skel = "csp-skel";
  return (
    <div className="cs-rep" aria-hidden="true">
      <div className={`${skel} cs-rep-skel is-bar`} />
      {[0, 1].map((row) => (
        <div key={row} className="cs-rep-section">
          <div className={`${skel} cs-rep-skel is-title`} />
          <div className="cs-rep-ads">{[0, 1, 2, 3, 4].map((i) => <div key={i} className={`${skel} cs-rep-skel is-tile`} />)}</div>
        </div>
      ))}
    </div>
  );
}

/** `research`: { source, summary, differ, competitor, note } when the brand has research, else null. */
export default function CompetitorBrandReport({ brand, open, onOpenChange, onOpenAd = null, research = null }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    setReport(null); setError(null);
    creativeApi.getCompetitorReport(brand.linkId)
      .then((r) => { if (current) setReport(r); })
      .catch((e) => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [open, brand.linkId]);

  const takeaways = typeof research?.competitor?.patterns_and_takeaways === "string" ? research.competitor.patterns_and_takeaways.trim() : "";
  const media = report?.media || [];
  const mediaTotal = media.reduce((sum, row) => sum + row.count, 0);
  const insights = report?.insights || {};
  const analyzed = report?.counts?.analyzed || 0;
  const hasInsights = analyzed > 0 && ["hooks", "formats", "awareness", "emotions", "angles"].some((key) => insights[key]?.length > 0);
  const facts = report ? [
    brand.activeAdCount != null && `${brand.activeAdCount.toLocaleString()} ads running`,
    `${report.counts.stored} stored`,
    `${analyzed} analyzed`,
    `${report.counts.launched30d} launched in the last 30 days`,
  ].filter(Boolean).join(" · ") : "";

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal container={typeof document !== "undefined" ? document.querySelector(".creative-strategy") : undefined}>
        <DialogPrimitive.Overlay className="csp-adp-overlay" />
        <DialogPrimitive.Content className="csp-dialog csp-is-research-dialog cs-rep-dialog" aria-describedby={undefined}>
          <header className="csp-is-dialog-head">
            <div className="cs-rep-head">
              <BrandLogo url={brand.logoUrl} name={brand.name} size={44} />
              <div className="min-w-0">
                <p className="csp-eyebrow">Full brand insights</p>
                <DialogPrimitive.Title className={undefined}>
                  <span className="cs-rep-head__name">{brand.name}{brand.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-sky-500" />}</span>
                </DialogPrimitive.Title>
                {facts && <p className="cs-rep-head__facts">{facts}</p>}
              </div>
            </div>
            <DialogPrimitive.Close className="csp-icon-btn" aria-label="Close"><X className="h-4 w-4" /></DialogPrimitive.Close>
          </header>
          <CsScrollArea className="cs-rep-scroll" viewportClassName="max-h-[calc(100dvh-176px)]">
            <div className="csp-is-research-dialog__body">
              {error && <p className="csp-is-adp-error" role="alert">{error}</p>}
              {/* The one thing to take from the research, before anything else. */}
              {takeaways && (
                <div className="csp-rs-prose">
                  <div className="cs-research-callout cs-cc__takeaways">
                    <span><Trophy aria-hidden="true" />Main takeaways</span>
                    <div>{takeaways}</div>
                  </div>
                </div>
              )}
              {research && (research.summary || research.differ.length > 0) && (
                <section className="cs-rep-section">
                  <header><h3>Research summary</h3><p>{research.source}</p></header>
                  {research.summary && <p className="csp-adp__prose">{research.summary}</p>}
                  {research.differ.length > 0 && (
                    <div className="csp-is-differ">
                      <strong>How your ads can differ</strong>
                      <ul className={undefined}>{research.differ.map((item) => <li key={item}>{item}</li>)}</ul>
                    </div>
                  )}
                </section>
              )}
              {!report && !error && <ReportSkeleton />}
              {report && report.counts.stored === 0 && (
                <p className="csp-muted">No ads are stored for {brand.name} yet. The report fills in once its ads have been fetched.</p>
              )}
              {report && report.counts.stored > 0 && (
                <div className="cs-rep">
                  {mediaTotal > 0 && (
                    <section className="cs-rep-section">
                      <header><h3>Format breakdown</h3><p>Of the {mediaTotal.toLocaleString()} running ads we have stored.</p></header>
                      <div className="cs-rep-mix" role="img" aria-label={media.map((row) => `${MEDIA_LABEL[row.value] || row.value} ${percent(row.count, mediaTotal)}%`).join(", ")}>
                        {media.map((row) => <i key={row.value} style={{ flexGrow: row.count, background: MEDIA_COLOR[row.value] || MEDIA_COLOR.other }} />)}
                      </div>
                      <ul className="cs-rep-legend">
                        {media.map((row) => (
                          <li key={row.value}>
                            <i style={{ background: MEDIA_COLOR[row.value] || MEDIA_COLOR.other }} />
                            <span>{MEDIA_LABEL[row.value] || humanize(row.value)}</span>
                            <b>{percent(row.count, mediaTotal)}%</b>
                            <small>{row.count}</small>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <section className="cs-rep-section">
                    <header>
                      <h3>What the analyzed ads show</h3>
                      <p>{hasInsights ? `From analyzing the brand's top ${analyzed === 1 ? "performing ad" : `${analyzed} performing ads`}.` : "None of this brand's ads have been analyzed yet. Its top ads are analyzed automatically after each refresh; open any ad to analyze it yourself."}</p>
                    </header>
                    {hasInsights && (
                      <>
                        <div className="cs-rep-breakdowns">
                          <Breakdown title="Hook types" rows={insights.hooks} />
                          <Breakdown title="Formats" rows={insights.formats} format={(value) => value} />
                          <Breakdown title="Awareness stages" rows={insights.awareness} />
                          <Breakdown title="Emotions" rows={insights.emotions} format={(value) => value} />
                        </div>
                        {insights.angles?.length > 0 && (
                          <div className="cs-rep-breakdown">
                            <h4>Angles in its strongest ads</h4>
                            <ul className="cs-rep-angles">{insights.angles.map((angle, index) => <li key={angle} className={index === 0 ? "is-top" : undefined}>{index === 0 && <Trophy className="cs-rep-medal" aria-hidden="true" />}{angle}</li>)}</ul>
                          </div>
                        )}
                        {report.counts.withOffer > 0 && <p className="csp-muted">{report.counts.withOffer} of {analyzed} analyzed ads lead with an offer.</p>}
                      </>
                    )}
                  </section>

                  <AdRow title="Top 5 running ads" note="The strongest of the ads running now, not of all time: rank by impressions, days running and variants." ads={report.topAds} onOpen={onOpenAd} />
                  <AdRow title="5 longest-running ads" note="Still live. Brands rarely keep paying for ads that do not work." ads={report.longestRunning} onOpen={onOpenAd} />
                  <AdRow title="10 newest ads" note="What the brand is testing now." ads={report.newest} onOpen={onOpenAd} />

                  <p className="csp-muted">Ad Library data has no spend or results, so &ldquo;top&rdquo; means long-running, high-ranked or much-duplicated.</p>
                </div>
              )}
              {/* The research in full, laid out as the Research page lays out a competitor (csp-rs-prose carries its paper styles). */}
              {research && (
                <section className="cs-rep-section">
                  <header><h3>Research in detail</h3><p>{research.note}</p></header>
                  <div className="csp-rs-prose">
                    <CompetitorCard competitor={{ ...research.competitor, patterns_and_takeaways: undefined }} index={0} bare showTopAds={false} />
                  </div>
                </section>
              )}
            </div>
          </CsScrollArea>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
CompetitorBrandReport.propTypes = {
  brand: PropTypes.object.isRequired, open: PropTypes.bool.isRequired, onOpenChange: PropTypes.func.isRequired, onOpenAd: PropTypes.func,
  research: PropTypes.object,
};
