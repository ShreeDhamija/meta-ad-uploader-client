// What can be done with a list of generated statics, wherever the list is shown (the Generate
// gallery, a mix's popup): rate one, or select several and launch, download or delete them (a mix's
// popup can also move them to the gallery). The list itself stays with the caller.
/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import pLimit from "p-limit";
import { Download, Loader2, Plus, Rocket, Trash2 } from "../icons";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { creativeApi } from "@/lib/creativeApi";
import { cn } from "@/lib/utils";
// Imported with the page, not on demand: after a deploy an open tab would ask for a chunk that no longer exists.
import { downloadGeneratedImages } from "../downloadGeneratedImages";

// An ad and its edits. versions[0] is the original; each edit follows in order.
export const versionsOf = (item) => (item.versions?.length ? item.versions : [item]);
/** The version a card shows: the one picked in the expanded view, else the latest. */
export const shownVersion = (item, pick) => {
  const versions = versionsOf(item);
  return versions.find((version) => version.id === pick?.[item.id]) || versions[versions.length - 1];
};

/**
 * `items` / `setItems`: the list the actions work on. `versionPick`: which version each card shows.
 * `brand`: the account the launcher opens with. `names`: { brand, product, formatNames } for the
 * download file names; `productNameOf(item)` names an ad's own product when the list spans several.
 * `onDeleted(ids)` runs after ads were deleted (a Set of their ids). `onRelease(chosen)`, when given,
 * adds an "Add to gallery" action: it moves the chosen ads out of the list (a mix) and throws on failure.
 * `onError(message | null)` reports a failure. `resetKey`: when it changes, the selection and any work in progress are dropped.
 */
