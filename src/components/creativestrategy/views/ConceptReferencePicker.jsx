/**
 * Concept reference for one run of statics (Generate → Start new static).
 *
 * The popup lists the swipe file: the brand's uploaded reference images (for this
 * product or the whole brand) and the starred image ads of tracked brands. Up to
 * `max` are picked (one per ad in the run); each ad follows one of them, in the
 * order picked. A starred ad becomes a reference file the moment it is picked.
 * New images are added from the button in the heading or dropped on the area
 * fixed below the list; they are saved to the swipe file and picked.
 */
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Loader2, Upload, X } from "../icons";
import { toast } from "@/components/ui/toast";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { creativeApi } from "@/lib/creativeApi";
import { useJobs } from "../JobsContext";
import { cn } from "@/lib/utils";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

const readFile = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error("Couldn't read that image"));
  reader.readAsDataURL(file);
});

/** A starred ad's name in the list: the brand, then its headline when it has one. */
const adName = (ad) => [ad.brandName || "A tracked brand", ad.firstOverlayHeadline || ad.title].filter(Boolean).join(": ");

/** `value` and `onChange` carry the picks as [{ id (reference file), name, imageUrl, adId (a starred ad's own id) }]. */
export default function ConceptReferencePicker({ open, onClose, clientId, productId, max, value, onChange }) {
  const { track } = useJobs();
  const [state, setState] = useState({ loading: false, error: null, uploads: [], ads: [] });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  // The starred ad being made into a reference (its id), if any.
  const [preparing, setPreparing] = useState(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // The latest picks, for the uploads and lookups that finish after a render.
  const picks = useRef(value);
  picks.current = value;

  useEffect(() => {
    if (!open || !clientId) return undefined;
    let live = true;
    setUploadError(null);
    setState((current) => ({ ...current, loading: true, error: null }));
    Promise.all([
      creativeApi.getInspo(clientId),
      // The swipe file still works when the starred ads cannot be read.
      creativeApi.getCompetitorAds(clientId, { starred: 1, media: "image", limit: 96 }).catch(() => ({ items: [] })),
    ])
      .then(([inspo, starred]) => {
        if (!live) return;
        setState({
          loading: false, error: null,
          uploads: (inspo.items || []).filter((item) => item.fileType === "image" && item.imageUrl && (!item.productId || item.productId === productId)),
          ads: (starred.items || []).filter((ad) => ad.thumbnailUrl),
        });
      })
      .catch((error) => { if (live) setState({ loading: false, error: error.message, uploads: [], ads: [] }); });
    return () => { live = false; };
  }, [open, clientId, productId]);

  const working = uploading || Boolean(preparing);
  const full = value.length >= max;
  const setPicks = (next) => { picks.current = next; onChange(next); };
  const add = (pick) => { if (picks.current.length < max && !picks.current.some((item) => item.id === pick.id)) setPicks([...picks.current, pick]); };
  const remove = (match) => setPicks(picks.current.filter((item) => !match(item)));

  const toggleUpload = (item) => {
    if (value.some((pick) => pick.id === item.id)) remove((pick) => pick.id === item.id);
    else add({ id: item.id, name: item.fileName || "Untitled image", imageUrl: item.imageUrl });
  };

  const toggleAd = async (ad) => {
    if (value.some((pick) => pick.adId === ad.id)) { remove((pick) => pick.adId === ad.id); return; }
    if (working || full) return;
    setPreparing(ad.id);
    try {
      const { fileId } = await creativeApi.prepareCompetitorReference(ad.id, clientId);
      if (mounted.current) add({ id: fileId, adId: ad.id, name: adName(ad), imageUrl: ad.thumbnailUrl });
    } catch (error) {
      toast.error(error.message || "Couldn't use that ad");
    } finally {
      if (mounted.current) setPreparing(null);
    }
  };

  const upload = async (files) => {
    if (!files.length || working) return;
    if (!clientId) { setUploadError("Select an account first."); return; }
    setUploading(true); setUploadError(null);
    try {
      for (const file of files) {
        if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) throw new Error("Use PNG, JPG or WebP images up to 6 MB each.");
        const dataBase64 = await readFile(file);
        // The same call as the Swipe file tab's "Add reference"; the image is analyzed in the background.
        const response = await creativeApi.uploadInspo({ clientId, productId: productId || undefined, fileName: file.name, fileType: "image", dataBase64 });
        if (response.jobId) track(response.jobId, { kind: "inspo_analyze", brandId: clientId });
        if (!mounted.current) return;
        const added = { id: response.fileId, productId, fileName: file.name, fileType: "image", imageUrl: dataBase64 };
        setState((current) => ({ ...current, uploads: [added, ...current.uploads] }));
        add({ id: added.id, name: file.name, imageUrl: dataBase64 });
      }
    } catch (error) {
      if (mounted.current) setUploadError(error.message);
    } finally {
      if (mounted.current) setUploading(false);
    }
  };

  const empty = !state.loading && !state.error && state.uploads.length === 0 && state.ads.length === 0;
  const card = ({ key, name, imageUrl, checked, order, disabled, busy, title, onToggle }) => (
    <label key={key} className={cn("csp-gn-pick", checked && "is-selected", disabled && "is-disabled")} title={title}>
      <img src={imageUrl} alt={name} loading="lazy" />
      <input type="checkbox" className="csp-gn-pick__box" aria-label={`Select ${name}`} checked={checked} disabled={disabled} onChange={onToggle} />
      {busy ? <span className="csp-gn-pick__order" role="status" aria-label="Getting this ad ready"><Loader2 className="h-3 w-3 animate-spin" /></span>
        : checked && <span className="csp-gn-pick__order" aria-label={`Reference ${order}`}>{order}</span>}
      <span className="csp-gn-pick__name" title={name}>{name}</span>
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !working) onClose(); }}>
      <DialogContent hideClose disableSlide aria-describedby={undefined} className="csp-scope csp-dialog csp-gn-refdlg" overlayClassName="bg-black/40">
        <div className="csp-gn-refdlg__head">
          <div className={undefined}>
            <DialogTitle className={undefined}>Concept reference</DialogTitle>
            <p className={undefined}>Pick ads from your swipe file whose layout you want to follow. Your product and copy replace theirs. Each ad copies the layout of one reference. If you pick fewer references than ads, they repeat in order.</p>
          </div>
          <button type="button" className="csp-btn is-primary" onClick={() => fileRef.current?.click()} disabled={!clientId || working}
            title="Upload an image ad to keep in your swipe file and use for this run.">
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{uploading ? "Uploading…" : "Add reference"}
          </button>
          <button type="button" onClick={onClose} disabled={working} aria-label="Close" className="csp-icon-btn"><X className="h-4 w-4" /></button>
        </div>
        <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(",")} multiple className="hidden" onChange={(event) => { const files = Array.from(event.target.files || []); event.target.value = ""; upload(files); }} />
        <ScrollArea className="min-h-0 flex-1" viewportClassName="csp-gn-concepts__view">
          <div className="csp-gn-refdlg__body">
            {state.loading && <p className="csp-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading your swipe file…</p>}
            {state.error && <p className="csp-banner is-error" role="alert">{state.error}</p>}
            {empty && <p className="csp-muted">Your swipe file has no images yet. Add one above, drop one below, or star an image ad from a tracked brand.</p>}
            {state.uploads.length > 0 && (
              <section className="csp-gn-concepts__group">
                <h3 className="csp-subhead">Your references</h3>
                <div className="csp-gn-picks">
                  {state.uploads.map((item) => {
                    const index = value.findIndex((pick) => pick.id === item.id);
                    return card({ key: item.id, name: item.fileName || "Untitled image", imageUrl: item.imageUrl, checked: index >= 0, order: index + 1, disabled: working || (index < 0 && full), onToggle: () => toggleUpload(item) });
                  })}
                </div>
              </section>
            )}
            {state.ads.length > 0 && (
              <section className="csp-gn-concepts__group">
                <h3 className="csp-subhead">Starred competitor ads</h3>
                <div className="csp-gn-picks">
                  {state.ads.map((ad) => {
                    const index = value.findIndex((pick) => pick.adId === ad.id);
                    const analyzed = ad.analysisStatus === "analyzed";
                    return card({
                      key: ad.id, name: adName(ad), imageUrl: ad.thumbnailUrl, checked: index >= 0, order: index + 1, busy: preparing === ad.id,
                      disabled: working || (index < 0 && (full || !analyzed)), title: analyzed ? undefined : "This ad is still being analyzed. Try again in a minute.", onToggle: () => toggleAd(ad),
                    });
                  })}
                </div>
              </section>
            )}
          </div>
        </ScrollArea>
        <div className="csp-gn-refdlg__foot csp-gn-concepts__foot">
          <button type="button" disabled={!clientId || working} onClick={() => fileRef.current?.click()}
            onDragOver={(event) => { event.preventDefault(); if (!working) setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); upload(Array.from(event.dataTransfer.files || [])); }}
            className={cn("csp-gn-drop is-row", dragging && "is-dragging")}>
            {uploading ? <><Loader2 className="h-5 w-5 animate-spin" /><span><strong>Uploading…</strong> It is saved to your swipe file and picked for this run.</span></>
              : <><Upload className="h-5 w-5" /><span><strong>Drop images here to add them</strong> PNG, JPG or WebP, up to 6 MB each. They are saved to your swipe file and picked for this run.</span></>}
          </button>
          {uploadError && <p className="csp-hint csp-gn-error">{uploadError}</p>}
          <div className="csp-gn-visual__foot">
            <span>{value.length} / {max} picked{full && max < 8 ? ". Make more ads in this run to pick more." : ""}</span>
            <button type="button" className="cs-primary-button" disabled={working} onClick={onClose}>Done</button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const pickShape = PropTypes.shape({ id: PropTypes.string.isRequired, name: PropTypes.string, imageUrl: PropTypes.string, adId: PropTypes.string });
ConceptReferencePicker.propTypes = {
  open: PropTypes.bool.isRequired, onClose: PropTypes.func.isRequired, clientId: PropTypes.string, productId: PropTypes.string,
  max: PropTypes.number.isRequired, value: PropTypes.arrayOf(pickShape).isRequired, onChange: PropTypes.func.isRequired,
};
