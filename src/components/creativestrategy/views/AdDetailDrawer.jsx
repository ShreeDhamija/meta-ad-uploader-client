// One ad's full analysis in a right-hand drawer: used by Insights (Top hooks,
// Top performers) and Weekly Strategy ("Built on" ads). Everything it shows
// comes from the ad_creative_insights row; the media player and thumbnails
// need an <AdMediaProvider> above it for the product.
import TimedTranscript, { timedLines } from "./TimedTranscript";
import { useState } from "react";
import PromoPill from "../PromoPill";
import PropTypes from "prop-types";
import { ExternalLink, Loader2, Sparkles, X, Zap } from "../icons";
import { toast } from "@/components/ui/toast";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import GenerateInputsDialog from "../GenerateInputsDialog";
import { creativeApi } from "@/lib/creativeApi";
import { humanize } from "../JsonView";
import { CsScrollArea } from "../ui";
import { useJobs } from "../JobsContext";
import { useKpi } from "../kpi";
import { formatMoney, useCurrency } from "../currency";
import { AdMediaPlayer, AdThumbImg } from "../meta-media";
import { usePaperTheme } from "../theme";
import { PaperMediaTag } from "../paper/parts";
import "../paper/insights.css";

const money = (n, currency) => formatMoney(n, currency);

/** The ad in Meta Ads Manager (same link shape as the job queue's "View in Ads Manager"). */
export function adsManagerAdUrl(adAccountId, adId) {
  if (!adAccountId || !adId) return null;
  const account = String(adAccountId).startsWith("act_") ? String(adAccountId) : `act_${adAccountId}`;
  return `https://adsmanager.facebook.com/adsmanager/manage/ads/edit/standalone?${account.replace("_", "=")}&selected_ad_ids=${adId}`;
}


/** True once an ad has the full creative read (angle + description). */
const isAnalyzedAd = (ad) => Boolean(ad?.primaryAngle && ad?.mediaDescription);

/**
 * Everything the analysis knows about one ad: overview, hook formula, why it
 * works, building blocks, copy and transcript. `variant="drawer"` leads with a
 * large preview and a stat grid; "inline" is the original Top hooks layout.
 */
