// Generate workspace — statics, video scripts, and briefs share one shell while
// retaining their existing API flows. Each starts from one button that opens a
// popup with its inputs (StartStaticDialog, StartBriefDialog); the results stay on the page.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Grid as GridIcon, LayoutDashboard } from "@mynaui/icons-react";
import { AlertTriangle, Box, Calendar, Check, ChevronLeft, ChevronRight, ClipboardList, Copy, Flame, Layers, Loader2, Pencil, Plus, RotateCcw, Sparkles, ThumbsDown, ThumbsUp, Trash2, X } from "../icons";
import MarkSurface, { marksForRequest } from "./MarkSurface";
import VisualInspiration from "./VisualInspiration";
import StartStaticDialog from "./StartStaticDialog";
import StartBriefDialog from "./StartBriefDialog";
import MixDialog from "./MixDialog";
import { MixPopup, MixTile, useMixes } from "./MixViewer";
import { StaticActionDialogs, StaticBulkBar, shownVersion, useStaticActions, versionsOf } from "./useStaticActions";
import { creativeApi } from "@/lib/creativeApi";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorBanner, ModalScroll } from "../ui";
import { PaperEmpty } from "../paper/parts";
import { cn } from "@/lib/utils";
import { useJobRunner, useJobs } from "../JobsContext";
import { toast } from "@/components/ui/toast";
import RunBy from "../run-by";
import { kpiPill, useKpi } from "../kpi";
import { formatMoney, useCurrency } from "../currency";
import { FactWarningChip, FactWarnings } from "../FactWarnings";
import { DiffusionLoader } from "../loaders";
import ShotTable, { scriptLengthLine, shotsAsTsv } from "./ShotTable";
import BriefFeedback from "./BriefFeedback";
import AdDetailDrawer from "./AdDetailDrawer";
import "../paper/generate.css";

/** The Statics / Briefs switcher, rendered by GenerateWorkspace beside its "Start new" button. */
const ModeSwitcherContext = createContext(null);

const MODES = [
  { key: "statics", label: "Statics" },
  { key: "briefs", label: "Briefs" },
];

// How the statics gallery is laid out. One saved choice for the page, whatever the product.
const GALLERY_LAYOUTS = [
  { key: "masonry", label: "Masonry: one gallery, images packed by shape", Icon: LayoutDashboard },
  { key: "rows", label: "Rows: one gallery in even rows", Icon: GridIcon },
  { key: "calendar", label: "Calendar: grouped by day", Icon: Calendar },
];
const GALLERY_LAYOUT_KEY = "cs-generate-gallery-layout";

/**
 * How many columns fit an element, kept current as it resizes. `compute(width)` must be a
 * stable function. Returns [ref for the element, columns].
 */
function useFitColumns(compute, initial) {
  const ref = useRef(null);
  const [columns, setColumns] = useState(initial);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const measure = () => { if (node.clientWidth > 0) setColumns(compute(node.clientWidth)); };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [compute]);
  return [ref, columns];
}
// Image tiles: as many columns as fit at the card width (228px, 14px apart; see .csp-gn-gallery).
const galleryColumns = (width) => Math.max(1, Math.floor((width + 14) / 242));
// Brief cards: one column when narrow, else two, and one more each time every card can be 600px wide (16px apart).
const briefColumns = (width) => (width < 612 ? 1 : Math.max(2, Math.floor((width + 16) / 616)));