export function useStaticActions({ items, setItems, versionPick, brand = null, names, productNameOf = null, onDeleted = null, onRelease = null, onError, resetKey }) {
  const bulkSession = useRef(0);
  const [bulkAction, setBulkAction] = useState(null);
  const [selectedImages, setSelectedImages] = useState(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState(0);
  const [bulkMessage, setBulkMessage] = useState("");
  // The download or delete in progress: { action, total }, for the status line.
  const [working, setWorking] = useState(null);
  // Waiting for a yes: the ids of the ads to launch.
  const [launching, setLaunching] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    setBulkAction(null);
    setSelectedImages(new Set());
    setBulkBusy(false);
    setBulkMessage("");
    setLaunching(null);
    return () => { bulkSession.current += 1; };
  }, [resetKey]);

  // A rating belongs to one version of an ad (the original or an edit).
  // A thumb saves at once; the note (optional, from the popup) follows. Both
  // shape later statics for this product (the backend's feedback block).
  // `rating` null removes your reaction and its note.
  const rate = async (id, rating, note) => {
    try {
      if (rating) await creativeApi.rateGenerated(id, rating, note); else await creativeApi.unrateGenerated(id);
      const patch = rating ? { myRating: rating, ...(note !== undefined ? { myNote: note || null } : {}) } : { myRating: null, myNote: null };
      setItems((current) => current.map((item) => ({
        ...item,
        ...(item.id === id ? patch : {}),
        ...(item.versions ? { versions: item.versions.map((version) => (version.id === id ? { ...version, ...patch } : version)) } : {}),
      })));
      return true;
    } catch (error) { onError(error.message); return false; }
  };

  const toggleImage = (id) => setSelectedImages((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // Opens the launcher with the chosen images (what each card shows) and this account selected.
  const launch = () => {
    const ids = new Set(launching || []);
    const creativeImages = items.filter((item) => ids.has(item.id)).map((item, index) => {
      const version = shownVersion(item, versionPick);
      const ratio = (version.briefMeta || item.briefMeta)?.aspect_ratio?.replace(":", "x");
      return { id: version.id, name: [item.formatSlug || "generated-ad", ratio, index + 1].filter(Boolean).join("-") };
    });
    setLaunching(null);
    if (!creativeImages.length) return;
    navigate("/", { state: { creativeImages, adAccountId: brand?.metaAdAccountId || undefined } });
  };

  // Download or delete `chosen`.
  const perform = async (action, chosen) => {
    if (!chosen.length || bulkBusy) return;
    const session = bulkSession.current;
    const isCurrent = () => session === bulkSession.current;
    setBulkBusy(true);
    setWorking({ action, total: chosen.length });
    setBulkProgress(0);
    setBulkMessage("");
    onError(null);
    try {
      let failures;
      if (action === "download") {
        // Download what each card shows; report a failure against the ad itself.
        // The file names use the ad's format and headline (or persona), which a version may not carry itself.
        const shown = chosen.map((item) => {
          const version = shownVersion(item, versionPick);
          return {
            ...version,
            briefMeta: version.briefMeta || item.briefMeta,
            formatSlug: version.formatSlug || item.formatSlug,
            headline: version.headline || item.headline,
            persona: version.persona || item.persona,
            angle: version.angle || item.angle,
            productName: productNameOf?.(item) || undefined,
            adId: item.id,
          };
        });
        failures = (await downloadGeneratedImages(shown, (count) => { if (isCurrent()) setBulkProgress(count); }, isCurrent, names))
          .map((failure) => ({ ...failure, id: shown.find((version) => version.id === failure.id)?.adId || failure.id }));
      } else {
        const limit = pLimit(4);
        const results = await Promise.all(chosen.map((item) => limit(async () => {
          try { await creativeApi.deleteGenerated(item.id); return { id: item.id }; }
          catch (error) { return { id: item.id, error: error.message }; }
          finally { if (isCurrent()) setBulkProgress((count) => count + 1); }
        })));
        failures = results.filter((result) => result.error);
        if (isCurrent()) {
          const deleted = new Set(results.filter((result) => !result.error).map((result) => result.id));
          setItems((current) => current.filter((item) => !deleted.has(item.id)));
          if (deleted.size) onDeleted?.(deleted);
        }
      }
      if (!isCurrent()) return;
      setSelectedImages(new Set(failures.map((failure) => failure.id)));
      const completed = chosen.length - failures.length;
      setBulkMessage(`${completed} image${completed === 1 ? "" : "s"} ${action === "delete" ? "deleted" : "downloaded"}.`);
      if (failures.length) onError(`${failures.length} image(s) failed and remain selected for retry. ${failures[0].error}`);
      else setBulkAction(null);
    } catch (error) {
      if (isCurrent()) onError(error.message);
    } finally {
      if (isCurrent()) setBulkBusy(false);
    }
  };

  // The selected ads, with the action picked in the bar.
  const runBulkAction = () => {
    const chosen = items.filter((item) => selectedImages.has(item.id));
    if (!chosen.length || bulkBusy) return;
    // Launch: confirm first; the launcher then fetches the images itself.
    if (bulkAction === "launch") { setLaunching(chosen.map((item) => item.id)); return; }
    if (bulkAction === "release") { release(chosen); return; }
    perform(bulkAction, chosen);
  };

  // Move `chosen` out of this list (a mix) into the gallery. The caller does the move and says what happened.
  const release = async (chosen) => {
    if (!onRelease) return;
    const session = bulkSession.current;
    const isCurrent = () => session === bulkSession.current;
    setBulkBusy(true);
    setWorking({ action: "release", total: chosen.length });
    setBulkMessage("");
    onError(null);
    try {
      await onRelease(chosen);
      if (!isCurrent()) return;
      setSelectedImages(new Set());
      setBulkAction(null);
    } catch (error) {
      if (isCurrent()) onError(error.message);
    } finally {
      if (isCurrent()) setBulkBusy(false);
    }
  };

  const cancelBulk = () => { setBulkAction(null); setSelectedImages(new Set()); setBulkMessage(""); };
  const beginBulk = (action) => { setBulkAction(action); setBulkMessage(""); };

  return {
    rate, bulkSession, bulkAction, setBulkAction, selectedImages, setSelectedImages, toggleImage,
    bulkBusy, setBulkBusy, bulkProgress, bulkMessage, setBulkMessage, working,
    runBulkAction, cancelBulk, beginBulk, canRelease: Boolean(onRelease),
    launching, setLaunching, launch,
  };
}

/**
 * Launch, download or delete several images at once (and, in a mix, add them to the gallery): the
 * buttons, then (once one is pressed) Select all, Cancel and the action itself. `actions` is what useStaticActions returned.
 */
export function StaticBulkBar({ actions, allChecked, onSelectAll, hasItems, loading = false }) {
  const { bulkAction, bulkBusy, bulkMessage, bulkProgress, working, selectedImages, runBulkAction, cancelBulk, beginBulk, canRelease } = actions;
  const status = bulkBusy && !bulkMessage
    ? (!working ? "" : working.action === "release" ? "Adding to the gallery…" : `${working.action === "delete" ? "Deleting" : "Downloading"} ${bulkProgress}/${working.total}…`)
    : bulkMessage;
  const icon = bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : bulkAction === "delete" ? <Trash2 className="h-4 w-4" /> : bulkAction === "launch" ? <Rocket className="h-4 w-4" />
    : bulkAction === "release" ? <Plus className="h-4 w-4" /> : <Download className="h-4 w-4" />;
  const verb = bulkAction === "delete" ? "Delete selected" : bulkAction === "launch" ? "Launch selected" : bulkAction === "release" ? "Add selected to gallery" : "Download selected";
  return (
    <div className="csp-gn-bulk">
      {bulkAction && <label className="csp-gn-bulk__all">
        <Checkbox className="csp-gn-checkbox" checked={allChecked} onCheckedChange={(checked) => onSelectAll(checked === true)} disabled={bulkBusy || loading} />
        Select all <span>({selectedImages.size} selected)</span>
      </label>}
      <span role="status" className="csp-muted">{status}</span>
      {bulkAction ? <>
        <button type="button" className="csp-btn is-quiet is-small" disabled={bulkBusy} onClick={cancelBulk}>Cancel</button>
        <button type="button" className={cn("csp-btn is-small", bulkAction === "delete" ? "csp-gn-danger" : "is-accent")} disabled={bulkBusy || loading || selectedImages.size === 0} onClick={runBulkAction}>
          {icon}
          {verb} ({selectedImages.size})
        </button>
      </> : hasItems && <>
        {canRelease && <button type="button" className="csp-btn is-raised is-small" disabled={loading || bulkBusy} onClick={() => beginBulk("release")}><Plus aria-hidden="true" /> Add to gallery</button>}
        <button type="button" className="csp-btn is-raised is-small" disabled={loading || bulkBusy} onClick={() => beginBulk("launch")}><Rocket aria-hidden="true" /> Launch</button>
        <button type="button" className="csp-btn is-raised is-small" disabled={loading || bulkBusy} onClick={() => beginBulk("download")}><Download aria-hidden="true" /> Download</button>
        <button type="button" className="csp-btn is-quiet is-small csp-gn-quiet-danger" disabled={loading || bulkBusy} onClick={() => beginBulk("delete")}><Trash2 aria-hidden="true" /> Delete</button>
      </>}
    </div>
  );
}
StaticBulkBar.propTypes = {
  actions: PropTypes.object.isRequired, allChecked: PropTypes.oneOfType([PropTypes.bool, PropTypes.string]).isRequired,
  onSelectAll: PropTypes.func.isRequired, hasItems: PropTypes.bool, loading: PropTypes.bool,
};

/** The question asked before launching: go to the launcher with these images? */
export function StaticActionDialogs({ actions, brandName = "" }) {
  const { launching, setLaunching, launch } = actions;
  // Kept while the popup fades out, so its wording does not change on the way.
  const shownCount = useRef(1);
  if (launching?.length) shownCount.current = launching.length;
  const count = shownCount.current;
  return (
    <>
      <Dialog open={Boolean(launching?.length)} onOpenChange={(open) => { if (!open) setLaunching(null); }}>
        <DialogContent hideClose disableSlide aria-describedby={undefined} className="csp-scope csp-dialog max-w-md" overlayClassName="bg-black/40">
          <DialogTitle className={undefined}>Launch {count} image{count === 1 ? "" : "s"}?</DialogTitle>
          <p className={undefined}>
            You&apos;ll go to the launcher with {count === 1 ? "this image" : "these images"} added to the media preview
            {brandName ? <> and <strong>{brandName}</strong> selected as the ad account</> : null}. Pick the campaign, ad set and copy there.
          </p>
          <div className="csp-dialog__actions">
            <button type="button" className="csp-btn is-quiet" onClick={() => setLaunching(null)}>Cancel</button>
            <button type="button" className="cs-primary-button" onClick={launch}><Rocket className="h-4 w-4" />Go to launcher</button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
StaticActionDialogs.propTypes = { actions: PropTypes.object.isRequired, brandName: PropTypes.string };
