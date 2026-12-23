/**
 * Reference ad for a video brief (Generate → Briefs → Video brief).
 *
 * The popup lists this product's analyzed video ads (highest spend first) and
 * the brand's earlier uploaded videos in a scrolling area, with a fixed upload
 * area below for a new video. An upload is analyzed on the spot (transcript +
 * visual breakdown) and selected; the video itself is not stored.
 */
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { kpiPill, useKpi } from "../kpi";
import { formatMoney, useCurrency } from "../currency";
import { Check, Film, Loader2, Upload, X } from "../icons";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { creativeApi } from "@/lib/creativeApi";

// The upload route takes base64 JSON up to 60 MB, so the file must stay under ~44 MB.
const MAX_VIDEO_BYTES = 40 * 1024 * 1024;

const money = (value, currency) => (value == null ? null : formatMoney(value, currency));

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Couldn't read that file"));
    reader.readAsDataURL(file);
  });
}

/** The chosen reference in the sidebar, or the button that opens the picker. */
export function ReferenceAdField({ value, onChange, productId, clientId, disabled = false, compact = false }) {
  const currency = useCurrency();
  const [open, setOpen] = useState(false);
  const help = "Without one, the brief is built from a new concept. With one, it’s built on that ad: your own ad gets a new version, an uploaded ad is remade for this brand.";
  // Paper options row: one pill, the explanation as its tooltip.
  if (compact) {
    return (
      <span className="csp-gn-opt">
        {value ? (
          <span className="csp-gn-refpill" title={help}>
            {value.imageUrl ? <img src={value.imageUrl} alt="" /> : <Film aria-hidden="true" />}
            <span className="csp-gn-refpill__name" title={value.name}><span className="csp-pick__prefix">Reference</span>{value.name}</span>
            <button type="button" onClick={() => setOpen(true)} disabled={disabled} className="csp-btn is-quiet is-small">Change</button>
            <button type="button" onClick={() => onChange(null)} disabled={disabled} aria-label="Remove reference" className="csp-icon-btn"><X /></button>
          </span>
        ) : (
          <button type="button" onClick={() => setOpen(true)} disabled={disabled || !productId} className="csp-pick" title={help}>
            <Film aria-hidden="true" /><span>Reference ad (optional)</span>
          </button>
        )}
        <ReferenceAdDialog open={open} onClose={() => setOpen(false)} productId={productId} clientId={clientId} selectedId={value?.id} onSelect={(ref) => { onChange(ref); setOpen(false); }} />
      </span>
    );
  }
  return (
    <div className="csp-field">
      <span className="csp-label">Reference ad (optional)</span>
      {value ? (
        <div className="csp-gn-ref">
          {value.imageUrl ? <img src={value.imageUrl} alt="" /> : <span className="csp-gn-ref__icon"><Film className="h-4 w-4" /></span>}
          <span className="csp-gn-ref__text">
            <span className="csp-gn-ref__name" title={value.name}>{value.name}</span>
            <span className="csp-gn-ref__sub">{value.kind === "upload" ? "Uploaded video, remade for this brand" : [money(value.spend, currency) && `${money(value.spend, currency)} spend`, "new version of this ad"].filter(Boolean).join(" · ")}</span>
          </span>
          <button type="button" onClick={() => setOpen(true)} disabled={disabled} className="csp-btn is-quiet is-small">Change</button>
          <button type="button" onClick={() => onChange(null)} disabled={disabled} aria-label="Remove reference" className="csp-icon-btn"><X className="h-4 w-4" /></button>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} disabled={disabled || !productId} className="csp-gn-pickbtn">
          <Film className="h-4 w-4" /> Choose a reference ad
        </button>
      )}
      <p className="csp-hint">{help}</p>
      <ReferenceAdDialog open={open} onClose={() => setOpen(false)} productId={productId} clientId={clientId} selectedId={value?.id} onSelect={(ref) => { onChange(ref); setOpen(false); }} />
    </div>
  );
}

