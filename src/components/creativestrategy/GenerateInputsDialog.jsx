// The one popup asked before a script, brief or static is written, wherever it
// is started from: an ad in Insights, a tracked brand's ad in Inspiration, a
// Strategy Map cell, a weekly idea. It opens with every field already filled
// in (from GET /generate/brief-defaults and the place it was opened from), so
// pressing Enter or Generate straight away works; each field can be changed
// first. Anything left on Auto or empty is not sent.
//
// A script or video brief shows: Based on, Persona, Format, Length, Goal (your
// own ad) or How to use this ad (an outside ad), Offer, Must say / Never say,
// Notes. A static shows Based on, Persona, Must say / Never say and Notes.
// The option lists and wording live in brief-inputs.js, shared with the
// Generate tab's form.
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Loader2, Sparkles, X } from "./icons";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { creativeApi } from "@/lib/creativeApi";
import {
  AUTO, EMPTY_DEFAULTS, FIELD_LABELS, MUST_SAY_HELP, MUST_SAY_PLACEHOLDER, NEVER_SAY_HELP, NEVER_SAY_PLACEHOLDER, NO_SOURCE, OFFER_MAX, OFFER_PLACEHOLDER,
  SILENT_STYLE_HINT, STYLE_OPTIONS, autoLengthLabel, goalHint, goalOptions, lengthOptions, linesOf, offerHint, loadBriefDefaults, remakeHint, remakeOptions, startingRemake,
} from "./brief-inputs";
import "./paper/generate.css";

const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/** The fields a static keeps; a script or video brief shows every field. */
const STATIC_FIELDS = new Set(["basedOn", "persona", "rules", "notes"]);

/**
 * `request` opens the popup (null closes it):
 *   title            the popup's heading
 *   kind             "video" | "script" | "static" (default "video"). `isStatic`
 *                    still works: a finished static made from an ad.
 *   referenceAdId    your own ad the result is built on        ┐ at most one;
 *   referenceFileId  an uploaded ad                            │ used to read
 *   competitorAdId   a tracked brand's ad (not yet prepared)   ┘ the defaults
 *   basedOn          the "Based on" line, when the caller words it itself
 *   sourcePersona    the persona saved on the source ad; preselected when it is one of the product's
 *   lockPersona      a persona name to preselect (still changeable), listed even when Research doesn't have it
 *   planned          true when the idea carries its own plan, so Auto length follows that
 *   hide             field keys to leave out: "basedOn", "persona", "style", "length", "goal", "remake", "offer", "rules", "notes"
 *   evidence         passed straight through to onConfirm
 * onConfirm gets { persona, notes, style, lengthSeconds, goal, remake, offer,
 * mustSay, neverSay, evidence }, each undefined when left on Auto or empty.
 */
