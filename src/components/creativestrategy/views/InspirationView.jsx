// Inspiration — reference ads in two views, switched from the page header:
//   Tracked brands        the brands you follow (ads read from Meta's Ad Library
//                         weekly) in a row, and one grid of their ads below;
//   Uploaded references   the ads you upload yourself. Uploading lives here only.
// Uploaded images analyze in a background job (JobStatus polls); uploaded videos
// analyze inline and are never stored.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Box, Heart, Search, Star, Upload } from "lucide-react";
import { creativeApi } from "@/lib/creativeApi";
import RunModelControls from "../RunModelControls";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, ErrorBanner } from "../ui";
import { useJobRunner } from "../JobsContext";
import { humanize } from "../JsonView";
import { AddCompetitorDialog, CompetitorAdCard, CompetitorAdDrawer, CompetitorRow, FilterDropdown, MEDIA_ICON } from "./CompetitorAds";
import CompetitorBrandPanel from "./CompetitorBrandPanel";
import { MEDIA_LABEL, STATUS_LABEL, TIER_LABEL } from "../competitor-labels";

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
const EMPTY_FILTERS = { media: [], format: [], hook: [], awareness: [], tier: [], status: [] };
const VIEWS = [{ value: "tracked", label: "Tracked brands" }, { value: "swipe", label: "Swipe file" }, { value: "uploaded", label: "Uploaded references" }];
const SORTS = [{ value: "score", label: "Strongest signals" }, { value: "newest", label: "Newest" }, { value: "longest", label: "Longest running" }, { value: "rank", label: "Top by impressions" }];
// Only analyzed ads have these, so choosing one narrows the grid to analyzed ads.
const ANALYSIS_FILTERS = ["format", "hook", "awareness"];

