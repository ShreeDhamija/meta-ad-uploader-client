// One weekly concept in the "paper" look, shown in full: a tinted heading with
// its type, the idea and its reasoning, tags, the ad it builds on, then the
// generate and review actions. Weekly Strategy and Summary both use it, so a
// concept reads the same in both places.
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { CircleCheck, ClipboardList, FileText, ImagePlus, Loader2 } from "../icons";
import { ConceptDecision } from "../views/weekly-parts";
import { cn } from "@/lib/utils";
import { FactWarnings } from "../FactWarnings";
import BriefFeedback from "../views/BriefFeedback";
import { AnchorAdLead, Brief, ConceptStatics, PRODUCTION_NOTES, formatTier, ideaTags, competitorGapOf, isAnalysisIdea, isScaleTest, productionKey, scaleTestOf, tagLabel } from "../views/weekly-parts";
// The card's own additions live in the Weekly stylesheet; Summary shows the card too.
import "./weekly.css";

const PRODUCTION_TONE = { edit_only: "is-good", partial_reshoot: "is-video", new_shoot: "is-warn" };
const label = (value) => String(value).replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());

export default function PaperConceptCard({ idea, brief, briefing, generatingStatics, updating, approve, updateStatus, makeBrief, makeStatic, openAnchor = null, openingAnchor = null, adAccountId = null, leaving = false, focused = false }) {
  const writing = briefing.has(idea.id);
  // A written script or brief stays folded behind its button; one that has just been written opens itself.
  const [showBrief, setShowBrief] = useState(false);
  const wasWriting = useRef(writing);
  useEffect(() => {
    if (wasWriting.current && !writing && brief) setShowBrief(true);
    wasWriting.current = writing;
  }, [writing, brief]);
  const isStatic = idea.format === "static";
  const statics = idea.statics || [];
  const generatingStatic = generatingStatics.has(idea.id);
  const approved = idea.status === "approved" || idea.status === "sent_to_inspo";
  const rejected = idea.status === "rejected";
  const archived = idea.status === "archived";
  const productionId = productionKey(idea.productionNote);
  const production = PRODUCTION_NOTES[productionId];
  const seedName = isAnalysisIdea(idea) ? String(idea.referenceSource).replace(/^seed:\s*/i, "") : null;
  const scaleTest = isScaleTest(idea);
  const competitorGap = competitorGapOf(idea);
  const scaleTestHint = scaleTestOf(idea)
    ? `Scale test of ${scaleTestOf(idea)}. It beat its funnel stage on a small share of spend, so this gives it more to run on.`
    : "Built on an ad that beat its funnel stage on a small share of spend. This gives it more to run on.";
  const tags = ideaTags(idea);
  // What the concept is: beside the reference ad's creative when it builds on one.
  const description = idea.conceptDescription && <div className="csp-cc__field"><strong>Description</strong><p>{idea.conceptDescription}</p></div>;

  return (
    <article data-idea-id={idea.id} className={cn("csp-concept csp-cc", `tier-${idea.tier}`, approved && "is-approved", (rejected || archived) && "is-dismissed", leaving && "cs-card-leaving", focused && "is-focused")}>
      <header className="csp-cc__head">
        <h3>{idea.title}</h3>
        <div className="csp-tagrow">
          <span className={`csp-tag tier-${idea.tier}`}>{formatTier(idea.tier)}</span>
          {seedName && <span className="csp-tag is-plain" title={`Developed from the ad analysis idea "${seedName}"`}>From ad analysis gap</span>}
          {competitorGap && <span className="csp-tag is-plain" title={competitorGap}>From competitor gap</span>}
          {scaleTest && <span className="csp-tag is-plain" title={scaleTestHint}>Scale test</span>}
          {approved && <span className="csp-tag is-good"><CircleCheck />Starred</span>}
          {rejected && <span className="csp-tag is-plain">Dismissed</span>}
          {archived && <span className="csp-tag is-plain" title="Left pending for 4 weeks">Archived</span>}
        </div>
      </header>

      <div className="csp-cc__body">
        {idea.anchorAdId
          ? <AnchorAdLead idea={idea} onOpen={openAnchor} opening={openingAnchor === idea.id} disabled={Boolean(openingAnchor)} adAccountId={adAccountId}>{description}</AnchorAdLead>
          : description}
        {/* Full width, under the reference ad. */}
        {idea.hypothesis && (
          <dl className="csp-cc__why">
            <div><dt>Why this ad</dt><dd>{idea.hypothesis}</dd></div>
          </dl>
        )}
        {idea.whyNow && (
          <dl className="csp-cc__why">
            <div><dt>Why now</dt><dd>{idea.whyNow}</dd></div>
          </dl>
        )}
        {idea.suggestedAngle && <p className="csp-cc__angle"><strong>Angle</strong><span>{idea.suggestedAngle}</span></p>}
        {/* The same tags ads carry, so a concept reads like a row of the Strategy map. */}
        {tags.length > 0 && (
          <dl className="csp-cc__recipe">
            {tags.map((tag) => <div key={tag.key}><dt>{tag.label}</dt><dd>{tagLabel(tag.value)}</dd></div>)}
          </dl>
        )}

        <div className="csp-tagrow csp-cc__tags">
          {idea.format && <span className="csp-tag is-plain">{label(idea.format)}</span>}
          {idea.awarenessStage && <span className="csp-tag is-plain">{label(idea.awarenessStage)}</span>}
          {idea.targetPersona && <span className="csp-tag is-plain">{idea.targetPersona}</span>}
          {production && <span className={cn("csp-tag", PRODUCTION_TONE[productionId] || "is-plain")} title={production.hint}>{production.label}</span>}
        </div>

        <div className="csp-cc__actions">
          {isStatic && (
            <button type="button" className="csp-btn is-raised" onClick={() => makeStatic(idea.id)} disabled={generatingStatic}>
              {generatingStatic ? <Loader2 className="animate-spin" /> : <ImagePlus />}
              {generatingStatic ? "Generating…" : statics.length ? "New static" : "Generate static"}
            </button>
          )}
          <button type="button" className="csp-btn is-primary" onClick={() => makeBrief(idea.id, idea)} disabled={writing}>
            {writing ? <Loader2 className="animate-spin" /> : <ClipboardList />}
            {writing ? "Writing…" : isStatic ? (brief ? "Regenerate brief" : "Generate brief") : (brief ? "Regenerate script" : "Generate script")}
          </button>
          {brief && (
            <button type="button" className="csp-btn csp-cc__view" onClick={() => setShowBrief((open) => !open)} aria-expanded={showBrief}>
              <FileText />{showBrief ? "Hide" : "View"} {isStatic ? "brief" : "script"}
            </button>
          )}
          <span className="csp-cc__spacer" />
          {/* Kept together so they wrap as a pair. */}
          <ConceptDecision idea={idea} updating={updating} approve={approve} updateStatus={updateStatus} className="csp-cc__review" />
        </div>

        {isStatic && (generatingStatic || statics.length > 0) && <ConceptStatics statics={statics} generating={generatingStatic} />}
        {brief && showBrief && <FactWarnings brief={brief} className="csp-concept__warnings" />}
        {brief && showBrief && (
          <section className="csp-cc__brief csp-band-orange">
            <header className="csp-band"><FileText aria-hidden="true" />Brief and script</header>
            <Brief brief={brief} />
            {/* Briefs written before batches were recorded on the idea cannot be rated. */}
            {idea.sourceEvidence?.brief_batch_id && (
              <div className="csp-cc__rate">
                <BriefFeedback batchId={idea.sourceEvidence.brief_batch_id} itemIndex={0} />
                <span className="csp-hint">Thumbs and notes shape the next scripts.</span>
              </div>
            )}
          </section>
        )}
      </div>
    </article>
  );
}

PaperConceptCard.propTypes = {
  idea: PropTypes.object.isRequired,
  brief: PropTypes.object,
  briefing: PropTypes.instanceOf(Set).isRequired,
  generatingStatics: PropTypes.instanceOf(Set).isRequired,
  updating: PropTypes.string,
  approve: PropTypes.func.isRequired,
  updateStatus: PropTypes.func.isRequired,
  leaving: PropTypes.bool,
  focused: PropTypes.bool,
  makeBrief: PropTypes.func.isRequired,
  makeStatic: PropTypes.func.isRequired,
  openAnchor: PropTypes.func,
  openingAnchor: PropTypes.string,
  adAccountId: PropTypes.string,
};
