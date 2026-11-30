// Inspiration — one place for reference ads: the brands you track (their ads
// come from Meta's Ad Library and refresh weekly) and the references you upload.
// Tracked brands sit in a row at the top; one grid below holds both kinds of ad.
// Uploaded images analyze in a background job (JobStatus polls); uploaded videos
// analyze inline and are never stored.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Heart, Search, Upload } from "lucide-react";
import { creativeApi } from "@/lib/creativeApi";
import RunModelControls from "../RunModelControls";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { Button } from "@/components/ui/button";
import { ViewLoading, EmptyState, ErrorBanner } from "../ui";
import { useJobRunner } from "../JobsContext";
import { humanize } from "../JsonView";
import { AddCompetitorDialog, CompetitorAdCard, CompetitorAdDrawer, CompetitorRow, FilterDropdown } from "./CompetitorAds";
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
const EMPTY_FILTERS = { media: [], format: [], hook: [], awareness: [], tier: [], status: [] };
const SOURCES = [{ value: "all", label: "All" }, { value: "competitors", label: "Tracked brands" }, { value: "uploaded", label: "Uploaded" }];
const SORTS = [{ value: "score", label: "Strongest signals" }, { value: "newest", label: "Newest" }, { value: "longest", label: "Longest running" }, { value: "rank", label: "Top by impressions" }];
// Only analyzed ads have these, so choosing one narrows the grid to analyzed ads.
const ANALYSIS_FILTERS = ["format", "hook", "awareness"];