export function HookDetails({ hook, variant = "inline", averages = null }) {
  // The account's main metric: a ROAS account gets a ROAS scorecard in place of CPA.
  const kpi = useKpi();
  const currency = useCurrency();
  const formula = hook.hookFormula || {};
  const primaryCopy = hook.adsManagerCopy || {};
  const transcript = parseTranscript(hook.transcript, hook.firstSpokenSentence);
  const drawer = variant === "drawer";
  // Opened from Top hooks: the copy and why the hook works lead; ad-level data follows.
  const copyFirst = drawer && hook.openedFrom === "hook";
  const tags = [
    hook.primaryAngle && `Angle: ${hook.primaryAngle}`, hook.hookStyle && `Style: ${hook.hookStyle}`,
    hook.emotionalTrigger && `Emotion: ${hook.emotionalTrigger}`, hook.awarenessStage && `Awareness: ${plainLabel(hook.awarenessStage)}`,
    hook.benefitType && `Benefit: ${plainLabel(hook.benefitType)}`, hook.conceptClassification && `Bucket: ${plainLabel(hook.conceptClassification)}`,
  ].filter(Boolean);
  const stats = [
    hook.purchases > 0 && `${hook.purchases} conversions`,
    hook.ctr != null && `${Number(hook.ctr).toFixed(2)}% CTR`,
    hook.cpm != null && `${money(hook.cpm, currency)} CPM`,
    hook.hookRate > 0 && `${(hook.hookRate * 100).toFixed(1)}% hook rate`,
    hook.avgWatchTime > 0 && `${Number(hook.avgWatchTime).toFixed(1)}s avg watch`,
    hook.frequency > 0 && `${Number(hook.frequency).toFixed(1)}x frequency`,
    hook.funnelPosition && humanize(hook.funnelPosition),
  ].filter(Boolean);
  const drawerStats = buildScorecards(hook, kpi, averages, currency);
  const tagRow = (tags.length > 0 || hook.isPromo) && <div className="cs-intel-tag-row">{hook.isPromo && <PromoPill offer={hook.offer} />}{tags.map((tag, tagIndex) => <span key={tag} className={`cs-intel-attribute-pill is-tone-${tagIndex % 4}`}>{tag}</span>)}</div>;
  const scorecards = <dl className="cs-ad-drawer__stats">{drawerStats.map(([label, value, comparison]) => <div key={label}>
    <dt>{label}</dt>
    <dd>{value}{comparison && <small className={comparison.tone}>{comparison.label}</small>}</dd>
  </div>)}</dl>;
  const hookQuote = hook.hookText && <div><p className="cs-intel-field-label">Hook</p><p className="cs-ad-drawer__hook">“{hook.hookText}”</p></div>;

  const notAnalyzed = drawer && !isAnalyzedAd(hook) && <section className="cs-intel-detail-section">
    <p className="cs-ad-drawer__note">This ad hasn&apos;t had a full creative analysis yet, so there&apos;s no hook breakdown, angle or transcript. Each Run Analysis reads your top-spending ads.</p>
  </section>;
  const formulaSection = (formula.pattern_interrupt || formula.qualifier || formula.gap) && <section className="cs-intel-detail-section">
    <h3 className="cs-intel-subsection-title">Hook formula</h3>
    <div className="cs-intel-formula-grid">{[["Pattern interrupt", formula.pattern_interrupt], ["Qualifier", formula.qualifier], ["Gap", formula.gap]].filter(([, value]) => value).map(([label, value]) =>
      <div key={label} className="cs-intel-formula-card"><small>{label}</small><p>{value}</p></div>)}</div>
  </section>;
  const whySection = hook.whyItWorks && <section className="cs-intel-detail-section">
    <h3 className="cs-intel-subsection-title">Why it works</h3>
    <p className="cs-hook-why">{hook.whyItWorks}</p>
  </section>;
  const blocksSection = (hook.buildingBlocks?.length > 0 || hook.lifeForce8?.length > 0) && <section className="cs-intel-detail-section">
    {hook.buildingBlocks?.length > 0 && <DetailList label="Building blocks" items={hook.buildingBlocks.map(plainLabel)} />}
    {hook.lifeForce8?.length > 0 && <DetailList label="Core desires" items={hook.lifeForce8.map(plainLabel)} />}
  </section>;
  const copySection = (primaryCopy.primary_text || primaryCopy.headline || hook.headlineText || primaryCopy.cta || hook.ctaType) && <section className="cs-intel-detail-section">
    <h3 className="cs-intel-subsection-title">Ad copy</h3>
    <div className="cs-intel-copy-grid">
      {primaryCopy.primary_text && <LabeledCopy label="Primary text">{primaryCopy.primary_text}</LabeledCopy>}
      {(primaryCopy.headline || hook.headlineText) && <LabeledCopy label="Headline">{primaryCopy.headline || hook.headlineText}</LabeledCopy>}
      {(primaryCopy.cta || hook.ctaType) && <LabeledCopy label="Call to action">{plainLabel(primaryCopy.cta || hook.ctaType)}</LabeledCopy>}
    </div>
  </section>;
  const transcriptSection = transcript.full && hook.mediaType === "video" && <section className="cs-intel-detail-section">
    <div className="cs-hook-transcript-head">
      <h3 className="cs-intel-subsection-title">Transcript</h3>
      {transcript.speechQuality && <span className="cs-hook-chip">Speech: {transcript.speechQuality}</span>}
      {transcript.wordCount && <span className="cs-hook-chip">First sentence: {transcript.wordCount} words</span>}
    </div>
    <CsScrollArea className="cs-intel-transcript" viewportClassName={drawer ? "max-h-[360px]" : "max-h-[190px]"}>
      {transcript.lines ? <TimedTranscript lines={transcript.lines} hook={transcript.firstSentence} markClassName="cs-hook-mark" /> : <p>{transcript.highlight
        ? <>{transcript.full.slice(0, transcript.highlight[0])}<mark className="cs-hook-mark" title="Opening hook (0–8s)">{transcript.full.slice(transcript.highlight[0], transcript.highlight[1])}</mark>{transcript.full.slice(transcript.highlight[1])}</>
        : <>{transcript.firstSentence && <><mark className="cs-hook-mark" title="Opening hook (0–8s)">{transcript.firstSentence}</mark>{"\n\n"}</>}{transcript.full}</>}</p>}
    </CsScrollArea>
  </section>;
  const media = <div className="cs-ad-drawer__media">
    <AdMediaPlayer ad={hook} fallback={<div className="cs-ad-drawer__media-empty"><Zap className="h-6 w-6" /></div>} />
  </div>;

  if (copyFirst) {
    // The copy still leads, with a small preview beside the hook so you can see the ad.
    return <div className="cs-intel-hook-details is-drawer">
      <section className="cs-intel-detail-section is-first cs-ad-drawer__lead-row">
        <div className="cs-ad-drawer__media is-thumb">
          <AdMediaPlayer ad={hook} fallback={<div className="cs-ad-drawer__media-empty"><Zap className="h-6 w-6" /></div>} />
        </div>
        <div className="min-w-0">{hookQuote || <p className="text-[13px] text-neutral-500">No hook text saved for this ad.</p>}</div>
      </section>
      {whySection}
      {formulaSection}
      {copySection}
      {transcriptSection}
      {notAnalyzed}
      <section className="cs-intel-detail-section">
        <p className="cs-ad-drawer__section-label">Ad performance</p>
        <div className="space-y-3">
          {scorecards}
          {hook.funnelPosition && <p className="text-xs text-neutral-500">Funnel: {humanize(hook.funnelPosition)}</p>}
          {tagRow}
        </div>
      </section>
      {blocksSection}
    </div>;
  }

  return <div className={`cs-intel-hook-details ${drawer ? "is-drawer" : ""}`}>
    {drawer ? <section className="cs-intel-detail-section is-first cs-ad-drawer__overview">
      {media}
      <div className="min-w-0 space-y-3">
        {hookQuote}
        {scorecards}
        {hook.funnelPosition && <p className="text-xs text-neutral-500">Funnel: {humanize(hook.funnelPosition)}</p>}
        {tagRow}
      </div>
    </section> : <section className="cs-intel-detail-section is-first cs-hook-overview">
      <div className="cs-hook-overview__thumb">
        <CreativeThumbnail ad={hook} variant="card" />
      </div>
      <div className="cs-hook-overview__body">
        <p className="cs-intel-field-label">Ad name</p>
        <strong className="cs-intel-ad-name">{hook.adName || "Unnamed"}</strong>
        <div className="cs-intel-stat-line">{stats.map((stat) => <span key={stat}>{stat}</span>)}</div>
        {hook.gradeRationale && <p className="cs-hook-overview__read">{hook.gradeRationale}</p>}
        <div className="cs-intel-tag-row">{tags.map((tag, tagIndex) => <span key={tag} className={`cs-intel-attribute-pill is-tone-${tagIndex % 4}`}>{tag}</span>)}</div>
      </div>
    </section>}
    {notAnalyzed}
    {formulaSection}
    {whySection}
    {blocksSection}
    {copySection}
    {transcriptSection}
  </div>;
}
HookDetails.propTypes = { hook: PropTypes.object.isRequired, variant: PropTypes.oneOf(["inline", "drawer"]), averages: PropTypes.object };

