// What can be done with a list of generated statics, wherever the list is shown (the Generate
// gallery, a mix's popup): rate one, select several and launch, download or delete them, or do
// one of those to a single ad. The list itself stays with the caller.
/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import pLimit from "p-limit";
import { Download, Loader2, Rocket, Trash2 } from "../icons";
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
 * `onDeleted(ids)` runs after ads were deleted (a Set of their ids). `onError(message | null)`
 * reports a failure. `resetKey`: when it changes, the selection and any work in progress are dropped.
 */
export function useStaticActions({ items, setItems, versionPick, brand = null, names, productNameOf = null, onDeleted = null, onError, resetKey }) {
  const bulkSession = useRef(0);
  const [bulkAction, setBulkAction] = useState(null);
  const [selectedImages, setSelectedImages] = useState(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState(0);
  const [bulkMessage, setBulkMessage] = useState("");
  // The download or delete in progress: { action, total }, for the status line.
  const [working, setWorking] = useState(null);
  // Waiting for a yes: the ids of the ads to launch, and the one ad to delete.
  const [launching, setLaunching] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    setBulkAction(null);
    setSelectedImages(new Set());
    setBulkBusy(false);
    setBulkMessage("");
    setLaunching(null);
    setDeleting(null);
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

  // Download or delete `chosen`. `single`: one ad's own button, so the selection is left alone.
  const perform = async (action, chosen, single) => {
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
      if (!single) setSelectedImages(new Set(failures.map((failure) => failure.id)));
      const completed = chosen.length - failures.length;
      setBulkMessage(`${completed} image${completed === 1 ? "" : "s"} ${action === "delete" ? "deleted" : "downloaded"}.`);
      if (failures.length) onError(single ? failures[0].error : `${failures.length} image(s) failed and remain selected for retry. ${failures[0].error}`);
      else if (!single) setBulkAction(null);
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
    perform(bulkAction, chosen, false);
  };

  // One ad's own button: "download" starts at once, "launch" and "delete" ask first.
  const act = (action, item) => {
    if (bulkBusy) return;
    if (action === "launch") setLaunching([item.id]);
    else if (action === "delete") setDeleting(item);
    else if (action === "download") perform("download", [item], true);
  };
  const confirmDelete = () => {
    const item = deleting;
    setDeleting(null);
    if (item) perform("delete", [item], true);
  };

  const cancelBulk = () => { setBulkAction(null); setSelectedImages(new Set()); setBulkMessage(""); };
  const beginBulk = (action) => { setBulkAction(action); setBulkMessage(""); };

  return {
    rate, bulkSession, bulkAction, setBulkAction, selectedImages, setSelectedImages, toggleImage,
    bulkBusy, setBulkBusy, bulkProgress, bulkMessage, setBulkMessage, working,
    runBulkAction, cancelBulk, beginBulk, act,
    launching, setLaunching, launch, deleting, setDeleting, confirmDelete,
  };
}

/**
 * Launch, download or delete several images at once: the three buttons, then (once one is
 * pressed) Select all, Cancel and the action itself. `actions` is what useStaticActions returned.
 */
export function StaticBulkBar({ actions, allChecked, onSelectAll, hasItems, loading = false }) {
  const { bulkAction, bulkBusy, bulkMessage, bulkProgress, working, selectedImages, runBulkAction, cancelBulk, beginBulk } = actions;
  const status = bulkBusy && !bulkMessage ? (working ? `${working.action === "delete" ? "Deleting" : "Downloading"} ${bulkProgress}/${working.total}…` : "") : bulkMessage;
  const icon = bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : bulkAction === "delete" ? <Trash2 className="h-4 w-4" /> : bulkAction === "launch" ? <Rocket className="h-4 w-4" /> : <Download className="h-4 w-4" />;
  const verb = bulkAction === "delete" ? "Delete" : bulkAction === "launch" ? "Launch" : "Download";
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
          {verb} selected ({selectedImages.size})
        </button>
      </> : hasItems && <>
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

/** The two questions asked before acting: launch these images, and delete this one ad. */
export function StaticActionDialogs({ actions, brandName = "" }) {
  const { launching, setLaunching, launch, deleting, setDeleting, confirmDelete } = actions;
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
      <Dialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <DialogContent hideClose disableSlide aria-describedby={undefined} className="csp-scope csp-dialog max-w-md" overlayClassName="bg-black/40">
          <DialogTitle className={undefined}>Delete this ad?</DialogTitle>
          <p className={undefined}>The image and its edited versions are removed for good. This cannot be undone.</p>
          <div className="csp-dialog__actions">
            <button type="button" className="csp-btn is-quiet" onClick={() => setDeleting(null)}>Cancel</button>
            <button type="button" className="csp-btn csp-gn-danger" onClick={confirmDelete}><Trash2 aria-hidden="true" />Delete</button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
StaticActionDialogs.propTypes = { actions: PropTypes.object.isRequired, brandName: PropTypes.string };
