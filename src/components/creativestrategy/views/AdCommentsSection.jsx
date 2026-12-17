// Research → Ad comments: what people write under the brand's own ads on
// Instagram and Facebook. Shows the evidence-checked themes, every ad that was
// read (thumbnail, coverage, link to the post) and, per ad, the comments
// themselves. Research only: no hook, copy or strategy prompt reads this.
import { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { ExternalLink, EyeOff, Heart, ImageOff, Loader2, MessageCircle, Plus, RefreshCw, Repeat } from "../icons";
import { creativeApi } from "@/lib/creativeApi";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorBanner } from "../ui";
import { useJobRunner } from "../JobsContext";
import { AdMediaProvider, AdThumbImg } from "../meta-media";
import { ResearchSectionBody } from "./ResearchSections";
import { usePaperLook } from "../theme";
import { formatMoney, useCurrency } from "../currency";
import { ResearchRow } from "../paper/research-parts";

const PLATFORMS = ["instagram", "facebook"];
const PLATFORM_LABEL = { instagram: "Instagram", facebook: "Facebook" };
const SKIPPED = {
  permission_missing: "Not read: the Meta connection lacks the permission",
  no_page_access: "Not read: no access to this Facebook Page",
  no_post: "No post on this platform",
  error: "Could not be read",
};
const plural = (count, one, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const isActive = (job) => Boolean(job && (job.status == null || job.status === "queued" || job.status === "running"));
const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
};

