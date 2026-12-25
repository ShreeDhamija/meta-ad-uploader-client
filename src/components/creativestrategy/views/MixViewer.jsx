// A mix (Generate → Statics): one batch of statics spread across a brand's products. The gallery
// shows each mix as one poster tile, in the day it was made; the tile opens a popup with the mix's
// ads, where each can be previewed, edited and rated, and several can be launched, downloaded,
// deleted or moved to the gallery at once.
/* eslint-disable react-refresh/only-export-components */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "@/components/ui/toast";
import { creativeApi } from "@/lib/creativeApi";
import { cn } from "@/lib/utils";
import { Layers, Loader2, X } from "../icons";
import { useJobs } from "../JobsContext";
import { DiffusionLoader } from "../loaders";
import { StaticActionDialogs, StaticBulkBar, useStaticActions, versionsOf } from "./useStaticActions";
import "../paper/generate.css";

// How often the tiles are asked for again while a mix is still being made.
const REFRESH_MS = 5000;
const NONE = [];
const isActive = (job) => job.status == null || job.status === "queued" || job.status === "running";
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
// Image links are signed again on every answer; the part before the "?" is the image itself.
const imageOf = (url) => String(url || "").split("?")[0];

/** A refreshed list of mixes, keeping the cover links already on screen so the tiles do not reload their images. */
function keepCovers(next, previous) {
  return next.map((mix) => {
    const before = previous.find((item) => item.id === mix.id);
    if (!before) return mix;
    const shown = new Map((before.covers || []).map((url) => [imageOf(url), url]));
    return { ...mix, covers: (mix.covers || []).map((url) => shown.get(imageOf(url)) || url) };
  });
}

/** A mix's ads asked for again: an ad already listed stays as it is (same image links) unless it gained or lost a version. */
function keepLoaded(next, previous) {
  const before = new Map(previous.map((item) => [item.id, item]));
  return next.map((item) => {
    const shown = before.get(item.id);
    return shown && versionsOf(shown).length === versionsOf(item).length ? shown : item;
  });
}

const mixTitle = (mix) => `Mix of ${mix.requestedCount}`;
// The day under a tile, as the gallery's own tiles show it (GenerateView imports this file, so it is not shared from there).
const shortDay = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, date.getFullYear() === new Date().getFullYear() ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
};
/** The ad an image belongs to: a square and its 9:16 copy are one ad. */
const adKey = (item) => item.briefMeta?.pair_id || item.id;
const countAds = (items) => new Set(items.map(adKey)).size;
/** One short line under a mix's title: how far along it is, or what it holds. */
function mixLine(mix) {
  const ads = Number(mix.adCount) || 0;
  // A mix with a 9:16 version of each ad holds more images than the number asked for.
  if (mix.running) return ads <= mix.requestedCount ? `Making ${ads} of ${mix.requestedCount}…` : `Making ads… ${ads} so far`;
  // With a 9:16 version of each, the count is of images, not ads.
  const unit = ads > mix.requestedCount ? "image" : "ad";
  if (mix.failed > 0) return `${plural(ads, unit)} · some could not be made`;
  return `${plural((mix.products || []).length, "product")} · ${plural(ads, unit)}`;
}

/**
 * The mixes that include a product, kept fresh while any of them is still being made.
 * `start(body)` starts a new mix and resolves to an error message, or null once it has started.
 * `jobIds` holds the job ids of every mix listed or started here.
 */
