// Competitor tracking for the Inspiration page: the row of tracked brands, the
// "add a brand" search, the filter dropdowns, the ad card and the ad detail
// drawer. Ads come from Meta's public Ad Library. There is no spend data, so
// "tier" is a signal (rank by impressions, days running, variants), never
// performance. Styles: the "Inspiration" block in creative-strategy.css.
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { BadgeCheck, Check, EyeOff, ChevronDown, ExternalLink, GalleryHorizontal, Image as ImageIcon, Loader2, Maximize2, Minimize2, MoreHorizontal, Pause, Play, Plus, RefreshCw, Search, ShoppingBag, Sparkles, Star, Trash2, Video, X } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { creativeApi } from "@/lib/creativeApi";
import GenerateInputsDialog from "../GenerateInputsDialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CsScrollArea } from "../ui";
import { humanize } from "../JsonView";
import { useJobs } from "../JobsContext";
import { MEDIA_LABEL, RESTRICTED_NOTE, TIER_HINT, TIER_LABEL, adHook, adLibraryPageUrl, isRestricted } from "../competitor-labels";

const compact_ = (n) => (n == null ? "–" : Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n));

export function TierBadge({ tier }) {
  if (!tier) return null;
  return <span className="cs-comp-tag" data-tier={tier} title={TIER_HINT[tier]}>{TIER_LABEL[tier] || tier}</span>;
}
TierBadge.propTypes = { tier: PropTypes.string };

export function BrandLogo({ url, name, size = 34 }) {
  return (
    <span className="cs-comp-logo" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" /> : (name || "?").slice(0, 1).toUpperCase()}
    </span>
  );
}
BrandLogo.propTypes = { url: PropTypes.string, name: PropTypes.string, size: PropTypes.number };

// ── Tracked brands: one sideways-scrolling row ──────────────────────────────

/**
 * Card per tracked brand. Clicking one opens that brand's view; the menu pauses,
 * refreshes or removes. `compact` shrinks each card to logo, name and handle.
 */