/**
 * The ad's scorecards: [label, value, comparison?]. The grade's
 * "CPA 23.41 vs 30.12; …" comparison supplies the average (the same baseline
 * the grade used); account averages fill in for ungraded ads.
 */
function buildScorecards(hook, kpi, averages, currency) {
  const isVideo = String(hook.mediaType || "").toLowerCase() === "video";
  const graded = parseGradeComparisons(hook.gradeRationale);
  const averageFor = (key) => graded[key]?.average ?? averages?.[key] ?? null;
  return [
    ["Spend", money(hook.spend, currency)],
    kpi === "roas"
      ? ["ROAS", hook.roas > 0 ? `${Number(hook.roas).toFixed(2)}x` : "—", compareToAverage("roas", hook.roas, averageFor("roas"))]
      : ["CPA", hook.costPerPurchase ? money(hook.costPerPurchase, currency) : "—", compareToAverage("cpa", hook.costPerPurchase, averageFor("cpa"), currency)],
    ["Conversions", hook.purchases > 0 ? String(hook.purchases) : "—"],
    ["CTR", hook.ctr != null ? `${Number(hook.ctr).toFixed(2)}%` : "—", compareToAverage("ctr", hook.ctr, averageFor("ctr"))],
    ["CPM", hook.cpm != null ? money(hook.cpm, currency) : "—", compareToAverage("cpm", hook.cpm, averageFor("cpm"), currency)],
    ["Frequency", hook.frequency > 0 ? `${Number(hook.frequency).toFixed(1)}x` : "—"],
    ...(isVideo ? [
      ["Hook rate", hook.hookRate > 0 ? `${(hook.hookRate * 100).toFixed(1)}%` : "—", compareToAverage("hook", hook.hookRate, averageFor("hook"))],
      ...(hook.holdRate > 0 ? [["Hold rate", `${(hook.holdRate * 100).toFixed(1)}%`, compareToAverage("hold", hook.holdRate, averageFor("hold"))]] : []),
      ["Avg watch", hook.avgWatchTime > 0 ? `${Number(hook.avgWatchTime).toFixed(1)}s` : "—"],
    ] : []),
  ];
}