export function useMixes(productId, brandId) {
  const { jobs, track } = useJobs();
  // The list belongs to the product it was read for: another product starts empty.
  const [found, setFound] = useState({ productId: null, mixes: NONE });
  const [started, setStarted] = useState(NONE);
  const request = useRef(0);
  const answeredFor = useRef(null);
  const known = Boolean(productId) && found.productId === productId;
  const mixes = known ? found.mixes : NONE;

  const refresh = useCallback(async () => {
    if (!productId) return;
    const id = ++request.current;
    try {
      const response = await creativeApi.listMixes(productId);
      if (id !== request.current) return;
      answeredFor.current = productId;
      setFound((current) => ({ productId, mixes: keepCovers(response.mixes || [], current.productId === productId ? current.mixes : NONE) }));
    } catch (error) {
      if (id !== request.current || answeredFor.current === productId) return;
      // Only the first read for a product reports a failure; a missed refresh is made up by the next one.
      answeredFor.current = productId;
      setFound({ productId, mixes: NONE });
      toast.error(error.message || "Couldn't load your mixes.");
    }
  }, [productId]);

  useEffect(() => {
    refresh();
    // Leaving the product (or the page) drops any answer still on its way.
    return () => { request.current += 1; };
  }, [refresh]);

  const running = mixes.some((mix) => mix.running);
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [running, refresh]);

  const jobIds = useMemo(() => new Set([...started, ...mixes.flatMap((mix) => mix.jobIds || [])]), [started, mixes]);

  // And once more as each ad of a mix's job finishes, and when the job ends (the same watch the gallery keeps on its own jobs).
  const seen = useRef(new Map()); // job id → ads done when last seen
  useEffect(() => {
    let changed = false;
    for (const id of jobIds) {
      const job = jobs[id];
      if (!job) continue;
      const done = Number(job.progress?.done) || 0;
      const before = seen.current.get(id);
      if (isActive(job)) {
        if (before === undefined) seen.current.set(id, done);
        else if (done > before) { seen.current.set(id, done); changed = true; }
      } else if (before !== undefined && before !== "finished") {
        seen.current.set(id, "finished");
        changed = true;
      }
    }
    if (changed) refresh();
  }, [jobs, jobIds, refresh]);

  const start = useCallback(async (body) => {
    try {
      const response = await creativeApi.runMix(body);
      const ids = response.jobIds || [];
      // One job per product, in the order the products were sent; each joins the page's job tracking.
      ids.forEach((jobId, index) => track(jobId, { kind: "generate_ad", brandId, productId: body.productIds[index] }));
      setStarted((current) => [...current, ...ids]);
      refresh();
      if (response.partial) toast.warning("Some products could not be queued", { description: response.error || undefined });
      else toast.success("Making your mix", { description: "It shows up as one tile in the gallery of each product in it." });
      return null;
    } catch (error) {
      return error.message || "Couldn't start the mix.";
    }
  }, [track, brandId, refresh]);

  return { mixes, loading: Boolean(productId) && !known, jobIds, refresh, start };
}

/** One mix, the size of an ad card: up to four of its ads as a collage, then two short lines. The gallery puts it first in the day it was made. */
export function MixTile({ mix, onOpen }) {
  const covers = (mix.covers || []).slice(0, 4);
  const title = mixTitle(mix);
  const line = mixLine(mix);
  const day = shortDay(mix.createdAt);
  const waiting = covers.length === 0 && mix.running;
  return (
    <>
      <button type="button" className={cn("csp-gn-shot csp-gn-mixtile", waiting && "csp-gn-pending")} data-covers={covers.length} onClick={onOpen} aria-label={`Open ${title}. ${line}`}>
        {covers.map((url, index) => <img key={index} src={url} alt="" loading="lazy" />)}
        {covers.length === 0 && (waiting ? <DiffusionLoader label="Making this mix" /> : <Layers aria-hidden="true" />)}
        {mix.running && covers.length > 0 && <span className="csp-gn-badge is-busy" aria-hidden="true"><Loader2 className="h-3.5 w-3.5 animate-spin" /></span>}
      </button>
      <p className="csp-gn-shot__meta"><span className="csp-gn-shot__row"><span title={title}>{title}</span>{day && <time dateTime={mix.createdAt}>{day}</time>}</span><span title={line}>{line}</span></p>
    </>
  );
}
MixTile.propTypes = { mix: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired };

/**
 * A mix's ads, opened from its tile. Mounted while it is open (key it by `mixId`).
 * `summary` is the mix's entry in the tiles list (null once it is gone): when its ad count or
 * running state changes, the ads here are read again. `onChanged` asks for the tiles again;
 * `onReleased` runs after ads were moved to the gallery, so it can be read again.
 * `Grid` is the gallery's own grid (GenerationGrid), handed in because GenerateView imports this file.
 */