export default function AdCommentsSection({ productId }) {
  const paper = usePaperLook();
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [open, setOpen] = useState(false);
  const [viewAd, setViewAd] = useState(null);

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
        <button type="button" onClick={refresh} disabled={running} className={paper ? "csp-btn is-raised csp-rs-btn" : "cs-research-add-button"}>
          {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {running ? "Reading comments…" : ads.length ? "Refresh comments" : "Read ad comments"}
        </button>
      </div>
      <ErrorBanner message={err} />
      {paper && intel && <h4 className="cs-adc-heading is-first">What the comments say</h4>}
      {intel && <ResearchSectionBody type="ad_comment_sentiment" data={intel} />}
      {ads.length > 0 && (
        <AdMediaProvider productId={productId}>
          <h4 className="cs-adc-heading">Ads read ({ads.length})</h4>
          <div className="cs-adc-ads">
            {ads.map((ad) => <AdCard key={ad.adId} ad={ad} onOpen={() => setViewAd(ad)} />)}
          </div>
          <CommentsDialog productId={productId} ad={viewAd} onOpenChange={(next) => !next && setViewAd(null)} />
        </AdMediaProvider>
      )}
      {data && !ads.length && !running && <p className="cs-research-muted">No comments have been read for this product yet.</p>}
    </>
  );

  // Paper: a white card like the other research sections; csp-rs-prose restyles the body.
  if (paper) {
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

  return (
    <article className={`cs-research-intel ${open ? "is-open" : ""}`}>
      <button type="button" onClick={toggle} className="cs-research-intel__header" aria-expanded={open}>
        <div>
          <h3 className="flex items-center gap-2"><MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />Ad comments</h3>
          <p>
            <span>{lead}</span>
            {data?.updatedAt && <span>Last Run: {formatDate(data.updatedAt)}</span>}
          </p>
        </div>
        <span className="cs-research-intel__toggle"><Plus className="h-5 w-5" /></span>
      </button>
      {open && (
        <div className="cs-research-intel__body">
          {body}
        </div>
      )}
    </article>
  );
}

function AdThumb({ ad }) {
  return (
    <div className="cs-adc-thumb">
      <AdThumbImg ad={ad} loading="lazy" fallback={<ImageOff className="h-5 w-5" aria-hidden="true" />} />
    </div>
  );
}

function PlatformLine({ platform, thread }) {
  if (!thread) return null;
  const skipped = thread.skippedReason && !thread.fetched;
  return (
    <li>
      <strong>{PLATFORM_LABEL[platform]}</strong>
      <span title={skipped ? thread.skippedDetail || undefined : undefined}>
        {skipped ? SKIPPED[thread.skippedReason] || "Not read" : `${thread.fetched.toLocaleString()} read`}
        {` · ${thread.reported.toLocaleString()} reported`}
      </span>
      {thread.permalink && (
        <a href={thread.permalink} target="_blank" rel="noopener noreferrer">Open ad post<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>
      )}
    </li>
  );
}

function AdCard({ ad, onOpen }) {
  const paper = usePaperLook();
  const currency = useCurrency();
  return (
    <article className="cs-adc-ad">
      <AdThumb ad={ad} />
      <div className="cs-adc-ad__body">
        <h5 title={ad.adName || ad.adId}>{ad.adName || `Ad ${ad.adId}`}</h5>
        <div className="cs-research-tags">
          {ad.spend != null && <span className="cs-research-tag is-neutral">{formatMoney(ad.spend, currency)} spend</span>}
          {ad.dynamicCreative && <span className="cs-research-tag is-warn" title="Meta spreads this ad's comments across generated variants that cannot all be read">Dynamic creative, partial</span>}
        </div>
        <ul className="cs-adc-platforms">
          {PLATFORMS.map((platform) => <PlatformLine key={platform} platform={platform} thread={ad.platforms?.[platform]} />)}
        </ul>
        <button type="button" onClick={onOpen} disabled={!ad.fetched} className={paper ? "csp-btn is-raised is-small csp-rs-btn" : "cs-research-add-button"}>
          {ad.fetched ? `View ${plural(ad.fetched, "comment")}` : "No comments read"}
        </button>
      </div>
    </article>
  );
}

function Avatar({ comment }) {
  const [broken, setBroken] = useState(false);
  const initial = (comment.authorName || PLATFORM_LABEL[comment.platform] || "?").trim().charAt(0).toUpperCase();
  // Facebook profile picture links expire; fall back to the initial.
  return comment.authorPictureUrl && !broken
    ? <img className="cs-adc-avatar" src={comment.authorPictureUrl} alt="" loading="lazy" onError={() => setBroken(true)} />
    : <span className="cs-adc-avatar" aria-hidden="true">{initial}</span>;
}

function Comment({ comment, postLink, reply = false }) {
  const link = comment.permalink || postLink;
  return (
    <div className={`cs-adc-comment ${reply ? "is-reply" : ""} ${comment.isBrandReply ? "is-brand" : ""}`}>
      <Avatar comment={comment} />
      <div className="cs-adc-comment__main">
        <header>
          <strong>{comment.isBrandReply ? "Your brand" : comment.authorName || `${PLATFORM_LABEL[comment.platform]} user`}</strong>
          <span>{PLATFORM_LABEL[comment.platform]}</span>
          {comment.createdTime && <span>{formatDate(comment.createdTime)}</span>}
          {comment.likeCount > 0 && <span><Heart className="h-3 w-3" aria-hidden="true" />{comment.likeCount.toLocaleString()}</span>}
          {comment.isBrandReply && <span className="cs-research-tag is-brand">Brand reply</span>}
          {comment.isHidden && <span className="cs-research-tag is-warn" title="Hidden on the post by the brand"><EyeOff className="h-3 w-3" aria-hidden="true" />Hidden</span>}
          {comment.duplicateCount > 1 && <span className="cs-research-tag is-neutral" title="The same text was posted this many times"><Repeat className="h-3 w-3" aria-hidden="true" />×{comment.duplicateCount}</span>}
        </header>
        <p>{comment.text}</p>
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer">
            {comment.permalink ? "Open this comment on the ad" : "Open the ad post"}<ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
        {(comment.replies || []).map((child) => <Comment key={child.commentId} comment={child} postLink={postLink} reply />)}
      </div>
    </div>
  );
}

function CommentsDialog({ productId, ad, onOpenChange }) {
  const paper = usePaperLook();
  const [comments, setComments] = useState(null);
  const [err, setErr] = useState(null);
  const [platform, setPlatform] = useState("all");
  const adId = ad?.adId;

  useEffect(() => {
    setComments(null); setErr(null); setPlatform("all");
    if (!adId) return undefined;
    let active = true;
    creativeApi.getAdCommentThread(productId, adId)
      .then((response) => { if (active) setComments(response.comments || []); })
      .catch((error) => { if (active) setErr(error.message); });
    return () => { active = false; };
  }, [productId, adId]);

  const counts = useMemo(() => Object.fromEntries(PLATFORMS.map((key) => [key, (comments || []).filter((comment) => comment.platform === key).length])), [comments]);
  const shown = (comments || []).filter((comment) => platform === "all" || comment.platform === platform);

  return (
    <Dialog open={Boolean(ad)} onOpenChange={onOpenChange}>
      <DialogContent disableSlide overlayClassName="bg-black/35 backdrop-blur-[1px]" className={paper ? "csp-scope csp-dialog csp-rs-dialog sm:max-w-[820px]" : "cs-research-modal sm:max-w-[820px]"}>
        <DialogHeader className={paper ? "csp-rs-dialog__head csp-rs-prose" : "cs-research-modal__header"}>
          <div className="cs-adc-dialog-head">
            {ad && <AdThumb ad={ad} />}
            <div>
              <DialogTitle>{ad?.adName || (ad ? `Ad ${ad.adId}` : "")}</DialogTitle>
              <DialogDescription>{ad?.hook || ad?.headline || "Comments read under this ad"}</DialogDescription>
              {ad && (
                <ul className="cs-adc-platforms">
                  {PLATFORMS.map((key) => <PlatformLine key={key} platform={key} thread={ad.platforms?.[key]} />)}
                </ul>
              )}
            </div>
          </div>
        </DialogHeader>
        <div className={paper ? "csp-rs-dialog__body csp-rs-prose" : "cs-research-modal__scroll"}>
          <ErrorBanner message={err} />
          {comments == null && !err && <p className="cs-research-muted">Loading comments…</p>}
          {comments && (
            <>
              <div className="cs-adc-filters" role="tablist">
                {["all", ...PLATFORMS].map((key) => (
                  <button key={key} type="button" role="tab" aria-selected={platform === key} onClick={() => setPlatform(key)}
                    className={platform === key ? "is-active" : undefined}>
                    {key === "all" ? `All (${comments.length})` : `${PLATFORM_LABEL[key]} (${counts[key]})`}
                  </button>
                ))}
              </div>
              {shown.length === 0 && <p className="cs-research-muted">No comments read on this platform.</p>}
              <div className="cs-adc-list">
                {shown.map((comment) => (
                  <Comment key={`${comment.platform}:${comment.commentId}`} comment={comment} postLink={ad?.platforms?.[comment.platform]?.permalink} />
                ))}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

AdCommentsSection.propTypes = { productId: PropTypes.string };
AdThumb.propTypes = { ad: PropTypes.object.isRequired };
PlatformLine.propTypes = { platform: PropTypes.string.isRequired, thread: PropTypes.object };
AdCard.propTypes = { ad: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired };
Avatar.propTypes = { comment: PropTypes.object.isRequired };
Comment.propTypes = { comment: PropTypes.object.isRequired, postLink: PropTypes.string, reply: PropTypes.bool };
CommentsDialog.propTypes = { productId: PropTypes.string, ad: PropTypes.object, onOpenChange: PropTypes.func.isRequired };
