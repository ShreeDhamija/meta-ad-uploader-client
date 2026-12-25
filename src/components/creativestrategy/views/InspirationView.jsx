// Inspiration — reference ads in two views, switched from the page header:
//   Tracked brands   the brands you follow (ads read from Meta's Ad Library
//                    weekly) in a row, and one grid of their ads below;
//   Swipe file       the tracked-brand ads you starred, plus the ads you upload
//                    yourself (uploading lives here). Uploaded images are also
//                    offered as concept references in Generate → Start new static.
// Uploads, images and videos, are stored and analyzed in a background job.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Box, Flame, Heart, Loader2, Play, SlidersHorizontal, Star, Upload, X } from "../icons";
import { creativeApi } from "@/lib/creativeApi";
import { UPLOAD_LIMITS, VIDEO_ACCEPT } from "@/lib/referenceUpload";
import RunModelControls from "../RunModelControls";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, ErrorBanner } from "../ui";
import { addUploads, useUploadQueue } from "../upload-queue";
import { FilterChips } from "../paper/parts";
import { AddCompetitorDialog, CompetitorAdCard, CompetitorAdDrawer, CompetitorRow, FilterDropdown, MEDIA_ICON, SignalInfo, WARM_VIDEO_COUNT } from "./CompetitorAds";
import CompetitorBrandPanel from "./CompetitorBrandPanel";
import UploadBar from "./UploadBar";
import UploadedReferenceDrawer from "./UploadedReferenceDrawer";
import { MEDIA_LABEL, TIER_LABEL } from "../competitor-labels";
import "../paper/inspiration.css";

const PAGE_SIZE = 48;
/** An upload still unanalyzed after this long is stuck, so the page stops checking on it. */
const ANALYSIS_WAIT_MS = 15 * 60_000;

/** Placeholder cards while a grid loads, so the page keeps its shape. */
function PaperGridSkeleton({ count = 8 }) {
  return <div className="csp-is-grid" aria-hidden="true">{Array.from({ length: count }, (_, i) => <div key={i} className="csp-skel csp-is-skel-card" />)}</div>;
}
PaperGridSkeleton.propTypes = { count: PropTypes.number };

// Narrowest an ad card gets before the grid drops a column (matches .csp-is-grid).
const CARD_MIN = 232;
const CARD_MIN_NARROW = 200;
const CARD_GAP = 16;

