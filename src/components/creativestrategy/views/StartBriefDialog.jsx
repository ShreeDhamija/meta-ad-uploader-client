/**
 * "Start new brief" (Generate → Briefs): what a brief or script is written from,
 * in one popup. One form for everything text-based. Video briefs, scripts and
 * static briefs share the concept-led pipeline (pick a concept, then write it);
 * UGC is a different document: a brief for an outside creator who will film new
 * footage. The choices are kept while the page stays open.
 */
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { RUN_OPERATIONS } from "../run-model-operations";
import { ReferenceAdField } from "./ReferenceAdPicker";
import { StartAdvanced, StartDialog, StartField, StartNumber, StartSection, StartSelect, useProductPersonas } from "./StartDialog";
// The video format, length, goal and offer choices (and their wording) are shared with the Generate popup.
import {
  AUTO, EMPTY_DEFAULTS, FIELD_LABELS, LENGTH_HELP, MUST_SAY_HELP, MUST_SAY_PLACEHOLDER, NEVER_SAY_HELP, NEVER_SAY_PLACEHOLDER, OFFER_MAX, OFFER_PLACEHOLDER,
  SILENT_STYLE_HINT, STYLE_HELP, STYLE_OPTIONS, autoLengthLabel, goalHintText, goalOptions, lengthOptions, linesOf, offerHint, loadBriefDefaults, remakeHint, remakeOptions, startingRemake,
} from "../brief-inputs";

const TYPES = [
  { key: "video", label: "Video brief", noun: "video brief" },
  { key: "script", label: "Video script", noun: "video script" },
  { key: "static", label: "Static brief", noun: "static brief" },
  { key: "ugc", label: "UGC creator brief", noun: "UGC brief" },
];
const TYPE_HELP = {
  video: "A brief for an editor: a concept, three opening hooks and a shot-by-shot script (what is seen, said and shown on screen), optionally built on a reference ad.",
  script: "A script ready to film: three opening hooks, the read-aloud script and a shot table, optionally built on a reference ad.",
  static: "A concept, headlines and on-image copy with visual direction, ready for a designer or Generate → Statics.",
  ugc: "A brief to hand an outside creator who will film new footage: who they're talking to, hook ideas, talking points with shots, your top videos and shoot requirements. Written for one persona.",
};
const BEST_OF_OPTIONS = [{ key: "off", label: "Off" }, { key: "on", label: "On" }];
// Best of 3 writes three scripts per concept, so it runs for up to this many concepts at a time.
const BEST_OF_MAX_COUNT = 3;
/** The most a notes or direction box takes (the server keeps the same limit on what is typed). */
const NOTES_MAX = 1000;

/**
 * `blocked` is the page's own reason a run cannot start now. `onRun(inputs)` starts the run with
 * these inputs and resolves to an error message, or null once it has started.
 */