export default function InspirationView({ ctx }) {
  const { selectedBrandId, selectedProductId, renderHeaderActions } = ctx;
  const models = useRunModels(`${selectedBrandId}:${selectedProductId}`);
  const [view, setView] = useState("tracked");
  const [err, setErr] = useState(null);

  // Uploaded references.
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploadQuery, setUploadQuery] = useState("");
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

  const load = async (cid) => {
    setLoading(true);
    try { const r = await creativeApi.getInspo(cid, selectedProductId || undefined); setItems(r.items); }
    catch (e) { setErr(e.message); } finally { setLoading(false); setUploadsLoaded(true); }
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
    setBrandFilter(null); setFilters(EMPTY_FILTERS); setQuery(""); setSearch(""); setOpenAdId(null); setUploadQuery("");
    setTracked({ brands: [], used: 0, limit: 10 }); setAds({ items: [], total: 0, nextOffset: null }); setFacets(null);
    setBrandsLoaded(false); setUploadsLoaded(false); setErr(null);
    // Nothing is fetched until a product is chosen: references belong to a product, and what you
    // generate or research from here is written for it.
    if (selectedBrandId && selectedProductId) { load(selectedBrandId); loadBrands(); } else setItems([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBrandId, selectedProductId]);

  useEffect(() => { loadAds(0); }, [loadAds]);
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
  const headerAction = renderHeaderActions(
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
  );
  // Centred when there is nothing yet; in the row above the grid once there are references.
  const uploadButton = (
    <button type="button" className="cs-primary-button" onClick={() => fileRef.current?.click()} disabled={!selectedBrandId || busy}>
      <Upload className="h-4 w-4" />{busy ? "Uploading…" : "Upload reference"}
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

  // ── Uploaded references view ──
  if (view === "uploaded") {
    const needle = uploadQuery.trim().toLowerCase();
    const uploads = items.filter((it) => !needle || [it.fileName, it.primaryAngle, it.transcript, it.mediaDescription, it.conceptClassification].some((t) => t && t.toLowerCase().includes(needle)));
    return (
      <div className="cs-comp">
        {headerAction}
        <input ref={fileRef} type="file" accept="image/*,video/*" onChange={onPick} className="hidden" />
        <ErrorBanner message={err} />
        <RunModelControls models={models} operations={RUN_OPERATIONS.inspiration} title="Models for the next reference" disabled={busy} />
        {items.length > 0 && (
          <div className="cs-comp-toolbar">
            {uploadButton}
            <div className="cs-comp-search">
              <span className="cs-comp-search__icon"><Search className="h-4 w-4" /></span>
              <input value={uploadQuery} onChange={(e) => setUploadQuery(e.target.value)} placeholder="Search your references" aria-label="Search uploaded references" />
            </div>
            <span className="cs-comp-summary">{uploads.length} of {items.length} uploaded</span>
          </div>
        )}
        {(!uploadsLoaded || loading) && items.length === 0 ? <GridSkeleton count={8} /> : items.length === 0 ? (
          <EmptyState icon={Heart} title="No references yet" hint="Upload an image or video ad to mine its structure: concept, hook, angle and awareness stage. Images analyze in the background; videos analyze as they upload and are not stored."
            action={<div className="mt-3">{uploadButton}</div>} />
        ) : uploads.length === 0 ? (
          <EmptyState icon={Heart} title="Nothing matches that search" hint="Try a different word." />
        ) : (
          <div className="cs-comp-grid">
            {uploads.map((it) => (
              <div key={it.id} className="cs-comp-card">
                <span className="cs-comp-card__media">
                  {it.imageUrl ? <img src={it.imageUrl} alt={it.fileName} loading="lazy" /> : it.fileType === "video" ? "Video (not stored)" : "No preview"}
                </span>
                <div className="cs-comp-card__body">
                  <span className="cs-comp-card__tags">
                    <span className="cs-comp-tag">{it.fileType === "video" ? "Video" : "Image"}</span>
                    {it.analysisStatus !== "analyzed" && <span className={`cs-comp-tag ${it.analysisStatus === "failed" ? "is-bad" : "is-warn"}`}>{it.analysisStatus === "failed" ? "Analysis failed" : "Analyzing"}</span>}
                    {it.conceptClassification && <span className="cs-comp-tag">{it.conceptClassification}</span>}
                  </span>
                  <span className="cs-comp-card__source" title={it.fileName}>{it.fileName}</span>
                  {it.primaryAngle && <span className="cs-comp-card__hook">{it.primaryAngle}</span>}
                  {it.analysisStatus === "analyzed" && (
                    <button type="button" className="cs-comp-card__link" onClick={() => setExpanded(expanded === it.id ? null : it.id)}>
                      {expanded === it.id ? "Hide details" : "Details"}
                    </button>
                  )}
                  {expanded === it.id && (
                    <div className="cs-comp-card__details">
                      <Row k="Format" v={it.formatDescription} />
                      <Row k="Visual" v={it.visualStyle} />
                      <Row k="Hook" v={it.hookStyle && humanize(it.hookStyle)} />
                      <Row k="Awareness" v={it.awarenessStage && humanize(it.awarenessStage)} />
                      <Row k="Blocks" v={(it.buildingBlocks || []).join(" → ")} />
                      {it.mediaDescription && <p>{it.mediaDescription}</p>}
                      {it.transcript && <p className="line-clamp-4 whitespace-pre-wrap">{it.transcript}</p>}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── Tracked brands view ──
  const setFilter = (key) => (value) => setFilters((prev) => ({ ...prev, [key]: value }));
  const options = (key, labels) => (facets?.[key] || []).map((o) => ({ ...o, label: labels?.[o.value] }));
  const activeFilterCount = Object.values(filters).reduce((n, list) => n + list.length, 0) + (search ? 1 : 0) + (starredOnly && !swipe ? 1 : 0);
  const analyzedOnly = ANALYSIS_FILTERS.some((key) => filters[key].length > 0);
  const clearFilters = () => { setFilters(EMPTY_FILTERS); setQuery(""); setSearch(""); setStarredOnly(false); };
  const hasBrands = tracked.brands.length > 0;
  const selectedBrandRow = swipe ? undefined : tracked.brands.find((b) => b.brandId === brandFilter);

  const toggleAllTime = async () => {
    if (allTime) { setAllTime(null); return; }
    setAllTime({ loading: true });
    try {
      const r = await creativeApi.getCompetitorAllTime(selectedBrandRow.linkId);
      setAllTime({ items: r.items, fetchedAt: r.fetchedAt });
    } catch (e) { setAllTime(null); setErr(e.message); }
  };
  // In the all-time view the grid is that one list: no paging and no filters.
  const allTimeOn = Boolean(allTime) && Boolean(selectedBrandRow);
  const gridAds = allTimeOn ? (allTime.items || []) : ads.items;
  const gridLoading = allTimeOn ? Boolean(allTime.loading) : adsLoading && ads.items.length === 0;
  // A page that synced fine and has nothing live (the brand advertises from another page).
  const noAdsOnPage = selectedBrandRow && selectedBrandRow.syncState === "ok" && selectedBrandRow.storedAds === 0;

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
      <ErrorBanner message={err} />

      {!swipe && (
        <CompetitorRow brands={tracked.brands} used={tracked.used} limit={tracked.limit} selectedBrandId={brandFilter}
          onSelect={selectBrand} onAdd={() => openAdd()} onChanged={() => { loadBrands(); loadAds(0); }} />
      )}

      {selectedBrandRow && (
        <CompetitorBrandPanel key={selectedBrandRow.linkId} brand={selectedBrandRow} clientId={selectedBrandId} productId={selectedProductId || null}
          onClose={() => selectBrand(null)} onFindAnother={() => openAdd(selectedBrandRow.name)} />
      )}

      {(swipe || (hasBrands && !noAdsOnPage)) && (
        <section className="cs-intel-panel cs-comp-flat">
          <div className="cs-comp">
            <div className="cs-comp-toolbar">
              {selectedBrandRow && (
                <button type="button" className={`cs-comp-filter ${allTimeOn ? "is-active" : ""}`} onClick={toggleAllTime} disabled={Boolean(allTime?.loading)}
                  title="This brand's best ads ever by impressions, including ones it has stopped running. Fetched from the Ad Library when you turn it on.">
                  <span aria-hidden="true">🔥</span>{allTime?.loading ? "Loading…" : "All-time top ads"}
                </button>
              )}
              {!allTimeOn && (
                <>
                  {!swipe && (
                    <button type="button" className={`cs-comp-filter ${starredOnly ? "is-active" : ""}`} aria-pressed={starredOnly} onClick={() => setStarredOnly((v) => !v)}
                      title="Show only the ads in your swipe file">
                      <Star className="h-3.5 w-3.5" fill={starredOnly ? "currentColor" : "none"} />Starred
                    </button>
                  )}
                  <FilterDropdown label="Media" options={options("media", MEDIA_LABEL)} selected={filters.media} onChange={setFilter("media")} icons={MEDIA_ICON} />
                  <FilterDropdown label="Format" options={options("format")} selected={filters.format} onChange={setFilter("format")} format={(v) => v} />
                  <FilterDropdown label="Hook" options={options("hook")} selected={filters.hook} onChange={setFilter("hook")} />
                  <FilterDropdown label="Awareness" options={options("awareness")} selected={filters.awareness} onChange={setFilter("awareness")} />
                  <FilterDropdown label="Tier" options={options("tier", TIER_LABEL)} selected={filters.tier} onChange={setFilter("tier")} />
                  <FilterDropdown label="Status" options={options("status", STATUS_LABEL)} selected={filters.status} onChange={setFilter("status")} />
                  <div className="cs-comp-search">
                    <span className="cs-comp-search__icon"><Search className="h-4 w-4" /></span>
                    <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search copy, angle, transcript" aria-label="Search ads" />
                  </div>
                  <div className="cs-comp-toolbar__end">
                    <Select value={sort} onValueChange={setSort}>
                      <SelectTrigger className="cs-weekly-filter-select cs-panel-select" aria-label="Sort ads"><SelectValue /></SelectTrigger>
                      <SelectContent className="cs-select-content bg-white">
                        {SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}
            </div>

            <div className="cs-comp-summary">
              <span>
                {allTimeOn
                  ? (allTime.loading ? "Fetching from the Ad Library…" : `${gridAds.length} all-time top ads by impressions, stopped ones included. Filters and search do not apply here.`)
                  : gridLoading ? "Loading ads…"
                  : swipe
                    ? <>{ads.total} {ads.total === 1 ? "ad" : "ads"} in your swipe file{analyzedOnly && " · analyzed ads only"}. Starred ads count 30% more when the app ranks competitor ads for research and weekly strategy.</>
                    : <>{ads.total} {ads.total === 1 ? "ad" : "ads"} from {selectedBrandRow ? selectedBrandRow.name : "tracked brands"}{starredOnly && " · starred only"}{analyzedOnly && " · analyzed ads only"}</>}
              </span>
              {!allTimeOn && activeFilterCount > 0 && <button type="button" onClick={clearFilters}>Clear filters</button>}
            </div>

            {gridLoading ? <GridSkeleton count={allTimeOn ? 8 : 12} /> : gridAds.length === 0 ? (
              activeFilterCount > 0 && !allTimeOn
                ? <EmptyState icon={Heart} title="Nothing matches these filters" hint="Clear a filter to see more ads." />
                : swipe || starredOnly
                  ? <EmptyState icon={Star} title="Your swipe file is empty" hint="Star an ad from a tracked brand, on its card or in its expanded view, to keep it here. Starred ads count 30% more in research and weekly strategy." />
                  : <EmptyState icon={Heart} title="No ads yet" hint={fetching ? "Fetching ads for the brands you track. This takes a minute or two." : "Nothing to show here yet."} />
            ) : (
              <>
                <div className="cs-comp-grid">
                  {gridAds.map((ad) => <CompetitorAdCard key={ad.id} ad={ad} onOpen={(a) => setOpenAdId(a.id)} onToggleStar={toggleStar} clientId={selectedBrandId} />)}
                </div>
                {!allTimeOn && ads.nextOffset != null && (
                  <div className="cs-comp-more">
                    <button type="button" className="cs-weekly-static-button" disabled={adsLoading} onClick={() => loadAds(ads.nextOffset)}>
                      {adsLoading ? "Loading…" : `Show more (${ads.total - ads.items.length} left)`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {!hasBrands && !swipe && (
        <EmptyState icon={Heart} title="Track a competitor" hint="Search for a brand by name. Its top ads are analyzed, refreshed every week, and used by research and weekly strategy."
          action={<button type="button" className="cs-primary-button mt-2" onClick={() => openAdd()}>Track a brand</button>} />
      )}

      <AddCompetitorDialog open={addOpen} onOpenChange={setAddOpen} clientId={selectedBrandId} productId={selectedProductId || undefined} initialQuery={addQuery}
        onAdded={() => { loadBrands(); loadAds(0); }} />
      <CompetitorAdDrawer adId={openAdId} clientId={selectedBrandId} productId={selectedProductId || null} onClose={() => setOpenAdId(null)} onChanged={() => loadAds(0)} />
    </div>
  );
}

function Row({ k, v }) {
  if (!v) return null;
  return <div><span>{k}:</span> {v}</div>;
}
Row.propTypes = { k: PropTypes.string.isRequired, v: PropTypes.string };

InspirationView.propTypes = { ctx: PropTypes.object.isRequired };
