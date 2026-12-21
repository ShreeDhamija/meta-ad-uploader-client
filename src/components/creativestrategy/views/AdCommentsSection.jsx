// Research → Ad comments: what people write under the brand's own ads on
// Instagram and Facebook. Shows how many ads and comments were read and the
// evidence-checked themes. Research only: no hook, copy or strategy prompt reads this.
import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Loader2, MessageCircle, RefreshCw } from "../icons";
import { creativeApi } from "@/lib/creativeApi";
import { ErrorBanner } from "../ui";
import { useJobRunner } from "../JobsContext";
import { ResearchSectionBody } from "./ResearchSections";
import { ResearchRow } from "../paper/research-parts";

const PLATFORMS = ["instagram", "facebook"];
const PLATFORM_LABEL = { instagram: "Instagram", facebook: "Facebook" };
const plural = (count, one, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const isActive = (job) => Boolean(job && (job.status == null || job.status === "queued" || job.status === "running"));
const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
};

export default function AdCommentsSection({ productId }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    if (!productId) return;
    try { setData(await creativeApi.getAdComments(productId)); } catch (error) { setErr(error.message); }
  }, [productId]);
  useEffect(() => { load(); }, [load]);

  const { job, start } = useJobRunner({
    kind: "ad_comments", productId, restoreFinished: false,
    onComplete: load,
    // The comments read before a failed analysis are still stored: show them.
    onFail: (failed) => { setErr(failed.error || "Reading ad comments failed."); load(); },
  });
  const running = isActive(job);

  const refresh = async () => {
    setErr(null);
    try { const { jobId } = await creativeApi.runAdComments(productId); start(jobId); setOpen(true); } catch (error) { setErr(error.message); }
  };

  if (!productId) return null;
  const intel = data?.intel;
  const ads = data?.ads || [];
  const read = ads.reduce((sum, ad) => sum + ad.fetched, 0);
  const readOn = (platform) => ads.reduce((sum, ad) => sum + (ad.platforms?.[platform]?.fetched || 0), 0);

  const toggle = () => setOpen((current) => !current);
  const lead = "Reads the comments under your top-spending and most-discussed ads. For research only: it does not change hooks, copy or weekly strategy.";
  // The opened section; the same in both looks apart from the button style.
  const body = (
    <>
      <div className="cs-adc-toolbar">
        <dl className="cs-adc-stats">
          <div><dd>{ads.length.toLocaleString()}</dd><dt>Ads read</dt></div>
          <div>
            <dd>{read.toLocaleString()}</dd>
            <dt>Comments <small>({PLATFORMS.map((platform) => `${PLATFORM_LABEL[platform]} ${readOn(platform).toLocaleString()}`).join(", ")})</small></dt>
          </div>
        </dl>
        <button type="button" onClick={refresh} disabled={running} className="csp-btn is-raised csp-rs-btn">
          {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {running ? "Reading comments…" : ads.length ? "Refresh comments" : "Read ad comments"}
        </button>
      </div>
      <ErrorBanner message={err} />
      {intel && <h4 className="cs-adc-heading is-first">What the comments say</h4>}
      {intel && <ResearchSectionBody type="ad_comment_sentiment" data={intel} />}
      {data && !ads.length && !running && <p className="cs-research-muted">No comments have been read for this product yet.</p>}
    </>
  );

  // Paper: a white card like the other research sections; csp-rs-prose restyles the body.
  return (
    <ResearchRow
      id="rs-ad_comments"
      open={open}
      onToggle={toggle}
      icon={<MessageCircle />}
      title="Ad comments"
      description={lead}
      facts={(ads.length > 0 || data?.updatedAt) && (
        <span className="csp-rs-row__facts">
          {ads.length > 0 && <span className="csp-tag is-plain">{plural(ads.length, "ad")} read</span>}
          {ads.length > 0 && <span className="csp-tag is-plain">{plural(read, "comment")}</span>}
          {data?.updatedAt && <span className="csp-rs-row__when">Last run {formatDate(data.updatedAt)}</span>}
        </span>
      )}
    >
      <div className="csp-rs-prose">{body}</div>
    </ResearchRow>
  );
}

AdCommentsSection.propTypes = { productId: PropTypes.string };
