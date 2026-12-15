// One weekly concept in the "paper" look, shown in full: a tinted heading with
// its type, the idea and its reasoning, tags, the ad it builds on, then the
// generate and review actions. Weekly Strategy and Summary both use it, so a
// concept reads the same in both places.
import PropTypes from "prop-types";
import { CircleCheck, CircleX, ClipboardList, FileText, ImagePlus, Loader2, RotateCcw } from "../icons";
import { cn } from "@/lib/utils";
import { FactWarnings } from "../FactWarnings";
import { AnchorAdRow, Brief, ConceptStatics, PRODUCTION_NOTES, formatTier, ideaTags, isAnalysisIdea, isScaleTest, productionKey, scaleTestOf, tagLabel } from "../views/weekly-parts";
// The card's own additions live in the Weekly stylesheet; Summary shows the card too.
import "./weekly.css";

const PRODUCTION_TONE = { edit_only: "is-good", partial_reshoot: "is-video", new_shoot: "is-warn" };
const label = (value) => String(value).replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());

export default function PaperConceptCard({ idea, brief, briefing, generatingStatics, updating, approve, updateStatus, makeBrief, makeStatic, openAnchor = null, openingAnchor = null, adAccountId = null }) {
  const writing = briefing.has(idea.id);
  const isStatic = idea.format === "static";
  const statics = idea.statics || [];
  const generatingStatic = generatingStatics.has(idea.id);
  const approved = idea.status === "approved" || idea.status === "sent_to_inspo";
  const rejected = idea.status === "rejected";
  const archived = idea.status === "archived";
  const approving = updating === `${idea.id}:approved`;
  const rejecting = updating === `${idea.id}:rejected`;
  const resetting = updating === `${idea.id}:pending`;
  const busy = Boolean(updating);
  const productionId = productionKey(idea.productionNote);
  const production = PRODUCTION_NOTES[productionId];
  const seedName = isAnalysisIdea(idea) ? String(idea.referenceSource).replace(/^seed:\s*/i, "") : null;
  const scaleTest = isScaleTest(idea);
  const scaleTestHint = scaleTestOf(idea)
    ? `Scale test of ${scaleTestOf(idea)}. It beat its funnel stage on a small share of spend, so this gives it more to run on.`
    : "Built on an ad that beat its funnel stage on a small share of spend. This gives it more to run on.";
  const tags = ideaTags(idea);

  return (
    <article className={cn("csp-concept csp-cc", `tier-${idea.tier}`, approved && "is-approved", (rejected || archived) && "is-dismissed")}>
      <header className="csp-cc__head">
        <h3>{idea.title}</h3>
        <div className="csp-tagrow">
          <span className={`csp-tag tier-${idea.tier}`}>{formatTier(idea.tier)}</span>
          {seedName && <span className="csp-tag is-plain" title={`Developed from the ad analysis idea "${seedName}"`}>From ad analysis gap</span>}
          {scaleTest && <span className="csp-tag is-plain" title={scaleTestHint}>Scale test</span>}
          {approved && <span className="csp-tag is-good"><CircleCheck />Approved</span>}
          {rejected && <span className="csp-tag is-plain">Dismissed</span>}
          {archived && <span className="csp-tag is-plain" title="Left pending for 4 weeks">Archived</span>}
        </div>
      </header>

      <div className="csp-cc__body">
        {idea.conceptDescription && <div className="csp-cc__field"><strong>Description</strong><p>{idea.conceptDescription}</p></div>}
        {idea.hypothesis && (
          <dl className="csp-cc__why">
            <div><dt>Why this ad</dt><dd>{idea.hypothesis}</dd></div>
          </dl>
        )}
        {idea.suggestedAngle && <p className="csp-cc__angle"><strong>Angle</strong><span>{idea.suggestedAngle}</span></p>}
        {/* The same tags ads carry, so a concept reads like a row of the Strategy map. */}
        {tags.length > 0 && (
          <dl className="csp-cc__recipe">
            {tags.map((tag) => <div key={tag.key}><dt>{tag.label}</dt><dd>{tagLabel(tag.value)}</dd></div>)}
          </dl>
        )}
        {idea.whyNow && (
          <dl className="csp-cc__why">
            <div><dt>Why now</dt><dd>{idea.whyNow}</dd></div>
          </dl>
        )}

        <div className="csp-tagrow csp-cc__tags">
          {idea.format && <span className="csp-tag is-plain">{label(idea.format)}</span>}
          {idea.awarenessStage && <span className="csp-tag is-plain">{label(idea.awarenessStage)}</span>}
          {idea.targetPersona && <span className="csp-tag is-plain">{idea.targetPersona}</span>}
          {production && <span className={cn("csp-tag", PRODUCTION_TONE[productionId] || "is-plain")} title={production.hint}>{production.label}</span>}
        </div>

        <AnchorAdRow idea={idea} onOpen={openAnchor} opening={openingAnchor === idea.id} disabled={Boolean(openingAnchor)} adAccountId={adAccountId} />

        <div className="csp-cc__actions">
          {isStatic && (
            <button type="button" className="csp-btn is-raised" onClick={() => makeStatic(idea.id)} disabled={generatingStatic}>
              {generatingStatic ? <Loader2 className="animate-spin" /> : <ImagePlus />}
              {generatingStatic ? "Generating…" : statics.length ? "New static" : "Generate static"}
            </button>
          )}
          <button type="button" className="csp-btn is-primary" onClick={() => makeBrief(idea.id)} disabled={writing}>
            {writing ? <Loader2 className="animate-spin" /> : <ClipboardList />}
            {writing ? "Writing…" : isStatic ? (brief ? "Regenerate brief" : "Generate brief") : (brief ? "Regenerate script" : "Generate script")}
          </button>
          <span className="csp-cc__spacer" />
          {/* Kept together so they wrap as a pair. */}
          <div className="csp-cc__review">
            {!approved && (
              <button type="button" className="csp-btn is-raised is-good" onClick={() => approve(idea.id)} disabled={busy}>
                {approving ? <Loader2 className="animate-spin" /> : <CircleCheck />}
                Approve
              </button>
            )}
            {!rejected && (
              <button type="button" className="csp-btn is-raised is-bad" onClick={() => updateStatus(idea.id, "rejected")} disabled={busy}>
                {rejecting ? <Loader2 className="animate-spin" /> : <CircleX />}
                Dismiss
              </button>
            )}
            {(approved || rejected || archived) && (
              <button type="button" className="csp-btn is-quiet" onClick={() => updateStatus(idea.id, "pending")} disabled={busy}>
                {resetting ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                {archived ? "Restore" : "Reset"}
              </button>
            )}
          </div>
        </div>

        {isStatic && (generatingStatic || statics.length > 0) && <ConceptStatics statics={statics} generating={generatingStatic} />}
        {brief && <FactWarnings brief={brief} className="csp-concept__warnings" />}
        {brief && (
          <section className="csp-cc__brief csp-band-orange">
            <header className="csp-band"><FileText aria-hidden="true" />Brief and script</header>
            <Brief brief={brief} />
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
  makeBrief: PropTypes.func.isRequired,
  makeStatic: PropTypes.func.isRequired,
  openAnchor: PropTypes.func,
  openingAnchor: PropTypes.string,
  adAccountId: PropTypes.string,
};
