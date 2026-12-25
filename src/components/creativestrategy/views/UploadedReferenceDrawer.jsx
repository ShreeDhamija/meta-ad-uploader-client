// The panel for a reference you uploaded to the swipe file: the same drawer as a
// tracked brand's ad (CompetitorAdDrawer), with what the analysis found in the
// file. Videos uploaded before they were stored have nothing to play.
import { useState } from "react";
import PropTypes from "prop-types";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Loader2, Video, X } from "../icons";
import { CsScrollArea } from "../ui";
import { creativeApi } from "@/lib/creativeApi";
import { humanize } from "../JsonView";
import { PaperField } from "./CompetitorAds";
import TimedTranscript, { timedLines } from "./TimedTranscript";
import "../paper/insights.css";
import "../paper/inspiration.css";

/** `item`: a row of GET /inspo, or null when the panel is closed. `onRetried` gets the job of a repeated analysis. */
export default function UploadedReferenceDrawer({ item, clientId, onClose, onRetried }) {
  return (
    <DialogPrimitive.Root open={Boolean(item)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="csp-adp-overlay" />
        <DialogPrimitive.Content className="csp-scope csp-adp" aria-describedby={undefined}>
          {item && <ReferencePanel key={item.id} item={item} clientId={clientId} onRetried={onRetried} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
UploadedReferenceDrawer.propTypes = { item: PropTypes.object, clientId: PropTypes.string, onClose: PropTypes.func.isRequired, onRetried: PropTypes.func.isRequired };

function ReferencePanel({ item, clientId, onRetried }) {
  // The list signs new links each time it reloads; keeping the first stops a reload from restarting the video.
  const [videoUrl] = useState(item.videoUrl);
  const [unplayable, setUnplayable] = useState(false);
  const [retry, setRetry] = useState({ busy: false, error: null });
  const analyzeAgain = async () => {
    setRetry({ busy: true, error: null });
    try {
      const { jobId } = await creativeApi.analyzeInspoFile(clientId, item.id);
      onRetried(jobId);
      setRetry({ busy: false, error: null });
    } catch (error) { setRetry({ busy: false, error: error.message }); }
  };
  const isVideo = item.fileType === "video";
  const analyzed = item.analysisStatus === "analyzed";
  const failed = item.analysisStatus === "failed";
  const hook = item.firstSpokenSentence || item.firstOverlayHeadline || "";
  const formula = item.hookFormula || {};
  const hookWhy = [formula.pattern_interrupt, formula.qualifier, formula.gap].filter(Boolean).join(" ");
  const blocks = item.buildingBlocks || [];
  const lines = timedLines(item.transcript);
  const reads = [
    ["Hook type", item.hookStyle && humanize(item.hookStyle)],
    ["Format", item.conceptClassification],
    ["Visual style", item.visualStyle],
    ["Awareness stage", item.awarenessStage && humanize(item.awarenessStage)],
    ["Emotion", item.emotionalTrigger],
  ].filter(([, value]) => value);
  return (
    <>
      <header className="csp-adp__header csp-band-orange">
        <div className="csp-adp__band">
          <div className="csp-adp__band-top">
            <DialogPrimitive.Title className="csp-adp__title" title={item.fileName}>{item.fileName}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="csp-adp__close" aria-label="Close"><X /></DialogPrimitive.Close>
          </div>
          <div className="csp-tagrow">
            <span className="csp-tag">Uploaded</span>
            <span className="csp-tag">{isVideo ? "Video" : "Image"}</span>
          </div>
        </div>
      </header>
      <CsScrollArea className="min-h-0 flex-1" viewportClassName="h-full">
        <div className="csp-adp__body">
          <section className="csp-adp__hero">
            <div className="csp-adp__media csp-is-media">
              {item.imageUrl ? <img src={item.imageUrl} alt={item.fileName} />
                : videoUrl && !unplayable ? <video src={videoUrl} controls playsInline preload="metadata" onError={() => setUnplayable(true)} />
                : <div className="csp-adp__media-empty">{isVideo ? <Video aria-label="Video" /> : "No preview"}</div>}
            </div>
            <div className="csp-adp__lead">
              {hook && <div>
                <p className="csp-adp__label">Hook</p>
                <p className="csp-adp__quote">&ldquo;{hook}&rdquo;</p>
              </div>}
              {item.formatDescription && <div>
                <p className="csp-adp__label">In short</p>
                <p className="csp-adp__prose">{item.formatDescription}</p>
              </div>}
              {isVideo && !videoUrl && <p className="csp-muted">This video was uploaded before videos were stored, so there is nothing to play here.</p>}
              {unplayable && <p className="csp-muted">This video could not be played here. Reload the page and try again; some MOV files only play in Safari.</p>}
            </div>
          </section>

          {!analyzed && (
            <section className="csp-adp__section csp-box">
              <h3>Analysis</h3>
              {failed
                ? <>
                    <p className="csp-muted">{item.imageUrl || videoUrl ? "The analysis failed." : "The analysis failed. Upload the file again to retry."}</p>
                    {(item.imageUrl || videoUrl) && <button type="button" className="csp-btn is-outline is-small mt-2" onClick={analyzeAgain} disabled={retry.busy}>
                      {retry.busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Analyze again
                    </button>}
                    {retry.error && <p className="csp-hint mt-2" role="alert">{retry.error}</p>}
                  </>
                : <p className="csp-is-pending"><Loader2 className="h-4 w-4 animate-spin" />Analyzing this reference…</p>}
            </section>
          )}
          {analyzed && <>
            {reads.length > 0 && (
              <section className="csp-adp__section csp-box">
                <h3>Creative read</h3>
                <dl className="csp-adp__facts">{reads.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
              </section>
            )}
            {hookWhy && (
              <section className="csp-adp__section csp-box">
                <h3>Why the hook works</h3>
                <p className="csp-adp__prose">{hookWhy}</p>
              </section>
            )}
            {(item.primaryAngle || item.audienceSignal || item.ctaType) && (
              <section className="csp-adp__section csp-box">
                <h3>Angle and audience</h3>
                <div className="csp-adp__copy">
                  <PaperField label="Angle">{item.primaryAngle}</PaperField>
                  <PaperField label="Who it speaks to">{item.audienceSignal}</PaperField>
                  <PaperField label="Call to action">{item.ctaType}</PaperField>
                </div>
              </section>
            )}
            {blocks.length > 0 && (
              <section className="csp-adp__section csp-box">
                <h3>Structure</h3>
                <div className="csp-tagrow">{blocks.map((block, index) => <span key={`${block}-${index}`} className="csp-tag">{humanize(block)}</span>)}</div>
              </section>
            )}
            {item.mediaDescription && (
              <section className="csp-adp__section csp-box">
                <h3>What it looks like</h3>
                <p className="csp-adp__prose">{item.mediaDescription}</p>
              </section>
            )}
            {item.transcript && (
              <section className="csp-adp__section csp-box">
                <h3>Transcript</h3>
                <CsScrollArea className="csp-adp__transcript" viewportClassName="max-h-[340px]">
                  {lines ? <TimedTranscript lines={lines} hook={item.firstSpokenSentence} /> : <p>{item.transcript}</p>}
                </CsScrollArea>
              </section>
            )}
          </>}
        </div>
      </CsScrollArea>
    </>
  );
}
ReferencePanel.propTypes = { item: PropTypes.object.isRequired, clientId: PropTypes.string, onRetried: PropTypes.func.isRequired };