export default function InspirationView({ ctx }) {
  const { selectedBrand, selectedBrandId, selectedProductId, renderHeaderActions } = ctx;
  const models = useRunModels(`${selectedBrandId}:${selectedProductId}`);
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [loading, setLoading] = useState(false);
  const fileRef = useRef(null);

  // Tracked brands and their ads.
  const [tracked, setTracked] = useState({ brands: [], used: 0, limit: 10 });
  const [ads, setAds] = useState({ items: [], total: 0, nextOffset: null });
  const [adsLoading, setAdsLoading] = useState(false);
  const [facets, setFacets] = useState(null);
  const [source, setSource] = useState("all");
  const [brandFilter, setBrandFilter] = useState(null);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("score");
  const [addOpen, setAddOpen] = useState(false);
  const [openAdId, setOpenAdId] = useState(null);
  const adsTicket = useRef(0);
  // Single-brand view only: the brand's best ads ever, stopped ones included (fetched on demand).
  const [allTime, setAllTime] = useState(null); // null | { loading } | { items, fetchedAt } | { error }

  const load = async (cid) => {
    setLoading(true);
    try { const r = await creativeApi.getInspo(cid, selectedProductId || undefined); setItems(r.items); }
    catch (e) { setErr(e.message); } finally { setLoading(false); }
  };

  const loadBrands = useCallback(async () => {
    if (!selectedBrandId) return;
    try { setTracked(await creativeApi.getCompetitors(selectedBrandId)); } catch (e) { setErr(e.message); }
  }, [selectedBrandId]);

  const adQuery = useMemo(() => ({
    ...filters, brandId: brandFilter || undefined, q: search || undefined, sort,
  }), [filters, brandFilter, search, sort]);

  const loadAds = useCallback(async (offset = 0) => {
    if (!selectedBrandId) return;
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
  }, [selectedBrandId, adQuery]);

  useEffect(() => {
    setBrandFilter(null); setFilters(EMPTY_FILTERS); setQuery(""); setSearch(""); setOpenAdId(null);
    setTracked({ brands: [], used: 0, limit: 10 }); setAds({ items: [], total: 0, nextOffset: null }); setFacets(null);
    if (selectedBrandId) { load(selectedBrandId); loadBrands(); } else setItems([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBrandId, selectedProductId]);

  useEffect(() => { loadAds(0); }, [loadAds]);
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

  const headerAction = renderHeaderActions(
    <div className="flex items-center gap-3">
      <Button onClick={() => fileRef.current?.click()} disabled={!selectedBrandId || busy} size="sm" className="rounded-xl gap-1.5">
        <Upload className="w-4 h-4" />{busy ? "Uploading…" : "Upload Reference"}
      </Button>
    </div>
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

  const setFilter = (key) => (value) => setFilters((prev) => ({ ...prev, [key]: value }));
  const options = (key, labels) => (facets?.[key] || []).map((o) => ({ ...o, label: labels?.[o.value] }));
  const activeFilterCount = Object.values(filters).reduce((n, list) => n + list.length, 0) + (brandFilter ? 1 : 0) + (search ? 1 : 0);
  const analyzedOnly = ANALYSIS_FILTERS.some((key) => filters[key].length > 0);
  const clearFilters = () => { setFilters(EMPTY_FILTERS); setBrandFilter(null); setQuery(""); setSearch(""); };

  // Uploads have no brand, tier or running status, so those filters leave them out.
  const uploadsExcluded = Boolean(brandFilter) || filters.tier.length > 0 || filters.status.length > 0;
  const needle = search.toLowerCase();
  const uploads = uploadsExcluded ? [] : items.filter((it) =>
    (!filters.media.length || filters.media.includes(it.fileType))
    && (!filters.format.length || filters.format.includes(it.conceptClassification))
    && (!filters.hook.length || filters.hook.includes(it.hookStyle))
    && (!filters.awareness.length || filters.awareness.includes(it.awarenessStage))
    && (!needle || [it.fileName, it.primaryAngle, it.transcript, it.mediaDescription].some((t) => t && t.toLowerCase().includes(needle))));
  const showAds = source !== "uploaded";
  const showUploads = source !== "competitors";
  const hasBrands = tracked.brands.length > 0;
  const selectedBrandRow = tracked.brands.find((b) => b.brandId === brandFilter);
  const toggleAllTime = async () => {
    if (allTime) { setAllTime(null); return; }
    setAllTime({ loading: true });
    try {
      const r = await creativeApi.getCompetitorAllTime(selectedBrandRow.linkId);
      setAllTime({ items: r.items, fetchedAt: r.fetchedAt });
    } catch (e) { setAllTime(null); setErr(e.message); }
  };
  // In the all-time view the grid is that one list: no paging, no uploads, no filters.
  const allTimeOn = Boolean(allTime) && Boolean(selectedBrandRow);
  const gridAds = allTimeOn ? (allTime.items || []) : ads.items;
  const nothing = allTimeOn ? !allTime.loading && gridAds.length === 0 : (!showAds || ads.items.length === 0) && (!showUploads || uploads.length === 0);

  return (
    <div className="cs-comp">
      {headerAction}
      <input ref={fileRef} type="file" accept="image/*,video/*" onChange={onPick} className="hidden" />
      <ErrorBanner message={err} />

      <CompetitorRow brands={tracked.brands} used={tracked.used} limit={tracked.limit} selectedBrandId={brandFilter}
        onSelect={(id) => { setBrandFilter(id); if (id) setSource("competitors"); }}
        onAdd={() => setAddOpen(true)} onChanged={() => { loadBrands(); loadAds(0); }} />

      {selectedBrandRow && (
        <CompetitorBrandPanel key={selectedBrandRow.linkId} brand={selectedBrandRow} clientId={selectedBrandId} productId={selectedProductId || null}
          onClose={() => { setBrandFilter(null); setSource("all"); }} />
      )}

      <section className="cs-intel-panel">
        <header className="cs-intel-panel__header">
          <div className="min-w-0">
            <h2>{selectedBrandRow ? `${selectedBrandRow.name}'s ads` : "Reference ads"}</h2>
            <p className="cs-intel-panel__subheader">Tracked brands&apos; ads and the references you upload, in one place. Open one to see its analysis or generate from it.</p>
          </div>
        </header>
        <div className="cs-intel-panel__body cs-comp">
          <div className="cs-comp-toolbar">
            <div className="cs-weekly-switcher" role="tablist" aria-label="Which ads to show">
              {SOURCES.map((s) => (
                <button key={s.value} type="button" role="tab" aria-selected={source === s.value}
                  onClick={() => { setSource(s.value); if (s.value === "uploaded") setBrandFilter(null); }}
                  className={`cs-weekly-switcher__item ${source === s.value ? "is-active" : ""}`}>
                  {s.label}
                </button>
              ))}
            </div>
            <FilterDropdown label="Media" options={options("media", MEDIA_LABEL)} selected={filters.media} onChange={setFilter("media")} />
            <FilterDropdown label="Format" options={options("format")} selected={filters.format} onChange={setFilter("format")} format={(v) => v} />
            <FilterDropdown label="Hook" options={options("hook")} selected={filters.hook} onChange={setFilter("hook")} />
            <FilterDropdown label="Awareness" options={options("awareness")} selected={filters.awareness} onChange={setFilter("awareness")} />
            {showAds && <FilterDropdown label="Tier" options={options("tier", TIER_LABEL)} selected={filters.tier} onChange={setFilter("tier")} />}
            {showAds && <FilterDropdown label="Status" options={options("status", STATUS_LABEL)} selected={filters.status} onChange={setFilter("status")} />}
            <div className="cs-comp-search">
              <Search className="h-4 w-4" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search copy, angle, transcript" aria-label="Search ads" />
            </div>
            {selectedBrandRow && (
              <button type="button" className={`cs-comp-filter ${allTimeOn ? "is-active" : ""}`} onClick={toggleAllTime} disabled={Boolean(allTime?.loading)}
                title="This brand's best ads ever by impressions, including ones it has stopped running. Fetched from the Ad Library when you turn it on.">
                {allTime?.loading ? "Loading…" : "All-time top ads"}
              </button>
            )}
            {showAds && !allTimeOn && (
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort tracked brands' ads" className="cs-comp-sort">
                {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            )}
          </div>

          <div className="cs-comp-summary">
            <span>
              {allTimeOn
                ? (allTime.loading ? "Fetching from the Ad Library…" : `${gridAds.length} all-time top ads by impressions, stopped ones included. Filters and search do not apply here.`)
                : <>
                  {[showAds && hasBrands && `${ads.total} ${ads.total === 1 ? "ad" : "ads"} from ${selectedBrandRow ? selectedBrandRow.name : "tracked brands"}`,
                    showUploads && `${uploads.length} uploaded`].filter(Boolean).join(" · ")}
                  {analyzedOnly && " · analyzed ads only"}
                </>}
            </span>
            {activeFilterCount > 0 && <button type="button" onClick={clearFilters}>Clear filters</button>}
          </div>

          {showUploads && !allTimeOn && (
            <RunModelControls models={models} operations={RUN_OPERATIONS.inspiration} title="Models for the next reference" disabled={busy} />
          )}

          {(allTimeOn && allTime.loading) || (loading && items.length === 0) || (adsLoading && ads.items.length === 0 && hasBrands && showAds && uploads.length === 0) ? <ViewLoading label="Loading ads…" /> : nothing ? (
            activeFilterCount > 0
              ? <EmptyState icon={Heart} title="Nothing matches these filters" hint="Clear a filter to see more ads." />
              : source === "uploaded" || hasBrands
                ? <EmptyState icon={Heart} title={source === "uploaded" ? "No references yet" : "No ads yet"}
                  hint={source === "uploaded" ? "Upload an image or video ad to mine its structure (concept, hook, angle, awareness stage)." : fetching ? "Fetching ads for the brands you track. This takes a minute or two." : "Upload a reference, or track another brand."} />
                : <EmptyState icon={Heart} title="Track a competitor or upload a reference" hint="Tracked brands' top ads are analyzed and refreshed every week. Uploaded ads are analyzed once."
                  action={<button type="button" className="cs-primary-button mt-2" onClick={() => setAddOpen(true)}>Track a brand</button>} />
          ) : (
            <>
              <div className="cs-comp-grid">
                {(showAds || allTimeOn) && gridAds.map((ad) => <CompetitorAdCard key={ad.id} ad={ad} onOpen={(a) => setOpenAdId(a.id)} />)}
                {showUploads && !allTimeOn && uploads.map((it) => (
                  <div key={it.id} className="cs-comp-card">
                    <span className="cs-comp-card__media">
                      {it.imageUrl ? <img src={it.imageUrl} alt={it.fileName} loading="lazy" /> : it.fileType === "video" ? "Video (not stored)" : "No preview"}
                    </span>
                    <div className="cs-comp-card__body">
                      <span className="cs-comp-card__tags">
                        <span className="cs-comp-tag">Uploaded</span>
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
              {showAds && !allTimeOn && ads.nextOffset != null && (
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

      <AddCompetitorDialog open={addOpen} onOpenChange={setAddOpen} clientId={selectedBrandId} productId={selectedProductId || undefined}
        onAdded={() => { loadBrands(); loadAds(0); }} />
      <CompetitorAdDrawer adId={openAdId} clientId={selectedBrandId} productId={selectedProductId || null} onClose={() => setOpenAdId(null)} onChanged={() => loadAds(0)} />
      <span className="sr-only">{selectedBrand?.name}</span>
    </div>
  );
}

function Row({ k, v }) {
  if (!v) return null;
  return <div><span>{k}:</span> {v}</div>;
}
Row.propTypes = { k: PropTypes.string.isRequired, v: PropTypes.string };

InspirationView.propTypes = { ctx: PropTypes.object.isRequired };