/** The grade rationale "CPA 23.41 vs 30.12; CTR 1.20 vs 0.95" → { cpa: { actual, average }, ctr: … }. */
function parseGradeComparisons(text) {
  const out = {};
  for (const match of String(text || "").matchAll(/\b(CPA|ROAS|CTR|CPM|HOOK|HOLD)\s+(-?\d+(?:\.\d+)?)\s+vs\s+(-?\d+(?:\.\d+)?)/g)) {
    const average = Number(match[3]);
    if (Number.isFinite(average) && average > 0) out[match[1].toLowerCase()] = { actual: Number(match[2]), average };
  }
  return out;
}

const LOWER_IS_BETTER = new Set(["cpa", "cpm"]);
const formatAverage = (key, value, currency) => (key === "cpa" || key === "cpm" ? money(value, currency)
  : key === "roas" ? `${Number(value).toFixed(2)}x`
  : key === "ctr" ? `${Number(value).toFixed(2)}%` : `${(value * 100).toFixed(1)}%`);

/** "22% below $30 avg" with a good/bad tone, or null when there's nothing to compare. */
function compareToAverage(key, actual, average, currency) {
  const value = Number(actual);
  if (!Number.isFinite(value) || value <= 0 || !(average > 0)) return null;
  const ratio = value / average;
  const pctOff = Math.round(Math.abs(ratio - 1) * 100);
  if (pctOff < 5) return { tone: "is-flat", label: `≈ ${formatAverage(key, average, currency)} avg` };
  const better = LOWER_IS_BETTER.has(key) ? ratio < 1 : ratio > 1;
  return { tone: better ? "is-good" : "is-bad", label: `${pctOff}% ${ratio < 1 ? "below" : "above"} ${formatAverage(key, average, currency)} avg` };
}

/** Account averages for scorecards when an ad has no saved grade (impression-weighted). */
export function computeAccountAverages(ads) {
  let revenue = 0;
  let spend = 0, purchases = 0, impressions = 0, ctrWeighted = 0, videoImpressions = 0, hookWeighted = 0, holdImpressions = 0, holdWeighted = 0;
  for (const ad of ads) {
    const imps = Number(ad.impressions) || 0;
    spend += Number(ad.spend) || 0;
    purchases += Number(ad.purchases) || 0;
    revenue += Number(ad.purchaseValue) || 0;
    impressions += imps;
    if (ad.ctr != null) ctrWeighted += Number(ad.ctr) * imps;
    if (ad.hookRate > 0) { videoImpressions += imps; hookWeighted += ad.hookRate * imps; }
    if (ad.holdRate > 0) { holdImpressions += imps; holdWeighted += ad.holdRate * imps; }
  }
  return {
    cpa: purchases > 0 ? spend / purchases : null,
    roas: spend > 0 && revenue > 0 ? revenue / spend : null,
    cpm: impressions > 0 ? (spend / impressions) * 1000 : null,
    ctr: impressions > 0 ? ctrWeighted / impressions : null,
    hook: videoImpressions > 0 ? hookWeighted / videoImpressions : null,
    hold: holdImpressions > 0 ? holdWeighted / holdImpressions : null,
  };
}

/**
 * Right-hand drawer, detached from the screen edge, with one ad's full
 * analysis (opened from Insights, or a Weekly card's "Built on" ad).
 * `adAccountId` adds an "Ads Manager" link to the live ad.
 */