export function useGenerationHistory(productId, kind) {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(Boolean(productId));
  const [error, setError] = useState(null);
  const [nextOffset, setNextOffset] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setBatches([]);
    setError(null);
    setNextOffset(null);
    setLoading(Boolean(productId));
    if (productId) {
      creativeApi.getGenerationHistory(productId, kind)
        .then((response) => {
          if (!active) return;
          setBatches(response.batches || []);
          setNextOffset(response.nextOffset);
        })
        .catch((err) => { if (active) setError(err.message); })
        .finally(() => { if (active) setLoading(false); });
    }
    return () => { active = false; };
  }, [productId, kind, reload]);

  const loadMore = async () => {
    if (loading || nextOffset == null) return;
    setLoading(true);
    setError(null);
    try {
      const response = await creativeApi.getGenerationHistory(productId, kind, nextOffset);
      setBatches((current) => {
        const ids = new Set(current.map((batch) => batch.id));
        return [...current, ...(response.batches || []).filter((batch) => !ids.has(batch.id))];
      });
      setNextOffset(response.nextOffset);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // After a run: fetch the newest page and put batches not shown yet on top,
  // keeping everything already loaded (older pages included) in place.
  const refreshLatest = async () => {
    if (!productId) return;
    try {
      const response = await creativeApi.getGenerationHistory(productId, kind);
      if (batches.length === 0) {
        setBatches(response.batches || []);
        setNextOffset(response.nextOffset);
        setError(null);
        return;
      }
      const ids = new Set(batches.map((batch) => batch.id));
      const fresh = (response.batches || []).filter((batch) => !ids.has(batch.id));
      if (fresh.length) {
        setBatches((current) => {
          const shown = new Set(current.map((batch) => batch.id));
          return [...fresh.filter((batch) => !shown.has(batch.id)), ...current];
        });
        // New rows shift the server's paging; move the cursor past them.
        setNextOffset((offset) => (offset == null ? null : offset + fresh.length));
      }
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  };

  return { batches, loading, error, nextOffset, loadMore, refreshLatest, retry: () => setReload((value) => value + 1) };
}

const isJobActive = (job) => Boolean(job) && (job.status == null || job.status === "queued" || job.status === "running");

export default function GenerateView({ ctx }) {
  const { selectedProductId } = ctx;
  // The paper look arranges the same pieces differently (see the end of this component).
  // Opened from the job tracker: outline what that job made, this visit only.
  const [highlight] = useState(() => ctx.peekResultHighlight?.() || null);
  useEffect(() => { ctx.clearResultHighlight?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const models = useRunModels(selectedProductId);
  const [mode, setMode] = useState(() => {
    try {
      const saved = localStorage.getItem(`cs-generate-mode:${ctx.userId}`);
      // "scripts" was its own tab before it merged into Briefs.
      if (saved === "scripts") return "briefs";
      return MODES.some((item) => item.key === saved) ? saved : "statics";
    } catch { return "statics"; }
  });
  useEffect(() => {
    if (!ctx.userId) return;
    try { localStorage.setItem(`cs-generate-mode:${ctx.userId}`, mode); } catch { /* Keep session state. */ }
  }, [ctx.userId, mode]);
  const [galleryLayout, setGalleryLayout] = useState(() => {
    try {
      const saved = localStorage.getItem(GALLERY_LAYOUT_KEY);
      return GALLERY_LAYOUTS.some((item) => item.key === saved) ? saved : "masonry";
    } catch { return "masonry"; }
  });
  const chooseGalleryLayout = (key) => {
    setGalleryLayout(key);
    try { localStorage.setItem(GALLERY_LAYOUT_KEY, key); } catch { /* Keep session state. */ }
  };
  const [formats, setFormats] = useState([]);
  const [formatsLoading, setFormatsLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [err, setErr] = useState(null);
  useEffect(() => { if (err) toast.error(err); }, [err]);
  const [generatedLoading, setGeneratedLoading] = useState(false);
  const [nextStaticOffset, setNextStaticOffset] = useState(null);
  const staticRequest = useRef(0);

  // What Visual inspiration last reported: the saved image picks for this product.
  const [visualSelection, setVisualSelection] = useState(null);
  const [visualOpen, setVisualOpen] = useState(false);
  // The "Start new static" popup. Its choices live inside it and are kept while this page stays open.
  const [startOpen, setStartOpen] = useState(false);
  // Mixes: one batch of statics across the brand's products, shown as one tile each in the day it was made.
  // Read (and kept fresh) only while Statics is showing.
  const { mixes, loading: mixesLoading, jobIds: mixJobIds, refresh: refreshMixes, start: startMix } = useMixes(mode === "statics" ? selectedProductId : null, ctx.selectedBrandId);
  const [mixStartOpen, setMixStartOpen] = useState(false);
  // The mix whose ads are open, kept with the product it was opened under so another product never shows it.
  const [openMix, setOpenMix] = useState(null);
  const openMixId = openMix && openMix.productId === selectedProductId ? openMix.id : null;
  // Paper: the shape of the run just started ({ count, ratios }), for its placeholder tiles
  // while the server is still answering; `launchedShapes` keeps it per job id after that.
  const [pendingRun, setPendingRun] = useState(null);
  const launchedShapes = useRef({});

  const load = async (productId, offset = 0) => {
    const requestId = ++staticRequest.current;
    if (!productId) { setItems([]); setNextStaticOffset(null); setGeneratedLoading(false); return; }
    setGeneratedLoading(true);
    setErr(null);
    try {
      const response = await creativeApi.getGenerated(productId, offset);
      if (requestId !== staticRequest.current) return;
      setItems((current) => {
        if (offset === 0) return response.items || [];
        const ids = new Set(current.map((item) => item.id));
        return [...current, ...(response.items || []).filter((item) => !ids.has(item.id))];
      });
      setNextStaticOffset(response.nextOffset ?? null);
    } catch (error) {
      if (requestId === staticRequest.current) setErr(error.message);
    } finally {
      if (requestId === staticRequest.current) setGeneratedLoading(false);
    }
  };

  // After a run: put the new images on top of what is already loaded (older
  // pages included) instead of reloading the grid from page one.
  const loadLatest = async (productId) => {
    if (!productId) return;
    if (items.length === 0) { await load(productId); return; }
    const requestId = staticRequest.current;
    try {
      const response = await creativeApi.getGenerated(productId, 0);
      if (requestId !== staticRequest.current) return;
      const ids = new Set(items.map((item) => item.id));
      const fresh = (response.items || []).filter((item) => !ids.has(item.id));
      if (!fresh.length) return;
      setItems((current) => {
        const shown = new Set(current.map((item) => item.id));
        return [...fresh.filter((item) => !shown.has(item.id)), ...current];
      });
      // New rows shift the server's paging; move the cursor past them.
      setNextStaticOffset((offset) => (offset == null ? null : offset + fresh.length));
    } catch (error) {
      if (requestId === staticRequest.current) setErr(error.message);
    }
  };

  useEffect(() => {
    setFormatsLoading(true);
    creativeApi.getFormats()
      .then((response) => setFormats(response.formats || []))
      .catch((error) => setErr(error.message))
      .finally(() => setFormatsLoading(false));
  }, []);

  useEffect(() => {
    setItems([]);
    setNextStaticOffset(null);
    load(selectedProductId);
    return () => { staticRequest.current += 1; };
  }, [selectedProductId]);

  // Each format's display name, for the cards and the download file names.
  const formatNames = useMemo(() => Object.fromEntries(formats.map((format) => [format.slug, format.category])), [formats]);

  // Only for `starting` and `launch`. Progress, placeholders and refreshes follow
  // every image job for this product (generateJobs below), not just the newest.
  const { starting: generateStarting, launch: launchGenerate } = useJobRunner({
    kind: "generate_ad",
    productId: selectedProductId,
    enabled: Boolean(selectedProductId),
    restoreFinished: false,
  });

  // Starts the run the popup asked for. `body` is everything but the product and the model choices;
  // `shape` is { count, ratios } for the placeholder tiles. Resolves to an error message, or null once it has started.
  const runStatics = async (body, shape) => {
    if (!selectedProductId) return "Select a product first.";
    setBulkAction(null);
    setSelectedImages(new Set());
    setBulkMessage("");
    setErr(null);
    try {
      // The tiles take their shape from the click, not from the server reply.
      setPendingRun(shape);
      const jobId = await launchGenerate(async () => {
        const id = (await creativeApi.runGenerate({ productId: selectedProductId, aiSelections: models.forRun(RUN_OPERATIONS.statics), ...body })).jobId;
        // Known before the job is tracked, so its first render already has the right tiles.
        if (id) launchedShapes.current[id] = shape;
        return id;
      });
      if (jobId) models.reset(RUN_OPERATIONS.statics);
      return null;
    } catch (error) {
      return error.message || "Couldn't start the run.";
    }
  };

  // Starts a mix. As with a run of statics, select mode ends first: its bar is hidden while ads are being made.
  const runMix = (body) => {
    setBulkAction(null);
    setSelectedImages(new Set());
    setBulkMessage("");
    return startMix(body);
  };

  // ── Edits ("change only this") ──
  // Which version each card shows, when it isn't the latest: { adId: versionId }.
  const [versionPick, setVersionPick] = useState({});
  const pickVersion = useCallback((adId, versionId) => setVersionPick((current) => ({ ...current, [adId]: versionId })), []);
  // Rating, selecting, and launching, downloading or deleting the gallery's ads. A mix's popup uses the same on its own ads.
  const statics = useStaticActions({
    items, setItems, versionPick, brand: ctx.selectedBrand,
    names: { brand: ctx.selectedBrand?.name || "", product: ctx.selectedProduct?.name || "", formatNames },
    onDeleted: (deleted) => setNextStaticOffset((offset) => (offset == null ? null : Math.max(0, offset - deleted.size))),
    onError: setErr,
    resetKey: `${selectedProductId}|${mode}`,
  });
  const { rate, bulkSession, bulkAction, setBulkAction, selectedImages, setSelectedImages, toggleImage, bulkBusy, setBulkBusy, bulkMessage, setBulkMessage } = statics;
  const { jobs: allJobs, track } = useJobs();
  const editJobs = useMemo(() => Object.values(allJobs).filter((item) => (item.type || item.meta?.kind) === "edit_ad" && item.meta?.productId === selectedProductId), [allJobs, selectedProductId]);
  const isActive = (item) => item.status == null || item.status === "queued" || item.status === "running";
  // The ad (original) a job's edited version belongs to.
  const adOfVersion = (versionId) => items.find((item) => versionsOf(item).some((version) => version.id === versionId))?.id;
  const editingAds = new Set(editJobs.filter(isActive).map((item) => adOfVersion(item.adId)).filter(Boolean));

  const requestEdit = async (item, version, note, includePair, marks = null) => {
    try {
      const { jobId, twin } = await creativeApi.editGenerated(version.id, note, includePair, marks);
      const meta = { kind: "edit_ad", brandId: ctx.selectedBrandId, productId: selectedProductId };
      track(jobId, meta, { adId: version.id });
      // The paired version (when ticked) gets the same edit as its own job.
      if (twin?.jobId) track(twin.jobId, meta, { adId: twin.adId });
      return true;
    } catch (error) { setErr(error.message); return false; }
  };

  // Every image job for this product, wherever it was started (this tab, Weekly,
  // a competitor or top ad). Several can run at once.
  const generateJobs = useMemo(() => Object.values(allJobs).filter((item) => (item.type || item.meta?.kind) === "generate_ad" && item.meta?.productId === selectedProductId), [allJobs, selectedProductId]);
  const activeGenerateJobs = useMemo(() => generateJobs.filter(isActive), [generateJobs]);

  // New images land in the grid as each variation finishes, and once more when
  // a job ends, for every job seen running here. A job that finished while this
  // tab was closed is already in the first page load.
  const seenGenerate = useRef(new Map()); // job id → variations done when last seen
  useEffect(() => {
    let changed = false;
    for (const item of generateJobs) {
      // A mix's ads never join this list (they fill the mix's own tile), so its jobs reload nothing here.
      if (mixJobIds.has(item.id)) continue;
      const done = Number(item.progress?.done) || 0;
      const seen = seenGenerate.current.get(item.id);
      if (isActive(item)) {
        if (seen === undefined) seenGenerate.current.set(item.id, done);
        else if (done > seen) { seenGenerate.current.set(item.id, done); changed = true; }
      } else if (seen !== undefined && seen !== "finished") {
        seenGenerate.current.set(item.id, "finished");
        changed = true;
      }
    }
    if (changed) loadLatest(selectedProductId);
    // Runs when a job's progress or state changes; loadLatest reads the latest render's items.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generateJobs]);

  // When an edit finishes, reload just that ad and show its newest version.
  const watchedEdits = useRef(new Set());
  const finishedEdits = useRef(new Set());
  useEffect(() => {
    for (const item of editJobs) {
      if (isActive(item)) { watchedEdits.current.add(item.id); continue; }
      if (!watchedEdits.current.has(item.id) || finishedEdits.current.has(item.id)) continue;
      finishedEdits.current.add(item.id);
      const adId = item.result?.rootId || adOfVersion(item.adId);
      if (item.status !== "completed" || !adId) continue;
      creativeApi.getGeneratedOne(selectedProductId, adId).then((response) => {
        const fresh = response.items?.[0];
        if (!fresh) return;
        setItems((current) => current.map((existing) => (existing.id === adId ? fresh : existing)));
        setVersionPick((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== adId)));
      }).catch((error) => setErr(error.message));
    }
    // Runs when a job changes state; the lookups read the latest render's items.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editJobs]);

  const selectAllImages = async (checked) => {
    if (!checked) { setSelectedImages(new Set()); return; }
    const session = bulkSession.current;
    setBulkBusy(true);
    setBulkMessage("Selecting all images…");
    setErr(null);
    try {
      // Fetch every page so Select All includes older generations too.
      const all = new Map(items.map((item) => [item.id, item]));
      let offset = nextStaticOffset;
      while (offset != null) {
        const response = await creativeApi.getGenerated(selectedProductId, offset);
        if (session !== bulkSession.current) return;
        for (const item of response.items || []) all.set(item.id, item);
        offset = response.nextOffset ?? null;
      }
      if (session !== bulkSession.current) return;
      setItems(Array.from(all.values()));
      setNextStaticOffset(null);
      setSelectedImages(new Set(all.keys()));
      setBulkMessage("");
    } catch (error) {
      if (session === bulkSession.current) { setErr(error.message); setBulkMessage(""); }
    } finally {
      if (session === bulkSession.current) setBulkBusy(false);
    }
  };

  const imageItems = items;
  // On from the click (generateStarting), so the button and tiles change before the server answers.
  const generationActive = generateStarting || activeGenerateJobs.length > 0;
  useEffect(() => { if (!generateStarting) setPendingRun(null); }, [generateStarting]);
  // One tile (or pair) per variation still to come, across every running job.
  // A run started here keeps the shape of its click; one started elsewhere
  // (Weekly, a competitor or top ad) uses the plan the server reports.
  const tilesFor = (item) => {
    const shape = launchedShapes.current[item.id];
    const plan = item.plan || {};
    // The server caps a run at 8 variations (generate-ad-job.ts MAX_VARIATIONS).
    const count = Math.min(8, shape?.count || Number(plan.variationCount) || Number(item.progress?.total) || 1);
    const ratios = shape?.ratios
      || (plan.includePortrait && (plan.aspectRatio === "1:1" || plan.aspectRatio === "4:5") ? [plan.aspectRatio, "9:16"] : [plan.aspectRatio || null]);
    const left = Math.max(0, count - (Number(item.progress?.done) || 0));
    return Array.from({ length: left }, () => ratios);
  };
  const pendingTiles = generationActive
    // A mix's ads fill its own tile, so its jobs get no placeholder tiles here.
    ? [...(generateStarting && pendingRun ? Array.from({ length: pendingRun.count }, () => pendingRun.ratios) : []), ...activeGenerateJobs.filter((item) => !mixJobIds.has(item.id)).flatMap(tilesFor)]
    : null;
  const onlyMixRunning = !generateStarting && activeGenerateJobs.length > 0 && activeGenerateJobs.every((item) => mixJobIds.has(item.id));

  // The Statics / Briefs switcher sits at the top of each workspace's sidebar.
  const modeSwitcher = (
    <div className="csp-pills csp-switch" role="group" aria-label="Generate mode">
      {MODES.map((item) => (
        <button key={item.key} type="button" onClick={() => setMode(item.key)} className={cn("csp-pill", mode === item.key && "is-active")} aria-pressed={mode === item.key}>
          {item.label}
        </button>
      ))}
    </div>
  );

  // Why a new run cannot start right now, said in the popup beside its Generate button.
  const startBlocked = generationActive ? "Ads are being generated. You can start the next run when they are done."
    : bulkBusy ? "Wait for the download or delete to finish." : null;
  // Under each image: its format (after the product, when the brand has several) and who it is for.
  const cardDetails = { formatNames, productName: (ctx.products?.length || 0) > 1 ? ctx.selectedProduct?.name || "" : "" };

  // Launch, download or delete several images at once.
  const showBulk = !generationActive && (imageItems.length > 0 || bulkMessage);
  // The layout choice shows whenever there is a gallery to lay out, a run in progress included.
  const showLayouts = Boolean(selectedProductId) && (imageItems.length > 0 || mixes.length > 0 || generationActive);
  const allChecked = nextStaticOffset == null && items.length > 0 && items.every((item) => selectedImages.has(item.id)) ? true : selectedImages.size > 0 ? "indeterminate" : false;

  const staticResults = !selectedProductId ? (
    <WorkspaceEmpty icon={Box} title="Select a product" hint="Choose a brand and product above to configure and generate static ads." />
  ) : formatsLoading || mixesLoading || (generatedLoading && imageItems.length === 0) ? (
    <GenerateLoading skeleton="images" dated={galleryLayout === "calendar"} label={formatsLoading ? "Loading generation options…" : "Loading previous images…"} />
  ) : imageItems.length === 0 && mixes.length === 0 && !generationActive ? (
    <WorkspaceEmpty icon={Flame} title="No generated ads yet" hint="Press Start new static to make your first ads." />
  ) : (
    <>
      {generationActive && <GeneratingNotice label={onlyMixRunning ? "Making your mix… new ads will appear in its tile." : "Generating static variations… new images will appear at the top."} />}
      <GenerationGrid items={imageItems} rate={rate} selecting={Boolean(bulkAction)} selected={selectedImages} toggle={toggleImage} disabled={bulkBusy}
        pick={versionPick} setPick={pickVersion} onEdit={requestEdit} editing={editingAds} highlight={highlight} dated={galleryLayout === "calendar"} flow={galleryLayout === "calendar" ? null : galleryLayout} pending={pendingTiles} details={cardDetails}
        extras={mixes.map((mix) => ({ key: mix.id, createdAt: mix.createdAt, node: <MixTile mix={mix} onOpen={() => setOpenMix({ productId: selectedProductId, id: mix.id })} /> }))} />
    </>
  );
  const launchDialog = <StaticActionDialogs actions={statics} brandName={ctx.selectedBrand?.name || ""} />;
  const loadMoreStatics = nextStaticOffset != null && !generationActive && (
    <button type="button" onClick={() => load(selectedProductId, nextStaticOffset)} disabled={generatedLoading || bulkBusy} className="csp-btn is-quiet csp-gn-more">
      {generatedLoading ? "Loading…" : "Load more statics"}
    </button>
  );
  const briefPanel = mode === "briefs" && <BriefPanel key={selectedProductId} productId={selectedProductId} clientId={ctx.selectedBrandId} adAccountId={ctx.selectedBrand?.metaAdAccountId || null} highlight={highlight} />;

  // Paper: the switcher and the "Start new" button on top, then a full-width results card
  // headed by the bulk actions.
  return (
    <ModeSwitcherContext.Provider value={modeSwitcher}>
      <div className="csp-fill csp-gn">
        {mode === "statics" && (
          <GenerateWorkspace
            isStatics
            title="Gallery"
            headActions={(showLayouts || showBulk) && (
              <div className="csp-gn-headacts">
                {showLayouts && (
                  <div className="csp-gn-layout" role="group" aria-label="Gallery layout">
                    {GALLERY_LAYOUTS.map(({ key, label, Icon }) => (
                      <button key={key} type="button" aria-pressed={galleryLayout === key} aria-label={label} title={label} onClick={() => chooseGalleryLayout(key)}><Icon /></button>
                    ))}
                  </div>
                )}
                {showBulk && <StaticBulkBar actions={statics} allChecked={allChecked} onSelectAll={selectAllImages} hasItems={imageItems.length > 0} loading={generatedLoading} />}
              </div>
            )}
            action={(
              <div className="csp-gn-opts__actions">
                <button type="button" className="csp-btn is-raised" onClick={() => setMixStartOpen(true)} disabled={!selectedProductId}><Layers aria-hidden="true" />Create a mix</button>
                <button type="button" className="cs-primary-button" onClick={() => setStartOpen(true)} disabled={!selectedProductId}><Plus className="h-4 w-4" />Start new static</button>
              </div>
            )}
          >
            {staticResults}
            {launchDialog}
            {openMixId && <MixPopup key={openMixId} mixId={openMixId} summary={mixes.find((mix) => mix.id === openMixId) || null} onClose={() => setOpenMix(null)} onChanged={refreshMixes} onReleased={() => load(selectedProductId)}
              Grid={GenerationGrid} brand={ctx.selectedBrand} brandId={ctx.selectedBrandId} formatNames={formatNames} />}
            {loadMoreStatics}
            {/* Mounted with the tab, so the saved image picks are ready before the popup opens. */}
            <VisualInspiration key={selectedProductId || "none"} productId={selectedProductId} clientId={ctx.selectedBrandId} open={visualOpen} onOpenChange={setVisualOpen} onChange={setVisualSelection} />
          </GenerateWorkspace>
        )}
        {briefPanel}
        <StartStaticDialog open={startOpen} onClose={() => setStartOpen(false)} productId={selectedProductId} productType={ctx.selectedProduct?.productType} clientId={ctx.selectedBrandId} formats={formats} formatsLoading={formatsLoading}
          models={models} visual={visualSelection} onOpenVisual={() => setVisualOpen(true)} blocked={startBlocked} onRun={runStatics} />
        <MixDialog open={mixStartOpen} onClose={() => setMixStartOpen(false)} brandId={ctx.selectedBrandId} products={ctx.products || []} currentProductId={selectedProductId} blocked={startBlocked} onRun={runMix} />
      </div>
    </ModeSwitcherContext.Provider>
  );
}

function BriefPanel({ productId, clientId, adAccountId = null, highlight = null }) {
  const models = useRunModels(productId);
  const [startOpen, setStartOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const history = useGenerationHistory(productId, "all");
  const { batches } = history;
  // Background job: progress shows in the job tracker; results load into the grid when it finishes.
  const { job, start } = useJobRunner({
    kind: "generate_brief", productId, enabled: Boolean(productId), restoreFinished: false,
    onComplete: () => history.refreshLatest(),
  });
  // Script jobs started before the tabs merged still refresh the grid.
  const { job: scriptsJob } = useJobRunner({
    kind: "generate_scripts", productId, enabled: Boolean(productId), restoreFinished: false,
    onComplete: () => history.refreshLatest(),
  });
  const busy = starting || isJobActive(job) || isJobActive(scriptsJob);
  const { track } = useJobs();
  // Static brief → static ad. The planner keeps the brief's format, headlines
  // and on-image copy (same path as Weekly → Generate Static). Older briefs
  // saved only on a weekly idea go through that idea instead.
  const generateStatic = async (entry) => {
    try {
      const aiSelections = models.forRun(RUN_OPERATIONS.weeklyStatic);
      const { jobId } = entry.legacyWeekly && entry.ideaId
        ? await creativeApi.generateIdeaStatic(entry.ideaId, productId, aiSelections)
        : await creativeApi.runGenerate({ productId, briefBatchId: entry.batchId, briefIndex: entry.index, aiSelections });
      track(jobId, { kind: "generate_ad", productId, ...(entry.ideaId ? { ideaId: entry.ideaId } : {}) });
      toast.success("Making the static. It will appear under Statics when it's done.");
      return true;
    } catch (e) { toast.error(e.message); return false; }
  };
  // Starts the run the popup asked for; resolves to an error message, or null once it has started.
  const run = async (inputs) => {
    if (!productId) return "Select a product first.";
    setStarting(true);
    try {
      const { jobId } = await creativeApi.generateConceptBrief({ productId, ...inputs, aiSelections: models.forRun(RUN_OPERATIONS.brief) });
      start(jobId);
      models.reset(RUN_OPERATIONS.brief);
      return null;
    } catch (error) {
      return error.message || "Couldn't start the brief.";
    } finally {
      setStarting(false);
    }
  };
  // Why a new one cannot start right now, said in the popup beside its Generate button.
  const blocked = busy ? "A brief is being written. You can start the next one when it is done."
    : history.loading ? "Loading your saved briefs…"
      : history.error ? "Your saved briefs did not load. Close this and retry that first." : null;

  return (
    <GenerateWorkspace
      title="Briefs and scripts"
      action={<button type="button" className="cs-primary-button" onClick={() => setStartOpen(true)} disabled={!productId}><Plus className="h-4 w-4" />Start new brief</button>}
    >
      {/* Paper keeps "load older" under the results; a load error still shows on top. */}
      {(history.error) && <HistoryControls history={history} disabled={busy} />}
      {!productId ? (
        <WorkspaceEmpty icon={Box} title="Select a product" hint="Choose a product above before generating briefs." />
      ) : history.loading && batches.length === 0 ? (
        <GenerateLoading skeleton="briefs" label="Loading saved briefs…" />
      ) : busy && batches.length === 0 ? (
        <GenerateLoading label="Writing… it will appear here when it's done." />
      ) : batches.length === 0 ? (
        <WorkspaceEmpty icon={ClipboardList} title="No briefs yet" hint="Press Start new brief to write a video brief, a video script, a static brief or a UGC creator brief." />
      ) : (
        <>
          {busy && <GeneratingNotice label="Writing… new briefs will appear at the top." />}
          <TextResultsGrid entries={toTextEntries(batches)} highlight={highlight} dated={true} onGenerateStatic={generateStatic} productId={productId} adAccountId={adAccountId} />
        </>
      )}
      {!history.error && <HistoryControls history={history} disabled={busy} />}
      <StartBriefDialog open={startOpen} onClose={() => setStartOpen(false)} productId={productId} clientId={clientId} models={models} busy={busy} blocked={blocked} onRun={run} />
    </GenerateWorkspace>
  );
}

function GenerateWorkspace({ action, children, isStatics = false, title = "Results", headActions = null }) {
  const modeSwitcher = useContext(ModeSwitcherContext);
  // Paper: the switcher and the "Start new" button sit on the canvas; the results
  // card below takes the full width and scrolls inside itself.
  return (
    <div className="csp-gn-work">
      <section className="csp-gn-opts" aria-label="Start">
        {modeSwitcher}
        {action}
      </section>
      <section className={cn("csp-card csp-gn-results", isStatics && "is-statics")} aria-label={title}>
        <header className="csp-gn-results__head">
          <h2>{title}</h2>
          {headActions}
        </header>
        <ScrollArea className="csp-gn-scroll" viewportClassName="csp-gn-viewport">
          <div className="csp-gn-results__body">{children}</div>
        </ScrollArea>
      </section>
    </div>
  );
}

function WorkspaceEmpty({ icon: Icon, title, hint }) {
  return <div className="csp-gn-blank"><PaperEmpty icon={Icon} title={title} hint={hint} /></div>;
}

// `skeleton` (paper): placeholder image tiles or brief cards instead of a spinner, for page load and product switch.
function GenerateLoading({ label, skeleton = null, dated = true }) {
  if (skeleton === "images") {
    return (
      <div className="csp-gn-days" role="status" aria-busy="true" aria-label={label}>
        <section>
          {dated && <h3 className="csp-gn-day"><span className="csp-skel" style={{ width: 120, height: 16 }} /></h3>}
          <div className="csp-gn-gallery">
            {Array.from({ length: 8 }).map((_, index) => <div key={index}><span className="csp-skel csp-gn-skel-shot" /></div>)}
          </div>
        </section>
      </div>
    );
  }
  if (skeleton === "briefs") {
    return (
      <div className="csp-gn-skel-briefs" role="status" aria-busy="true" aria-label={label}>
        {[0, 1, 2].map((index) => (
          <div key={index} className="csp-card csp-gn-skel-brief" aria-hidden="true">
            <span className="csp-skel" style={{ width: "38%", height: 18 }} />
            <span className="csp-skel" style={{ width: "100%", height: 12 }} />
            <span className="csp-skel" style={{ width: "92%", height: 12 }} />
            <span className="csp-skel" style={{ width: "64%", height: 12 }} />
          </div>
        ))}
      </div>
    );
  }
  return <div className="csp-loading csp-gn-blank" role="status"><Loader2 className="animate-spin" /><span>{label}</span></div>;
}

// Shown above existing results while a run is in progress, so they stay visible.
function GeneratingNotice({ label }) {
  return (
    <div role="status" className="csp-banner is-info">
      <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
      <span>{label}</span>
    </div>
  );
}

// An ad and its edits. versions[0] is the original; each edit follows in order.
/** Whether something was made by the job opened from the tracker (its run window). */
const madeIn = (highlight, createdAt) => {
  if (!highlight || !createdAt) return false;
  const at = new Date(createdAt).getTime();
  return at >= highlight.since && at <= highlight.until;
};
export { versionsOf };
// Kinds of image-check issue that are named ahead of their detail.
const ISSUE_LABELS = { legibility: "Hard to read text", interface: "App screen looks wrong" };
const issueLine = (issue) => {
  const label = ISSUE_LABELS[issue?.type];
  const detail = typeof issue?.detail === "string" ? issue.detail.trim() : "";
  return label ? (detail ? `${label}: ${detail}` : label) : detail;
};
/** What the finished-image check and the claim check flagged, as plain lines. */
const imageWarnings = (version) => [
  ...(version.briefMeta?.image_check?.issues || []).map(issueLine),
  ...(version.briefMeta?.fact_flags || []),
].filter((line) => typeof line === "string" && line);

/** "Today", "Yesterday" or the date, for the day headings in the paper history. */
const dayLabel = (createdAt) => {
  const date = new Date(createdAt);
  if (!createdAt || Number.isNaN(date.getTime())) return "Earlier";
  const startOf = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const now = new Date();
  const days = Math.round((startOf(now) - startOf(date)) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
};
/** The start of a date's day as a number, for putting days in order; 0 when there is no date. */
const dayStart = (createdAt) => {
  const date = new Date(createdAt);
  return !createdAt || Number.isNaN(date.getTime()) ? 0 : new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};
/** A list of [label, entries] pairs in first-seen order (the lists arrive newest first). */
const byDay = (list, dateOf) => {
  const days = new Map();
  for (const entry of list) {
    const label = dayLabel(dateOf(entry));
    if (!days.has(label)) days.set(label, []);
    days.get(label).push(entry);
  }
  return Array.from(days);
};

// Class names of an image tile and its popups.
const SHOT_PAPER = {
  card: "csp-gn-shot", spinner: "text-[color:var(--csp-ink-45)]", missing: "text-[color:var(--csp-ink-60)]", editing: "csp-gn-editing",
  select: "csp-gn-select", checkbox: "csp-gn-checkbox", check: "csp-gn-badge is-check", version: "csp-gn-badge is-version",
  fab: "csp-gn-fab", edit: "is-edit",
  rateNote: "csp-scope csp-gn-note is-rating",
  foot: "csp-gn-note__foot", hint: "csp-gn-note__hint", cancel: "csp-btn is-quiet is-small", apply: "csp-btn is-primary is-small csp-gn-note__apply", undo: "csp-btn is-quiet is-small csp-gn-quiet-danger csp-gn-note__undo",
};

/**
 * The generated images, pairs kept together; a tile opens the full image.
 * `dated` (paper look only) splits them under day headings. `pending` (paper
 * look only) is the run in progress: one entry per variation, each a list of
 * aspect ratios (two for a pair), drawn as placeholder tiles ahead of the rest.
 * `details` ({ formatNames, productName }) adds two short lines under each image;
 * `details.productNames` ({ productId: name }) names each ad's own product when the list spans several.
 * `extras` (with `dated` or `flow`): other tiles ([{ key, createdAt, node }], a mix each) placed first in the day they were made.
 * `flow` ("rows" or "masonry") drops the day headings for one run of tiles, newest first, extras in date order with the ads:
 * "rows" keeps the cards in even rows, "masonry" packs every image by its own shape into as many columns as fit.
 */
export function GenerationGrid({ items, rate, selecting, selected, toggle, disabled, pick, setPick, onEdit, editing, highlight = null, dated = false, flow = null, pending = null, details = null, extras = null }) {
  const [previewId, setPreviewId] = useState(null);
  const groups = new Map();
  for (const item of items) {
    const key = item.briefMeta?.pair_id || item.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  // Match the visual group order, including square/portrait pairs.
  const previewItems = Array.from(groups.values()).flatMap((group) => [...group].sort((a, b) => Number(a.briefMeta?.aspect_ratio === "9:16") - Number(b.briefMeta?.aspect_ratio === "9:16"))).filter((item) => shownVersion(item, pick).imageUrl);
  const preview = previewItems.find((item) => item.id === previewId) || null;
  // Looking at an older version is for the expanded view only: leaving it
  // (closing, or moving to another image) puts the card back on the latest.
  const leavePreview = (nextId) => {
    if (previewId && previewId !== nextId) setPick(previewId, null);
    setPreviewId(nextId);
  };
  const navigatePreview = (direction) => {
    const index = previewItems.findIndex((item) => item.id === previewId);
    leavePreview(previewItems[(index + direction + previewItems.length) % previewItems.length]?.id ?? previewId);
  };
  const versions = preview ? versionsOf(preview) : [];
  const current = preview ? shownVersion(preview, pick) : null;
  const warnings = current ? imageWarnings(current) : [];
  const hasBar = versions.length > 1 || warnings.length > 0;
  const portraitLast = (group) => group.sort((a, b) => Number(a.briefMeta?.aspect_ratio === "9:16") - Number(b.briefMeta?.aspect_ratio === "9:16"));
  // One ad's card with its lines. `group` is the ad alone, or the ad and its paired copy.
  const renderItem = (item, group) => <>
    <GeneratedImage item={item} current={shownVersion(item, pick)} rate={rate} selecting={selecting} selected={selected.has(item.id)} toggle={toggle} disabled={disabled}
      onPreview={() => setPreviewId(item.id)} onEdit={onEdit} editing={editing.has(item.id)} isNew={versionsOf(item).some((version) => madeIn(highlight, version.createdAt))}
      pairRatio={group.find((other) => other.id !== item.id)?.briefMeta?.aspect_ratio || (group.length > 1 ? "other" : null)} />
    {details && <ShotDetails item={item} formatNames={details.formatNames} productName={details.productNames ? details.productNames[item.productId] || "" : details.productName} showDate={Boolean(flow)} />}
  </>;
  // One ad, or a square and its portrait copy side by side.
  const renderGroup = ([key, group]) => <div key={key} className={group.length > 1 ? ("csp-gn-pair") : undefined}>
    {portraitLast(group).map((item) => <div key={item.id}>{renderItem(item, group)}</div>)}
  </div>;
  const pendingTile = (ratio) => <div className="csp-gn-shot csp-gn-pending" style={{ aspectRatio: /^\d+:\d+$/.test(ratio || "") ? ratio.replace(":", " / ") : "1 / 1" }}><DiffusionLoader /></div>;
  const pendingCells = pending?.length > 0 && pending.map((ratios, index) => <div key={`pending:${index}`} className={ratios.length > 1 ? "csp-gn-pair" : undefined}>
    {ratios.map((ratio, ratioIndex) => <div key={ratioIndex}>{pendingTile(ratio)}</div>)}
  </div>);
  const pendingGallery = pendingCells && <div className="csp-gn-gallery">{pendingCells}</div>;
  // The days, newest first: each day's ads, with any extra tiles (mixes) made that day ahead of them.
  // A day with only extras still gets its section.
  const days = new Map();
  const dayOf = (createdAt) => {
    const label = dayLabel(createdAt);
    if (!days.has(label)) days.set(label, { label, at: dayStart(createdAt), groups: [], extras: [] });
    return days.get(label);
  };
  const flat = flow === "rows" || flow === "masonry";
  if (dated && !flat) {
    for (const entry of groups) dayOf(entry[1][0]?.createdAt).groups.push(entry);
    for (const extra of extras || []) dayOf(extra.createdAt).extras.push(extra);
  }
  // Rows and masonry: one run of tiles with no day headings, ads and extra tiles (mixes) together, newest first.
  const timeOf = (createdAt) => { const at = new Date(createdAt).getTime(); return Number.isNaN(at) ? 0 : at; };
  const flowEntries = flat ? [
    ...Array.from(groups, (entry) => ({ at: timeOf(entry[1][0]?.createdAt), entry })),
    ...(extras || []).map((extra) => ({ at: timeOf(extra.createdAt), extra })),
  ].sort((a, b) => b.at - a.at) : [];
  // Masonry: every image is its own tile (a pair's two stay next to each other in the order), sized by its own shape.
  // `weight` is the tile's height over its width, plus room for the lines under it; it only balances the columns.
  const metaWeight = details ? 0.16 : 0;
  const shapeWeight = (item) => {
    const version = shownVersion(item, pick);
    const meta = version.briefMeta || item.briefMeta;
    const [w, h] = (/^\d+:\d+$/.test(meta?.aspect_ratio || "") ? meta.aspect_ratio.split(":") : /^\d+x\d+$/.test(meta?.actual_size || "") ? meta.actual_size.split("x") : [1, 1]).map(Number);
    return w > 0 && h > 0 ? h / w : 1;
  };
  const ratioWeight = (ratio) => { const [w, h] = /^\d+:\d+$/.test(ratio || "") ? ratio.split(":").map(Number) : [1, 1]; return w > 0 && h > 0 ? h / w : 1; };
  const masonryTiles = flow === "masonry" ? [
    ...(pending || []).flatMap((ratios, index) => ratios.map((ratio, ratioIndex) => ({ key: `pending:${index}:${ratioIndex}`, weight: ratioWeight(ratio), node: pendingTile(ratio) }))),
    ...flowEntries.flatMap(({ entry, extra }) => (extra
      ? [{ key: `extra:${extra.key}`, weight: 1.16, node: extra.node }]
      : portraitLast(entry[1]).map((item) => ({ key: item.id, weight: shapeWeight(item) + metaWeight, node: renderItem(item, entry[1]) })))),
  ] : [];
  const gallery = flow === "masonry" ? (
    <MasonryFlow tiles={masonryTiles} />
  ) : flow === "rows" ? (
    <div className="csp-gn-gallery">
      {pendingCells}
      {flowEntries.map(({ entry, extra }) => (extra ? <div key={`extra:${extra.key}`}>{extra.node}</div> : renderGroup(entry)))}
    </div>
  ) : dated ? (
    <div className="csp-gn-days">
      {pendingGallery && <section><h3 className="csp-gn-day">Generating <span>({pending.reduce((count, ratios) => count + ratios.length, 0)})</span></h3>{pendingGallery}</section>}
      {Array.from(days.values()).sort((a, b) => b.at - a.at).map((day) => (
        <section key={day.label}>
          <h3 className="csp-gn-day">{day.label} <span>({day.extras.length + day.groups.reduce((count, [, group]) => count + group.length, 0)})</span></h3>
          <div className="csp-gn-gallery">
            {day.extras.map((extra) => <div key={extra.key}>{extra.node}</div>)}
            {day.groups.map(renderGroup)}
          </div>
        </section>
      ))}
    </div>
  ) : (
    <>{pendingGallery}<div className="csp-gn-gallery">{Array.from(groups, renderGroup)}</div></>
  );
  return (
    <>{gallery}
    <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) leavePreview(null); }}>
      <DialogContent hideClose disableSlide aria-describedby={undefined} onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); navigatePreview(event.key === "ArrowLeft" ? -1 : 1); }
      }} overlayClassName="bg-black/80" className="w-auto max-w-[95vw] gap-0 border-0 bg-transparent p-0 shadow-none outline-none">
        <DialogTitle className="sr-only">Generated image preview</DialogTitle>
        {current && <div className="flex flex-col items-center gap-3">
          <img key={current.id} src={current.imageUrl} alt={preview.formatSlug || "Generated ad"} className={`block max-w-[95vw] object-contain ${hasBar ? "max-h-[76dvh]" : "max-h-[90dvh]"}`} />
          {hasBar && <div className="cs-image-preview-bar">
            {versions.length > 1 && <div className="cs-image-preview-versions" role="tablist" aria-label="Versions of this ad">
              {versions.map((version, index) => (
                <button key={version.id} type="button" role="tab" aria-selected={version.id === current.id} title={version.editNote ? `Edit: ${version.editNote}` : "Original"}
                  className={version.id === current.id ? "is-active" : ""} onClick={() => setPick(preview.id, version.id)}>v{index + 1}</button>
              ))}
            </div>}
            {versions.length > 1 && <p className="cs-image-preview-note">{current.editNote ? <>Edit: “{current.editNote}”</> : "Original"}</p>}
            {warnings.length > 0 && <ul className="cs-image-preview-warnings">
              {warnings.map((line) => <li key={line}><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{line}</span></li>)}
            </ul>}
          </div>}
        </div>}
        {previewItems.length > 1 && <>
          <button type="button" aria-label="Previous image" className="cs-image-preview-nav is-previous" onClick={() => navigatePreview(-1)}><ChevronLeft size={24} /></button>
          <button type="button" aria-label="Next image" className="cs-image-preview-nav is-next" onClick={() => navigatePreview(1)}><ChevronRight size={24} /></button>
        </>}
      </DialogContent>
    </Dialog></>
  );
}

/**
 * Tiles ([{ key, weight, node }], newest first) in as many columns as fit. A new tile joins the
 * shortest column and then stays in it, so the cards already showing keep their place (and whatever
 * is open on them) while more arrive; only a change in the number of columns lays them out again.
 */
function MasonryFlow({ tiles }) {
  const [ref, count] = useFitColumns(galleryColumns, 4);
  const placed = useRef({ count: 0, columnOf: new Map() });
  if (placed.current.count !== count) placed.current = { count, columnOf: new Map() };
  const { columnOf } = placed.current;
  const keys = new Set(tiles.map((tile) => tile.key));
  for (const key of Array.from(columnOf.keys())) if (!keys.has(key)) columnOf.delete(key);
  const columns = Array.from({ length: count }, () => ({ height: 0, tiles: [] }));
  for (const tile of tiles) if (columnOf.has(tile.key)) columns[columnOf.get(tile.key)].height += tile.weight;
  for (const tile of tiles) {
    if (columnOf.has(tile.key)) continue;
    let target = 0;
    for (let index = 1; index < count; index += 1) if (columns[index].height < columns[target].height - 0.001) target = index;
    columnOf.set(tile.key, target);
    columns[target].height += tile.weight;
  }
  for (const tile of tiles) columns[columnOf.get(tile.key)].tiles.push(tile);
  return (
    <div ref={ref} className="csp-gn-masonry" style={{ "--csp-cols": count }}>
      {columns.map((column, index) => <div key={index} className="csp-gn-masonry__col">
        {column.tiles.map((tile) => <div key={tile.key}>{tile.node}</div>)}
      </div>)}
    </div>
  );
}
MasonryFlow.propTypes = { tiles: PropTypes.array.isRequired };

// What an ad with no format template was built from (brief_meta.based_on, saved with new ads).
const BASED_ON = { ad: "From a reference ad", concept: "From a concept reference", example: "From your Visual inspiration", product: "From your product image" };
/** A short day for under a tile: "Dec 25", with the year only when it is not this year. */
const shortDay = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, date.getFullYear() === new Date().getFullYear() ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
};

/**
 * Under an image: its format (after the product's name, when one is given) with the day it was made at the
 * right end (`showDate`), then the persona. Both lines are always there: an ad with no format says what it was
 * built from, and one with no persona says so.
 */
function ShotDetails({ item, formatNames, productName = "", showDate = false }) {
  const format = formatNames[item.formatSlug] || BASED_ON[item.briefMeta?.based_on] || (item.source === "strategist" ? "AI Strategist" : "Custom layout");
  const first = [productName, format].filter(Boolean).join(" · ");
  const persona = item.persona || "No persona set";
  const day = showDate ? shortDay(item.createdAt) : "";
  return (
    <p className="csp-gn-shot__meta">
      <span className="csp-gn-shot__row"><span title={first}>{first}</span>{day && <time dateTime={item.createdAt}>{day}</time>}</span>
      <span title={persona}>{persona}</span>
    </p>
  );
}
ShotDetails.propTypes = { item: PropTypes.object.isRequired, formatNames: PropTypes.object.isRequired, productName: PropTypes.string, showDate: PropTypes.bool };

function GeneratedImage({ item, current, rate, selecting, selected, toggle, disabled, onPreview, onEdit, editing, pairRatio, isNew = false }) {
  const c = SHOT_PAPER;
  const [loadedId, setLoadedId] = useState(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  // Paired ads (1:1 or 4:5 with a 9:16): whether the edit goes to the other one too.
  const [withPair, setWithPair] = useState(true);
  // What the user drew on the image to show where the change goes. Lives only while the popup is open.
  const [marks, setMarks] = useState([]);
  const closeNote = () => { setNoteOpen(false); setMarks([]); };
  const loaded = loadedId === current.id;
  const versions = versionsOf(item);
  const warnings = imageWarnings(current);
  const meta = current.briefMeta || item.briefMeta;
  const submit = async (event) => {
    event?.preventDefault();
    if (note.trim().length < 3 || sending) return;
    setSending(true);
    const started = await onEdit(item, current, note.trim(), Boolean(pairRatio) && withPair, marksForRequest(marks));
    setSending(false);
    if (started) { setNote(""); closeNote(); }
  };
  return (
    <article className={`${c.card} group relative aspect-square ${isNew ? "is-new" : ""}`} style={meta?.aspect_ratio ? { aspectRatio: meta.aspect_ratio.replace(":", " / ") }
      : /^\d+x\d+$/.test(meta?.actual_size || "") ? { aspectRatio: meta.actual_size.replace("x", " / ") } : undefined}>
      {!loaded && current.imageUrl && <div className="absolute inset-0 grid place-items-center"><Loader2 className={`h-5 w-5 animate-spin ${c.spinner}`} /></div>}
      {!current.imageUrl && <div className={`absolute inset-0 grid place-items-center text-xs ${c.missing}`}>Preview unavailable</div>}
      {current.imageUrl && <button type="button" className="absolute inset-0 h-full w-full cursor-zoom-in" aria-label={versions.length > 1 ? "View full image and switch versions" : "View full image"} onClick={onPreview} disabled={selecting}><img
        key={current.id}
        src={current.imageUrl}
        loading="lazy"
        alt={item.formatSlug || "Generated ad"}
        onLoad={() => setLoadedId(current.id)}
        onError={() => setLoadedId(current.id)}
        className={`h-full w-full object-contain transition-opacity duration-200 ${loaded ? "opacity-100" : "opacity-0"}`}
      /></button>}
      {editing && <div className={c.editing} role="status"><Loader2 className="h-4 w-4 animate-spin" /> Applying edit…</div>}
      {selecting && <label className={`${c.select} ${selected ? "is-selected" : ""}`}>
        <Checkbox className={c.checkbox} aria-label={`Select ${item.formatSlug || "image"} ${item.briefMeta?.aspect_ratio || ""} ${item.id}`} checked={selected} onCheckedChange={() => toggle(item.id)} disabled={disabled} />
      </label>}
      {!selecting && warnings.length > 0 && <span className={c.check} title={warnings.join("\n")} aria-label={`${warnings.length} thing${warnings.length === 1 ? "" : "s"} to check: ${warnings.join("; ")}`}>
        <AlertTriangle className="h-3 w-3" /> {warnings.length}
      </span>}
      {/* The edit opens as a popup: the image (the version this card shows) to draw on, and the note beside it.
          The marks are sent with the note as coordinates and kept nowhere else. */}
      {!selecting && !editing && current.imageUrl && <>
        <button type="button" className={`${c.fab} ${c.edit} ${noteOpen ? "is-open" : ""}`} aria-label="Edit this image" title="Edit this image" onClick={() => setNoteOpen(true)}>
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <Dialog open={noteOpen} onOpenChange={(open) => { if (sending) return; if (open) setNoteOpen(true); else closeNote(); }}>
          <DialogContent hideClose disableSlide aria-describedby={undefined} className="csp-scope csp-dialog csp-gn-edit" overlayClassName="bg-black/40">
            <div className="csp-gn-edit__image">
              <MarkSurface src={current.imageUrl} alt={item.formatSlug || "Generated ad"} strokes={marks} onChange={setMarks} disabled={sending} />
              <div className="csp-gn-edit__tools">
                <button type="button" className={c.cancel} onClick={() => setMarks((list) => list.slice(0, -1))} disabled={sending || marks.length === 0}><RotateCcw aria-hidden="true" />Undo</button>
                <button type="button" className={c.cancel} onClick={() => setMarks([])} disabled={sending || marks.length === 0}><Trash2 aria-hidden="true" />Clear</button>
              </div>
            </div>
            <form className="csp-gn-edit__form" onSubmit={submit}>
              <DialogTitle className={undefined}>Edit this image</DialogTitle>
              <textarea autoFocus rows={9} maxLength={500} value={note} disabled={sending} aria-label="What should change" placeholder="What should change? Everything else stays the same."
                onChange={(event) => setNote(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) submit(event); }} />
              <p className="csp-gn-edit__hint"><Pencil aria-hidden="true" /><span><strong>Tip:</strong> You can draw on the image to mark where you need edits.</span></p>
              {pairRatio && <label className={c.hint}>
                <input type="checkbox" checked={withPair} disabled={sending} onChange={(event) => setWithPair(event.target.checked)} />
                Also edit the {pairRatio === "other" ? "paired" : pairRatio} version
              </label>}
              <div className={c.foot}>
                <button type="button" className={c.cancel} onClick={closeNote} disabled={sending}>Cancel</button>
                <button type="submit" className={c.apply} disabled={sending || note.trim().length < 3}>
                  {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Apply edit"}
                </button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </>}
      {!selecting && versions.length > 1 && <span className={c.version} aria-label={`Version ${versions.indexOf(current) + 1} of ${versions.length}`}>{versions.indexOf(current) + 1}/{versions.length}</span>}
      {!selecting && <div className="absolute bottom-3 right-3 flex items-center gap-2 opacity-90 transition-opacity group-hover:opacity-100">
        <RatingButton version={current} rating="up" rate={rate} />
        <RatingButton version={current} rating="down" rate={rate} />
      </div>}
    </article>
  );
}

/**
 * Thumbs up or down on a generated image. The click saves the rating, then a
 * popup (like the edit note) asks why, optionally. The note is what lets later
 * statics for this product learn what to repeat or avoid.
 */
function RatingButton({ version, rating, rate }) {
  const c = SHOT_PAPER;
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const active = version.myRating === rating;
  const up = rating === "up";
  const click = () => {
    setNote(active ? version.myNote || "" : "");
    setOpen(true);
    if (!active) rate(version.id, rating);
  };
  const undo = async () => {
    setSaving(true);
    const ok = await rate(version.id, null);
    setSaving(false);
    if (ok) { setNote(""); setOpen(false); }
  };
  const save = async (event) => {
    event?.preventDefault();
    setSaving(true);
    const ok = await rate(version.id, rating, note.trim());
    setSaving(false);
    if (ok) { setOpen(false); if (note.trim()) toast.success("Thanks. Future ads for this product will take that into account."); }
  };
  const Icon = up ? ThumbsUp : ThumbsDown;
  return (
    <Popover open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
      <PopoverTrigger asChild>
        <button type="button" onClick={click} className={`${c.fab} is-${rating} ${active ? "is-active" : ""}`} aria-label={up ? "Thumbs up" : "Thumbs down"} aria-pressed={active}>
          <Icon className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={10} collisionPadding={12} className={c.rateNote}>
        <form onSubmit={save}>
          <textarea autoFocus rows={4} maxLength={500} value={note} disabled={saving} aria-label={up ? "What worked" : "What's off"}
            placeholder={up ? "What worked? Optional, but it helps future ads for this product." : "What's off? Optional, but it helps future ads for this product avoid it."}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) save(event); }} />
          <div className={c.foot}>
            {active && <button type="button" className={c.undo} disabled={saving} onClick={undo}>Remove reaction</button>}
            <button type="button" className={c.cancel} onClick={() => setOpen(false)} disabled={saving}>Skip</button>
            <button type="submit" className={c.apply} disabled={saving || !note.trim()}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save note"}
            </button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
RatingButton.propTypes = { version: PropTypes.object.isRequired, rating: PropTypes.oneOf(["up", "down"]).isRequired, rate: PropTypes.func.isRequired };

function ResultSection({ title, children, copyText = null }) {
  return (
    <div className="csp-gn-block">
      <p className="csp-subhead">{title}{copyText && <CopyIcon text={copyText} label={`Copy ${String(title).toLowerCase()}`} />}</p>
      {children}
    </div>
  );
}

/** "problem_aware" → "Problem aware". */
const sentenceLabel = (value) => {
  const text = String(value ?? "").replace(/_/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() : "";
};

/**
 * One entry per script or brief across every saved batch (newest first):
 * Scripts batches hold `items[]`, Briefs batches hold one `data`.
 */
export function toTextEntries(batches) {
  return batches.flatMap((batch) => {
    const pieces = Array.isArray(batch.items) ? batch.items : batch.data ? [batch.data] : [];
    return pieces.map((piece, index) => ({
      key: `${batch.id}:${index}`,
      batchId: batch.id,
      index,
      ideaId: batch.ideaId || null,
      concept: piece?.concept || {},
      brief: piece?.brief || {},
      createdAt: batch.createdAt,
      createdBy: batch.createdBy || null,
      legacyWeekly: Boolean(batch.legacyWeekly),
      productUnspecified: Boolean(batch.productUnspecified),
      fromWeekly: batch.source === "weekly_strategy",
      fromInsights: batch.source === "insights",
      reference: batch.reference || null,
      // This user's saved thumb on it: { rating, note } or null.
      feedback: batch.myFeedback?.[index] ?? null,
    }));
  });
}

const formatOf = (entry) => entry.brief.format || entry.concept.format_type || (entry.brief.script ? "video" : entry.brief.static_brief ? "static" : null);
// "video" is the concept-led brief for an editor; "script" has the same parts (hooks, shot table, script) and leads with the lines to read. Older scripts are the script alone.
const FORMAT_LABELS = { video: "Video brief", script: "Video script", static: "Static brief", ugc: "UGC creator brief" };

/** "Based on" line for a brief built on a reference ad. */
function ReferenceLine({ reference }) {
  if (!reference) return null;
  return <span className="csp-gn-brief__line"><strong className={undefined}>{reference.kind === "upload" ? "Remakes:" : "Based on:"}</strong> {reference.name}</span>;
}
ReferenceLine.propTypes = { reference: PropTypes.object };

/** The reference ad row in the full brief popup. `onOpen` (your own ads) opens it in the ad panel. */
function ReferenceBlock({ reference, onOpen = null, opening = false }) {
  const kpi = useKpi();
  const currency = useCurrency();
  if (!reference) return null;
  const money = formatMoney;
  // A tracked brand's ad from Inspiration: an "upload" row that points back to the Ad Library.
  const fromAdLibrary = reference.source === "ad_library";
  const stats = fromAdLibrary
    ? `${reference.brandName ? `${reference.brandName}'s ad` : "A tracked brand's ad"} from the Ad Library, remade for this brand.`
    : reference.kind === "upload"
      ? (reference.imageUrl ? "Uploaded ad, remade for this brand." : "Uploaded video, remade for this brand. The video isn't stored, so there's no link to it.")
      : [reference.spend != null && `${money(reference.spend, currency)} spend`, kpiPill(kpi, reference, currency), "this brief is a new version of it"].filter(Boolean).join(" · ");
  const canOpen = Boolean(onOpen) && reference.kind === "ad" && Boolean(reference.id);
  const thumb = reference.imageUrl
    ? <img src={reference.imageUrl} alt="" className="csp-gn-ref__thumb" />
    : <span className="csp-gn-ref__thumb is-empty">{reference.mediaType === "image" ? "Image" : "Video"}</span>;
  const text = (
    <span className="csp-gn-ref__text">
      <span className="csp-gn-ref__name" title={reference.name}><span>Reference ad</span>{reference.name}</span>
      <span className="csp-hint">
        {stats}
        {fromAdLibrary && reference.adLibraryUrl && <> <a href={reference.adLibraryUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">Open in Ad Library</a></>}
      </span>
    </span>
  );
  if (!canOpen) return <div className="csp-gn-block csp-gn-ref">{thumb}{text}</div>;
  return (
    <button type="button" className="csp-gn-block csp-gn-ref is-link" disabled={opening} onClick={() => onOpen(reference)} title="Open this ad">
      {thumb}{text}
      {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronRight className="h-4 w-4" />}
    </button>
  );
}
ReferenceBlock.propTypes = { reference: PropTypes.object, onOpen: PropTypes.func, opening: PropTypes.bool };

/** Unescape the UGC document's markdown escapes ("\*" → "*"). */
const unescapeMd = (text) => text.replace(/\\([\\`*_[\]<>#|])/g, "$1");

/** The UGC brief's overview paragraph, for its card. */
function ugcOverview(markdown) {
  const section = String(markdown).split(/^## /m).find((part) => /^1\./.test(part));
  const paragraph = section?.split("\n").slice(1).map((line) => line.trim()).find((line) => line && !line.startsWith("*"));
  return paragraph ? unescapeMd(paragraph) : null;
}

/** Inline markdown of the UGC document: **bold**, *italic*, [title](<url>). */
function renderInline(text, keyPrefix) {
  const parts = [];
  const pattern = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(<?([^)>]+)>?\)/g;
  let last = 0;
  let match;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(unescapeMd(text.slice(last, match.index)));
    const key = `${keyPrefix}-${match.index}`;
    if (match[1]) parts.push(<strong key={key}>{unescapeMd(match[1])}</strong>);
    else if (match[2]) parts.push(<em key={key}>{unescapeMd(match[2])}</em>);
    else parts.push(<a key={key} href={match[4]} target="_blank" rel="noreferrer" className="text-[#6c3403] underline underline-offset-2">{unescapeMd(match[3])}</a>);
    last = pattern.lastIndex;
  }
  if (last < text.length) parts.push(unescapeMd(text.slice(last)));
  return parts;
}

/** Renders the UGC creator brief (fixed-skeleton markdown from the backend). */
function UgcDocument({ markdown }) {
  const blocks = [];
  let list = null;
  const flush = () => { if (list) { blocks.push(list); list = null; } };
  String(markdown).split("\n").forEach((raw, index) => {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); return; }
    const bullet = /^- (.*)$/.exec(line);
    const numbered = /^(\d+)\. (.*)$/.exec(line);
    if (bullet || numbered) {
      const type = bullet ? "ul" : "ol";
      if (!list || list.type !== type) { flush(); list = { type, items: [], key: index }; }
      list.items.push(renderInline((bullet || numbered)[bullet ? 1 : 2], `li-${index}`));
      return;
    }
    flush();
    if (line.startsWith("## ")) blocks.push({ type: "h3", key: index, content: unescapeMd(line.slice(3)) });
    else if (line.startsWith("# ")) return; // The title is the popup heading.
    else blocks.push({ type: "p", key: index, content: renderInline(line, `p-${index}`) });
  });
  flush();
  return <div className="cs-ugc-doc">{blocks.map((block) => block.type === "ul" || block.type === "ol"
    ? (block.type === "ul" ? <ul key={block.key}>{block.items.map((item, i) => <li key={i}>{item}</li>)}</ul> : <ol key={block.key}>{block.items.map((item, i) => <li key={i}>{item}</li>)}</ol>)
    : block.type === "h3" ? <h3 key={block.key}>{block.content}</h3> : <p key={block.key}>{block.content}</p>)}</div>;
}

/** Small copy icon beside a section title or line. */
function CopyIcon({ text, label = "Copy" }) {
  const [copied, setCopied] = useState(false);
  const copy = async (event) => {
    event.stopPropagation();
    try { await navigator.clipboard.writeText(String(text || "").trim()); setCopied(true); window.setTimeout(() => setCopied(false), 1400); toast.success("Copied"); }
    catch { toast.error("Couldn't copy. Select the text instead."); }
  };
  return (
    <button type="button" onClick={copy} className="csp-gn-copy" aria-label={copied ? "Copied" : label} title={copied ? "Copied" : label}>
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}
CopyIcon.propTypes = { text: PropTypes.string, label: PropTypes.string };

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1600); toast.success("Copied"); }
    catch { toast.error("Couldn't copy. Select the text instead."); }
  };
  return <button type="button" onClick={copy} className="csp-btn is-raised is-small">{(copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />)}{copied ? "Copied" : "Copy brief"}</button>;
}

/**
 * Masonry of script/brief cards, two columns or more as the width allows; a card opens the full piece.
 * `dated` (paper look only) splits them under day headings.
 */
export function TextResultsGrid({ entries, highlight = null, dated = false, onGenerateStatic = null, productId = null, adAccountId = null }) {
  const [open, setOpen] = useState(null);
  // A brief's reference ad, opened in the ad panel on top of the brief.
  const [referenceAd, setReferenceAd] = useState(null);
  const [openingReference, setOpeningReference] = useState(false);
  const openReference = async (reference) => {
    if (!productId || openingReference) return;
    setOpeningReference(true);
    try {
      const { ad } = await creativeApi.getInsightAdByRow(productId, reference.id);
      setReferenceAd(ad);
    } catch (error) {
      toast.error(error.message || "Couldn't load that ad");
    } finally {
      setOpeningReference(false);
    }
  };
  // As many columns as fit (see briefColumns); cards are dealt across them so the newest read left → right.
  const [gridRef, columnCount] = useFitColumns(briefColumns, 2);
  const masonry = (list, ref = null) => (
    <div ref={ref} className="csp-masonry csp-gn-briefs" style={{ "--csp-cols": columnCount }}>
      {Array.from({ length: columnCount }, (_, columnIndex) => list.filter((_, index) => index % columnCount === columnIndex)).map((column, columnIndex) => <div key={columnIndex} className="csp-masonry__col">
        {column.map((entry) => <TextResultCard key={entry.key} entry={entry} onOpen={() => setOpen(entry)} isNew={madeIn(highlight, entry.createdAt)} />)}
      </div>)}
    </div>
  );
  return <>
    {dated ? (
      <div ref={gridRef} className="csp-gn-days">
        {byDay(entries, (entry) => entry.createdAt).map(([label, dayEntries]) => (
          <section key={label}>
            <h3 className="csp-gn-day">{label} <span>({dayEntries.length})</span></h3>
            {masonry(dayEntries)}
          </section>
        ))}
      </div>
    ) : masonry(entries, gridRef)}
    <TextResultDialog entry={open} onClose={() => setOpen(null)} onGenerateStatic={onGenerateStatic} onOpenReference={productId ? openReference : null} openingReference={openingReference} />
    <AdDetailDrawer ad={referenceAd} onClose={() => setReferenceAd(null)} productId={productId} sourceAd={referenceAd} adAccountId={adAccountId} />
  </>;
}

/** A few plain-text lines of the script or brief for the compact card. */
function briefSnippet(brief) {
  const source = brief.script || brief.static_brief || "";
  const text = String(source).replace(/[*#_`>]+/g, "").replace(/\s+/g, " ").trim();
  return text ? (text.length > 260 ? `${text.slice(0, 259)}…` : text) : null;
}

/** How a script or video brief is shot, when it is known: the format chosen for it, else "no voice" for a text-only one. */
const STYLE_TAGS = { talking_head: "Talking head", screen_demo: "Screen demo", voiceover: "Voiceover", text_only: "On-screen text only" };
const styleLabel = (brief) => STYLE_TAGS[brief?.style] || (brief?.voice === "text_only" ? STYLE_TAGS.text_only : null);

/** Format pill with its own color (video / static / UGC). */
const FORMAT_TAGS = { video: "is-video", script: "is-good", static: "is-static", ugc: "is-accent" };
function FormatTag({ format }) {
  if (!format) return null;
  return <span className={cn("csp-tag", FORMAT_TAGS[format])}>{FORMAT_LABELS[format] || sentenceLabel(format)}</span>;
}

// Class names of a brief card.
const BRIEF_PAPER = {
  card: "csp-gn-brief csp-cc", head: "csp-cc__head", body: "csp-gn-brief__body", title: "csp-gn-brief__title", tags: "csp-tagrow", line: "csp-gn-brief__line", label: undefined,
  hook: "csp-gn-brief__hook", summary: "csp-gn-brief__summary", snippet: "csp-gn-brief__snippet", meta: "csp-gn-brief__meta",
  open: "csp-gn-brief__open",
};

function TextResultCard({ entry, onOpen, isNew = false }) {
  const c = BRIEF_PAPER;
  const { concept, brief } = entry;
  const format = formatOf(entry);
  const lead = brief.hooks?.[0] ? { label: "Hook", text: brief.hooks[0] } : brief.headlines?.[0] ? { label: "Headline", text: brief.headlines[0] } : null;
  const snippet = brief.ugc_markdown ? ugcOverview(brief.ugc_markdown) : briefSnippet(brief);
  const date = new Date(entry.createdAt);
  return (
    <button type="button" onClick={onOpen} className={`${c.card} ${isNew ? "is-new" : ""}`}>
      {/* Paper: the title and pills sit on a raised band, like a weekly concept. */}
      <span className={c.head}>
        <span className={c.title}>{concept.concept_name || "Untitled concept"}</span>
        <span className={c.tags}>
          <FormatTag format={format} />
          {concept.persona_label && <Tag>{concept.persona_label}</Tag>}
          {styleLabel(brief) && <Tag>{styleLabel(brief)}</Tag>}
          {entry.fromWeekly && <Tag>From Weekly Ideas</Tag>}
          {entry.fromInsights && <Tag>From Insights</Tag>}
          <FactWarningChip brief={brief} />
        </span>
      </span>
      <span className={c.body}>
      <ReferenceLine reference={entry.reference} />
      {concept.angle && <span className={c.line}><strong className={c.label}>Angle:</strong> {concept.angle}</span>}
      {lead && <span className={c.hook}><strong>{lead.label}:</strong> “{lead.text}”</span>}
      {(concept.concept_direction || concept.hypothesis) && !brief.ugc_markdown && <span className={c.summary}><strong>Description:</strong> {concept.concept_direction || concept.hypothesis}</span>}
      {snippet && <span className={c.snippet}><strong>{brief.ugc_markdown ? "Overview" : brief.script ? "Script" : "Brief"}:</strong> {snippet}</span>}
      <span className={c.meta}>
        {Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
        {entry.createdBy && <>{" "}<RunBy uid={entry.createdBy} /></>}
        <span className={c.open}>View full <ChevronRight className="h-3 w-3" /></span>
      </span>
      </span>
    </button>
  );
}

function TextResultDialog({ entry, onClose, onGenerateStatic = null, onOpenReference = null, openingReference = false }) {
  const [starting, setStarting] = useState(false);
  const concept = entry?.concept || {};
  const brief = entry?.brief || {};
  const format = entry ? formatOf(entry) : null;
  const hintClass = "csp-hint";
  // A script or brief with a shot table has two parts. A video brief leads with the table (it is for an editor);
  // a script (brief.format "script") leads with the lines to read. Older scripts have no table and show the script alone.
  const shotTable = brief.shots?.length > 0 && (
    <ResultSection title="Shot table" copyText={shotsAsTsv(brief.shots, brief.voice)}>
      {scriptLengthLine(brief) && <p className="csp-hint">{scriptLengthLine(brief)}. Copy pastes into a sheet or doc as a table.</p>}
      <ShotTable shots={brief.shots} voice={brief.voice} />
    </ResultSection>
  );
  const readAloud = brief.script && <ResultSection title={brief.voice === "text_only" ? "On-screen text, in order" : "Read-aloud script"} copyText={brief.script}><pre className="whitespace-pre-wrap font-sans">{brief.script}</pre></ResultSection>;
  // The brief itself; each look wraps it in its own popup below.
  const body = entry && <>
    <div className="csp-cc csp-cc__head csp-gn-doc__head">
      <div className={undefined}>
        <DialogTitle className={undefined}>{concept.concept_name || "Untitled concept"}</DialogTitle>
        <div className="csp-tagrow">
          <FormatTag format={format} />
          {concept.persona_label && <Tag>{concept.persona_label}</Tag>}
          {styleLabel(brief) && <Tag>{styleLabel(brief)}</Tag>}
        </div>
        {entry.legacyWeekly && <p className={hintClass}>{entry.productUnspecified ? "Saved from Weekly Ideas at brand level; the original product and date weren't recorded." : "Saved from Weekly Ideas; the original generation date wasn't recorded."}</p>}
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="csp-icon-btn"><X className="h-4 w-4" /></button>
    </div>
    {(concept.hypothesis || concept.angle || concept.concept_direction) && <div className="csp-gn-block is-facts">
      {concept.angle && <p><strong>Angle:</strong> {concept.angle}</p>}
      {concept.hypothesis && <p><strong>Hypothesis:</strong> {concept.hypothesis}</p>}
      {concept.concept_direction && <p><strong>Direction:</strong> {concept.concept_direction} <CopyIcon text={concept.concept_direction} label="Copy description" /></p>}
    </div>}
    <ReferenceBlock reference={entry.reference} onOpen={onOpenReference} opening={openingReference} />
    <FactWarnings brief={brief} />
    {brief.hooks?.length > 0 && <ResultSection title="Hooks"><ul className="list-disc space-y-1 pl-5">{brief.hooks.map((hook, index) => <li key={index}>{hook}{brief.hook_overlays?.[index] && <span className="csp-hint block">On screen: {brief.hook_overlays[index]}</span>}</li>)}</ul></ResultSection>}
    {brief.headlines?.length > 0 && <ResultSection title={`Headline iterations (${brief.headlines.length}x)`} copyText={brief.headlines.join("\n")}><p className="csp-hint">Each line is its own version of the ad to test, not one headline.</p><ul className="list-disc space-y-1 pl-5">{brief.headlines.map((headline, index) => <li key={index}>{headline}</li>)}</ul></ResultSection>}
    {brief.shots?.length > 0 ? (brief.format === "script" ? <>{readAloud}{shotTable}</> : <>{shotTable}{readAloud}</>) : brief.script && <ResultSection title="Script" copyText={brief.script}><pre className="whitespace-pre-wrap font-sans">{brief.script}</pre></ResultSection>}
    {brief.static_brief && <ResultSection title="Static brief" copyText={brief.static_brief}><pre className="whitespace-pre-wrap font-sans">{brief.static_brief}</pre></ResultSection>}
    {format === "static" && onGenerateStatic && (
      <div className="csp-gn-doc__bar">
        <button type="button" disabled={starting} className="cs-primary-button"
          onClick={async () => { setStarting(true); try { if (await onGenerateStatic(entry)) onClose(); } finally { setStarting(false); } }}>
          {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{starting ? "Starting…" : "Generate static"}
        </button>
        <span className={hintClass}>Makes the ad from this brief: its format, headlines and on-image copy. It appears under Statics.</span>
      </div>
    )}
    {brief.ugc_markdown && <>
      <div className="csp-gn-doc__bar">
        <CopyButton text={brief.ugc_plain || brief.ugc_markdown} />
        <span className={hintClass}>
          {brief.ugc_meta?.videos_included ? `Video links work until ${new Date(brief.ugc_meta.video_links_expire_at).toLocaleDateString("en-US", { dateStyle: "medium" })}.` : `Top videos left out: fewer than ${brief.ugc_meta?.min_videos ?? 4} saved video ads for this product.`}
          {brief.ugc_meta?.generated_hooks > 0 ? " This persona had no hooks yet, so new ones were written." : ""}
        </span>
      </div>
      <UgcDocument markdown={brief.ugc_markdown} />
    </>}
    {/* Older briefs saved only on a weekly idea have no saved batch to rate. */}
    {!entry.legacyWeekly && entry.batchId && (
      <div className="csp-gn-doc__bar">
        <BriefFeedback batchId={entry.batchId} itemIndex={entry.index} initial={entry.feedback} />
        <span className={hintClass}>Your thumbs and notes shape the next scripts and briefs for this brand.</span>
      </div>
    )}
  </>;
  return (
    <Dialog open={Boolean(entry)} onOpenChange={(value) => { if (!value) onClose(); }}>
      <DialogContent hideClose disableSlide aria-describedby={undefined} className={cn("csp-scope csp-dialog is-scroll csp-gn-doc", brief.shots?.length > 0 && "is-wide")} overlayClassName="bg-black/40">
        {entry && <ModalScroll>{body}</ModalScroll>}
      </DialogContent>
    </Dialog>
  );
}

function HistoryControls({ history, disabled }) {
  return (
    <>
      <ErrorBanner message={history.error} />
      {history.error ? (
        <button type="button" onClick={history.retry} disabled={disabled || history.loading} className="csp-btn is-outline is-small self-start">Retry loading history</button>
      ) : history.nextOffset != null && (
        <button type="button" onClick={history.loadMore} disabled={disabled || history.loading} className="csp-btn is-quiet csp-gn-more">
          {history.loading ? "Loading…" : "Load older generations"}
        </button>
      )}
    </>
  );
}

function Tag({ children }) {
  return <span className="csp-tag">{children}</span>;
}

GenerateView.propTypes = { ctx: PropTypes.object.isRequired };
GenerateWorkspace.propTypes = { action: PropTypes.node, children: PropTypes.node.isRequired, isStatics: PropTypes.bool, title: PropTypes.string, headActions: PropTypes.node };
WorkspaceEmpty.propTypes = { icon: PropTypes.elementType.isRequired, title: PropTypes.string.isRequired, hint: PropTypes.string.isRequired };
GenerateLoading.propTypes = { label: PropTypes.string.isRequired, skeleton: PropTypes.oneOf(["images", "briefs"]), dated: PropTypes.bool };
GeneratingNotice.propTypes = { label: PropTypes.string.isRequired };
GenerationGrid.propTypes = { items: PropTypes.array.isRequired, rate: PropTypes.func.isRequired, selecting: PropTypes.bool, selected: PropTypes.instanceOf(Set).isRequired, toggle: PropTypes.func.isRequired, disabled: PropTypes.bool,
  pick: PropTypes.object.isRequired, setPick: PropTypes.func.isRequired, onEdit: PropTypes.func.isRequired, editing: PropTypes.instanceOf(Set).isRequired, highlight: PropTypes.object, dated: PropTypes.bool, flow: PropTypes.oneOf(["rows", "masonry"]), pending: PropTypes.array,
  details: PropTypes.shape({ formatNames: PropTypes.object.isRequired, productName: PropTypes.string, productNames: PropTypes.object }), extras: PropTypes.array };
GeneratedImage.propTypes = { item: PropTypes.object.isRequired, current: PropTypes.shape({ id: PropTypes.string.isRequired, imageUrl: PropTypes.string, briefMeta: PropTypes.object, myRating: PropTypes.string }).isRequired,
  onEdit: PropTypes.func.isRequired, editing: PropTypes.bool, pairRatio: PropTypes.string, rate: PropTypes.func.isRequired, selecting: PropTypes.bool, selected: PropTypes.bool, toggle: PropTypes.func.isRequired, disabled: PropTypes.bool, onPreview: PropTypes.func.isRequired };
ResultSection.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node.isRequired };
TextResultsGrid.propTypes = { entries: PropTypes.array.isRequired, highlight: PropTypes.object, dated: PropTypes.bool, onGenerateStatic: PropTypes.func, productId: PropTypes.string, adAccountId: PropTypes.string };
TextResultCard.propTypes = { entry: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired, isNew: PropTypes.bool };
FormatTag.propTypes = { format: PropTypes.string };
TextResultDialog.propTypes = { entry: PropTypes.object, onClose: PropTypes.func.isRequired, onGenerateStatic: PropTypes.func, onOpenReference: PropTypes.func, openingReference: PropTypes.bool };
UgcDocument.propTypes = { markdown: PropTypes.string.isRequired };
CopyButton.propTypes = { text: PropTypes.string.isRequired };
HistoryControls.propTypes = { history: PropTypes.object.isRequired, disabled: PropTypes.bool };
Tag.propTypes = { children: PropTypes.node };
BriefPanel.propTypes = { productId: PropTypes.string, clientId: PropTypes.string, adAccountId: PropTypes.string, highlight: PropTypes.object };