export function MixPopup({ mixId, summary = null, onClose, onChanged, onReleased = null, Grid, brand = null, brandId = null, formatNames }) {
  const { jobs, track } = useJobs();
  const [mix, setMix] = useState(null);
  const [items, setItems] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { if (err) toast.error(err); }, [err]);
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const response = await creativeApi.getMix(mixId);
      if (id !== request.current) return;
      setMix(response.mix || null);
      setItems((current) => keepLoaded(response.items || [], current));
      setLoadError(null);
    } catch (error) {
      if (id === request.current) setLoadError(error.message || "Couldn't load this mix.");
    }
  }, [mixId]);

  // On opening, and again whenever the tile's numbers move (an ad finished, the mix ended, ads were deleted or moved out).
  const tileAds = summary?.adCount;
  const tileRunning = summary?.running;
  useEffect(() => { load(); }, [load, tileAds, tileRunning]);
  useEffect(() => () => { request.current += 1; }, []);

  const running = summary ? Boolean(summary.running) : Boolean(mix?.running);
  const products = useMemo(() => mix?.products || summary?.products || [], [mix, summary]);
  const productNames = useMemo(() => Object.fromEntries(products.map((product) => [product.id, product.name || ""])), [products]);
  const several = products.length > 1;

  // Which version each card shows, when it isn't the latest: { adId: versionId }.
  const [versionPick, setVersionPick] = useState({});
  const pickVersion = useCallback((adId, versionId) => setVersionPick((current) => ({ ...current, [adId]: versionId })), []);

  // The gallery's own handlers, working on this mix's ads.
  const removedHere = useRef(false);
  // "Add to gallery": the chosen ads leave the mix for their product's own gallery. Both images of a pair go together.
  const releaseAds = async (chosen) => {
    const keys = new Set(chosen.map(adKey));
    const moving = items.filter((item) => keys.has(adKey(item)));
    const ids = new Set(moving.map((item) => item.id));
    await creativeApi.releaseMixAds(mixId, [...ids]);
    removedHere.current = true;
    setItems((current) => current.filter((item) => !ids.has(item.id)));
    onChanged();
    onReleased?.();
    toast.success(`Added ${plural(keys.size, "ad")} to the gallery`);
  };
  const actions = useStaticActions({
    items, setItems, versionPick, brand,
    // File names carry each ad's own product; the zip is named for the mix when it spans several.
    names: { brand: brand?.name || "", product: several ? "mix" : products[0]?.name || "", formatNames },
    productNameOf: (item) => productNames[item.productId] || "",
    onDeleted: () => { removedHere.current = true; onChanged(); },
    onRelease: releaseAds,
    onError: setErr,
    resetKey: mixId,
  });

  // Nothing left to show: close. A mix still being made stays open until its first ads arrive, unless its ads were just deleted or moved out here.
  // Whether it is still being made is read from the same answer as the ads, never from the tile, which can be a step ahead.
  const loaded = Boolean(mix);
  const empty = loaded && items.length === 0;
  const stillMaking = Boolean(mix?.running);
  useEffect(() => {
    if (empty && (removedHere.current || !stillMaking)) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empty, stillMaking]);

  // ── Edits ("change only this"), as in the gallery: start the job, then swap in the ad's new version when it ends. ──
  const adOfVersion = (versionId) => items.find((item) => versionsOf(item).some((version) => version.id === versionId));
  const editJobs = Object.values(jobs).filter((job) => (job.type || job.meta?.kind) === "edit_ad" && productNames[job.meta?.productId] !== undefined);
  const editingAds = new Set(editJobs.filter(isActive).map((job) => adOfVersion(job.adId)?.id).filter(Boolean));
  const requestEdit = async (item, version, note, includePair, marks = null) => {
    try {
      const { jobId, twin } = await creativeApi.editGenerated(version.id, note, includePair, marks);
      const meta = { kind: "edit_ad", brandId, productId: item.productId };
      track(jobId, meta, { adId: version.id });
      // The paired version (when ticked) gets the same edit as its own job.
      if (twin?.jobId) track(twin.jobId, meta, { adId: twin.adId });
      return true;
    } catch (error) { setErr(error.message); return false; }
  };
  const watchedEdits = useRef(new Set());
  const finishedEdits = useRef(new Set());
  useEffect(() => {
    for (const job of editJobs) {
      if (isActive(job)) { watchedEdits.current.add(job.id); continue; }
      if (!watchedEdits.current.has(job.id) || finishedEdits.current.has(job.id)) continue;
      finishedEdits.current.add(job.id);
      const ad = items.find((item) => item.id === job.result?.rootId) || adOfVersion(job.adId);
      if (job.status !== "completed" || !ad) continue;
      creativeApi.getGeneratedOne(ad.productId, ad.id).then((response) => {
        const fresh = response.items?.[0];
        if (!fresh) return;
        setItems((current) => current.map((existing) => (existing.id === ad.id ? fresh : existing)));
        setVersionPick((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== ad.id)));
      }).catch((error) => setErr(error.message));
    }
    // Runs when a job changes state; the lookups read the latest render's ads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);

  const { selectedImages, setSelectedImages, bulkAction, bulkBusy, bulkMessage } = actions;
  const allChecked = items.length > 0 && items.every((item) => selectedImages.has(item.id)) ? true : selectedImages.size > 0 ? "indeterminate" : false;
  const selectAll = (checked) => setSelectedImages(checked ? new Set(items.map((item) => item.id)) : new Set());
  // As in the gallery: nothing is selected in bulk while ads are still arriving.
  const showBulk = !running && (items.length > 0 || Boolean(bulkMessage));
  // A delete or a move to the gallery is finished before the popup closes, so the tile is asked for again with the right count.
  const locked = bulkBusy && (actions.working?.action === "delete" || actions.working?.action === "release");
  // A square and its 9:16 copy count as one ad.
  const adCount = countAds(items);
  const shown = mix || summary;
  const title = shown ? mixTitle(shown) : "Mix";
  const line = !loaded ? (summary ? mixLine(summary) : "Loading…")
    : running ? mixLine({ ...mix, running: true, adCount })
      : summary?.failed > 0 ? `${plural(adCount, "ad")} · some could not be made`
        : `${several ? `${plural(products.length, "product")} · ` : ""}${plural(adCount, "ad")}`;
  // Under each image: its format (after its product, when the mix has several) and who it is for.
  const details = { formatNames, productName: "", productNames: several ? productNames : undefined };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !locked) onClose(); }}>
      <DialogContent hideClose disableSlide aria-describedby={undefined} className="csp-scope csp-dialog csp-gn-mix" overlayClassName="bg-black/40">
        <header className="csp-gn-mix__head">
          <div>
            <DialogTitle className={undefined}>{title}</DialogTitle>
            <p className={undefined}>{line}</p>
          </div>
          {showBulk && <StaticBulkBar actions={actions} allChecked={allChecked} onSelectAll={selectAll} hasItems={items.length > 0} />}
          <button type="button" className="csp-icon-btn" aria-label="Close" onClick={onClose} disabled={locked}><X className="h-4 w-4" /></button>
        </header>
        {running && loaded && (
          <div role="status" className="csp-banner is-info">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            <span>This mix is still being made. New ads appear here as they finish.</span>
          </div>
        )}
        <ScrollArea className="csp-gn-mix__scroll" viewportClassName="csp-gn-mix__view">
          <div className="csp-gn-mix__body">
          {loadError && !loaded ? (
            <div className="csp-loading" role="alert">
              <span>{loadError}</span>
              <button type="button" className="csp-btn is-outline is-small" onClick={load}>Try again</button>
            </div>
          ) : !loaded ? (
            <div className="csp-gn-gallery" role="status" aria-busy="true" aria-label="Loading this mix">
              {Array.from({ length: Math.max(1, Math.min(8, Number(summary?.adCount) || 4)) }).map((_, index) => <div key={index}><span className="csp-skel csp-gn-skel-shot" /></div>)}
            </div>
          ) : items.length === 0 ? (
            <div className="csp-loading" role="status"><Loader2 className="animate-spin" /><span>Making the first ads…</span></div>
          ) : (
            <Grid items={items} rate={actions.rate} selecting={Boolean(bulkAction)} selected={selectedImages} toggle={actions.toggleImage} disabled={bulkBusy}
              pick={versionPick} setPick={pickVersion} onEdit={requestEdit} editing={editingAds} details={details} />
          )}
          </div>
        </ScrollArea>
        <StaticActionDialogs actions={actions} brandName={brand?.name || ""} />
      </DialogContent>
    </Dialog>
  );
}
MixPopup.propTypes = {
  mixId: PropTypes.string.isRequired, summary: PropTypes.object, onClose: PropTypes.func.isRequired, onChanged: PropTypes.func.isRequired, onReleased: PropTypes.func,
  Grid: PropTypes.elementType.isRequired, brand: PropTypes.object, brandId: PropTypes.string, formatNames: PropTypes.object.isRequired,
};