export default function AdDetailDrawer({ ad, onClose, averages = null, productId = null, sourceAd = null, adAccountId = null }) {
  const paper = usePaperTheme();
  const managerUrl = adsManagerAdUrl(adAccountId, ad?.adId);
  if (paper) {
    return <PaperAdPanel ad={ad} onClose={onClose} averages={averages} productId={productId} sourceAd={sourceAd} managerUrl={managerUrl} />;
  }
  return (
    <DialogPrimitive.Root open={Boolean(ad)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="cs-ad-drawer-overlay" />
        <DialogPrimitive.Content className="cs-ad-drawer" aria-describedby={undefined}>
          {ad && <>
            <header className="cs-ad-drawer__header">
              <div className="min-w-0">
                <DialogPrimitive.Title className="cs-ad-drawer__title" title={ad.adName}>{ad.adName || "Unnamed ad"}</DialogPrimitive.Title>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <MediaTag mediaType={ad.mediaType} />
                  {ad.trend && <span className="cs-top-card__trend">{ad.trend.spendDelta != null ? `+${Math.round(ad.trend.spendDelta * 100)}% this week` : "New this week"}</span>}
                  {managerUrl && <a href={managerUrl} target="_blank" rel="noopener noreferrer" className="cs-ad-drawer__manager-link">
                    Ads Manager <ExternalLink className="h-3 w-3" />
                  </a>}
                </div>
              </div>
              <DialogPrimitive.Close className="cs-ad-drawer__close" aria-label="Close"><X className="h-4 w-4" /></DialogPrimitive.Close>
            </header>
            <CsScrollArea className="min-h-0 flex-1" viewportClassName="h-full">
              <div className="cs-ad-drawer__body"><HookDetails hook={ad} variant="drawer" averages={averages} /></div>
            </CsScrollArea>
            <AdDrawerActions ad={sourceAd || ad} productId={productId} />
          </>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
AdDetailDrawer.propTypes = { ad: PropTypes.object, onClose: PropTypes.func.isRequired, averages: PropTypes.object, productId: PropTypes.string, sourceAd: PropTypes.object, adAccountId: PropTypes.string };

/**
 * The ad panel in the paper look: a white sheet floating off the right edge.
 * The header carries the ad's name; the body leads with the creative, its
 * hook and its numbers, then the analysis in plain sections.
 */
function PaperAdPanel({ ad, onClose, averages, productId, sourceAd, managerUrl }) {
  return (
    <DialogPrimitive.Root open={Boolean(ad)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="csp-adp-overlay" />
        <DialogPrimitive.Content className="csp-scope csp-adp" aria-describedby={undefined}>
          {ad && <>
            {/* A raised band like the concept cards: the name, then its pills; the link and close sit on the band. */}
            <header className="csp-adp__header csp-band-brown">
              <div className="csp-adp__band">
                <div className="csp-adp__band-top">
                  <DialogPrimitive.Title className="csp-adp__title" title={ad.adName}>{ad.adName || "Unnamed ad"}</DialogPrimitive.Title>
                  {managerUrl && <a href={managerUrl} target="_blank" rel="noopener noreferrer" className="csp-adp__link">
                    Ads Manager <ExternalLink />
                  </a>}
                  <DialogPrimitive.Close className="csp-adp__close" aria-label="Close"><X /></DialogPrimitive.Close>
                </div>
                <div className="csp-tagrow">
                  <PaperMediaTag mediaType={ad.mediaType} />
                  {ad.trend && <span className="csp-tag is-hot">{ad.trend.spendDelta != null ? `Spend +${Math.round(ad.trend.spendDelta * 100)}% this week` : "New this week"}</span>}
                  {ad.isPromo && <PromoPill offer={ad.offer} />}
                </div>
              </div>
            </header>
            <CsScrollArea className="min-h-0 flex-1" viewportClassName="h-full">
              <PaperAdDetails ad={ad} averages={averages} />
            </CsScrollArea>
            <AdDrawerActions ad={sourceAd || ad} productId={productId} />
          </>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
PaperAdPanel.propTypes = { ad: PropTypes.object, onClose: PropTypes.func.isRequired, averages: PropTypes.object, productId: PropTypes.string, sourceAd: PropTypes.object, managerUrl: PropTypes.string };

/** The dot before each scorecard title: one mid-tone colour per metric, readable on light and dark. */
const STAT_DOT = {
  Spend: "#d39a2c", CPA: "#8b6fd0", ROAS: "#8b6fd0", Conversions: "#35a56e", CTR: "#4a90d6", CPM: "#d9657f",
  Frequency: "#8d93a0", "Hook rate": "#e58442", "Hold rate": "#22a79a", "Avg watch": "#b765ad",
};

/** Everything the analysis knows about one ad, for the paper panel. Same data as HookDetails. */
function PaperAdDetails({ ad, averages }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const formula = ad.hookFormula || {};
  const copy = ad.adsManagerCopy || {};
  const transcript = parseTranscript(ad.transcript, ad.firstSpokenSentence);
  const isVideo = String(ad.mediaType || "").toLowerCase() === "video";
  const stats = buildScorecards(ad, kpi, averages, currency);
  const formulaParts = [["Pattern interrupt", formula.pattern_interrupt], ["Qualifier", formula.qualifier], ["Gap", formula.gap]].filter(([, value]) => value);
  const attributes = [
    ["Angle", ad.primaryAngle],
    ["Hook style", ad.hookStyle],
    ["Emotion", ad.emotionalTrigger],
    ["Awareness", ad.awarenessStage && plainLabel(ad.awarenessStage)],
    ["Benefit", ad.benefitType && plainLabel(ad.benefitType)],
    ["Bucket", ad.conceptClassification && plainLabel(ad.conceptClassification)],
    ["Funnel", ad.funnelPosition && humanize(ad.funnelPosition)],
  ].filter(([, value]) => value);
  const headline = copy.headline || ad.headlineText;
  const cta = copy.cta || ad.ctaType;

  return (
    <div className="csp-adp__body">
      <section className="csp-adp__hero">
        <div className="csp-adp__media">
          <AdMediaPlayer ad={ad} fallback={<div className="csp-adp__media-empty"><Zap /></div>} />
        </div>
        <div className="csp-adp__lead">
          {ad.hookText && <div>
            <p className="csp-adp__label">Hook</p>
            <p className="csp-adp__quote">&ldquo;{ad.hookText}&rdquo;</p>
          </div>}
          <dl className="csp-adp__stats">{stats.map(([label, value, comparison]) => <div key={label}>
            <dt><i style={{ background: STAT_DOT[label] || "#8d93a0" }} aria-hidden="true" />{label}</dt>
            <dd>{value}</dd>
            {comparison && <small className={comparison.tone}>{comparison.label}</small>}
          </div>)}</dl>
        </div>
      </section>

      {!isAnalyzedAd(ad) && <p className="csp-adp__note">This ad hasn&apos;t had a full creative analysis yet, so there&apos;s no hook breakdown, angle or transcript. Each Run Analysis reads your top-spending ads.</p>}

      {ad.lifeForce8?.length > 0 && <section className="csp-adp__section csp-box">
        <h3>Core desires</h3>
        <div className="csp-tagrow">{ad.lifeForce8.map((item, index) => <span key={`${item}-${index}`} className="csp-tag">{plainLabel(item)}</span>)}</div>
      </section>}

      {ad.whyItWorks && <section className="csp-adp__section csp-box">
        <h3>Why it works</h3>
        <p className="csp-adp__prose">{ad.whyItWorks}</p>
      </section>}

      {formulaParts.length > 0 && <section className="csp-adp__section csp-box">
        <h3>Hook formula</h3>
        <div className="csp-adp__formula">{formulaParts.map(([label, value]) => <div key={label}><small>{label}</small><p>{value}</p></div>)}</div>
      </section>}

      {attributes.length > 0 && <section className="csp-adp__section csp-box">
        <h3>Creative read</h3>
        <dl className="csp-adp__facts">{attributes.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </section>}

      {(copy.primary_text || headline || cta) && <section className="csp-adp__section csp-box">
        <h3>Ad copy</h3>
        <div className="csp-adp__copy">
          {copy.primary_text && <div><small>Primary text</small><p>{copy.primary_text}</p></div>}
          {headline && <div><small>Headline</small><p>{headline}</p></div>}
          {cta && <div><small>Call to action</small><p>{plainLabel(cta)}</p></div>}
        </div>
      </section>}

      {transcript.full && isVideo && <section className="csp-adp__section csp-box">
        <div className="csp-adp__section-head">
          <h3>Transcript</h3>
          {transcript.speechQuality && <span className="csp-tag">Speech: {transcript.speechQuality}</span>}
          {transcript.wordCount && <span className="csp-tag">First sentence: {transcript.wordCount} words</span>}
        </div>
        <CsScrollArea className="csp-adp__transcript" viewportClassName="max-h-[340px]">
          {transcript.lines ? <TimedTranscript lines={transcript.lines} hook={transcript.firstSentence} /> : <p>{transcript.highlight
            ? <>{transcript.full.slice(0, transcript.highlight[0])}<mark className="csp-adp__mark" title="Opening hook (0–8s)">{transcript.full.slice(transcript.highlight[0], transcript.highlight[1])}</mark>{transcript.full.slice(transcript.highlight[1])}</>
            : <>{transcript.firstSentence && <><mark className="csp-adp__mark" title="Opening hook (0–8s)">{transcript.firstSentence}</mark>{"\n\n"}</>}{transcript.full}</>}</p>}
        </CsScrollArea>
      </section>}

      {ad.buildingBlocks?.length > 0 && <section className="csp-adp__section csp-box">
        <h3>Building blocks</h3>
        <div className="csp-tagrow">{ad.buildingBlocks.map((item, index) => <span key={`${item}-${index}`} className="csp-tag">{plainLabel(item)}</span>)}</div>
      </section>}
    </div>
  );
}
PaperAdDetails.propTypes = { ad: PropTypes.object.isRequired, averages: PropTypes.object };

/**
 * "Make something from this ad" at the foot of the drawer. Each button starts a
 * background job (shown in the job tracker) whose result lands in Generate:
 *   video ad → a video brief built on it (Generate → Briefs)
 *   image ad → two statics that use it as the layout reference (Generate → Statics)
 */
function AdDrawerActions({ ad, productId }) {
  const { track } = useJobs();
  const [busy, setBusy] = useState(null);
  // A brief first asks who it is for and for any notes (GenerateInputsDialog).
  const [asking, setAsking] = useState(false);
  if (!ad || !productId || !ad.id) return null;
  const isVideo = ad.mediaType === "video";
  const isImage = ad.mediaType === "image";
  // A brief needs the ad's analysis; a static needs the saved image.
  const canBrief = isVideo && Boolean(ad.transcript || ad.primaryAngle);
  const canStatic = isImage && Boolean(ad.storagePath);
  if (!isVideo && !isImage) return null;

  const run = async (kind, inputs = {}) => {
    setBusy(kind);
    try {
      if (kind === "brief") {
        const { jobId } = await creativeApi.generateConceptBrief({ productId, format: "video", count: 1, referenceAdId: ad.id, source: "insights", persona: inputs.persona, notes: inputs.notes });
        track(jobId, { kind: "generate_brief", productId, label: "Video brief from an ad" });
        toast.success("Writing a video brief from this ad. It'll be in Generate → Briefs.");
      } else {
        const { jobId } = await creativeApi.runGenerate({ productId, generationMode: "manual", brandExampleAdIds: [ad.id], variationCount: 2, referenceRole: "recreate" });
        track(jobId, { kind: "generate_ad", productId });
        toast.success("Making 2 statics with this ad as the layout reference. They'll be in Generate → Statics.");
      }
    } catch (error) {
      toast.error(error.message || "Couldn't start that");
    } finally {
      setBusy(null);
    }
  };

  return (
    <footer className="cs-ad-drawer__actions">
      {isVideo && <button type="button" className="cs-primary-button" disabled={!canBrief || busy != null} onClick={() => setAsking(true)}>
        {busy === "brief" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Generate video brief from this ad
      </button>}
      {isImage && <button type="button" className="cs-primary-button" disabled={!canStatic || busy != null} onClick={() => run("static")}>
        {busy === "static" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Generate statics from this ad
      </button>}
      <p className="text-xs text-stone-500">
        {isVideo
          ? (canBrief ? "A new concept, 3 hooks and a full script that keep what works here and change the execution." : "Analyze this ad first (Run Insights) to build a brief on it.")
          : (canStatic ? "Rebuilds this ad's layout with new copy for this product, 2 variations." : "This ad's image wasn't saved, so it can't be used as a layout reference.")}
      </p>
      <GenerateInputsDialog request={asking ? { title: "Video brief from this ad", sourcePersona: ad.persona || "" } : null} productId={productId}
        onClose={() => setAsking(false)} onConfirm={(inputs) => { setAsking(false); run("brief", inputs); }} />
    </footer>
  );
}
AdDrawerActions.propTypes = { ad: PropTypes.object, productId: PropTypes.string };

export function MediaTag({ mediaType }) {
  const isVideo = String(mediaType || "").toLowerCase() === "video";
  return <span className={`cs-intel-media-tag ${isVideo ? "is-video" : "is-static"}`}>{isVideo ? "Video" : "Static"}</span>;
}
MediaTag.propTypes = { mediaType: PropTypes.string };

function DetailList({ label, items }) {
  return <div className="cs-intel-detail-list"><h3 className="cs-intel-subsection-title">{label}</h3><div>{items.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}</div></div>;
}
DetailList.propTypes = { label: PropTypes.string.isRequired, items: PropTypes.array.isRequired };

function LabeledCopy({ label, children }) {
  return <div className="cs-intel-labeled-copy"><p className="cs-intel-field-label">{label}</p><p>{children}</p></div>;
}
LabeledCopy.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node };

/** "most_aware" / "pattern_interrupt" → "most aware" / "pattern interrupt". */
export const plainLabel = (value) => String(value ?? "").replace(/_/g, " ").replace(/\s+/g, " ").trim();

const TRANSCRIPT_LABEL = /^(full transcript|first (?:hook )?sentence(?:\s*\([^)]*\))?|speech quality|quality|first sentence word count|word count)\s*:?\s*(.*)$/i;

/**
 * Split the stored transcript (FULL TRANSCRIPT / FIRST HOOK SENTENCE (0-8s) /
 * SPEECH QUALITY / word-count sections) into the spoken text plus the opening
 * hook, which is highlighted inside the text rather than shown as its own row.
 */
function parseTranscript(transcript, fallbackFirstSentence) {
  const out = { full: "", firstSentence: "", speechQuality: "", wordCount: "", highlight: null, lines: null };
  const raw = String(transcript || "").trim();
  if (!raw) return out;
  const sections = {};
  let active = null;
  let sawLabel = false;
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/^[#*\s-]+|\*+$/g, "").trim();
    if (!line) continue;
    const match = line.match(TRANSCRIPT_LABEL);
    if (match) {
      sawLabel = true;
      const label = match[1].toLowerCase();
      active = label.includes("word count") ? "wordCount" : label.includes("quality") ? "speechQuality" : label.startsWith("first") ? "firstSentence" : "full";
      sections[active] = match[2] ? [match[2].replace(/\*+/g, "").trim()] : [];
    } else if (active) sections[active].push(line);
    else (sections.full ??= []).push(line);
  }
  out.full = (sawLabel ? sections.full ?? [] : raw.split(/\r?\n/)).join("\n").trim();
  out.firstSentence = (sections.firstSentence ?? []).join(" ").replace(/^["“]|["”]$/g, "").trim() || String(fallbackFirstSentence || "").trim();
  if (/^none\b/i.test(out.firstSentence)) out.firstSentence = "";
  out.speechQuality = (sections.speechQuality ?? []).join(" ").split(/[.;—-]/)[0].trim().slice(0, 40);
  out.wordCount = ((sections.wordCount ?? []).join(" ").match(/\d+/) || [""])[0];
  // Newer analyses time every line; those are shown as a timed script instead of a paragraph.
  out.lines = timedLines(out.full);
  if (!out.lines && out.firstSentence && out.full) {
    const at = out.full.toLowerCase().indexOf(out.firstSentence.toLowerCase());
    if (at >= 0) out.highlight = [at, at + out.firstSentence.length];
  }
  return out;
}

export function CreativeThumbnail({ ad, variant = "compact" }) {
  const className = `cs-intel-thumbnail is-${variant}`;
  return <AdThumbImg ad={ad} className={className} fallback={<div className={`${className} is-empty`}><Zap className="h-5 w-5" /></div>} />;
}
CreativeThumbnail.propTypes = { ad: PropTypes.object, variant: PropTypes.oneOf(["compact", "card", "opener", "performer"]) };
