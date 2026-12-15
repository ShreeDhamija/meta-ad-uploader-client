// Inspiration — reference ads in two views, switched from the page header:
//   Tracked brands   the brands you follow (ads read from Meta's Ad Library
//                    weekly) in a row, and one grid of their ads below;
//   Swipe file       the tracked-brand ads you starred, plus the ads you upload
//                    yourself (uploading lives here). Uploaded images are also
//                    offered as concept references in Generate → Visual inspiration.
// Uploaded images analyze in a background job (JobStatus polls); uploaded videos
// analyze inline and are never stored.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Box, Flame, Heart, Loader2, Search, SlidersHorizontal, Star, Upload, X } from "../icons";
import { creativeApi } from "@/lib/creativeApi";
import RunModelControls from "../RunModelControls";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, ErrorBanner } from "../ui";
import { useJobRunner } from "../JobsContext";
import { humanize } from "../JsonView";
import { FilterChips } from "../paper/parts";
import { AddCompetitorDialog, CompetitorAdCard, CompetitorAdDrawer, CompetitorRow, FilterDropdown, MEDIA_ICON, SignalInfo, WARM_VIDEO_COUNT } from "./CompetitorAds";
import CompetitorBrandPanel from "./CompetitorBrandPanel";
import { MEDIA_LABEL, TIER_LABEL } from "../competitor-labels";
import { usePaperLook } from "../theme";
import "../paper/inspiration.css";

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const PAGE_SIZE = 48;

/** Placeholder cards while a grid loads, so the page keeps its shape. */
function GridSkeleton({ count = 8 }) {
  return <div className="cs-comp-grid" aria-hidden="true">{Array.from({ length: count }, (_, i) => <div key={i} className="cs-comp-skel is-card" />)}</div>;
}
GridSkeleton.propTypes = { count: PropTypes.number };

/** The same placeholders in the paper look. */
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