/** Paper: the ad cards as a masonry. Cards are dealt left to right, so the strongest stay in the top row. */
function AdMasonry({ children }) {
  const ref = useRef(null);
  const [count, setCount] = useState(4);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const update = () => {
      const width = element.clientWidth;
      const min = width < 640 ? CARD_MIN_NARROW : CARD_MIN;
      setCount(Math.max(1, Math.floor((width + CARD_GAP) / (min + CARD_GAP))));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const columns = Array.from({ length: count }, () => []);
  children.forEach((card, index) => columns[index % count].push(card));
  return (
    <div ref={ref} className="csp-masonry csp-is-masonry" style={{ "--csp-cols": count }}>
      {columns.map((column, index) => <div key={index} className="csp-masonry__col">{column}</div>)}
    </div>
  );
}
AdMasonry.propTypes = { children: PropTypes.array.isRequired };

/**
 * Paper toolbar: the sort sits at the right end of the filter row. Once the row is
 * too narrow and it drops to a line of its own, it starts that line instead of
 * hanging at its far end. Returns a ref for the row and whether it has wrapped.
 */
function useToolbarEndWrap() {
  const [row, setRow] = useState(null);
  const [wrapped, setWrapped] = useState(false);
  useLayoutEffect(() => {
    if (!row || typeof ResizeObserver === "undefined") return undefined;
    const check = () => {
      const first = row.firstElementChild;
      const end = row.querySelector(":scope > .csp-is-toolbar__end");
      setWrapped(Boolean(first && end && first !== end && end.offsetTop > first.offsetTop + 4));
    };
    check();
    // The row grows taller when it wraps, so watching its size covers both
    // the window narrowing and the filters getting wider.
    const observer = new ResizeObserver(check);
    observer.observe(row);
    return () => observer.disconnect();
  }, [row]);
  return [setRow, wrapped];
}
const EMPTY_FILTERS = { media: [], format: [], hook: [], awareness: [], tier: [], status: [] };
const VIEWS = [{ value: "tracked", label: "Tracked brands" }, { value: "swipe", label: "Swipe file" }];
const SORTS = [{ value: "score", label: "Strongest signals" }, { value: "newest", label: "Newest" }, { value: "longest", label: "Longest running" }, { value: "rank", label: "Top by impressions" }];
// Only analyzed ads have these, so choosing one narrows the grid to analyzed ads.
const ANALYSIS_FILTERS = ["format", "hook", "awareness"];
// The field of an uploaded reference each dropdown reads. Brand and tier have none: an upload has neither.
const UPLOAD_FIELDS = { media: "fileType", format: "conceptClassification", hook: "hookStyle", awareness: "awarenessStage" };
// The same for an ad in the all-time list, which is filtered here and not by the server.
const FILTER_FIELDS = { media: "mediaType", format: "conceptClassification", hook: "hookStyle", awareness: "awarenessStage", tier: "winnerTier" };

export default function InspirationView({ ctx }) {
  const { selectedBrandId, selectedProductId, renderHeaderStatus } = ctx;
  const models = useRunModels(`${selectedBrandId}:${selectedProductId}`);
  const [view, setView] = useState("tracked");
  const [err, setErr] = useState(null);
  // Paper look: the model choices for the next upload open from the toolbar.
  const [showModels, setShowModels] = useState(false);

  // Uploaded references.
  const [items, setItems] = useState([]);
  const queue = useUploadQueue();
  const [retriedAt, setRetriedAt] = useState({}); // file id → when its analysis was asked for again
  const [openUploadId, setOpenUploadId] = useState(null);
  const fileRef = useRef(null);

  // Tracked brands and their ads.
  const [tracked, setTracked] = useState({ brands: [], used: 0, limit: 10 });
  const [brandsLoaded, setBrandsLoaded] = useState(false);
  const [uploadsLoaded, setUploadsLoaded] = useState(false);
  const [ads, setAds] = useState({ items: [], total: 0, nextOffset: null });
  const [adsLoading, setAdsLoading] = useState(false);
  const [facets, setFacets] = useState(null);
  const [brandFilter, setBrandFilter] = useState(null);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("score");
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  const [openAdId, setOpenAdId] = useState(null);
  const adsTicket = useRef(0);
  // Single-brand view only: the brand's best ads ever, stopped ones included (fetched on demand).
  const [allTime, setAllTime] = useState(null); // null | { loading } | { items, fetchedAt }
  const [toolbarRef, toolbarWrapped] = useToolbarEndWrap();
  // Brands worth tracking that are not tracked yet (built once per product, so the first answer can be "pending").
  const [suggestions, setSuggestions] = useState(null);

  // Uploads can outlast a change of account or product: an answer for the one left behind is dropped.
  const scope = `${selectedBrandId}:${selectedProductId}`;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const load = async (cid) => {
    try {
      const r = await creativeApi.getInspo(cid, selectedProductId || undefined);
      if (scopeRef.current === scope) setItems(r.items);
    } catch (e) { if (scopeRef.current === scope) setErr(e.message); }
    finally { if (scopeRef.current === scope) setUploadsLoaded(true); }
  };

  const loadBrands = useCallback(async () => {
    if (!selectedBrandId) return;
    try { setTracked(await creativeApi.getCompetitors(selectedBrandId)); } catch (e) { setErr(e.message); } finally { setBrandsLoaded(true); }
  }, [selectedBrandId]);

  // The swipe file is the same grid showing only starred ads, from every tracked brand.
  const swipe = view === "swipe";
  const [starredOnly, setStarredOnly] = useState(false);
  const [swipeBrands, setSwipeBrands] = useState([]);
  const adQuery = useMemo(() => ({
    ...filters, brandId: swipe ? swipeBrands : brandFilter || undefined, q: search || undefined, sort,
    starred: swipe || starredOnly ? 1 : undefined,
  }), [filters, brandFilter, swipeBrands, search, sort, swipe, starredOnly]);

  const loadAds = useCallback(async (offset = 0) => {
    if (!selectedBrandId || !selectedProductId) return;
    const ticket = ++adsTicket.current;
    setAdsLoading(true);
    try {
      const [page, counts] = await Promise.all([
        creativeApi.getCompetitorAds(selectedBrandId, { ...adQuery, limit: PAGE_SIZE, offset }),
        offset === 0 ? creativeApi.getCompetitorAdFacets(selectedBrandId, adQuery) : null,
      ]);
      if (ticket !== adsTicket.current) return;
      setAds((prev) => (offset === 0 ? page : { ...page, items: [...prev.items, ...page.items] }));
      if (counts) setFacets(counts);
    } catch (e) { if (ticket === adsTicket.current) setErr(e.message); }
    finally { if (ticket === adsTicket.current) setAdsLoading(false); }
  }, [selectedBrandId, selectedProductId, adQuery]);

  useEffect(() => {
    setBrandFilter(null); setFilters(EMPTY_FILTERS); setQuery(""); setSearch(""); setOpenAdId(null); setOpenUploadId(null); setSwipeBrands([]);
    setTracked({ brands: [], used: 0, limit: 10 }); setAds({ items: [], total: 0, nextOffset: null }); setFacets(null);
    setBrandsLoaded(false); setUploadsLoaded(false); setErr(null);
    // Nothing is fetched until a product is chosen: references belong to a product, and what you
    // generate or research from here is written for it.
    if (selectedBrandId && selectedProductId) { load(selectedBrandId); loadBrands(); } else setItems([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBrandId, selectedProductId]);

  useEffect(() => { loadAds(0); }, [loadAds]);
  useEffect(() => {
    setSuggestions(null);
    if (!selectedBrandId || !selectedProductId) return undefined;
    let stopped = false;
    let timer = null;
    let tries = 0;
    const ask = async () => {
      try {
        const r = await creativeApi.getCompetitorSuggestions(selectedBrandId, selectedProductId);
        if (stopped) return;
        // Still being built: look again, for up to two and a half minutes.
        if (r.status === "pending" && ++tries < 30) { setSuggestions(r); timer = setTimeout(ask, 5000); }
        else setSuggestions(r.status === "pending" ? null : r);
      } catch { /* suggestions are an extra; the page works without them */ }
    };
    ask();
    return () => { stopped = true; clearTimeout(timer); };
  }, [selectedBrandId, selectedProductId]);
  // Switching view or brand changes which ads the grid holds: empty it in the same
  // render so the placeholders show at once, not the previous list for a moment.
  const emptyGrid = () => { setAds({ items: [], total: 0, nextOffset: null }); setAdsLoading(true); };
  const switchView = (next) => {
    if (next === view) return;
    if ((next === "swipe") !== swipe) emptyGrid();
    setView(next);
  };
  const selectBrand = (id) => {
    if ((id || null) !== brandFilter && !swipe) emptyGrid();
    setBrandFilter(id || null);
  };
  const changeStarred = (next) => {
    if (next === starredOnly) return;
    emptyGrid();
    setStarredOnly(next);
  };
  // A new sort reorders the whole grid: placeholders until the reordered first page arrives.
  const changeSort = (next) => {
    if (next === sort) return;
    emptyGrid();
    setSort(next);
  };
  useEffect(() => { setAllTime(null); }, [brandFilter, selectedBrandId]);
  // Typing in the search box: wait until it stops.
  useEffect(() => { const timer = setTimeout(() => setSearch(query.trim()), 350); return () => clearTimeout(timer); }, [query]);
  // A newly tracked brand is fetching its ads: look again until it has them.
  const fetching = tracked.brands.some((b) => b.isActive && b.syncState === "pending");
  useEffect(() => {
    if (!fetching) return undefined;
    const timer = setInterval(async () => { await loadBrands(); loadAds(0); }, 8000);
    return () => clearInterval(timer);
  }, [fetching, loadBrands, loadAds]);

  // An upload just ended (here, or while another tab was open): show the new card.
  useEffect(() => {
    if (queue.finished && selectedBrandId && selectedProductId) load(selectedBrandId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.finished]);

  // Several files can be analyzing at once: look again until none is.
  const analyzing = items.some((it) => !["analyzed", "failed"].includes(it.analysisStatus) && Date.now() - (retriedAt[it.id] || new Date(it.createdAt).getTime()) < ANALYSIS_WAIT_MS);
  useEffect(() => {
    if (!analyzing) return undefined;
    const timer = setInterval(() => load(selectedBrandId), 4000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyzing, selectedBrandId, selectedProductId]);

  // Top right of the page: which view.
  // Paper: on the left, under the page title, like the other big switchers.
  const headerAction = (renderHeaderStatus)((
    <div className="csp-pills csp-switch is-header" role="tablist" aria-label="Competitors view">
      {VIEWS.map((v) => (
        <button key={v.value} type="button" role="tab" aria-selected={view === v.value} onClick={() => switchView(v.value)}
          className={`csp-pill ${view === v.value ? "is-active" : ""}`}>
          {v.label}
        </button>
      ))}
    </div>
  ));
  // Swipe file only: add image and video ads of your own, several at a time.
  const uploadButton = (
    <button type="button" className="csp-btn is-primary" onClick={() => fileRef.current?.click()} disabled={!selectedBrandId}
      title={`Upload image or video ads to keep as references. ${UPLOAD_LIMITS}. You can pick several. Their concept, hook, angle and awareness stage are analyzed.`}>
      <Upload className="h-3.5 w-3.5" />Add references
    </button>
  );

  if (!selectedBrandId) {
    return <>{headerAction}<EmptyState icon={Heart} title="No account selected" hint="Select an account in the global selector to track brands and upload reference ads." /></>;
  }

  const onPick = (e) => {
    const picked = [...(e.target.files || [])];
    e.target.value = "";
    if (!picked.length) return;
    addUploads(picked, scope, { clientId: selectedBrandId, productId: selectedProductId || undefined, aiSelections: models.forRun(RUN_OPERATIONS.inspiration) });
    models.reset(RUN_OPERATIONS.inspiration);
  };

  const openAdd = (name = "") => { setAddQuery(name); setAddOpen(true); };

  // Star or unstar from a card: show it at once, then save.
  const toggleStar = async (ad) => {
    const next = !ad.starred;
    const apply = (value) => (list) => list.map((item) => (item.id === ad.id ? { ...item, starred: value } : item));
    setAds((prev) => ({ ...prev, items: apply(next)(prev.items) }));
    setAllTime((prev) => (prev?.items ? { ...prev, items: apply(next)(prev.items) } : prev));
    try {
      if (next) await creativeApi.starCompetitorAd(ad.id, selectedBrandId); else await creativeApi.unstarCompetitorAd(ad.id, selectedBrandId);
      // Where only starred ads are listed, an unstarred one leaves the list.
      if (!next && (swipe || starredOnly)) loadAds(0);
    } catch (e) {
      setAds((prev) => ({ ...prev, items: apply(!next)(prev.items) }));
      setAllTime((prev) => (prev?.items ? { ...prev, items: apply(!next)(prev.items) } : prev));
      setErr(e.message);
    }
  };

  if (!selectedProductId) {
    return <EmptyState icon={Box} title="No product selected" hint="Select a product above to see the brands you track, your swipe file and your references. What you generate from them is written for that product." />;
  }

  // ── Tracked brands and swipe file views ──
  const setFilter = (key) => (value) => setFilters((prev) => ({ ...prev, [key]: value }));
  // In the swipe file, brand, tier and the sort describe starred ads only; the other filters cover your uploads too.
  const adsToFilter = !swipe || (facets?.starredTotal ?? ads.total) > 0;
  const filtersApply = adsToFilter || items.length > 0;
  const pickedCount = filtersApply ? Object.values(filters).reduce((n, list) => n + list.length, 0) + (swipe ? swipeBrands.length : 0) : 0;
  const activeFilterCount = pickedCount + (search ? 1 : 0) + (starredOnly && !swipe ? 1 : 0);
  const analyzedOnly = filtersApply && ANALYSIS_FILTERS.some((key) => filters[key].length > 0);
  const clearFilters = () => { setFilters(EMPTY_FILTERS); setSwipeBrands([]); setQuery(""); setSearch(""); changeStarred(false); };
  // Paper: every filter that is on, as a removable pill under the toolbar.
  const brandNames = Object.fromEntries(tracked.brands.map((b) => [b.brandId, b.name]));
  const brandLogos = Object.fromEntries(tracked.brands.map((b) => [b.brandId, b.logoUrl]));
  const FILTER_NAMES = { media: "Media", format: "Format", hook: "Hook", awareness: "Awareness", tier: "Tier", status: "Status" };
  const chipText = (key, value) => (key === "media" ? MEDIA_LABEL[value] : key === "tier" ? TIER_LABEL[value] : null) || (key === "format" ? value : String(value).replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase()));
  const filterChips = [
    ...(starredOnly && !swipe ? [{ key: "starred", label: "Starred", onRemove: () => changeStarred(false) }] : []),
    ...(swipe && filtersApply ? swipeBrands.map((id) => ({ key: `brand:${id}`, label: `Brand: ${brandNames[id] || "Unknown"}`, onRemove: () => setSwipeBrands((prev) => prev.filter((item) => item !== id)) })) : []),
    ...(!filtersApply ? [] : Object.entries(filters)).flatMap(([key, list]) => list.map((value) => ({
      key: `${key}:${value}`, label: `${FILTER_NAMES[key] || key}: ${chipText(key, value)}`,
      onRemove: () => setFilters((prev) => ({ ...prev, [key]: prev[key].filter((item) => item !== value) })),
    }))),
    ...(search ? [{ key: "search", label: `Search: ${search}`, onRemove: () => { setQuery(""); setSearch(""); } }] : []),
  ];
  const hasBrands = tracked.brands.length > 0;
  // A suggestion leaves the list as soon as its page is tracked.
  const trackedPages = new Set(tracked.brands.map((b) => b.pageId));
  // Four at a time, so the popup is an even two by two; tracking one brings the next in line forward.
  const openSuggestions = suggestions ? { ...suggestions, items: (suggestions.items || []).filter((s) => !trackedPages.has(s.pageId)).slice(0, 4) } : null;
  const selectedBrandRow = swipe ? undefined : tracked.brands.find((b) => b.brandId === brandFilter);

  const toggleAllTime = async () => {
    if (allTime) { setAllTime(null); return; }
    setAllTime({ loading: true });
    try {
      const r = await creativeApi.getCompetitorAllTime(selectedBrandRow.linkId);
      setAllTime({ items: r.items, fetchedAt: r.fetchedAt });
    } catch (e) { setAllTime(null); setErr(e.message); }
  };
  // In the all-time view the grid is that one list, in its own order: no paging and no sort. It arrives
  // whole, so the filters are applied to it here, and each option counts what the other filters leave.
  const allTimeOn = Boolean(allTime) && Boolean(selectedBrandRow);
  const allTimeAds = (skip) => (allTime?.items || []).filter((ad) => (!starredOnly || ad.starred)
    && Object.entries(FILTER_FIELDS).every(([key, field]) => key === skip || !filters[key].length || filters[key].includes(ad[field])));
  const allTimeOptions = (key) => {
    const counts = new Map();
    for (const ad of allTimeAds(key)) { const value = ad[FILTER_FIELDS[key]]; if (value) counts.set(value, (counts.get(value) || 0) + 1); }
    return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
  };
  // The swipe file also holds your uploads, first. They have no brand and no tier, so choosing one of those hides them.
  const needle = search.toLowerCase();
  const matchingUploads = (skip) => (!swipe || swipeBrands.length ? [] : items.filter((it) =>
    Object.entries(filters).every(([key, list]) => key === skip || !list.length || (UPLOAD_FIELDS[key] && list.includes(it[UPLOAD_FIELDS[key]])))
    && (!needle || [it.fileName, it.primaryAngle, it.transcript, it.mediaDescription, it.conceptClassification].some((t) => t && t.toLowerCase().includes(needle)))));
  const uploads = matchingUploads();
  // Each option counts the starred ads and the uploads it would leave.
  const swipeOptions = (key) => {
    const counts = new Map((facets?.[key] || []).map((o) => [o.value, o.count]));
    if (UPLOAD_FIELDS[key]) for (const it of matchingUploads(key)) { const value = it[UPLOAD_FIELDS[key]]; if (value) counts.set(value, (counts.get(value) || 0) + 1); }
    return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
  };
  const options = (key, labels) => ((allTimeOn ? allTimeOptions(key) : swipe ? swipeOptions(key) : facets?.[key]) || []).map((o) => ({ ...o, label: labels?.[o.value] }));
  const gridAds = allTimeOn ? allTimeAds() : ads.items;
  const gridLoading = allTimeOn ? Boolean(allTime.loading) : (adsLoading && ads.items.length === 0) || (swipe && !uploadsLoaded);
  // A page that synced fine and has nothing live (the brand advertises from another page).
  const noAdsOnPage = selectedBrandRow && selectedBrandRow.syncState === "ok" && selectedBrandRow.storedAds === 0;

  // Pieces both looks share.
  const allTimeLoading = allTimeOn && Boolean(allTime.loading);
  const dropdowns = (
    <>
      {swipe && adsToFilter && <FilterDropdown label="Brand" options={options("brand", brandNames)} logos={brandLogos} selected={swipeBrands} onChange={setSwipeBrands} />}
      <FilterDropdown label="Media" options={options("media", MEDIA_LABEL)} selected={filters.media} onChange={setFilter("media")} disabled={allTimeLoading} icons={MEDIA_ICON} />
      <FilterDropdown label="Format" options={options("format")} selected={filters.format} onChange={setFilter("format")} disabled={allTimeLoading} format={(v) => v} />
      <FilterDropdown label="Hook" options={options("hook")} selected={filters.hook} onChange={setFilter("hook")} disabled={allTimeLoading} />
      <FilterDropdown label="Awareness" options={options("awareness")} selected={filters.awareness} onChange={setFilter("awareness")} disabled={allTimeLoading} />
      {adsToFilter && <FilterDropdown label="Tier" options={options("tier", TIER_LABEL)} selected={filters.tier} onChange={setFilter("tier")} disabled={allTimeLoading} />}
    </>
  );
  const sortSelect = (
    <Select value={sort} onValueChange={changeSort} disabled={allTimeOn}>
      <SelectTrigger className="csp-pick" aria-label="Sort ads"><SelectValue /></SelectTrigger>
      <SelectContent className="cs-select-content bg-white">
        {SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
  const allTimeHint = "This brand's best ads ever by impressions, including ones it has stopped running. Fetched from the Ad Library when you turn it on.";
  const summaryLine = allTimeOn
    ? (allTime.loading ? "Fetching from the Ad Library…" : `${activeFilterCount > 0 ? `${gridAds.length} of ${allTime.items.length}` : gridAds.length} all-time top ads by impressions, stopped ones included.${analyzedOnly ? " Analyzed ads only." : ""}`)
    : gridLoading ? "Loading ads…"
    : swipe
      ? <>{ads.total} starred {ads.total === 1 ? "ad" : "ads"} and {uploads.length} uploaded {uploads.length === 1 ? "reference" : "references"}{analyzedOnly && " · analyzed ads only"}. Starred ads count 30% more when the app ranks competitor ads for research and weekly strategy.</>
      : <>{ads.total} {ads.total === 1 ? "ad" : "ads"} from {selectedBrandRow ? selectedBrandRow.name : "tracked brands"}{starredOnly && " · starred only"}{analyzedOnly && " · analyzed ads only"}</>;
  const nothingToShow = !gridLoading && gridAds.length === 0 && uploads.length === 0;
  const emptyGridState = activeFilterCount > 0
    ? <EmptyState icon={Heart} title="Nothing matches these filters" hint="Clear a filter to see more ads." />
    : swipe || starredOnly
      ? <EmptyState icon={Star} title="Your swipe file is empty" hint="Star an ad from a tracked brand, on its card or in its expanded view, or add a reference of your own: an image or video ad whose concept, hook, angle and awareness stage get analyzed."
        action={swipe ? <div className="mt-3">{uploadButton}</div> : undefined} />
      : <EmptyState icon={Heart} title="No ads yet" hint={fetching ? "Fetching ads for the brands you track. This takes a minute or two." : "Nothing to show here yet."} />;
  // The first few videos in the grid start buffering before anyone hovers; a new filter or sort picks a new set.
  const warmIds = new Set(gridAds.filter((ad) => ad.mediaType === "video").slice(0, WARM_VIDEO_COUNT).map((ad) => ad.id));
  const cards = [
    ...uploads.map((it) => <UploadedReferenceCard key={it.id} item={it} onOpen={() => setOpenUploadId(it.id)} onStale={() => load(selectedBrandId)} />),
    ...gridAds.map((ad) => <CompetitorAdCard key={ad.id} ad={ad} onOpen={(a) => setOpenAdId(a.id)} onToggleStar={toggleStar} clientId={selectedBrandId} productId={selectedProductId || null} warm={warmIds.has(ad.id)} />),
  ];
  const moreLabel = adsLoading ? "Loading…" : `Show more (${ads.total - ads.items.length} left)`;
  const noBrandsState = !hasBrands && !swipe && (
    <EmptyState icon={Heart} title="Track a competitor" hint="Use Track a brand above to search for one by name. Its top ads are analyzed, refreshed every week, and used by research and weekly strategy." />
  );
  const popups = (
    <>
      <AddCompetitorDialog open={addOpen} onOpenChange={setAddOpen} clientId={selectedBrandId} productId={selectedProductId || undefined} initialQuery={addQuery} suggestions={openSuggestions}
        onAdded={() => { loadBrands(); loadAds(0); }} />
      <CompetitorAdDrawer adId={openAdId} clientId={selectedBrandId} productId={selectedProductId || null} onClose={() => setOpenAdId(null)} onChanged={() => loadAds(0)} />
      <UploadedReferenceDrawer item={items.find((it) => it.id === openUploadId) || null} clientId={selectedBrandId} onClose={() => setOpenUploadId(null)}
        onRetried={(id) => { setRetriedAt((prev) => ({ ...prev, [id]: Date.now() })); load(selectedBrandId); }} />
    </>
  );

  if (!brandsLoaded) {
    return (
      <div className="csp-is" aria-busy="true">
        {headerAction}
        <ErrorBanner message={err} />
        <section className="csp-is-tracked">
          <header className="csp-is-tracked__head"><h2>Tracked brands</h2></header>
          <div className="csp-is-brands" aria-hidden="true">{[0, 1, 2, 3].map((i) => <div key={i} className="csp-skel csp-is-skel-brand" />)}</div>
        </section>
        <section className="csp-is-ads" aria-hidden="true">
          <div className="csp-skel csp-is-skel-line" />
          <PaperGridSkeleton count={8} />
        </section>
      </div>
    );
  }

  return (
    <div className="csp-is">
      {headerAction}
      <input ref={fileRef} type="file" accept={`image/*,${VIDEO_ACCEPT}`} multiple onChange={onPick} className="hidden" />
      <ErrorBanner message={err} />
      <UploadBar entries={queue.entries.filter((entry) => entry.scope === scope)} />

      {!swipe && (
        <CompetitorRow brands={tracked.brands} used={tracked.used} limit={tracked.limit} selectedBrandId={brandFilter} suggested={openSuggestions?.items}
          onSelect={selectBrand} onAdd={() => openAdd()} onChanged={() => { loadBrands(); loadAds(0); }} />
      )}

      {selectedBrandRow && (
        <CompetitorBrandPanel key={selectedBrandRow.linkId} brand={selectedBrandRow} clientId={selectedBrandId} productId={selectedProductId || null}
          onClose={() => selectBrand(null)} onFindAnother={() => openAdd(selectedBrandRow.name)} onOpenAd={setOpenAdId} />
      )}

      {(swipe || (hasBrands && !noAdsOnPage)) && (
        <section className="csp-is-ads">
          <div ref={toolbarRef} className={`csp-toolbar csp-is-toolbar ${swipe ? "is-swipe" : ""} ${toolbarWrapped ? "is-end-wrapped" : ""}`}>
            {swipe && <span className="csp-is-upload">{uploadButton}<span className="csp-is-limits">{UPLOAD_LIMITS}</span></span>}
            {selectedBrandRow && (
              <button type="button" className={`csp-pick csp-is-filter csp-is-toggle is-flame ${allTimeOn ? "is-active is-on" : ""}`} aria-pressed={allTimeOn} onClick={toggleAllTime} disabled={Boolean(allTime?.loading)}
                title={allTimeOn && !allTime?.loading ? "Clear this and go back to the brand's current ads" : allTimeHint}>
                {allTime?.loading ? <Loader2 className="animate-spin" /> : <Flame fill={allTimeOn ? "currentColor" : "none"} />}<span>All-time top ads</span>
                {allTimeOn && !allTime?.loading && <span className="csp-is-toggle__clear" aria-hidden="true"><X /></span>}
              </button>
            )}
            {!swipe && (
              <button type="button" className={`csp-pick csp-is-filter csp-is-toggle is-star ${starredOnly ? "is-active" : ""}`} aria-pressed={starredOnly} onClick={() => changeStarred(!starredOnly)}
                disabled={allTimeLoading} title="Show only the ads in your swipe file">
                <Star fill={starredOnly ? "currentColor" : "none"} /><span>Starred</span>
              </button>
            )}
            {adsToFilter && sortSelect}
            {filtersApply && dropdowns}
            <div className="csp-is-toolbar__end">
              {swipe && (
                <button type="button" className={`csp-btn is-quiet ${showModels ? "is-on" : ""}`} aria-expanded={showModels} onClick={() => setShowModels((v) => !v)}
                  title="Models for the next uploaded references">
                  <SlidersHorizontal />Models
                </button>
              )}
              {adsToFilter && <SignalInfo />}
            </div>
          </div>

          {swipe && showModels && (
            <div className="csp-card csp-models">
              <RunModelControls models={models} operations={RUN_OPERATIONS.inspiration} title="Models for the next uploaded references" />
            </div>
          )}

          <FilterChips chips={filterChips} onClear={clearFilters} />

          <div className="csp-is-summary">
            <span>{summaryLine}</span>
          </div>

          {gridLoading ? <PaperGridSkeleton count={allTimeOn ? 8 : 12} /> : nothingToShow ? emptyGridState : (
            <>
              <AdMasonry>{cards}</AdMasonry>
              {!allTimeOn && ads.nextOffset != null && (
                <div className="csp-is-more">
                  <button type="button" className="csp-btn is-outline" disabled={adsLoading} onClick={() => loadAds(ads.nextOffset)}>{moreLabel}</button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {noBrandsState}
      {popups}
    </div>
  );
}

const UPLOAD_HOVER_DELAY_MS = 120;

/** An ad you uploaded yourself, in the swipe file. Clicking it opens its details in the panel; a video plays (muted) on hover. */
function UploadedReferenceCard({ item: it, onOpen, onStale }) {
  const isVideo = it.fileType === "video";
  // Every reload of the list signs new links; the card keeps its first, so the video is not fetched again.
  const [videoUrl, setVideoUrl] = useState(it.videoUrl);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const videoRef = useRef(null);
  const timer = useRef(null);
  // A link lasts an hour. The first failure asks for a new one; a second means the browser cannot play the file.
  const renewal = useRef("unused"); // unused | asked | done
  const videoFailed = () => {
    setFailed(true); setPlaying(false); setStarting(false);
    if (renewal.current === "unused") { renewal.current = "asked"; onStale(); }
  };
  useEffect(() => {
    if (renewal.current !== "asked" || !it.videoUrl || it.videoUrl === videoUrl) return;
    renewal.current = "done";
    setVideoUrl(it.videoUrl); setFailed(false);
  }, [it.videoUrl, videoUrl]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const canPlay = Boolean(videoUrl) && !failed;
  const enter = () => {
    if (!canPlay) return;
    timer.current = setTimeout(() => { setStarting(true); videoRef.current?.play().catch(() => setStarting(false)); }, UPLOAD_HOVER_DELAY_MS);
  };
  const leave = () => {
    clearTimeout(timer.current);
    setPlaying(false); setStarting(false);
    const el = videoRef.current;
    if (!el) return;
    el.pause();
    try { el.currentTime = 0.1; } catch { /* not seekable yet */ }
  };
  const pending = !["analyzed", "failed"].includes(it.analysisStatus);
  return (
    <div className="csp-is-card" onMouseEnter={enter} onMouseLeave={leave}>
      <button type="button" className="csp-is-card__open" onClick={onOpen}>
        <span className="csp-is-card__media">
          {it.imageUrl ? <img src={it.imageUrl} alt={it.fileName} loading="lazy" />
            : canPlay ? <video ref={videoRef} src={`${videoUrl}#t=0.1`} preload="metadata" muted loop playsInline aria-label={it.fileName} onError={videoFailed}
                onPlaying={() => { setStarting(false); setPlaying(true); }} />
            : isVideo && !videoUrl ? "Video (not stored)" : "No preview"}
          {canPlay && starting && <span className="csp-is-card__play is-loading" role="status" aria-label="Loading the preview"><Loader2 className="h-3 w-3 animate-spin" /></span>}
          {canPlay && !starting && !playing && <span className="csp-is-card__play"><Play className="h-3 w-3 fill-current" /></span>}
        </span>
        <span className="csp-is-card__body">
          <span className="csp-tagrow">
            <span className="csp-tag is-accent">Uploaded</span>
            <span className={`csp-tag ${isVideo ? "is-video" : "is-static"}`}>{isVideo ? "Video" : "Image"}</span>
            {pending && <span className="csp-tag is-warn"><Loader2 className="animate-spin" aria-hidden="true" />Analyzing</span>}
            {it.analysisStatus === "failed" && <span className="csp-tag is-hot">Analysis failed</span>}
            {it.conceptClassification && <span className="csp-tag">{it.conceptClassification}</span>}
          </span>
          {it.primaryAngle && <span className="csp-is-card__hook">{it.primaryAngle}</span>}
          <span className="csp-is-card__source" title={it.fileName}>{it.fileName}</span>
          <span className="csp-is-card__link">Details</span>
        </span>
      </button>
    </div>
  );
}
UploadedReferenceCard.propTypes = { item: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired, onStale: PropTypes.func.isRequired };

InspirationView.propTypes = { ctx: PropTypes.object.isRequired };