function ReferenceAdDialog({ open, onClose, productId, clientId, selectedId, onSelect }) {
  const [state, setState] = useState({ loading: false, error: null, ads: [], uploads: [] });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  useEffect(() => {
    if (!open || !productId) return;
    let live = true;
    setState((current) => ({ ...current, loading: true, error: null }));
    creativeApi.getReferenceAds(productId)
      .then((response) => { if (live) setState({ loading: false, error: null, ads: response.ads || [], uploads: response.uploads || [] }); })
      .catch((error) => { if (live) setState({ loading: false, error: error.message, ads: [], uploads: [] }); });
    return () => { live = false; };
  }, [open, productId]);

  const upload = async (file) => {
    if (!file || uploading) return;
    setUploadError(null);
    if (!file.type.startsWith("video/")) { setUploadError("Upload a video file (MP4 or MOV)."); return; }
    if (file.size > MAX_VIDEO_BYTES) { setUploadError("Keep the video under 40 MB."); return; }
    if (!clientId) { setUploadError("Select an account first."); return; }
    setUploading(true);
    try {
      const dataBase64 = await readFile(file);
      const response = await creativeApi.uploadInspo({ clientId, productId, dataBase64, fileName: file.name, fileType: "video", source: "generate_brief" });
      if (!mounted.current) return;
      onSelect({ kind: "upload", id: response.fileId, name: file.name, imageUrl: null, spend: null });
    } catch (error) {
      if (mounted.current) setUploadError(error.message);
    } finally {
      if (mounted.current) setUploading(false);
    }
  };

  const empty = !state.loading && !state.error && state.ads.length === 0 && state.uploads.length === 0;
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value && !uploading) onClose(); }}>
      <DialogContent hideClose disableSlide aria-describedby={undefined} className="csp-scope csp-dialog csp-gn-refdlg" overlayClassName="bg-black/40">
        <div className="csp-gn-refdlg__head">
          <div className={undefined}>
            <DialogTitle className={undefined}>Choose a reference ad</DialogTitle>
            <p className={undefined}>Your analyzed video ads, highest spend first. The brief keeps what works in the ad you pick and changes the execution.</p>
          </div>
          <button type="button" onClick={onClose} disabled={uploading} aria-label="Close" className="csp-icon-btn"><X className="h-4 w-4" /></button>
        </div>
        <ScrollArea className="min-h-0 flex-1" viewportClassName="max-h-[52dvh]">
          <div className="csp-gn-refdlg__body">
            {state.loading && <p className="csp-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading your video ads…</p>}
            {state.error && <p className="csp-banner is-error" role="alert">{state.error}</p>}
            {empty && <p className="csp-muted">No analyzed video ads for this product yet. Run Insights, or upload a video below.</p>}
            {state.ads.length > 0 && <div className="csp-gn-refs">
              {state.ads.map((ad) => <ReferenceCard key={ad.id} item={ad} selected={selectedId === ad.id} onSelect={() => onSelect(ad)} />)}
            </div>}
            {state.uploads.length > 0 && <section>
              <h3 className="csp-subhead">Uploaded earlier</h3>
              <div className="csp-gn-refs">
                {state.uploads.map((item) => <ReferenceCard key={item.id} item={item} selected={selectedId === item.id} onSelect={() => onSelect(item)} />)}
              </div>
            </section>}
          </div>
        </ScrollArea>
        <div className="csp-gn-refdlg__foot">
          <input ref={fileRef} type="file" accept="video/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; upload(file); }} />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); upload(event.dataTransfer.files?.[0]); }}
            className={`${"csp-gn-drop is-row"} ${dragging ? "is-dragging" : ""}`}
          >
            {uploading ? <><Loader2 className="h-5 w-5 animate-spin" /><span><strong>Analyzing the video…</strong> This takes about a minute.</span></>
              : <><Upload className="h-5 w-5" /><span><strong>Upload a video to use for this run</strong> MP4 or MOV, up to 40 MB. It’s transcribed and analyzed, then remade for this brand. The video itself isn’t stored.</span></>}
          </button>
          {uploadError && <p className="csp-hint csp-gn-error mt-2">{uploadError}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReferenceCard({ item, selected, onSelect }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const lineClass = "csp-gn-refcard__line";
  const labelClass = undefined;
  const stats = item.kind === "ad"
    ? [money(item.spend, currency) && `${money(item.spend, currency)} spend`, kpiPill(kpi, item, currency), item.hookRate ? `${Math.round(item.hookRate * 100)}% hook rate` : null, item.silent ? "No voice" : null].filter(Boolean)
    : [item.createdAt ? `Uploaded ${new Date(item.createdAt).toLocaleDateString("en-US", { dateStyle: "medium" })}` : "Uploaded"];
  return (
    <button type="button" onClick={onSelect} aria-pressed={Boolean(selected)} className={`${"csp-gn-refcard"} ${selected ? "is-selected" : ""}`}>
      <span className="csp-gn-refcard__thumb">
        {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <Film className="h-5 w-5" />}
        {selected && <span className="csp-gn-refcard__check"><Check className="h-3.5 w-3.5" /></span>}
      </span>
      <span className="csp-gn-refcard__text">
        <span className="csp-gn-refcard__name" title={item.name}>{item.name}</span>
        <span className="csp-gn-refcard__stats">{stats.join(" · ")}</span>
        {item.angle && <span className={`block ${lineClass}`}><strong className={labelClass}>Angle:</strong> {item.angle}</span>}
        {item.hook && <span className={`line-clamp-2 block ${lineClass}`}><strong className={labelClass}>{item.silent ? "Opening text:" : "Hook:"}</strong> “{item.hook}”</span>}
      </span>
    </button>
  );
}

ReferenceAdField.propTypes = { value: PropTypes.object, onChange: PropTypes.func.isRequired, productId: PropTypes.string, clientId: PropTypes.string, disabled: PropTypes.bool, compact: PropTypes.bool };
ReferenceAdDialog.propTypes = { open: PropTypes.bool.isRequired, onClose: PropTypes.func.isRequired, productId: PropTypes.string, clientId: PropTypes.string, selectedId: PropTypes.string, onSelect: PropTypes.func.isRequired };
ReferenceCard.propTypes = { item: PropTypes.object.isRequired, selected: PropTypes.bool, onSelect: PropTypes.func.isRequired };