export default function InspirationView({ ctx }) {
  const { selectedBrandId, selectedProductId, renderHeaderActions, renderHeaderStatus } = ctx;
  const models = useRunModels(`${selectedBrandId}:${selectedProductId}`);
  const paper = usePaperLook();
  const [view, setView] = useState("tracked");
  const [err, setErr] = useState(null);
  // Paper look: the model choices for the next upload open from the toolbar.
  const [showModels, setShowModels] = useState(false);

  // Uploaded references.
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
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

  const load = async (cid) => {
    try { const r = await creativeApi.getInspo(cid, selectedProductId || undefined); setItems(r.items); }
    catch (e) { setErr(e.message); } finally { setUploadsLoaded(true); }
  };

  const loadBrands = useCallback(async () => {
    if (!selectedBrandId) return;
    try { setTracked(await creativeApi.getCompetitors(selectedBrandId)); } catch (e) { setErr(e.message); } finally { setBrandsLoaded(true); }
  }, [selectedBrandId]);

  // The swipe file is the same grid showing only starred ads, from every tracked brand.
  const swipe = view === "swipe";
  const [starredOnly, setStarredOnly] = useState(false);
  const adQuery = useMemo(() => ({
    ...filters, brandId: swipe ? undefined : brandFilter || undefined, q: search || undefined, sort,
    starred: swipe || starredOnly ? 1 : undefined,
  }), [filters, brandFilter, search, sort, swipe, starredOnly]);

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
    setBrandFilter(null); setFilters(EMPTY_FILTERS); setQuery(""); setSearch(""); setOpenAdId(null);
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

  const { start } = useJobRunner({
    kind: "inspo_analyze", brandId: selectedBrandId, onComplete: () => load(selectedBrandId),
  });

  // Top right of the page: which view.
  // Paper: on the left, under the page title, like the other big switchers.
  const headerAction = (paper ? renderHeaderStatus : renderHeaderActions)(paper ? (
    <div className="csp-pills csp-switch is-header" role="tablist" aria-label="Competitors view">
      {VIEWS.map((v) => (
        <button key={v.value} type="button" role="tab" aria-selected={view === v.value} onClick={() => switchView(v.value)}
          className={`csp-pill ${view === v.value ? "is-active" : ""}`}>
          {v.label}
        </button>
      ))}
    </div>
  ) : (
    <div className="flex items-center gap-3">
      <div className="cs-weekly-switcher" role="tablist" aria-label="Inspiration view">
        {VIEWS.map((v) => (
          <button key={v.value} type="button" role="tab" aria-selected={view === v.value} onClick={() => switchView(v.value)}
            className={`cs-weekly-switcher__item ${view === v.value ? "is-active" : ""}`}>
            {v.label}
          </button>
        ))}
      </div>
    </div>
  ));
  // Swipe file only: add an image or video ad of your own.
  const uploadButton = (
    <button type="button" className={paper ? "csp-btn is-primary" : "cs-comp-filter"} onClick={() => fileRef.current?.click()} disabled={!selectedBrandId || busy}
      title="Upload an image or video ad to keep as a reference. Its concept, hook, angle and awareness stage are analyzed.">
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{busy ? "Uploading…" : "Add reference"}
    </button>
  );

  if (!selectedBrandId) {
    return <>{headerAction}<EmptyState icon={Heart} title="No account selected" hint="Select an account in the global selector to track brands and upload reference ads." /></>;
  }

  const onPick = async (e) => {
    const file = e.target.files?.[0];
    if (file) e.target.value = "";
    if (!file) return;
    setErr(null);
    setBusy(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const fileType = file.type.startsWith("video") ? "video" : "image";
      const r = await creativeApi.uploadInspo({
        clientId: selectedBrandId,
        aiSelections: models.forRun(RUN_OPERATIONS.inspiration),
        productId: selectedProductId || undefined,
        fileName: file.name,
        fileType,
        dataBase64: dataUrl,
      });
      models.reset(RUN_OPERATIONS.inspiration);
      if (r.jobId) start(r.jobId);    // image → background job
      await load(selectedBrandId);    // video → already analyzed
    } catch (e2) { setErr(e2.message); }
    finally { setBusy(false); }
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
      setErr(e.message);
    }
  };

  if (!selectedProductId) {
    return <EmptyState icon={Box} title="No product selected" hint="Select a product above to see the brands you track, your swipe file and your references. What you generate from them is written for that product." className="min-h-[420px]" />;
  }

  // ── Tracked brands and swipe file views ──
  const setFilter = (key) => (value) => setFilters((prev) => ({ ...prev, [key]: value }));
  const options = (key, labels) => (facets?.[key] || []).map((o) => ({ ...o, label: labels?.[o.value] }));
  const dropdownFilters = Object.values(filters).some((list) => list.length > 0);
  const activeFilterCount = Object.values(filters).reduce((n, list) => n + list.length, 0) + (search ? 1 : 0) + (starredOnly && !swipe ? 1 : 0);
  const analyzedOnly = ANALYSIS_FILTERS.some((key) => filters[key].length > 0);
  const clearFilters = () => { setFilters(EMPTY_FILTERS); setQuery(""); setSearch(""); setStarredOnly(false); };
  // Paper: every filter that is on, as a removable pill under the toolbar.
  const FILTER_NAMES = { media: "Media", format: "Format", hook: "Hook", awareness: "Awareness", tier: "Tier", status: "Status" };
  const chipText = (key, value) => (key === "media" ? MEDIA_LABEL[value] : key === "tier" ? TIER_LABEL[value] : null) || (key === "format" ? value : String(value).replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase()));
  const filterChips = [
    ...(starredOnly && !swipe ? [{ key: "starred", label: "Starred", onRemove: () => setStarredOnly(false) }] : []),
    ...Object.entries(filters).flatMap(([key, list]) => list.map((value) => ({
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
  // In the all-time view the grid is that one list: no paging, and the filters stay in place but switched off.
  const allTimeOn = Boolean(allTime) && Boolean(selectedBrandRow);
  const gridAds = allTimeOn ? (allTime.items || []) : ads.items;
  // The swipe file also holds your uploads, first. The search box narrows them;
  // the dropdowns describe tracked-brand ads only, so choosing one hides them.
  const needle = search.toLowerCase();
  const uploads = swipe && !dropdownFilters
    ? items.filter((it) => !needle || [it.fileName, it.primaryAngle, it.transcript, it.mediaDescription, it.conceptClassification].some((t) => t && t.toLowerCase().includes(needle)))
    : [];
  const gridLoading = allTimeOn ? Boolean(allTime.loading) : (adsLoading && ads.items.length === 0) || (swipe && !uploadsLoaded);
  // A page that synced fine and has nothing live (the brand advertises from another page).
  const noAdsOnPage = selectedBrandRow && selectedBrandRow.syncState === "ok" && selectedBrandRow.storedAds === 0;

  // Pieces both looks share.
  const dropdowns = (
    <>
      <FilterDropdown label="Media" options={options("media", MEDIA_LABEL)} selected={filters.media} onChange={setFilter("media")} disabled={allTimeOn} icons={MEDIA_ICON} />
      <FilterDropdown label="Format" options={options("format")} selected={filters.format} onChange={setFilter("format")} disabled={allTimeOn} format={(v) => v} />
      <FilterDropdown label="Hook" options={options("hook")} selected={filters.hook} onChange={setFilter("hook")} disabled={allTimeOn} />
      <FilterDropdown label="Awareness" options={options("awareness")} selected={filters.awareness} onChange={setFilter("awareness")} disabled={allTimeOn} />
      <FilterDropdown label="Tier" options={options("tier", TIER_LABEL)} selected={filters.tier} onChange={setFilter("tier")} disabled={allTimeOn} />
    </>
  );
  const sortSelect = (
    <Select value={sort} onValueChange={changeSort} disabled={allTimeOn}>
      <SelectTrigger className={paper ? "csp-pick" : "cs-weekly-filter-select cs-panel-select"} aria-label="Sort ads"><SelectValue /></SelectTrigger>
      <SelectContent className="cs-select-content bg-white">
        {SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
  const allTimeHint = "This brand's best ads ever by impressions, including ones it has stopped running. Fetched from the Ad Library when you turn it on.";
  const summaryLine = allTimeOn
    ? (allTime.loading ? "Fetching from the Ad Library…" : `${gridAds.length} all-time top ads by impressions, stopped ones included. The other filters are off while this is on.`)
    : gridLoading ? "Loading ads…"
    : swipe
      ? <>{ads.total} starred {ads.total === 1 ? "ad" : "ads"}{!dropdownFilters && <> and {uploads.length} uploaded {uploads.length === 1 ? "reference" : "references"}</>}{analyzedOnly && " · analyzed ads only"}. Starred ads count 30% more when the app ranks competitor ads for research and weekly strategy.</>
      : <>{ads.total} {ads.total === 1 ? "ad" : "ads"} from {selectedBrandRow ? selectedBrandRow.name : "tracked brands"}{starredOnly && " · starred only"}{analyzedOnly && " · analyzed ads only"}</>;
  const nothingToShow = !gridLoading && gridAds.length === 0 && uploads.length === 0;
  const emptyGridState = activeFilterCount > 0 && !allTimeOn
    ? <EmptyState icon={Heart} title="Nothing matches these filters" hint="Clear a filter to see more ads." />
    : swipe || starredOnly
      ? <EmptyState icon={Star} title="Your swipe file is empty" hint="Star an ad from a tracked brand, on its card or in its expanded view, or add a reference of your own: an image or video ad whose concept, hook, angle and awareness stage get analyzed. Images analyze in the background; videos analyze as they upload and are not stored."
        action={swipe ? <div className="mt-3">{uploadButton}</div> : undefined} />
      : <EmptyState icon={Heart} title="No ads yet" hint={fetching ? "Fetching ads for the brands you track. This takes a minute or two." : "Nothing to show here yet."} />;
  // The first few videos in the grid start buffering before anyone hovers; a new filter or sort picks a new set.
  const warmIds = new Set(gridAds.filter((ad) => ad.mediaType === "video").slice(0, WARM_VIDEO_COUNT).map((ad) => ad.id));
  const cards = [
    ...uploads.map((it) => <UploadedReferenceCard key={it.id} item={it} />),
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
    </>
  );

  if (paper && !brandsLoaded) {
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

  if (paper) {
    return (
      <div className="csp-is">
        {headerAction}
        <input ref={fileRef} type="file" accept="image/*,video/*" onChange={onPick} className="hidden" />
        <ErrorBanner message={err} />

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
            <div ref={toolbarRef} className={`csp-toolbar csp-is-toolbar ${toolbarWrapped ? "is-end-wrapped" : ""}`}>
              {swipe && uploadButton}
              {selectedBrandRow && (
                <button type="button" className={`csp-pick csp-is-filter csp-is-toggle is-flame ${allTimeOn ? "is-active is-on" : ""}`} aria-pressed={allTimeOn} onClick={toggleAllTime} disabled={Boolean(allTime?.loading)}
                  title={allTimeOn && !allTime?.loading ? "Clear this and go back to the brand's current ads" : allTimeHint}>
                  {allTime?.loading ? <Loader2 className="animate-spin" /> : <Flame fill={allTimeOn ? "currentColor" : "none"} />}<span>All-time top ads</span>
                  {allTimeOn && !allTime?.loading && <X className="csp-is-toggle__clear" aria-hidden="true" />}
                </button>
              )}
              {!swipe && (
                <button type="button" className={`csp-pick csp-is-filter csp-is-toggle is-star ${starredOnly && !allTimeOn ? "is-active" : ""}`} aria-pressed={starredOnly} onClick={() => setStarredOnly((v) => !v)}
                  disabled={allTimeOn} title="Show only the ads in your swipe file">
                  <Star fill={starredOnly && !allTimeOn ? "currentColor" : "none"} /><span>Starred</span>
                </button>
              )}
              {dropdowns}
              <div className={`csp-is-search ${allTimeOn ? "is-off" : ""}`}>
                <Search />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search copy, angle, transcript" aria-label="Search ads" disabled={allTimeOn} />
              </div>
              <div className="csp-is-toolbar__end">
                {swipe && (
                  <button type="button" className={`csp-btn is-quiet ${showModels ? "is-on" : ""}`} aria-expanded={showModels} onClick={() => setShowModels((v) => !v)}
                    title="Models for the next uploaded reference">
                    <SlidersHorizontal />Models
                  </button>
                )}
                {sortSelect}<SignalInfo />
              </div>
            </div>

            {swipe && showModels && (
              <div className="csp-card csp-models">
                <RunModelControls models={models} operations={RUN_OPERATIONS.inspiration} title="Models for the next uploaded reference" disabled={busy} />
              </div>
            )}

            {!allTimeOn && <FilterChips chips={filterChips} onClear={clearFilters} />}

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

  if (!brandsLoaded) {
    return (
      <div className="cs-comp" aria-busy="true">
        {headerAction}
        <ErrorBanner message={err} />
        <section className="cs-comp-tracked">
          <header className="cs-comp-tracked__head"><h2>Tracked brands</h2></header>
          <div className="cs-comp-brands" aria-hidden="true">{[0, 1, 2].map((i) => <div key={i} className="cs-comp-skel is-brand" />)}</div>
        </section>
        <section className="cs-intel-panel cs-comp-flat">
          <div className="cs-comp">
            <div className="cs-comp-skel is-line" style={{ maxWidth: 620 }} aria-hidden="true" />
            <GridSkeleton count={8} />
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="cs-comp">
      {headerAction}
      <input ref={fileRef} type="file" accept="image/*,video/*" onChange={onPick} className="hidden" />
      <ErrorBanner message={err} />

      {!swipe && (
        <CompetitorRow brands={tracked.brands} used={tracked.used} limit={tracked.limit} selectedBrandId={brandFilter} suggested={openSuggestions?.items}
          onSelect={selectBrand} onAdd={() => openAdd()} onChanged={() => { loadBrands(); loadAds(0); }} />
      )}

      {selectedBrandRow && (
        <CompetitorBrandPanel key={selectedBrandRow.linkId} brand={selectedBrandRow} clientId={selectedBrandId} productId={selectedProductId || null}
          onClose={() => selectBrand(null)} onFindAnother={() => openAdd(selectedBrandRow.name)} onOpenAd={setOpenAdId} />
      )}

      {swipe && <RunModelControls models={models} operations={RUN_OPERATIONS.inspiration} title="Models for the next uploaded reference" disabled={busy} />}

      {(swipe || (hasBrands && !noAdsOnPage)) && (
        <section className="cs-intel-panel cs-comp-flat">
          <div className="cs-comp">
            <div className="cs-comp-toolbar">
              {swipe && uploadButton}
              {selectedBrandRow && (
                <button type="button" className={`cs-comp-filter ${allTimeOn ? "is-active is-on" : ""}`} aria-pressed={allTimeOn} onClick={toggleAllTime} disabled={Boolean(allTime?.loading)}
                  title={allTimeOn && !allTime?.loading ? "Clear this and go back to the brand's current ads" : allTimeHint}>
                  <span aria-hidden="true">🔥</span>{allTime?.loading ? "Loading…" : "All-time top ads"}
                  {allTimeOn && !allTime?.loading && <X className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              )}
              {!swipe && (
                <button type="button" className={`cs-comp-filter ${starredOnly && !allTimeOn ? "is-active" : ""}`} aria-pressed={starredOnly} onClick={() => setStarredOnly((v) => !v)}
                  disabled={allTimeOn} title="Show only the ads in your swipe file">
                  <Star className="h-3.5 w-3.5" fill={starredOnly && !allTimeOn ? "currentColor" : "none"} />Starred
                </button>
              )}
              {dropdowns}
              <div className={`cs-comp-search ${allTimeOn ? "is-off" : ""}`}>
                <span className="cs-comp-search__icon"><Search className="h-4 w-4" /></span>
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search copy, angle, transcript" aria-label="Search ads" disabled={allTimeOn} />
              </div>
              <div className="cs-comp-toolbar__end flex items-center gap-1.5">
                {sortSelect}
                <SignalInfo />
              </div>
            </div>

            <div className="cs-comp-summary">
              <span>{summaryLine}</span>
              {!allTimeOn && activeFilterCount > 0 && <button type="button" onClick={clearFilters}>Clear filters</button>}
            </div>

            {gridLoading ? <GridSkeleton count={allTimeOn ? 8 : 12} /> : nothingToShow ? emptyGridState : (
              <>
                <div className="cs-comp-grid">{cards}</div>
                {!allTimeOn && ads.nextOffset != null && (
                  <div className="cs-comp-more">
                    <button type="button" className="cs-weekly-static-button" disabled={adsLoading} onClick={() => loadAds(ads.nextOffset)}>
                      {moreLabel}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {noBrandsState}
      {popups}
    </div>
  );
}

/** An ad you uploaded yourself, in the swipe file. Details open in place once it is analyzed. */
function UploadedReferenceCard({ item: it }) {
  const [open, setOpen] = useState(false);
  const paper = usePaperLook();
  const details = (
    <>
      <Row k="Format" v={it.formatDescription} />
      <Row k="Visual" v={it.visualStyle} />
      <Row k="Hook" v={it.hookStyle && humanize(it.hookStyle)} />
      <Row k="Awareness" v={it.awarenessStage && humanize(it.awarenessStage)} />
      <Row k="Blocks" v={(it.buildingBlocks || []).join(" → ")} />
      {it.mediaDescription && <p>{it.mediaDescription}</p>}
      {it.transcript && <p className="line-clamp-4 whitespace-pre-wrap">{it.transcript}</p>}
    </>
  );
  if (paper) {
    return (
      <div className="csp-is-card">
        <span className="csp-is-card__media">
          {it.imageUrl ? <img src={it.imageUrl} alt={it.fileName} loading="lazy" /> : it.fileType === "video" ? "Video (not stored)" : "No preview"}
        </span>
        <div className="csp-is-card__body">
          <span className="csp-tagrow">
            <span className="csp-tag is-accent">Uploaded</span>
            <span className={`csp-tag ${it.fileType === "video" ? "is-video" : "is-static"}`}>{it.fileType === "video" ? "Video" : "Image"}</span>
            {it.analysisStatus !== "analyzed" && <span className={`csp-tag ${it.analysisStatus === "failed" ? "is-hot" : "is-warn"}`}>{it.analysisStatus === "failed" ? "Analysis failed" : "Analyzing"}</span>}
            {it.conceptClassification && <span className="csp-tag">{it.conceptClassification}</span>}
          </span>
          {it.primaryAngle && <span className="csp-is-card__hook">{it.primaryAngle}</span>}
          <span className="csp-is-card__source" title={it.fileName}>{it.fileName}</span>
          {it.analysisStatus === "analyzed" && (
            <button type="button" className="csp-is-card__link" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "Hide details" : "Details"}</button>
          )}
          {open && <div className="csp-is-card__details">{details}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className="cs-comp-card">
      <span className="cs-comp-card__media">
        {it.imageUrl ? <img src={it.imageUrl} alt={it.fileName} loading="lazy" /> : it.fileType === "video" ? "Video (not stored)" : "No preview"}
      </span>
      <div className="cs-comp-card__body">
        <span className="cs-comp-card__tags">
          <span className="cs-comp-tag">Uploaded</span>
          <span className="cs-comp-tag">{it.fileType === "video" ? "Video" : "Image"}</span>
          {it.analysisStatus !== "analyzed" && <span className={`cs-comp-tag ${it.analysisStatus === "failed" ? "is-bad" : "is-warn"}`}>{it.analysisStatus === "failed" ? "Analysis failed" : "Analyzing"}</span>}
          {it.conceptClassification && <span className="cs-comp-tag">{it.conceptClassification}</span>}
        </span>
        <span className="cs-comp-card__source" title={it.fileName}>{it.fileName}</span>
        {it.primaryAngle && <span className="cs-comp-card__hook">{it.primaryAngle}</span>}
        {it.analysisStatus === "analyzed" && (
          <button type="button" className="cs-comp-card__link" onClick={() => setOpen((v) => !v)}>{open ? "Hide details" : "Details"}</button>
        )}
        {open && (
          <div className="cs-comp-card__details">{details}</div>
        )}
      </div>
    </div>
  );
}
UploadedReferenceCard.propTypes = { item: PropTypes.object.isRequired };

function Row({ k, v }) {
  if (!v) return null;
  return <div><span>{k}:</span> {v}</div>;
}
Row.propTypes = { k: PropTypes.string.isRequired, v: PropTypes.string };

InspirationView.propTypes = { ctx: PropTypes.object.isRequired };