export default function StartBriefDialog({ open, onClose, productId, clientId, models, busy = false, blocked = null, onRun }) {
  const [format, setFormat] = useState("video");
  const [reference, setReference] = useState(null);
  const [count, setCount] = useState(1);
  const [persona, setPersona] = useState("");
  const personas = useProductPersonas(productId);
  const [notes, setNotes] = useState("");
  const [lengthSeconds, setLengthSeconds] = useState(AUTO);
  // The video format (talking head, screen demo…), the goal for a new version of your
  // own ad, how an outside ad is used, and the offer line.
  const [style, setStyle] = useState(AUTO);
  const [goal, setGoal] = useState(AUTO);
  const [remake, setRemake] = useState(startingRemake(null));
  const [offer, setOffer] = useState("");
  // Best of 3 (off unless chosen): three scripts per concept, and a reviewer model keeps one.
  const [bestOf, setBestOf] = useState("off");
  // What a script or video brief starts from (GET /generate/brief-defaults); everything on Auto until it answers.
  const [defaults, setDefaults] = useState(EMPTY_DEFAULTS);
  // A format the user set is kept when the defaults change.
  const styleTouched = useRef(false);
  const [mustSay, setMustSay] = useState("");
  const [neverSay, setNeverSay] = useState("");
  const [starting, setStarting] = useState(false);
  const [runError, setRunError] = useState(null);
  useEffect(() => { if (open) setRunError(null); }, [open]);

  const isUgc = format === "ugc";
  // A script runs the same pipeline as a video brief, so the two take the same inputs.
  const isVideoLike = format === "video" || format === "script";
  const referenceKind = isVideoLike && reference ? reference.kind : null;
  const referenceId = isVideoLike && reference ? reference.id : null;
  // Goal: a new version of your own ad. How to use this ad: an upload or a tracked brand's ad.
  const showGoal = Boolean(referenceId) && referenceKind !== "upload" && defaults.goals.length > 0;
  const showRemake = referenceKind === "upload" && defaults.remakeModes.length > 0;

  useEffect(() => {
    setDefaults(EMPTY_DEFAULTS);
    // A new reference starts its goal from Auto again, and drops the format the last reference filled in
    // (at once, so a Generate pressed before the new defaults arrive never sends the old one).
    setGoal(AUTO);
    if (!styleTouched.current) setStyle(AUTO);
    if (!productId || !isVideoLike) return undefined;
    let live = true;
    loadBriefDefaults(productId, referenceId ? (referenceKind === "upload" ? { referenceFileId: referenceId } : { referenceAdId: referenceId }) : {})
      .then((found) => {
        if (!live) return;
        setDefaults(found);
        setRemake(startingRemake(found));
        if (!styleTouched.current) setStyle(found.style || AUTO);
      });
    return () => { live = false; };
  }, [productId, isVideoLike, referenceKind, referenceId]);

  const reason = blocked
    || (personas === null ? "Loading personas…" : null)
    || (isUgc && !persona ? (personas.length ? "A UGC brief is written for one person. Pick a persona." : "No personas yet. Run Research for this product first.") : null);

  const submit = async () => {
    if (reason || starting) return;
    setStarting(true); setRunError(null);
    const error = await onRun({
      format,
      count: isUgc ? 1 : count,
      persona: persona || undefined,
      notes: notes || undefined,
      ...(isVideoLike && lengthSeconds !== AUTO ? { lengthSeconds: Number(lengthSeconds) } : {}),
      ...(isVideoLike && style !== AUTO ? { style } : {}),
      ...(showGoal && goal !== AUTO ? { goal } : {}),
      ...(showRemake ? { remake } : {}),
      ...(isVideoLike && offer.trim() ? { offer: offer.trim() } : {}),
      ...(isVideoLike && bestOf === "on" && count <= BEST_OF_MAX_COUNT ? { bestOf: 3 } : {}),
      mustSay: linesOf(mustSay),
      neverSay: linesOf(neverSay),
      ...(referenceId ? (referenceKind === "upload" ? { referenceFileId: referenceId } : { referenceAdId: referenceId }) : {}),
    });
    setStarting(false);
    if (error) { setRunError(error); return; }
    onClose();
  };

  const noun = TYPES.find((item) => item.key === format).noun;
  const submitLabel = isUgc ? "Generate UGC brief" : `Generate ${count} ${noun}${count === 1 ? "" : "s"}`;
  const countHelp = count > 1 ? (isVideoLike && reference ? "Each one is a different take on the reference ad." : format === "script" ? "Each script uses a different hook, arc and proof." : "Each one gets a different concept, and none repeat what this product already has.") : null;
  const personaOptions = [{ key: AUTO, label: isUgc ? "Choose a persona" : "Auto" }, ...(personas || []).map((name) => ({ key: name, label: name }))];
  const offerNote = offerHint(defaults, showGoal ? goal : null);

  return (
    <StartDialog open={open} onClose={onClose} title="Start new brief" reason={reason} error={runError} submitLabel={submitLabel} submitting={starting} onSubmit={submit}>
      <StartSection title="What to make">
        {/* "Type" is what gets written; "Format" below is how the video is made (the popup's word for it). */}
        <StartField label="Type" hint={TYPE_HELP[format]}>
          <StartSelect label="Type" value={format} onChange={setFormat} options={TYPES} />
        </StartField>
        {isVideoLike && <ReferenceAdField value={reference} onChange={setReference} productId={productId} clientId={clientId} disabled={busy || starting} />}
        {!isUgc && (
          <StartField label="How many" hint={countHelp}>
            <StartNumber label="How many" value={count} min={1} max={8} onChange={setCount} />
          </StartField>
        )}
      </StartSection>

      <StartSection title="Who it's for">
        <StartField label={isUgc ? "Persona (required)" : FIELD_LABELS.persona}>
          <StartSelect label={FIELD_LABELS.persona} value={persona || AUTO} onChange={(value) => setPersona(value === AUTO ? "" : value)} options={personaOptions} disabled={personas === null} />
        </StartField>
      </StartSection>

      {isVideoLike && (
        <StartSection title="Video">
          <div className="csp-gn-ask__row">
            <StartField label={FIELD_LABELS.style}>
              <StartSelect label={FIELD_LABELS.style} value={style} onChange={(value) => { styleTouched.current = true; setStyle(value); }} options={STYLE_OPTIONS} />
            </StartField>
            <StartField label={FIELD_LABELS.length}>
              <StartSelect label={FIELD_LABELS.length} value={lengthSeconds} onChange={setLengthSeconds} options={lengthOptions(defaults.lengthSeconds, autoLengthLabel(showGoal ? goal : null))} />
            </StartField>
            <span className="csp-hint is-wide">{defaults.style === "text_only" && style === "text_only" ? SILENT_STYLE_HINT : STYLE_HELP} {LENGTH_HELP}</span>
          </div>
          {showGoal && (
            <StartField label={FIELD_LABELS.goal} hint={goalHintText(defaults, goal)}>
              <StartSelect label={FIELD_LABELS.goal} value={goal} onChange={setGoal} options={goalOptions(defaults)} />
            </StartField>
          )}
          {showRemake && (
            <StartField label={FIELD_LABELS.remake} hint={remakeHint(defaults, remake)}>
              <StartSelect label={FIELD_LABELS.remake} value={remake} onChange={setRemake} options={remakeOptions(defaults)} />
            </StartField>
          )}
          <StartField label={FIELD_LABELS.offer} optional text hint={offerNote}>
            <input type="text" className="csp-input" maxLength={OFFER_MAX} value={offer} onChange={(event) => setOffer(event.target.value)} placeholder={OFFER_PLACEHOLDER} />
          </StartField>
        </StartSection>
      )}

      <StartSection title="Wording">
        <StartField label={isUgc ? "Notes for the creator brief" : "Direction"} optional text count={notes ? `${notes.length}/${NOTES_MAX}` : null}>
          <textarea rows={2} className="csp-textarea" maxLength={NOTES_MAX} value={notes} onChange={(event) => setNotes(event.target.value)}
            placeholder={isUgc ? "e.g. lean into the travel use case; no gym footage" : "e.g. lean into the new bundle offer"} />
        </StartField>
        <div className="csp-gn-ask__row">
          <StartField label={FIELD_LABELS.mustSay} optional text hint={MUST_SAY_HELP}>
            <textarea rows={2} className="csp-textarea" value={mustSay} onChange={(event) => setMustSay(event.target.value)} placeholder={MUST_SAY_PLACEHOLDER} />
          </StartField>
          <StartField label={FIELD_LABELS.neverSay} optional text hint={NEVER_SAY_HELP}>
            <textarea rows={2} className="csp-textarea" value={neverSay} onChange={(event) => setNeverSay(event.target.value)} placeholder={NEVER_SAY_PLACEHOLDER} />
          </StartField>
        </div>
      </StartSection>

      <StartAdvanced models={models} operations={RUN_OPERATIONS.brief} disabled={busy || starting}>
        {isVideoLike && (
          <StartField label="Best of 3" hint={bestOf === "on" && count > BEST_OF_MAX_COUNT
            ? `Best of 3 runs for up to ${BEST_OF_MAX_COUNT} concepts at a time. With ${count} chosen, this run writes one script per concept.`
            : "Off: one script per concept. On: three are written for each concept and a reviewer model keeps the one it scores highest. About three times the cost per concept, and slower."}>
            <StartSelect label="Best of 3" value={bestOf} onChange={setBestOf} options={BEST_OF_OPTIONS} />
          </StartField>
        )}
      </StartAdvanced>
    </StartDialog>
  );
}

StartBriefDialog.propTypes = {
  open: PropTypes.bool.isRequired, onClose: PropTypes.func.isRequired, productId: PropTypes.string, clientId: PropTypes.string,
  models: PropTypes.object.isRequired, busy: PropTypes.bool, blocked: PropTypes.string, onRun: PropTypes.func.isRequired,
};