export function CompetitorRow({ brands, used, limit, selectedBrandId, onSelect, onAdd, onChanged }) {
  const [compact, setCompact] = useState(() => { try { return window.localStorage.getItem("cs-comp-brands-compact") === "1"; } catch { return false; } });
  const toggleCompact = () => setCompact((value) => { try { window.localStorage.setItem("cs-comp-brands-compact", value ? "0" : "1"); } catch { /* private mode */ } return !value; });
  const act = async (fn, done) => {
    try { await fn(); if (done) toast.success(done); onChanged(); } catch (e) { toast.error(e.message); }
  };
  return (
    <section className="cs-comp-tracked">
      <header className="cs-comp-tracked__head">
        <h2>Tracked brands</h2>
        <div className="flex items-center gap-2">
          <span className="cs-comp-tag">{used} of {limit}</span>
          <button type="button" className="cs-comp-iconbtn" onClick={toggleCompact} aria-pressed={compact} title={compact ? "Show brand details" : "Show less"} aria-label={compact ? "Show brand details" : "Show less"}>
            {compact ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>
      <CsScrollArea axis="x">
        <div className={`cs-comp-brands ${compact ? "is-compact" : ""}`}>
          {brands.map((b) => {
            const delta = b.previousActiveAdCount != null && b.activeAdCount != null ? b.activeAdCount - b.previousActiveAdCount : 0;
            const selected = selectedBrandId === b.brandId;
            const handle = b.igUsername ? `@${b.igUsername}` : b.domain || "—";
            return (
              <div key={b.linkId} className={`cs-comp-brand ${selected ? "is-selected" : ""} ${b.isActive ? "" : "is-paused"}`}>
                <button type="button" className="cs-comp-brand__main" onClick={() => onSelect(selected ? null : b.brandId)} aria-pressed={selected} title={selected ? "Show every brand" : `Open ${b.name}`}>
                  <span className="cs-comp-brand__head">
                    <BrandLogo url={b.logoUrl} name={b.name} size={compact ? 28 : 34} />
                    <span className="min-w-0">
                      <span className="cs-comp-brand__name"><span>{b.name}</span>{b.verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-sky-500" />}</span>
                      <span className="cs-comp-brand__domain block">{handle}</span>
                    </span>
                  </span>
                  {!compact && (
                    <span className="cs-comp-brand__stats">
                      <span>
                        <span className="cs-comp-brand__count block">{compact_(b.activeAdCount)}</span>
                        <span className="cs-comp-brand__label block">
                          active ads{delta !== 0 && <span className={delta > 0 ? "is-up" : "is-down"}> {delta > 0 ? "+" : ""}{delta}</span>}
                        </span>
                      </span>
                      <span className="cs-comp-brand__side">
                        <span className="block">{b.newAds} new in 14d</span>
                        <SyncState brand={b} />
                      </span>
                    </span>
                  )}
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className="cs-comp-brand__menu" aria-label={`Options for ${b.name}`}><MoreHorizontal className="h-4 w-4" /></button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="cs-select-content bg-white">
                    <DropdownMenuItem disabled={!b.canRefresh || !b.isActive} onSelect={() => act(() => creativeApi.syncCompetitor(b.linkId), "Refresh started")}>
                      <RefreshCw className="mr-2 h-4 w-4" />{b.canRefresh ? "Refresh now" : "Refreshed in the last 24h"}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => act(() => creativeApi.updateCompetitor(b.linkId, { isActive: !b.isActive }))}>
                      {b.isActive ? <><Pause className="mr-2 h-4 w-4" />Pause tracking</> : <><Play className="mr-2 h-4 w-4" />Resume tracking</>}
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <a href={adLibraryPageUrl(b.pageId)} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Open in Ad Library</a>
                    </DropdownMenuItem>
                    <DropdownMenuItem className="text-red-600" onSelect={() => { if (window.confirm(`Stop tracking ${b.name}?`)) act(() => creativeApi.removeCompetitor(b.linkId), `${b.name} removed`); }}>
                      <Trash2 className="mr-2 h-4 w-4" />Remove
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          })}
          <button type="button" className="cs-comp-add" onClick={() => onAdd()} disabled={used >= limit}>
            <Plus className={compact ? "h-4 w-4" : "h-5 w-5"} />
            {used >= limit ? `Limit of ${limit} reached` : brands.length ? "Track a brand" : "Add competitor"}
          </button>
        </div>
      </CsScrollArea>
    </section>
  );
}
CompetitorRow.propTypes = {
  brands: PropTypes.array.isRequired, used: PropTypes.number.isRequired, limit: PropTypes.number.isRequired,
  selectedBrandId: PropTypes.string, onSelect: PropTypes.func.isRequired, onAdd: PropTypes.func.isRequired, onChanged: PropTypes.func.isRequired,
};

function SyncState({ brand }) {
  if (!brand.isActive) return <span className="block">Paused</span>;
  if (brand.syncState === "pending") return <span className="flex items-center justify-end gap-1"><Loader2 className="h-3 w-3 animate-spin" />Fetching ads</span>;
  // Synced fine, and the page simply has nothing live.
  if (brand.syncState === "ok" && brand.storedAds === 0) return <span className="is-error block" title="This page is not running any ads. The brand may advertise from another page.">No ads running</span>;
  if (brand.syncState === "error") return <span className="is-error block" title={brand.lastError || ""}>Last refresh failed</span>;
  const days = Math.floor((Date.now() - new Date(brand.lastSuccessAt).getTime()) / 86_400_000);
  return <span className="block">{days <= 0 ? "Updated today" : `Updated ${days}d ago`}</span>;
}
SyncState.propTypes = { brand: PropTypes.object.isRequired };

// ── Add a brand: search by name, pick from the list ─────────────────────────

export function AddCompetitorDialog({ open, onOpenChange, clientId, productId, onAdded, initialQuery = "" }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [directPageId, setDirectPageId] = useState(null);
  const [searching, setSearching] = useState(false);
  const [counting, setCounting] = useState(false);
  const [adding, setAdding] = useState(null);
  const [error, setError] = useState(null);
  const latest = useRef(0);

  useEffect(() => {
    if (open) setQ(initialQuery || "");
    else { setQ(""); setResults(null); setDirectPageId(null); setError(null); }
  }, [open, initialQuery]);

  // Each lookup costs a credit: wait until typing stops, need three characters.
  useEffect(() => {
    const text = q.trim();
    setError(null);
    setCounting(false);
    if (text.length < 3) { setResults(null); setDirectPageId(null); setSearching(false); return undefined; }
    const ticket = ++latest.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const r = await creativeApi.searchCompetitors(clientId, text);
        if (ticket !== latest.current) return;
        setResults(r.candidates || []);
        setDirectPageId(r.query?.kind === "page_id" ? r.query.pageId : null);
        // The pages show first; how many ads each is running follows (a slower lookup).
        if (r.countsPending) {
          setCounting(true);
          creativeApi.getCompetitorSearchCounts(clientId, text).then(({ counts = {} }) => {
            if (ticket !== latest.current) return;
            setResults((current) => current?.map((c) => (counts[c.pageId] != null ? { ...c, activeAds: counts[c.pageId] } : c)) ?? current);
          }).catch(() => {}).finally(() => { if (ticket === latest.current) setCounting(false); });
        }
      } catch (e) { if (ticket === latest.current) { setError(e.message); setResults(null); } }
      finally { if (ticket === latest.current) setSearching(false); }
    }, 400);
    return () => clearTimeout(timer);
  }, [q, clientId]);

  const add = async (pageId, name) => {
    setAdding(pageId);
    try {
      const r = await creativeApi.addCompetitor({ clientId, productId: productId || undefined, pageId, name });
      toast.success(r.alreadyTracked ? `${name || "That brand"} is already tracked` : `Tracking ${name || "brand"}. Fetching its ads now.`);
      onAdded();
      onOpenChange(false);
    } catch (e) { setError(e.message); } finally { setAdding(null); }
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="cs-ad-drawer-overlay" />
        {/* Anchored by its top edge, so results open downward and the search box stays put. */}
        <DialogPrimitive.Content className="cs-comp-addmodal" aria-describedby={undefined}>
          <header className="cs-comp-addmodal__head">
            <div className="min-w-0">
              <DialogPrimitive.Title className="cs-ad-drawer__title">Track a brand</DialogPrimitive.Title>
              <p className="cs-comp-note mt-1">Search by brand name, or paste a website or a Meta Ad Library link.</p>
            </div>
            <DialogPrimitive.Close className="cs-ad-drawer__close" aria-label="Close"><X className="h-4 w-4" /></DialogPrimitive.Close>
          </header>
          <div className="cs-comp-search is-wide">
            <span className="cs-comp-search__icon"><Search className="h-4 w-4" /></span>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Glossier" aria-label="Brand name" />
            {searching && <span className="cs-comp-search__icon is-end"><Loader2 className="h-4 w-4 animate-spin" /></span>}
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {directPageId && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-3">
              <span className="text-sm text-neutral-600">Ad Library page <span className="font-mono">{directPageId}</span></span>
              <button type="button" className="cs-weekly-static-button" disabled={adding === directPageId} onClick={() => add(directPageId)}>
                {adding === directPageId ? "Adding…" : "Track this page"}
              </button>
            </div>
          )}
          {results && !directPageId && (results.length === 0
            ? <p className="cs-comp-note">No pages found. Try the exact brand name as it appears on Facebook or Instagram.</p>
            : (
              <div className="cs-comp-search-list">
                {results.map((c) => (
                  <button key={c.pageId} type="button" disabled={c.tracked || adding === c.pageId} onClick={() => add(c.pageId, c.name)}>
                    <BrandLogo url={c.logoUrl} name={c.name} />
                    <span className="min-w-0 flex-1">
                      <span className="cs-comp-brand__name"><span>{c.name}</span>{c.verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-sky-500" />}</span>
                      <span className="cs-comp-brand__domain block">
                        {[c.category, c.likes != null && `${compact_(c.likes)} likes`, c.igUsername && `@${c.igUsername}`].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {c.activeAds != null && (
                      <span className={`cs-comp-tag shrink-0 ${c.activeAds > 0 ? "" : "is-warn"}`} title="Ads this page is running right now, per Meta's Ad Library">
                        {c.activeAds > 0 ? `${c.activeAds.toLocaleString()} ${c.activeAds === 1 ? "ad" : "ads"} running` : "No ads running"}
                      </span>
                    )}
                    <span className="cs-comp-tag shrink-0">{c.tracked ? "Tracked" : adding === c.pageId ? "Adding…" : "Track"}</span>
                  </button>
                ))}
              </div>
            ))}
          {counting && <p className="cs-comp-note flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" />Checking how many ads each page is running…</p>}
          {results?.length > 1 && <p className="cs-comp-note">Several pages can share a name, and big brands often advertise from a country or product page. Pick the page that is running ads. The count is shown for the closest matches only.</p>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
AddCompetitorDialog.propTypes = {
  open: PropTypes.bool.isRequired, onOpenChange: PropTypes.func.isRequired, clientId: PropTypes.string.isRequired,
  productId: PropTypes.string, onAdded: PropTypes.func.isRequired, initialQuery: PropTypes.string,
};

// ── Filters ─────────────────────────────────────────────────────────────────

export const MEDIA_ICON = { video: Video, image: ImageIcon, carousel: GalleryHorizontal, catalog: ShoppingBag };

/** Multi-select dropdown; each option shows how many ads it would leave. `icons` maps a value to an icon. */
export function FilterDropdown({ label, options, selected, onChange, format = humanize, icons = null }) {
  const toggle = (value) => onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  const empty = options.length === 0 && selected.length === 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={empty}>
        <button type="button" className={`cs-comp-filter ${selected.length ? "is-active" : ""}`}>
          {label}{selected.length > 0 && <b>{selected.length}</b>}<ChevronDown className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="cs-select-content cs-comp-options max-h-80 overflow-y-auto bg-white">
        {options.map((o) => {
          const Icon = icons?.[o.value];
          const on = selected.includes(o.value);
          return (
            <DropdownMenuItem key={o.value} className="cs-comp-option" role="menuitemcheckbox" aria-checked={on} onSelect={(e) => { e.preventDefault(); toggle(o.value); }}>
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
              <span className="flex-1">{o.label || format(o.value)}</span>
              {o.count != null && <span className="cs-comp-option__count">{o.count}</span>}
              <Check className={`h-3.5 w-3.5 shrink-0 ${on ? "" : "invisible"}`} />
            </DropdownMenuItem>
          );
        })}
        {selected.length > 0 && <DropdownMenuItem className="cs-comp-option is-clear" onSelect={() => onChange([])}>Clear</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
FilterDropdown.propTypes = {
  label: PropTypes.string.isRequired, options: PropTypes.array.isRequired, selected: PropTypes.array.isRequired,
  onChange: PropTypes.func.isRequired, format: PropTypes.func, icons: PropTypes.object,
};

// ── Ad card and detail drawer ───────────────────────────────────────────────

// Hover previews: one playable link per ad, remembered for the page's life
// (the server reuses the link saved at the last refresh, so most cost nothing).
const previewLinks = new Map();
const HOVER_DELAY_MS = 350;

export function CompetitorAdCard({ ad, onOpen, onToggleStar = null, clientId = null }) {
  // A video card plays (muted) while the pointer rests on it. Only the start
  // of the file is downloaded; moving away stops it.
  const [preview, setPreview] = useState(null);
  const hover = useRef({ timer: null, over: false });
  const canPreview = Boolean(clientId) && ad.mediaType === "video" && !isRestricted(ad);
  const enter = () => {
    if (!canPreview) return;
    hover.current.over = true;
    hover.current.timer = setTimeout(async () => {
      try {
        let link = previewLinks.get(ad.id);
        if (!link) { link = creativeApi.getCompetitorAdVideo(ad.id, clientId).then((r) => r.url); previewLinks.set(ad.id, link); }
        const url = await link;
        if (hover.current.over) setPreview(url);
      } catch { previewLinks.delete(ad.id); }
    }, HOVER_DELAY_MS);
  };
  const leave = () => { hover.current.over = false; clearTimeout(hover.current.timer); setPreview(null); };
  useEffect(() => () => clearTimeout(hover.current.timer), []);
  return (
    <div className={`cs-comp-cardwrap ${ad.starred ? "is-starred" : ""}`} onMouseEnter={enter} onMouseLeave={leave}>
    {onToggleStar && (
      <button type="button" className="cs-comp-star" onClick={() => onToggleStar(ad)} aria-pressed={Boolean(ad.starred)}
        title={ad.starred ? "Remove from swipe file" : "Add to swipe file"} aria-label={ad.starred ? "Remove from swipe file" : "Add to swipe file"}>
        <Star className="h-4 w-4" fill={ad.starred ? "currentColor" : "none"} />
      </button>
    )}
    <button type="button" className="cs-comp-card" onClick={() => onOpen(ad)}>
      <span className="cs-comp-card__media">
        {ad.thumbnailUrl ? <img src={ad.thumbnailUrl} alt="" loading="lazy" />
          : isRestricted(ad) ? <span className="cs-comp-card__restricted" title={RESTRICTED_NOTE}><EyeOff className="h-4 w-4" />Preview restricted by Meta</span>
            : "No preview"}
        {preview && <video className="cs-comp-card__preview" src={preview} muted autoPlay loop playsInline preload="auto"
          onError={() => { previewLinks.delete(ad.id); setPreview(null); }} />}
        {ad.mediaType === "video" && !preview && <span className="cs-comp-card__play"><Play className="h-3 w-3 fill-current" /></span>}
        {ad.isActive === false && <span className="cs-comp-card__flag">Stopped</span>}
      </span>
      <span className="cs-comp-card__body">
        <span className="cs-comp-card__tags">
          <TierBadge tier={ad.winnerTier} />
          <span className="cs-comp-tag">{isRestricted(ad) ? "Restricted" : MEDIA_LABEL[ad.mediaType] || ad.mediaType}</span>
          {ad.collationCount > 1 && <span className="cs-comp-tag" title="Copies of this ad the brand is running">{ad.collationCount} variants</span>}
        </span>
        <span className="cs-comp-card__source">{ad.brandName}{ad.daysRunning != null ? ` · ${ad.isActive === false ? "ran" : "running"} ${ad.daysRunning}d` : ""}</span>
        {adHook(ad) && <span className="cs-comp-card__hook">{adHook(ad)}</span>}
        {ad.analysisStatus === "analyzed" && (ad.conceptClassification || ad.hookStyle) && (
          <span className="cs-comp-card__meta">{[ad.conceptClassification, ad.hookStyle && humanize(ad.hookStyle)].filter(Boolean).join(" · ")}</span>
        )}
      </span>
    </button>
    </div>
  );
}
CompetitorAdCard.propTypes = { ad: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired, onToggleStar: PropTypes.func, clientId: PropTypes.string };

/** Inline video: a fresh link is fetched when play is pressed (only a poster frame is stored). */
function AdMedia({ ad, clientId }) {
  const [state, setState] = useState({ status: "idle" });
  useEffect(() => { setState({ status: "idle" }); }, [ad.id]);
  const play = async () => {
    setState({ status: "loading" });
    try { const r = await creativeApi.getCompetitorAdVideo(ad.id, clientId); setState({ status: "ready", url: r.url }); }
    catch (e) { setState({ status: "failed", message: e.message }); }
  };
  if (isRestricted(ad)) {
    return <div className="cs-comp-drawer__media"><div className="cs-comp-drawer__restricted"><EyeOff className="h-5 w-5" /><span>{RESTRICTED_NOTE}</span></div></div>;
  }
  if (ad.mediaType !== "video") {
    return <div className="cs-comp-drawer__media">{ad.thumbnailUrl ? <img src={ad.thumbnailUrl} alt="" /> : <div className="cs-ad-drawer__media-empty">No preview</div>}</div>;
  }
  if (state.status === "ready") {
    return (
      <div className="cs-comp-drawer__media">
        <video src={state.url} poster={ad.thumbnailUrl || undefined} controls autoPlay playsInline
          onError={() => setState({ status: "failed", message: "This video could not be played here." })} />
      </div>
    );
  }
  return (
    <div className="cs-comp-drawer__media">
      {ad.thumbnailUrl ? <img src={ad.thumbnailUrl} alt="" /> : <div className="cs-ad-drawer__media-empty" />}
      {state.status === "failed" ? (
        <div className="cs-comp-drawer__failed">
          <div>{state.message}<br /><a href={ad.adLibraryUrl} target="_blank" rel="noopener noreferrer">Open in Ad Library</a></div>
        </div>
      ) : (
        <button type="button" className="cs-comp-drawer__play" onClick={play} disabled={state.status === "loading"} aria-label="Play video">
          <span>{state.status === "loading" ? <Loader2 className="h-6 w-6 animate-spin" /> : <Play className="h-6 w-6 fill-current" />}</span>
        </button>
      )}
    </div>
  );
}
AdMedia.propTypes = { ad: PropTypes.object.isRequired, clientId: PropTypes.string.isRequired };

function Field({ label, children }) {
  if (!children || (Array.isArray(children) && !children.length)) return null;
  return <div className="cs-comp-field"><dt>{label}</dt><dd>{children}</dd></div>;
}
Field.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node };

/**
 * "Make something like this" at the foot of the drawer, for this brand's
 * selected product. The ad becomes a reference for the generators the app
 * already has, and the result lands in Generate:
 *   video ad → a video brief built on it: concept, three hooks, the script and headlines
 *   image ad → statics that use it as the concept reference
 * The writers keep the ad's structure and register and never its wording,
 * claims or numbers.
 */
function GenerateActions({ ad, clientId, productId, onToggleStar = null }) {
  const { track } = useJobs();
  const [busy, setBusy] = useState(false);
  // A brief or script first asks who it is for and for any notes; a static does not.
  const [asking, setAsking] = useState(null); // the option waiting on the popup
  const isVideo = ad.mediaType === "video";
  const isImage = ad.mediaType === "image" || ad.mediaType === "carousel";
  const swipeButton = onToggleStar && (
    <button type="button" className={`cs-weekly-static-button cs-comp-swipe ${ad.starred ? "is-starred" : ""}`} onClick={onToggleStar} aria-pressed={Boolean(ad.starred)}>
      <Star className="h-4 w-4" fill={ad.starred ? "currentColor" : "none"} />{ad.starred ? "Remove from swipe file" : "Add to swipe file"}
    </button>
  );
  // Restricted and catalog ads cannot be generated from, but can still be kept.
  if (!isVideo && !isImage) return swipeButton ? <footer className="cs-ad-drawer__actions">{swipeButton}</footer> : null;
  const analyzed = ad.analysisStatus === "analyzed";
  const blocked = !productId ? "Select a product to generate for." : !analyzed ? "Analyze this ad first." : null;
  // What each kind makes, and where it lands.
  const options = isVideo
    ? [{ kind: "script", label: "Script", hint: "The spoken script only" }, { kind: "video_brief", label: "Brief", hint: "Concept, three hooks, script and headlines" }]
    : [{ kind: "static", label: "Static", hint: "A finished image ad" }, { kind: "static_brief", label: "Brief", hint: "Concept, headlines and the on-image brief" }];

  const run = async (kind, inputs = {}) => {
    setBusy(true);
    try {
      const { fileId } = await creativeApi.prepareCompetitorReference(ad.id, clientId);
      if (kind === "static") {
        const { jobId } = await creativeApi.runGenerate({ productId, generationMode: "manual", conceptReferenceIds: [fileId], variationCount: 1 });
        track(jobId, { kind: "generate_ad", brandId: clientId, productId, label: `Static like ${ad.brandName}'s ad` });
        toast.success("Making a static with this ad as the reference. In Generate → Statics when done.");
      } else {
        const format = kind === "script" ? "script" : kind === "video_brief" ? "video" : "static";
        const { jobId } = await creativeApi.generateConceptBrief({ productId, format, count: 1, referenceFileId: fileId, persona: inputs.persona, notes: inputs.notes });
        const what = kind === "script" ? "a script" : "a brief";
        track(jobId, { kind: "generate_brief", brandId: clientId, productId, label: `${kind === "script" ? "Script" : "Brief"} from ${ad.brandName}'s ad` });
        toast.success(`Writing ${what} from this ad. In Generate → Briefs when done.`);
      }
    } catch (error) {
      toast.error(error.message || "Couldn't start that");
    } finally {
      setBusy(false);
    }
  };

  const disabled = Boolean(blocked) || busy;
  return (
    <footer className="cs-ad-drawer__actions">
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={disabled}>
          <button type="button" className="cs-primary-button">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Generate from this ad <ChevronDown className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        {/* Above the drawer (z 51): the app's menus sit at 50 and would open behind it. */}
        <DropdownMenuContent align="start" side="top" sideOffset={8} className="cs-select-content cs-comp-options bg-white" style={{ zIndex: 60 }}>
          {options.map((o) => (
            <DropdownMenuItem key={o.kind} className="cs-comp-option" onSelect={() => (o.kind === "static" ? run(o.kind) : setAsking(o))}>
              <span className="grid flex-1 gap-0.5">
                <span>{o.label}</span>
                <span className="cs-comp-option__count">{o.hint}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {swipeButton}
      {blocked && <p className="cs-comp-note">{blocked}</p>}
      {/* No persona to carry over: another brand's ad only says who it speaks to in free text. */}
      <GenerateInputsDialog request={asking ? { title: `${asking.kind === "script" ? "Script" : "Brief"} from ${ad.brandName}'s ad` } : null} productId={productId}
        onClose={() => setAsking(null)} onConfirm={(inputs) => { const kind = asking.kind; setAsking(null); run(kind, inputs); }} />
    </footer>
  );
}
GenerateActions.propTypes = { ad: PropTypes.object.isRequired, clientId: PropTypes.string.isRequired, productId: PropTypes.string, onToggleStar: PropTypes.func };

export function CompetitorAdDrawer({ adId, clientId, productId = null, onClose, onChanged }) {
  const [ad, setAd] = useState(null);
  const [error, setError] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);

  const load = async () => {
    try { const r = await creativeApi.getCompetitorAd(adId, clientId); setAd(r.ad); } catch (e) { setError(e.message); }
  };
  useEffect(() => {
    setAd(null); setError(null);
    if (adId) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adId, clientId]);
  // An ad queued for analysis: look again until it is done.
  const pending = Boolean(ad) && ["queued", "processing"].includes(ad.analysisStatus);
  useEffect(() => {
    if (!pending) return undefined;
    const timer = setInterval(load, 6000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, adId]);

  const analyze = async () => {
    setAnalyzing(true);
    try { await creativeApi.analyzeCompetitorAd(adId, clientId); await load(); onChanged?.(); }
    catch (e) { toast.error(e.message); } finally { setAnalyzing(false); }
  };
  const toggleStar = async () => {
    const next = !ad.starred;
    setAd((current) => (current ? { ...current, starred: next } : current));
    try {
      if (next) await creativeApi.starCompetitorAd(adId, clientId); else await creativeApi.unstarCompetitorAd(adId, clientId);
      toast.success(next ? "Added to your swipe file" : "Removed from your swipe file");
      await load();
      onChanged?.();
    } catch (e) { setAd((current) => (current ? { ...current, starred: !next } : current)); toast.error(e.message); }
  };
  const formula = ad?.hookFormula || {};
  const hook = ad ? ad.firstSpokenSentence || ad.firstOverlayHeadline || ad.title : "";

  return (
    <DialogPrimitive.Root open={Boolean(adId)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="cs-ad-drawer-overlay" />
        <DialogPrimitive.Content className="cs-ad-drawer" aria-describedby={undefined}>
          <header className="cs-ad-drawer__header">
            <div className="min-w-0">
              <DialogPrimitive.Title className="cs-ad-drawer__title">{ad ? `${ad.brandName} · ${isRestricted(ad) ? "restricted" : MEDIA_LABEL[ad.mediaType] || ad.mediaType} ad` : "Ad"}</DialogPrimitive.Title>
              {ad && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <TierBadge tier={ad.winnerTier} />
                  {ad.isActive === false && <span className="cs-comp-tag">Stopped</span>}
                  {ad.isActive == null && <span className="cs-comp-tag" title="Not seen in the latest refresh; it may still be running.">Status unknown</span>}
                  <a href={ad.adLibraryUrl} target="_blank" rel="noopener noreferrer" className="cs-ad-drawer__manager-link">Ad Library <ExternalLink className="h-3 w-3" /></a>
                </div>
              )}
            </div>
            <DialogPrimitive.Close className="cs-ad-drawer__close" aria-label="Close"><X className="h-4 w-4" /></DialogPrimitive.Close>
          </header>
          <CsScrollArea className="min-h-0 flex-1" viewportClassName="h-full">
            <div className="cs-ad-drawer__body">
              {error && <p className="text-sm text-red-600">{error}</p>}
              {!ad && !error && <div className="grid place-items-center py-16"><Loader2 className="h-5 w-5 animate-spin text-neutral-400" /></div>}
              {ad && (
                <>
                  <div className="cs-comp-drawer__lead">
                    <AdMedia ad={ad} clientId={clientId} />
                    <div className="min-w-0">
                      {hook && <p className="cs-ad-drawer__hook">{hook}</p>}
                      <dl className="cs-ad-drawer__stats cs-comp-stats mt-3">
                        {ad.daysRunning != null && <div><dt>{ad.isActive === false ? "Ran for" : "Running"}</dt><dd>{ad.daysRunning}d</dd></div>}
                        {ad.bestRank != null && <div><dt>Rank by impressions</dt><dd>#{ad.bestRank}</dd></div>}
                        <div>
                          <dt>Variants live</dt>
                          <dd>
                            {(ad.collationCount || 1) > 1
                              ? <a href={ad.adLibraryUrl} target="_blank" rel="noopener noreferrer" className="cs-comp-stats__link" title="Open this ad in the Ad Library, where Meta lists the ads that use this creative and text">{ad.collationCount}<ExternalLink className="h-3 w-3" /></a>
                              : 1}
                          </dd>
                        </div>
                      </dl>
                      <p className="cs-comp-note mt-3">Tier, rank and days running are signals. Meta publishes no spend or results for other brands&apos; ads.</p>
                    </div>
                  </div>

                  <section className="cs-comp-drawer__section">
                    <h3 className="cs-intel-subsection-title">Copy</h3>
                    <dl className="cs-comp-fieldlist">
                      <Field label="Headline">{ad.title}</Field>
                      <Field label="Primary text">{ad.bodyText}</Field>
                      <div className="cs-comp-fields"><Field label="Button">{ad.ctaText}</Field><Field label="Sends people to">{ad.landingDomain}</Field></div>
                    </dl>
                  </section>

                  <section className="cs-comp-drawer__section">
                    <h3 className="cs-intel-subsection-title">Analysis</h3>
                    {ad.analysisStatus === "analyzed" ? (
                      <dl className="cs-comp-fieldlist">
                        <div className="cs-comp-fields">
                          <Field label="Hook type">{ad.hookStyle && humanize(ad.hookStyle)}</Field>
                          <Field label="Format">{ad.conceptClassification}</Field>
                          <Field label="Awareness stage">{ad.awarenessStage && humanize(ad.awarenessStage)}</Field>
                          <Field label="Emotion">{ad.emotionalTrigger}</Field>
                        </div>
                        <Field label="Angle">{ad.primaryAngle}</Field>
                        <Field label="Offer">{ad.offer}</Field>
                        <Field label="Who it speaks to">{ad.audienceSignal}</Field>
                        <Field label="Why the hook works">{[formula.pattern_interrupt, formula.qualifier, formula.gap].filter(Boolean).join(" ")}</Field>
                        <Field label="Structure">{(ad.buildingBlocks || []).map(humanize).join(" → ")}</Field>
                        <Field label="What it looks like">{ad.mediaDescription}</Field>
                        <Field label="Transcript">{ad.transcript}</Field>
                      </dl>
                    ) : pending ? (
                      <p className="flex items-center gap-2 text-sm text-neutral-500"><Loader2 className="h-4 w-4 animate-spin" />Analyzing this ad…</p>
                    ) : isRestricted(ad) ? (
                      <p className="cs-comp-note">There is no creative to analyze: Meta withholds it from logged-out viewers. The primary text above is all the Ad Library gives for this ad.</p>
                    ) : ad.mediaType === "catalog" || ad.mediaType === "other" ? (
                      <p className="cs-comp-note">Catalog ads are product feeds, so they are not analyzed.</p>
                    ) : (
                      <div className="grid gap-2 justify-items-start">
                        <p className="cs-comp-note">{ad.analysisStatus === "failed" ? "The last analysis failed." : "Only a brand's top ads are analyzed automatically."}</p>
                        <button type="button" className="cs-weekly-static-button" onClick={analyze} disabled={analyzing}>{analyzing ? "Starting…" : "Analyze this ad"}</button>
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          </CsScrollArea>
          {ad && <GenerateActions ad={ad} clientId={clientId} productId={productId} onToggleStar={toggleStar} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
CompetitorAdDrawer.propTypes = { adId: PropTypes.string, clientId: PropTypes.string.isRequired, productId: PropTypes.string, onClose: PropTypes.func.isRequired, onChanged: PropTypes.func };