export default function GenerateInputsDialog({ request, productId, onClose, onConfirm }) {
  const contentRef = useRef(null);
  return (
    <DialogPrimitive.Root open={Boolean(request)} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogPrimitive.Portal>
        {/* Above the ad drawer (z 51) it is opened from. */}
        <DialogPrimitive.Overlay className="cs-ad-drawer-overlay" style={{ zIndex: 60 }} />
        {/* Focus starts on the popup itself; the body moves it to Generate once everything is filled in. */}
        <DialogPrimitive.Content ref={contentRef} className="cs-comp-addmodal csp-scope csp-gn-ask is-inputs" style={{ zIndex: 61 }} aria-describedby={undefined}
          onOpenAutoFocus={(event) => { event.preventDefault(); contentRef.current?.focus(); }}>
          {/* Mounted fresh on every open, so nothing carries over from the last one. */}
          {request && <InputsBody request={request} productId={productId} onClose={onClose} onConfirm={onConfirm} contentRef={contentRef} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function InputsBody({ request, productId, onClose, onConfirm, contentRef }) {
  const kind = request.kind || (request.isStatic ? "static" : "video");
  const isStatic = kind === "static";
  // A finished static made from an ad (not a static brief): it keeps the ad's layout.
  const fromAdImage = Boolean(request.isStatic);
  const sourcePersona = request.sourcePersona || "";
  const lockPersona = typeof request.lockPersona === "string" ? request.lockPersona : "";
  const referenceAdId = request.referenceAdId || null;
  const referenceFileId = request.referenceFileId || null;
  const competitorAdId = request.competitorAdId || null;
  const hasReference = Boolean(referenceAdId || referenceFileId || competitorAdId);
  const hideKey = (request.hide || []).join(",");
  const hidden = new Set(hideKey ? hideKey.split(",") : []);
  const shows = (key) => !hidden.has(key) && (!isStatic || STATIC_FIELDS.has(key));
  const wantsPersona = shows("persona");

  const [personas, setPersonas] = useState(null); // null while loading
  const [defaults, setDefaults] = useState(null); // null while loading
  const [persona, setPersona] = useState("");
  const [style, setStyle] = useState(AUTO);
  const [length, setLength] = useState(AUTO);
  const [goal, setGoal] = useState(AUTO);
  const [remake, setRemake] = useState(startingRemake(null));
  const [offer, setOffer] = useState("");
  const [mustSay, setMustSay] = useState("");
  const [neverSay, setNeverSay] = useState("");
  const [notes, setNotes] = useState("");
  // Fields the user changed while the defaults were still loading keep their value.
  const touched = useRef({});
  const submitRef = useRef(null);
  const edit = (key, set) => (event) => { touched.current[key] = true; set(event.target.value); };

  useEffect(() => {
    let live = true;
    setPersonas(null); setDefaults(null);
    if (wantsPersona && productId) {
      creativeApi.getResearch(productId)
        .then((response) => {
          const found = response.intel?.personas?.personas || (Array.isArray(response.intel?.personas) ? response.intel.personas : []);
          const names = found.map((item) => item.name || item.label).filter(Boolean);
          // A persona the popup was opened for is offered even when Research doesn't list it (one found in the ads).
          if (live) setPersonas(lockPersona && !names.some((name) => same(name, lockPersona)) ? [lockPersona, ...names] : names);
        })
        .catch(() => { if (live) setPersonas(lockPersona ? [lockPersona] : []); });
    } else {
      setPersonas(lockPersona && wantsPersona ? [lockPersona] : []);
    }

    // A static has none of the fields the defaults fill.
    if (isStatic) setDefaults(EMPTY_DEFAULTS);
    else loadBriefDefaults(productId, { referenceAdId, referenceFileId, competitorAdId }).then((found) => { if (live) setDefaults(found); });
    return () => { live = false; };
  }, [productId, lockPersona, wantsPersona, isStatic, referenceAdId, referenceFileId, competitorAdId]);

  // The persona to start on: the one the popup was opened for, else the source ad's.
  const adPersona = sourcePersona || (referenceAdId && defaults?.persona) || "";
  const startPersona = lockPersona || sourcePersona || defaults?.persona || "";
  useEffect(() => {
    if (personas === null || touched.current.persona) return;
    setPersona(personas.find((name) => same(name, startPersona)) || "");
  }, [personas, startPersona]);

  // What the defaults fill in, unless the field was already changed.
  useEffect(() => {
    if (!defaults) return;
    if (!touched.current.style) setStyle(defaults.style || AUTO);
    if (!touched.current.remake) setRemake(startingRemake(defaults));
    if (!touched.current.offer) setOffer(defaults.offer || "");
  }, [defaults]);

  const ready = personas !== null && defaults !== null;
  // Enter starts it: once everything is filled in, Generate has the focus unless a field already does.
  useEffect(() => {
    if (!ready) return;
    const active = document.activeElement;
    if (!active || active === document.body || active === contentRef.current) submitRef.current?.focus();
  }, [ready, contentRef]);

  const found = defaults || EMPTY_DEFAULTS;
  const showGoal = shows("goal") && found.goals.length > 0;
  const showRemake = shows("remake") && !showGoal && found.remakeModes.length > 0;
  const goalLines = showGoal ? goalHint(found, goal) : [];
  const remakeNote = showRemake ? remakeHint(found, remake) : null;
  const silentSource = found.style === "text_only" && style === "text_only";
  const basedOn = request.basedOn || found.basedOn?.name || (hasReference && !defaults ? null : hasReference ? "This ad" : NO_SOURCE);
  const fromAd = persona && same(persona, adPersona);
  const fromLock = persona && lockPersona && same(persona, lockPersona);
  const what = fromAdImage ? "static's copy" : kind === "script" ? "script" : "brief";

  const optionalCount = [wantsPersona, shows("rules"), shows("notes")].filter(Boolean).length;
  const intro = fromAdImage
    ? `${optionalCount === 2 ? "Both are" : "Everything is"} optional. The static keeps this ad's layout and concept, in your brand's style, unless your notes ask for a different layout.`
    : isStatic ? `Everything here is optional.${hasReference ? " The ad stays the reference either way." : ""}`
      : `Everything is filled in for you. Change what you like, or just press Generate.${hasReference ? " The ad stays the reference either way." : ""}`;

  const submit = (event) => {
    event.preventDefault();
    if (!ready) return;
    onConfirm({
      persona: wantsPersona ? persona || undefined : undefined,
      notes: shows("notes") ? notes.trim() || undefined : undefined,
      style: shows("style") && style !== AUTO ? style : undefined,
      lengthSeconds: shows("length") && length !== AUTO ? Number(length) : undefined,
      goal: showGoal && goal !== AUTO ? goal : undefined,
      remake: showRemake ? remake : undefined,
      offer: shows("offer") ? offer.trim() || undefined : undefined,
      mustSay: shows("rules") ? linesOf(mustSay) : undefined,
      neverSay: shows("rules") ? linesOf(neverSay) : undefined,
      evidence: request.evidence || undefined,
    });
  };

  const select = (value, onChange, options) => (
    <select className="csp-input" value={value} onChange={onChange}>
      {options.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
    </select>
  );

  return (
    <>
          <header className="csp-gn-ask__head">
            <div className="min-w-0">
              <DialogPrimitive.Title className={undefined}>{request.title || "Generate from this ad"}</DialogPrimitive.Title>
              <p className="csp-hint">{intro}</p>
            </div>
            <DialogPrimitive.Close className="csp-icon-btn" aria-label="Close"><X className="h-4 w-4" /></DialogPrimitive.Close>
          </header>
          <form onSubmit={submit} className={undefined}>
            <div className="csp-gn-ask__fields">
              {shows("basedOn") && (
                <p className="csp-gn-ask__source">
                  <span className="csp-label">{FIELD_LABELS.basedOn}</span>
                  {basedOn ? <span title={basedOn}>{basedOn}</span> : <span><Loader2 className="h-3 w-3 animate-spin" /></span>}
                </p>
              )}

              {wantsPersona && (
                <label className="csp-field">
                  <span className="csp-label">{FIELD_LABELS.persona}</span>
                  {personas === null ? (
                    <span className="csp-hint"><Loader2 className="h-3 w-3 animate-spin" />Loading personas…</span>
                  ) : (
                    <select className="csp-input" value={persona} onChange={edit("persona", setPersona)}>
                      <option value="">Auto (the writer picks)</option>
                      {personas.map((name) => <option key={name} value={name}>{name}{same(name, adPersona) ? " (this ad's persona)" : ""}</option>)}
                    </select>
                  )}
                  <span className="csp-hint">
                    {personas?.length === 0 ? "No personas yet for this product. Run Research to pick one here."
                      : fromAd ? "Taken from this ad. Pick another to test the same idea on someone else."
                        : fromLock ? "Taken from where you started. Pick another to write it for someone else."
                          : persona ? `The ${what} will be written for this persona only.`
                            : "Leave on Auto and the writer chooses from this product's personas."}
                  </span>
                </label>
              )}

              {(shows("style") || shows("length")) && (
                <div className="csp-gn-ask__row">
                  {shows("style") && (
                    <label className="csp-field">
                      <span className="csp-label">{FIELD_LABELS.style}</span>
                      {select(style, edit("style", setStyle), STYLE_OPTIONS)}
                    </label>
                  )}
                  {shows("length") && (
                    <label className="csp-field">
                      <span className="csp-label">{FIELD_LABELS.length}</span>
                      {select(length, edit("length", setLength), lengthOptions(found.lengthSeconds, autoLengthLabel(showGoal ? goal : null, Boolean(request?.planned))))}
                    </label>
                  )}
                  {shows("style") && silentSource && <span className="csp-hint is-wide">{SILENT_STYLE_HINT}</span>}
                </div>
              )}

              {showGoal && (
                <label className="csp-field">
                  <span className="csp-label">{FIELD_LABELS.goal}</span>
                  {select(goal, edit("goal", setGoal), goalOptions(found))}
                  {goalLines.length > 0 && <span className="csp-hint is-lines">{goalLines.map((line, index) => <span key={index}>{line}</span>)}</span>}
                </label>
              )}
              {showRemake && (
                <label className="csp-field">
                  <span className="csp-label">{FIELD_LABELS.remake}</span>
                  {select(remake, edit("remake", setRemake), remakeOptions(found))}
                  {remakeNote && <span className="csp-hint">{remakeNote}</span>}
                </label>
              )}

              {shows("offer") && (
                <label className="csp-field">
                  <span className="csp-label">{FIELD_LABELS.offer}</span>
                  <input type="text" className="csp-input" maxLength={OFFER_MAX} value={offer} onChange={edit("offer", setOffer)} placeholder={OFFER_PLACEHOLDER} />
                  {offerHint(found) && <span className="csp-hint">{offerHint(found)}</span>}
                </label>
              )}

              {shows("rules") && (
                <div className="csp-gn-ask__row">
                  <label className="csp-field">
                    <span className="csp-label">{FIELD_LABELS.mustSay}</span>
                    <textarea rows={2} value={mustSay} onChange={(event) => setMustSay(event.target.value)} className="csp-textarea" placeholder={MUST_SAY_PLACEHOLDER} />
                    <span className="csp-hint">{MUST_SAY_HELP}</span>
                  </label>
                  <label className="csp-field">
                    <span className="csp-label">{FIELD_LABELS.neverSay}</span>
                    <textarea rows={2} value={neverSay} onChange={(event) => setNeverSay(event.target.value)} className="csp-textarea" placeholder={NEVER_SAY_PLACEHOLDER} />
                    <span className="csp-hint">{NEVER_SAY_HELP}</span>
                  </label>
                </div>
              )}

              {shows("notes") && (
                <label className="csp-field">
                  <span className="csp-label">{FIELD_LABELS.notes}</span>
                  <textarea rows={isStatic ? 3 : 2} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} className="csp-textarea"
                    placeholder={fromAdImage ? "e.g. mention the bundle offer, show a woman in her 40s, keep the headline short"
                      : hasReference ? "Anything the writer should know: what to keep, what to change, an offer to mention…"
                        : "Anything the writer should know: what to lean into, what to avoid…"} />
                </label>
              )}
            </div>
            <div className="csp-dialog__actions">
              {!ready && <span className="csp-hint csp-gn-ask__wait"><Loader2 className="h-3 w-3 animate-spin" />Filling in the details…</span>}
              <button type="button" className="csp-btn is-quiet" onClick={onClose}>Cancel</button>
              <button ref={submitRef} type="submit" className="cs-primary-button" disabled={!ready}><Sparkles className="h-4 w-4" />Generate</button>
            </div>
          </form>
    </>
  );
}

const idType = PropTypes.oneOfType([PropTypes.string, PropTypes.number]);
const requestShape = PropTypes.shape({
  title: PropTypes.string, kind: PropTypes.oneOf(["video", "script", "static"]), isStatic: PropTypes.bool,
  referenceAdId: idType, referenceFileId: idType, competitorAdId: idType,
  basedOn: PropTypes.string, sourcePersona: PropTypes.string, lockPersona: PropTypes.string,
  hide: PropTypes.arrayOf(PropTypes.string), evidence: PropTypes.string, planned: PropTypes.bool,
});
GenerateInputsDialog.propTypes = { request: requestShape, productId: PropTypes.string, onClose: PropTypes.func.isRequired, onConfirm: PropTypes.func.isRequired };
InputsBody.propTypes = { request: requestShape.isRequired, productId: PropTypes.string, onClose: PropTypes.func.isRequired, onConfirm: PropTypes.func.isRequired, contentRef: PropTypes.object.isRequired };
