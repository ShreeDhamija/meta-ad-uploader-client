// Competitor tracking for the Inspiration page: the row of tracked brands, the
// "add a brand" search, the filter dropdowns, the ad card and the ad detail
// drawer. Ads come from Meta's public Ad Library. There is no spend data, so
// "tier" is a signal (rank by impressions, days running, variants), never
// performance. Styles: the "Inspiration" block in creative-strategy.css.
import TimedTranscript, { timedLines } from "./TimedTranscript";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { BadgeCheck, Check, Info, EyeOff, ChevronDown, ExternalLink, GalleryHorizontal, Image as ImageIcon, Loader2, MoreHorizontal, Pause, Play, Plus, RefreshCw, Search, ShoppingBag, Sparkles, Star, Trash2, Video, X } from "../icons";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { toast } from "@/components/ui/toast";
import { creativeApi } from "@/lib/creativeApi";
import GenerateInputsDialog from "../GenerateInputsDialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { CsScrollArea } from "../ui";
import { humanize } from "../JsonView";
import { useJobs } from "../JobsContext";
import { MEDIA_LABEL, RESTRICTED_NOTE, TIER_HINT, TIER_LABEL, adHook, adLibraryPageUrl, isRestricted } from "../competitor-labels";
import { usePaperLook, usePaperTheme } from "../theme";
import "../paper/insights.css";
import "../paper/inspiration.css";

const compact_ = (n) => (n == null ? "–" : Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n));

export function TierBadge({ tier }) {
  if (!tier) return null;
  return <span className="cs-comp-tag" data-tier={tier} title={TIER_HINT[tier]}>{TIER_LABEL[tier] || tier}</span>;
}
TierBadge.propTypes = { tier: PropTypes.string };

/** Paper look: the tier as a tinted tag. */
function PaperTier({ tier }) {
  if (!tier) return null;
  return <span className="csp-tag csp-is-tier" data-tier={tier} title={TIER_HINT[tier]}>{TIER_LABEL[tier] || tier}</span>;
}
PaperTier.propTypes = { tier: PropTypes.string };

/** Paper look: the media type as a tag ("Restricted" when Meta withholds the creative). */
function PaperMedia({ ad }) {
  if (isRestricted(ad)) return <span className="csp-tag">Restricted</span>;
  const tone = ad.mediaType === "video" ? "is-video" : ad.mediaType === "image" ? "is-static" : "";
  return <span className={`csp-tag ${tone}`}>{MEDIA_LABEL[ad.mediaType] || ad.mediaType}</span>;
}
PaperMedia.propTypes = { ad: PropTypes.object.isRequired };

export function BrandLogo({ url, name, size = 34 }) {
  return (
    <span className="cs-comp-logo" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" /> : (name || "?").slice(0, 1).toUpperCase()}
    </span>
  );
}
BrandLogo.propTypes = { url: PropTypes.string, name: PropTypes.string, size: PropTypes.number };

// ── What the tiers and the "Strongest signals" sort mean ────────────────────

const TIER_ORDER = ["scaling", "proven", "steady", "testing", "unranked"];

/** A small (i) that explains the tier pills and the default sort on hover. */
export function SignalInfo() {
  const paper = usePaperLook();
  const scoreNote = "Ranks ads on a 0–100 score: half from how high Meta ranks the ad by impressions, 30% from how long it has run (up to 90 days), 20% from how many variants the brand runs (up to 5).";
  if (paper) {
    return (
      <TooltipProvider delayDuration={100}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" className="csp-icon-btn" aria-label="What the tiers and Strongest signals mean"><Info /></button>
          </TooltipTrigger>
          <TooltipContent side="bottom" align="end" className="csp-scope csp-is-tip">
            <p className="csp-is-tip__title">Tiers</p>
            <dl>
              {TIER_ORDER.map((tier) => (
                <div key={tier}><dt><span className="csp-tag csp-is-tier" data-tier={tier}>{TIER_LABEL[tier]}</span></dt><dd>{TIER_HINT[tier]}</dd></div>
              ))}
            </dl>
            <p className="csp-is-tip__title">Strongest signals</p>
            <p>{scoreNote}</p>
            <p className="csp-muted">These are signals from Meta&apos;s Ad Library. Meta publishes no spend or results for other brands&apos; ads.</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" className="cs-comp-info" aria-label="What the tiers and Strongest signals mean"><Info className="h-3.5 w-3.5" /></button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end" className="cs-comp-info__tip">
          <p className="cs-comp-info__title">Tiers</p>
          <dl>
            {TIER_ORDER.map((tier) => (
              <div key={tier}><dt><span className="cs-comp-tag" data-tier={tier}>{TIER_LABEL[tier]}</span></dt><dd>{TIER_HINT[tier]}</dd></div>
            ))}
          </dl>
          <p className="cs-comp-info__title">Strongest signals</p>
          <p>{scoreNote}</p>
          <p className="cs-comp-note">These are signals from Meta&apos;s Ad Library. Meta publishes no spend or results for other brands&apos; ads.</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// ── Tracked brands: one sideways-scrolling row ──────────────────────────────

/**
 * Card per tracked brand: logo, name and handle, with its active ad count
 * underneath. Clicking one opens that brand's view; the menu pauses,
 * refreshes or removes. "Track a brand" leads the row and shows the logos of
 * a few suggested brands; once every slot is used it greys out.
 */
export function CompetitorRow({ brands, used, limit, selectedBrandId, onSelect, onAdd, onChanged, suggested = [] }) {
  const act = async (fn, done) => {
    try { await fn(); if (done) toast.success(done); onChanged(); } catch (e) { toast.error(e.message); }
  };
  const full = used >= limit;
  const paper = usePaperLook();
  // Paper: the row runs past the page's padding to the edge of the window.
  // `bleed` is how far that edge is from the row's own right side.
  const rowRef = useRef(null);
  const [bleed, setBleed] = useState(0);
  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return undefined;
    const measure = () => {
      // The edge of what scrolls the page (its scrollbar left out), else the window's.
      let scroller = el.parentElement;
      while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
      const edge = scroller ? scroller.getBoundingClientRect().left + scroller.clientLeft + scroller.clientWidth : document.documentElement.clientWidth;
      setBleed(Math.max(0, Math.round(edge - el.getBoundingClientRect().right)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, [paper]);
  const fullTitle = full ? `You track ${limit} brands, the most allowed. Remove one to track another.` : undefined;
  // Under "Track a brand": a few suggested brands' logos, or why no more can be added.
  const addFoot = (noteClass, logosClass) => (full
    ? <span className={noteClass}>{limit} of {limit} tracked. Remove one to add another.</span>
    : suggested.length > 0 && (
      <span className={noteClass}>
        <span className={logosClass} aria-hidden="true">{suggested.slice(0, 4).map((s) => <BrandLogo key={s.pageId} url={s.logoUrl} name={s.name} size={22} />)}</span>
        {suggested.length} suggested
      </span>
    ));
  const addTitle = fullTitle || (suggested.length > 0 ? `Suggested: ${suggested.slice(0, 4).map((s) => s.name).join(", ")}` : undefined);
  // The options menu of one brand; the same in both looks.
  const menu = (b) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={paper ? "csp-icon-btn csp-is-brand__menu" : "cs-comp-brand__menu"} aria-label={`Options for ${b.name}`}><MoreHorizontal className="h-4 w-4" /></button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={paper ? "cs-select-content csp-is-menu bg-white" : "cs-select-content bg-white"}>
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
  );
  if (paper) {
    return (
      <section className="csp-is-tracked" ref={rowRef}>
        <header className="csp-is-tracked__head">
          <h2>Tracked brands</h2>
          <span className="csp-muted">{used} of {limit}</span>
        </header>
        {/* One row that scrolls sideways; its last card stops in line with the page. */}
        <CsScrollArea axis="x" className="csp-is-brands-scroll" style={{ marginRight: -bleed }}>
        <div className="csp-is-brands" style={{ paddingRight: bleed }}>
          <button type="button" className="csp-is-add" onClick={() => onAdd()} disabled={full} title={addTitle}>
            <span><Plus />Track a brand</span>
            {addFoot("csp-is-add__note", "csp-is-add__logos")}
          </button>
          {brands.map((b) => {
            const selected = selectedBrandId === b.brandId;
            const handle = b.igUsername ? `@${b.igUsername}` : b.domain || "—";
            return (
              <div key={b.linkId} className={`csp-is-brand ${selected ? "is-selected" : ""} ${b.isActive ? "" : "is-paused"}`}>
                <button type="button" className="csp-is-brand__main" onClick={() => onSelect(selected ? null : b.brandId)} aria-pressed={selected} title={selected ? "Show every brand" : `Open ${b.name}`}>
                  <BrandLogo url={b.logoUrl} name={b.name} size={44} />
                  <span className="csp-is-brand__text">
                    <span className="csp-is-brand__name"><span>{b.name}</span>{b.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-sky-500" />}</span>
                    <span className="csp-is-brand__handle">{handle}</span>
                    <span className="csp-is-brand__foot"><BrandFoot brand={b} /></span>
                  </span>
                </button>
                {menu(b)}
              </div>
            );
          })}
        </div>
        </CsScrollArea>
      </section>
    );
  }
  return (
    <section className="cs-comp-tracked">
      <header className="cs-comp-tracked__head">
        <h2>Tracked brands</h2>
      </header>
      <CsScrollArea axis="x">
        <div className="cs-comp-brands">
          <button type="button" className="cs-comp-add" onClick={() => onAdd()} disabled={full} title={addTitle}>
            <span className="flex items-center gap-1.5"><Plus className="h-4 w-4" />Track a brand</span>
            {addFoot("cs-comp-add__note", "cs-comp-add__logos")}
          </button>
          {brands.map((b) => {
            const selected = selectedBrandId === b.brandId;
            const handle = b.igUsername ? `@${b.igUsername}` : b.domain || "—";
            return (
              <div key={b.linkId} className={`cs-comp-brand ${selected ? "is-selected" : ""} ${b.isActive ? "" : "is-paused"}`}>
                <button type="button" className="cs-comp-brand__main" onClick={() => onSelect(selected ? null : b.brandId)} aria-pressed={selected} title={selected ? "Show every brand" : `Open ${b.name}`}>
                  <span className="cs-comp-brand__head">
                    <BrandLogo url={b.logoUrl} name={b.name} size={28} />
                    <span className="min-w-0">
                      <span className="cs-comp-brand__name"><span>{b.name}</span>{b.verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-sky-500" />}</span>
                      <span className="cs-comp-brand__domain block">{handle}</span>
                    </span>
                  </span>
                  <span className="cs-comp-brand__foot"><BrandFoot brand={b} /></span>
                </button>
                {menu(b)}
              </div>
            );
          })}
        </div>
      </CsScrollArea>
    </section>
  );
}
CompetitorRow.propTypes = {
  brands: PropTypes.array.isRequired, used: PropTypes.number.isRequired, limit: PropTypes.number.isRequired,
  selectedBrandId: PropTypes.string, onSelect: PropTypes.func.isRequired, onAdd: PropTypes.func.isRequired, onChanged: PropTypes.func.isRequired,
  suggested: PropTypes.array,
};

/** The line under a brand's name: its active ad count, or why there is none. */
function BrandFoot({ brand }) {
  if (!brand.isActive) return <span>Paused</span>;
  if (brand.syncState === "pending") return <span className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Fetching ads</span>;
  // Synced fine, and the page simply has nothing live.
  if (brand.syncState === "ok" && brand.storedAds === 0) return <span className="is-error" title="This page is not running any ads. The brand may advertise from another page.">No ads running</span>;
  if (brand.syncState === "error" && brand.activeAdCount == null) return <span className="is-error" title={brand.lastError || ""}>Last refresh failed</span>;
  const delta = brand.previousActiveAdCount != null && brand.activeAdCount != null ? brand.activeAdCount - brand.previousActiveAdCount : 0;
  return (
    <span title={brand.syncState === "error" ? `Last refresh failed${brand.lastError ? `: ${brand.lastError}` : ""}` : undefined}>
      <b>{compact_(brand.activeAdCount)}</b> active ads
      {delta !== 0 && <span className={delta > 0 ? "is-up" : "is-down"}> {delta > 0 ? "+" : ""}{delta}</span>}
    </span>
  );
}
BrandFoot.propTypes = { brand: PropTypes.object.isRequired };

// ── Add a brand: search by name, pick from the list ─────────────────────────

/**
 * Suggested brands in the Track popup, shown until a search is typed: active
 * advertisers in the product's category that the account does not track yet,
 * the ones running the most ads first, each with one of its ads. The list is
 * built once per product (GET /competitors/suggestions), so it can still be
 * on its way the first time the popup opens.
 */
function SuggestedBrands({ suggestions = null, adding = null, onTrack, paper = false }) {
  const status = suggestions?.status;
  const items = suggestions?.items || [];
  const hint = paper ? "csp-hint" : "cs-comp-note";
  if (status === "pending") {
    return (
      <div className="cs-sugg" aria-busy="true">
        <p className="cs-sugg__title">Suggested brands</p>
        <div className="cs-sugg__grid" aria-hidden="true">{[0, 1, 2, 3].map((i) => <div key={i} className={`${paper ? "csp-skel" : "cs-comp-skel"} cs-sugg__skel`} />)}</div>
        <p className={hint}>Finding the most active advertisers in your category. This takes about half a minute the first time.</p>
      </div>
    );
  }
  if (status === "unavailable" && suggestions.reason === "no_research") {
    return <p className={hint}>Suggested brands appear here once this product&apos;s research has run.</p>;
  }
  if (!items.length) return null;
  return (
    <div className="cs-sugg">
      <div>
        <p className="cs-sugg__title">Suggested brands</p>
        <p className={hint}>Active advertisers in your category that you don&apos;t track yet, the ones running the most ads first.</p>
      </div>
      <CsScrollArea className="cs-sugg__scroll" viewportClassName="cs-sugg__viewport">
        <div className="cs-sugg__grid">
          {items.map((s) => (
            <article key={s.pageId} className="cs-sugg__card">
              <a className="cs-sugg__ad" href={s.sample?.adLibraryUrl || adLibraryPageUrl(s.pageId)} target="_blank" rel="noopener noreferrer"
                title={s.sample ? `One of ${s.name}'s top ads. Opens in the Ad Library.` : `Open ${s.name} in the Ad Library`}>
                {s.sample?.thumbnailUrl ? <img src={s.sample.thumbnailUrl} alt="" loading="lazy" /> : <span>No preview</span>}
                {s.sample?.mediaType === "video" && <span className="cs-sugg__play"><Play className="h-2.5 w-2.5 fill-current" /></span>}
              </a>
              <div className="cs-sugg__body">
                <span className="cs-sugg__id">
                  <BrandLogo url={s.logoUrl} name={s.name} size={28} />
                  <span className="min-w-0">
                    <span className="cs-sugg__name"><span>{s.name}</span>{s.verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-sky-500" />}</span>
                    <span className="cs-sugg__sub">{s.activeAds.toLocaleString()} {s.activeAds === 1 ? "ad" : "ads"} running</span>
                  </span>
                </span>
                {s.reason && <p className="cs-sugg__why">{s.reason}</p>}
                <button type="button" className={paper ? "csp-btn is-outline cs-sugg__track" : "cs-weekly-static-button cs-sugg__track"} disabled={Boolean(adding)} onClick={() => onTrack(s.pageId, s.name)}>
                  {adding === s.pageId ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Adding…</> : <><Plus className="h-3.5 w-3.5" />Track</>}
                </button>
              </div>
            </article>
          ))}
        </div>
      </CsScrollArea>
    </div>
  );
}
SuggestedBrands.propTypes = { suggestions: PropTypes.object, adding: PropTypes.string, onTrack: PropTypes.func.isRequired, paper: PropTypes.bool };

export function AddCompetitorDialog({ open, onOpenChange, clientId, productId, onAdded, initialQuery = "", suggestions = null }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [directPageId, setDirectPageId] = useState(null);
  const [searching, setSearching] = useState(false);
  const [counting, setCounting] = useState(false);
  const [adding, setAdding] = useState(null);
  const [error, setError] = useState(null);
  const latest = useRef(0);
  const paper = usePaperTheme();
  // Answers already seen while this popup is open, by lowercased query. Typing on
  // from "glos" to "glossier" shows the matching pages from "glos" at once while
  // the new search runs.
  const seen = useRef(new Map());

  useEffect(() => {
    if (open) setQ(initialQuery || "");
    else { setQ(""); setResults(null); setDirectPageId(null); setError(null); seen.current.clear(); }
  }, [open, initialQuery]);

  // Each lookup costs a credit: wait until typing pauses, need three characters.
  useEffect(() => {
    const text = q.trim();
    const key = text.toLowerCase();
    setError(null);
    setCounting(false);
    if (text.length < 3) { setResults(null); setDirectPageId(null); setSearching(false); return undefined; }
    const ticket = ++latest.current;
    const cached = seen.current.get(key);
    if (cached) { setResults(cached); setDirectPageId(null); setSearching(false); return undefined; }
    // Meanwhile: the closest earlier search, narrowed to names that still match.
    const words = key.split(/\s+/);
    let prefix = null;
    for (const [k, list] of seen.current) if (key.startsWith(k) && (!prefix || k.length > prefix.k.length)) prefix = { k, list };
    if (prefix) setResults(prefix.list.filter((c) => words.every((w) => c.name?.toLowerCase().includes(w) || c.igUsername?.toLowerCase().includes(w))));
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const r = await creativeApi.searchCompetitors(clientId, text);
        if (ticket !== latest.current) return;
        const found = r.candidates || [];
        setResults(found);
        setDirectPageId(r.query?.kind === "page_id" ? r.query.pageId : null);
        if (r.query?.kind !== "page_id") seen.current.set(key, found);
        // The pages show first; how many ads each is running follows (a slower lookup).
        if (r.countsPending) {
          setCounting(true);
          creativeApi.getCompetitorSearchCounts(clientId, text).then(({ counts = {} }) => {
            const withCounts = (list) => list?.map((c) => (counts[c.pageId] != null ? { ...c, activeAds: counts[c.pageId] } : c)) ?? list;
            if (seen.current.has(key)) seen.current.set(key, withCounts(seen.current.get(key)));
            if (ticket !== latest.current) return;
            setResults(withCounts);
          }).catch(() => {}).finally(() => { if (ticket === latest.current) setCounting(false); });
        }
      } catch (e) { if (ticket === latest.current) { setError(e.message); setResults(null); } }
      finally { if (ticket === latest.current) setSearching(false); }
    }, 250);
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

  const tracks = (c) => (c.tracked || adding === c.pageId ? (c.tracked ? "Tracked" : "Adding…") : null);
  const runningLabel = (c) => (c.activeAds > 0 ? `${c.activeAds.toLocaleString()} ${c.activeAds === 1 ? "ad" : "ads"} running` : "No ads running");
  const pageFacts = (c) => [c.category, c.likes != null && `${compact_(c.likes)} likes`, c.igUsername && `@${c.igUsername}`].filter(Boolean).join(" · ");
  // Nothing typed yet: offer the suggested brands instead of an empty popup.
  const suggesting = q.trim().length < 3 && !directPageId;
  if (paper) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="csp-adp-overlay" />
          <DialogPrimitive.Content className="csp-scope csp-dialog csp-is-add-dialog" aria-describedby={undefined}>
            <header className="csp-is-dialog-head">
              <div className="min-w-0">
                <DialogPrimitive.Title>Track a brand</DialogPrimitive.Title>
                <p>Search by brand name, or paste a website or a Meta Ad Library link.</p>
              </div>
              <DialogPrimitive.Close className="csp-icon-btn" aria-label="Close"><X /></DialogPrimitive.Close>
            </header>
            <div>
              <div className="csp-is-search is-wide">
                <Search />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Glossier" aria-label="Brand name" />
                {searching && <Loader2 className="is-end animate-spin" />}
              </div>
              {counting && <p className="csp-hint csp-is-counting"><Loader2 className="h-3.5 w-3.5 animate-spin" />Checking how many ads each page is running…</p>}
            </div>
            {error && <p className="csp-is-adp-error" role="alert">{error}</p>}
            {suggesting && <SuggestedBrands suggestions={suggestions} adding={adding} onTrack={add} paper />}
            {directPageId && (
              <div className="csp-is-direct">
                <span>Ad Library page <span className="font-mono">{directPageId}</span></span>
                <button type="button" className="csp-btn is-accent" disabled={adding === directPageId} onClick={() => add(directPageId)}>
                  {adding === directPageId ? "Adding…" : "Track this page"}
                </button>
              </div>
            )}
            {results && !directPageId && (results.length === 0
              ? (!searching && <p className="csp-muted">No pages found. Try the exact brand name as it appears on Facebook or Instagram.</p>)
              : (
                <CsScrollArea className="csp-is-results-scroll" viewportClassName="csp-is-results-scroll__viewport">
                  <div className="csp-is-results">
                    {results.map((c) => (
                      <button key={c.pageId} type="button" disabled={c.tracked || adding === c.pageId} onClick={() => add(c.pageId, c.name)}>
                        <BrandLogo url={c.logoUrl} name={c.name} size={40} />
                        <span className="min-w-0 flex-1">
                          <span className="csp-is-brand__name"><span>{c.name}</span>{c.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-sky-500" />}</span>
                          <span className="csp-is-brand__handle">{pageFacts(c)}</span>
                        </span>
                        {c.activeAds != null && (
                          <span className={`csp-tag shrink-0 ${c.activeAds > 0 ? "" : "is-warn"}`} title="Ads this page is running right now, per Meta's Ad Library">{runningLabel(c)}</span>
                        )}
                        {tracks(c)
                          ? <span className="csp-tag shrink-0">{tracks(c)}</span>
                          : <span className="csp-tag is-accent csp-is-results__track shrink-0">Track</span>}
                      </button>
                    ))}
                  </div>
                </CsScrollArea>
              ))}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }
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
          <div className="grid gap-1.5">
            <div className="cs-comp-search is-wide">
              <span className="cs-comp-search__icon"><Search className="h-4 w-4" /></span>
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Glossier" aria-label="Brand name" />
              {searching && <span className="cs-comp-search__icon is-end"><Loader2 className="h-4 w-4 animate-spin" /></span>}
            </div>
            {counting && <p className="cs-comp-note flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" />Checking how many ads each page is running…</p>}
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {suggesting && <SuggestedBrands suggestions={suggestions} adding={adding} onTrack={add} />}
          {directPageId && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-3">
              <span className="text-sm text-neutral-600">Ad Library page <span className="font-mono">{directPageId}</span></span>
              <button type="button" className="cs-weekly-static-button" disabled={adding === directPageId} onClick={() => add(directPageId)}>
                {adding === directPageId ? "Adding…" : "Track this page"}
              </button>
            </div>
          )}
          {results && !directPageId && (results.length === 0
            ? (!searching && <p className="cs-comp-note">No pages found. Try the exact brand name as it appears on Facebook or Instagram.</p>)
            : (
              <CsScrollArea className="cs-comp-search-scroll" viewportClassName="cs-comp-search-scroll__viewport">
                <div className="cs-comp-search-list">
                  {results.map((c) => (
                    <button key={c.pageId} type="button" disabled={c.tracked || adding === c.pageId} onClick={() => add(c.pageId, c.name)}>
                      <BrandLogo url={c.logoUrl} name={c.name} />
                      <span className="min-w-0 flex-1">
                        <span className="cs-comp-brand__name"><span>{c.name}</span>{c.verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-sky-500" />}</span>
                        <span className="cs-comp-brand__domain block">
                          {pageFacts(c)}
                        </span>
                      </span>
                      {c.activeAds != null && (
                        <span className={`cs-comp-tag shrink-0 ${c.activeAds > 0 ? "" : "is-warn"}`} title="Ads this page is running right now, per Meta's Ad Library">
                          {runningLabel(c)}
                        </span>
                      )}
                      {c.tracked || adding === c.pageId
                        ? <span className="cs-comp-tag shrink-0">{c.tracked ? "Tracked" : "Adding…"}</span>
                        : <span className="cs-comp-tag cs-comp-search-list__track shrink-0">Track</span>}
                    </button>
                  ))}
                </div>
              </CsScrollArea>
            ))}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
AddCompetitorDialog.propTypes = {
  open: PropTypes.bool.isRequired, onOpenChange: PropTypes.func.isRequired, clientId: PropTypes.string.isRequired,
  productId: PropTypes.string, onAdded: PropTypes.func.isRequired, initialQuery: PropTypes.string, suggestions: PropTypes.object,
};

// ── Filters ─────────────────────────────────────────────────────────────────

export const MEDIA_ICON = { video: Video, image: ImageIcon, carousel: GalleryHorizontal, catalog: ShoppingBag };

/** Multi-select dropdown; each option shows how many ads it would leave. `icons` maps a value to an icon. */
export function FilterDropdown({ label, options, selected, onChange, format = humanize, icons = null, disabled = false }) {
  const toggle = (value) => onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  const empty = options.length === 0 && selected.length === 0;
  const paper = usePaperLook();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={empty || disabled}>
        <button type="button" className={`${paper ? "csp-pick csp-is-filter" : "cs-comp-filter"} ${selected.length && !disabled ? "is-active" : ""}`}>
          {paper ? <span>{label}</span> : label}{selected.length > 0 && (paper ? <span className="csp-btn__count">{selected.length}</span> : <b>{selected.length}</b>)}<ChevronDown className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={`cs-select-content cs-comp-options ${paper ? "csp-is-menu " : ""}bg-white`}>
        {/* Long lists scroll inside a shadcn scroll area; Clear stays below it, always in view. */}
        <CsScrollArea viewportClassName="max-h-72">
        {options.map((o) => {
          const Icon = icons?.[o.value];
          const on = selected.includes(o.value);
          return (
            <DropdownMenuItem key={o.value} className="cs-comp-option" role="menuitemcheckbox" aria-checked={on} onSelect={(e) => { e.preventDefault(); toggle(o.value); }}>
              {paper && <span className="csp-checkbox" aria-hidden="true">{on && <Check />}</span>}
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
              <span className="flex-1">{o.label || format(o.value)}</span>
              {o.count != null && <span className="cs-comp-option__count">{o.count}</span>}
              {!paper && <Check className={`h-3.5 w-3.5 shrink-0 ${on ? "" : "invisible"}`} />}
            </DropdownMenuItem>
          );
        })}
        </CsScrollArea>
        {selected.length > 0 && <DropdownMenuItem className="cs-comp-option is-clear" onSelect={() => onChange([])}>Clear</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
FilterDropdown.propTypes = {
  label: PropTypes.string.isRequired, options: PropTypes.array.isRequired, selected: PropTypes.array.isRequired,
  onChange: PropTypes.func.isRequired, format: PropTypes.func, icons: PropTypes.object, disabled: PropTypes.bool,
};

// ── Ad card and detail drawer ───────────────────────────────────────────────

// Hover previews: one playable link per ad, remembered for the page's life
// (the server reuses the link saved at the last refresh, so most cost nothing).
const previewLinks = new Map();
const HOVER_DELAY_MS = 350;
/** A card whose video is already buffering starts almost at once. */
const WARM_HOVER_DELAY_MS = 80;
/** How many of the first videos on screen start buffering before anyone hovers. */
export const WARM_VIDEO_COUNT = 4;

/** Skip buffering ahead on a metered or slow connection. */
function canWarmVideos() {
  const connection = typeof navigator !== "undefined" ? navigator.connection : null;
  return !connection || (!connection.saveData && !/(^|-)2g$|^3g$/.test(connection.effectiveType || ""));
}

export function CompetitorAdCard({ ad, onOpen, onToggleStar = null, clientId = null, productId = null, warm = false }) {
  // A video card plays (muted) while the pointer rests on it. Only the start
  // of the file is downloaded; moving away stops it.
  const [preview, setPreview] = useState(null);
  // `warm` cards (the first few videos on screen) fetch their link once the
  // page is idle and keep a hidden, paused <video> buffering its opening
  // seconds, so a hover plays from what is already there. Only a link the
  // server has saved is used: buffering ahead never costs a lookup.
  const [warmUrl, setWarmUrl] = useState(null);
  // From the moment a hover starts fetching until the video is actually playing: the card shows a spinner.
  const [starting, setStarting] = useState(false);
  const videoRef = useRef(null);
  const hover = useRef({ timer: null, over: false });
  const canPreview = Boolean(clientId) && ad.mediaType === "video" && !isRestricted(ad);
  useEffect(() => {
    if (!warm || !canPreview || !canWarmVideos()) return undefined;
    let live = true;
    const start = () => {
      const known = previewLinks.get(ad.id);
      const link = known || creativeApi.getCompetitorAdVideo(ad.id, clientId, { cachedOnly: true }).then((r) => r.url || null);
      Promise.resolve(link).then((url) => {
        if (!url) return;
        if (!known) previewLinks.set(ad.id, Promise.resolve(url));
        if (live) setWarmUrl(url);
      }).catch(() => {});
    };
    const idle = typeof window.requestIdleCallback === "function";
    const handle = idle ? window.requestIdleCallback(start, { timeout: 2000 }) : setTimeout(start, 600);
    return () => { live = false; if (idle) window.cancelIdleCallback(handle); else clearTimeout(handle); };
  }, [warm, canPreview, ad.id, clientId]);
  const videoSrc = preview || warmUrl;
  // The one <video> is paused and hidden until the pointer rests on the card.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (preview) { el.play().catch(() => {}); return; }
    el.pause();
    try { el.currentTime = 0; } catch { /* not seekable yet */ }
  }, [preview, videoSrc]);
  const videoFailed = () => { previewLinks.delete(ad.id); setPreview(null); setWarmUrl(null); setStarting(false); };
  const enter = () => {
    if (!canPreview) return;
    hover.current.over = true;
    hover.current.timer = setTimeout(async () => {
      setStarting(true);
      try {
        let link = previewLinks.get(ad.id);
        if (!link) { link = creativeApi.getCompetitorAdVideo(ad.id, clientId).then((r) => r.url); previewLinks.set(ad.id, link); }
        const url = await link;
        if (hover.current.over) setPreview(url);
      } catch { previewLinks.delete(ad.id); setStarting(false); }
    }, warmUrl ? WARM_HOVER_DELAY_MS : HOVER_DELAY_MS);
  };
  const leave = () => { hover.current.over = false; clearTimeout(hover.current.timer); setPreview(null); setStarting(false); };
  useEffect(() => () => clearTimeout(hover.current.timer), []);
  const paper = usePaperLook();
  const starLabel = ad.starred ? "Remove from swipe file" : "Add to swipe file";
  const variantsHint = "Meta groups ads that share this creative and text; this is how many the brand is running";
  const analysisLine = ad.analysisStatus === "analyzed" && (ad.conceptClassification || ad.hookStyle)
    ? [ad.conceptClassification, ad.hookStyle && humanize(ad.hookStyle)].filter(Boolean).join(" · ") : "";
  if (paper) {
    return (
      <div className={`csp-is-card ${ad.starred ? "is-starred" : ""}`} onMouseEnter={enter} onMouseLeave={leave}>
        {onToggleStar && (
          <button type="button" className="csp-is-star" onClick={() => onToggleStar(ad)} aria-pressed={Boolean(ad.starred)} title={starLabel} aria-label={starLabel}>
            <Star fill={ad.starred ? "currentColor" : "none"} />
          </button>
        )}
        <button type="button" className="csp-is-card__open" onClick={() => onOpen(ad)}>
          <span className="csp-is-card__media">
            {ad.thumbnailUrl ? <img src={ad.thumbnailUrl} alt="" loading="lazy" />
              : isRestricted(ad) ? <span className="csp-is-card__restricted" title={RESTRICTED_NOTE}><EyeOff className="h-4 w-4" />Preview restricted by Meta</span>
                : "No preview"}
            {videoSrc && <video ref={videoRef} className={preview ? undefined : "is-warming"} src={videoSrc} muted loop playsInline preload="auto" aria-hidden={!preview} onError={videoFailed} onPlaying={() => setStarting(false)} />}
            {starting && <span className="csp-is-card__play is-loading" role="status" aria-label="Loading the preview"><Loader2 className="h-3 w-3 animate-spin" /></span>}
            {ad.mediaType === "video" && !preview && !starting && <span className="csp-is-card__play"><Play className="h-3 w-3 fill-current" /></span>}
            {ad.isActive === false && <span className="csp-is-card__flag">Stopped</span>}
          </span>
          <span className="csp-is-card__body">
            <span className="csp-tagrow">
              {/* "Unranked" says nothing yet, so it is left off the card. */}
              {ad.winnerTier !== "unranked" && <PaperTier tier={ad.winnerTier} />}
              <PaperMedia ad={ad} />
              {ad.collationCount > 1 && <span className="csp-tag" title={variantsHint}>{ad.collationCount} variants</span>}
            </span>
            {adHook(ad) && <span className="csp-is-card__hook">{adHook(ad)}</span>}
            <span className="csp-is-card__source">
              {ad.brandName}
              {ad.daysRunning != null && <span title={`${ad.isActive === false ? "Ran for" : "Running for"} ${ad.daysRunning} days`}> · {ad.daysRunning}d</span>}
            </span>
            {analysisLine && <span className="csp-is-card__meta">{analysisLine}</span>}
          </span>
        </button>
        {clientId && <CardGenerateButtons ad={ad} clientId={clientId} productId={productId} paper />}
      </div>
    );
  }
  return (
    <div className={`cs-comp-cardwrap ${ad.starred ? "is-starred" : ""} ${clientId ? "has-actions" : ""}`} onMouseEnter={enter} onMouseLeave={leave}>
    {onToggleStar && (
      <button type="button" className="cs-comp-star" onClick={() => onToggleStar(ad)} aria-pressed={Boolean(ad.starred)}
        title={starLabel} aria-label={starLabel}>
        <Star className="h-3.5 w-3.5" fill={ad.starred ? "currentColor" : "none"} />
      </button>
    )}
    <button type="button" className="cs-comp-card" onClick={() => onOpen(ad)}>
      <span className="cs-comp-card__media">
        {ad.thumbnailUrl ? <img src={ad.thumbnailUrl} alt="" loading="lazy" />
          : isRestricted(ad) ? <span className="cs-comp-card__restricted" title={RESTRICTED_NOTE}><EyeOff className="h-4 w-4" />Preview restricted by Meta</span>
            : "No preview"}
        {videoSrc && <video ref={videoRef} className={`cs-comp-card__preview ${preview ? "" : "is-warming"}`} src={videoSrc} muted loop playsInline preload="auto" aria-hidden={!preview} onError={videoFailed} onPlaying={() => setStarting(false)} />}
        {starting && <span className="cs-comp-card__play is-loading" role="status" aria-label="Loading the preview"><Loader2 className="h-3 w-3 animate-spin" /></span>}
        {ad.mediaType === "video" && !preview && !starting && <span className="cs-comp-card__play"><Play className="h-3 w-3 fill-current" /></span>}
        {ad.isActive === false && <span className="cs-comp-card__flag">Stopped</span>}
      </span>
      <span className="cs-comp-card__body">
        <span className="cs-comp-card__tags">
          {/* "Unranked" says nothing yet, so it is left off the card. */}
          {ad.winnerTier !== "unranked" && <TierBadge tier={ad.winnerTier} />}
          <span className="cs-comp-tag">{isRestricted(ad) ? "Restricted" : MEDIA_LABEL[ad.mediaType] || ad.mediaType}</span>
          {ad.collationCount > 1 && <span className="cs-comp-tag" title={variantsHint}>{ad.collationCount} variants</span>}
        </span>
        <span className="cs-comp-card__source">
          {ad.brandName}
          {ad.daysRunning != null && <span title={`${ad.isActive === false ? "Ran for" : "Running for"} ${ad.daysRunning} days`}> · {ad.daysRunning}d</span>}
        </span>
        {adHook(ad) && <span className="cs-comp-card__hook">{adHook(ad)}</span>}
        {ad.analysisStatus === "analyzed" && (ad.conceptClassification || ad.hookStyle) && (
          <span className="cs-comp-card__meta">{[ad.conceptClassification, ad.hookStyle && humanize(ad.hookStyle)].filter(Boolean).join(" · ")}</span>
        )}
      </span>
    </button>
    {clientId && <CardGenerateButtons ad={ad} clientId={clientId} productId={productId} />}
    </div>
  );
}
CompetitorAdCard.propTypes = { ad: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired, onToggleStar: PropTypes.func, warm: PropTypes.bool, clientId: PropTypes.string, productId: PropTypes.string };

/**
 * Generating from a tracked brand's ad, for this brand's selected product. The
 * ad becomes a reference for the generators the app already has, and the
 * result lands in Generate:
 *   video ad → a script, or a video brief: concept, three hooks, the script and headlines
 *   image ad → a static that uses it as the concept reference, or a static brief
 * The writers keep the ad's structure and register and never its wording,
 * claims or numbers. A brief or script first asks who it is for and for any
 * notes (the returned `dialog`); a static does not.
 */
function useGenerateFromAd(ad, clientId, productId) {
  const { track } = useJobs();
  const [busy, setBusy] = useState(null); // the kind being started
  const [asking, setAsking] = useState(null); // the option waiting on the popup
  const isVideo = ad.mediaType === "video";
  const isImage = ad.mediaType === "image" || ad.mediaType === "carousel";
  // Restricted and catalog ads cannot be generated from.
  const options = isVideo
    ? [{ kind: "script", label: "Script", hint: "The spoken script only" }, { kind: "video_brief", label: "Brief", hint: "Concept, three hooks, script and headlines" }]
    : isImage ? [{ kind: "static", label: "Static", hint: "A finished image ad" }, { kind: "static_brief", label: "Brief", hint: "Concept, headlines and the on-image brief" }]
      : [];
  const blocked = !productId ? "Select a product to generate for." : ad.analysisStatus !== "analyzed" ? "Analyze this ad first." : null;

  const run = async (kind, inputs = {}) => {
    setBusy(kind);
    try {
      const { fileId } = await creativeApi.prepareCompetitorReference(ad.id, clientId);
      if (kind === "static") {
        const { jobId } = await creativeApi.runGenerate({ productId, generationMode: "manual", conceptReferenceIds: [fileId], variationCount: 1, referenceRole: "recreate", persona: inputs.persona, notes: inputs.notes });
        track(jobId, { kind: "generate_ad", brandId: clientId, productId, label: `Static like ${ad.brandName}'s ad` });
        toast.success("Making a static with this ad's layout and concept, in your brand's style. In Generate → Statics when done.");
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
      setBusy(null);
    }
  };
  // Every option asks first (persona + notes, both optional).
  const choose = (option) => setAsking(option);

  // No persona to carry over: another brand's ad only says who it speaks to in free text.
  const dialog = asking ? (
    <GenerateInputsDialog request={{ title: `${asking.kind === "script" ? "Script" : asking.kind === "static" ? "Static" : "Brief"} from ${ad.brandName}'s ad`, isStatic: asking.kind === "static" }} productId={productId}
      onClose={() => setAsking(null)} onConfirm={(inputs) => { const kind = asking.kind; setAsking(null); run(kind, inputs); }} />
  ) : null;
  return { options, blocked, busy, choose, dialog };
}

/** Small generate buttons along the foot of an ad card. */
function CardGenerateButtons({ ad, clientId, productId = null, paper = false }) {
  const { options, blocked, busy, choose, dialog } = useGenerateFromAd(ad, clientId, productId);
  if (!options.length) return null;
  return (
    <div className={paper ? "csp-is-card__actions" : "cs-comp-card__actions"}>
      {options.map((o) => (
        <button key={o.kind} type="button" className={paper ? "csp-is-card__action" : "cs-comp-card__action"} disabled={Boolean(blocked) || Boolean(busy)} onClick={() => choose(o)}
          title={blocked || `Generate a ${o.label.toLowerCase()} from this ad: ${o.hint.toLowerCase()}`}>
          {busy === o.kind ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}{o.label}
        </button>
      ))}
      {dialog}
    </div>
  );
}
CardGenerateButtons.propTypes = { ad: PropTypes.object.isRequired, clientId: PropTypes.string.isRequired, productId: PropTypes.string, paper: PropTypes.bool };

/** Inline video: a fresh link is fetched when play is pressed (only a poster frame is stored). */
function AdMedia({ ad, clientId, paper = false }) {
  const [state, setState] = useState({ status: "idle" });
  const box = paper ? "csp-adp__media csp-is-media" : "cs-comp-drawer__media";
  const blank = paper ? "csp-adp__media-empty" : "cs-ad-drawer__media-empty";
  useEffect(() => { setState({ status: "idle" }); }, [ad.id]);
  const play = async () => {
    setState({ status: "loading" });
    try { const r = await creativeApi.getCompetitorAdVideo(ad.id, clientId); setState({ status: "ready", url: r.url }); }
    catch (e) { setState({ status: "failed", message: e.message }); }
  };
  if (isRestricted(ad)) {
    return <div className={box}><div className="cs-comp-drawer__restricted"><EyeOff className="h-5 w-5" /><span>{RESTRICTED_NOTE}</span></div></div>;
  }
  if (ad.mediaType !== "video") {
    return <div className={box}>{ad.thumbnailUrl ? <img src={ad.thumbnailUrl} alt="" /> : <div className={blank}>No preview</div>}</div>;
  }
  if (state.status === "ready") {
    return (
      <div className={box}>
        <video src={state.url} poster={ad.thumbnailUrl || undefined} controls autoPlay playsInline
          onError={() => setState({ status: "failed", message: "This video could not be played here." })} />
      </div>
    );
  }
  return (
    <div className={box}>
      {ad.thumbnailUrl ? <img src={ad.thumbnailUrl} alt="" /> : <div className={blank} />}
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
AdMedia.propTypes = { ad: PropTypes.object.isRequired, clientId: PropTypes.string.isRequired, paper: PropTypes.bool };

function Field({ label, children }) {
  if (!children || (Array.isArray(children) && !children.length)) return null;
  return <div className="cs-comp-field"><dt>{label}</dt><dd>{children}</dd></div>;
}
Field.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node };

/** Paper look: a labelled paragraph of the ad panel; nothing when it has no text. */
function PaperField({ label, children }) {
  if (!children || (Array.isArray(children) && !children.length)) return null;
  return <div><small>{label}</small><p>{children}</p></div>;
}
PaperField.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node };

/** "Make something like this" at the foot of the drawer (see useGenerateFromAd), plus the swipe file button. */
function GenerateActions({ ad, clientId, productId, onToggleStar = null, paper = false }) {
  const { options, blocked, busy, choose, dialog } = useGenerateFromAd(ad, clientId, productId);
  const swipeButton = onToggleStar && (
    <button type="button" className={`${paper ? "csp-btn is-quiet csp-is-swipe" : "cs-weekly-static-button cs-comp-swipe"} ${ad.starred ? "is-starred" : ""}`} onClick={onToggleStar} aria-pressed={Boolean(ad.starred)}>
      <Star className="h-4 w-4" fill={ad.starred ? "currentColor" : "none"} />{ad.starred ? "Remove from swipe file" : "Add to swipe file"}
    </button>
  );
  // Restricted and catalog ads cannot be generated from, but can still be kept.
  if (!options.length) return swipeButton ? <footer className="cs-ad-drawer__actions">{swipeButton}</footer> : null;
  return (
    <footer className="cs-ad-drawer__actions">
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={Boolean(blocked) || Boolean(busy)}>
          <button type="button" className="cs-primary-button">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Generate from this ad <ChevronDown className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        {/* Above the drawer (z 51): the app's menus sit at 50 and would open behind it. */}
        <DropdownMenuContent align="start" side="top" sideOffset={8} className={paper ? "cs-select-content cs-comp-options csp-is-menu bg-white" : "cs-select-content cs-comp-options bg-white"} style={{ zIndex: 60 }}>
          {options.map((o) => (
            <DropdownMenuItem key={o.kind} className="cs-comp-option" onSelect={() => choose(o)}>
              <span className="grid flex-1 gap-0.5">
                <span>{o.label}</span>
                <span className="cs-comp-option__count">{o.hint}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {swipeButton}
      {blocked && <p className={paper ? undefined : "cs-comp-note"}>{blocked}</p>}
      {dialog}
    </footer>
  );
}
GenerateActions.propTypes = { ad: PropTypes.object.isRequired, clientId: PropTypes.string.isRequired, productId: PropTypes.string, onToggleStar: PropTypes.func, paper: PropTypes.bool };

export function CompetitorAdDrawer({ adId, clientId, productId = null, onClose, onChanged }) {
  const [ad, setAd] = useState(null);
  const [error, setError] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const paper = usePaperTheme();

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
  const panelTitle = ad ? `${ad.brandName} · ${isRestricted(ad) ? "restricted" : MEDIA_LABEL[ad.mediaType] || ad.mediaType} ad` : "Ad";
  const hookWhy = [formula.pattern_interrupt, formula.qualifier, formula.gap].filter(Boolean).join(" ");
  const blocks = ad?.buildingBlocks || [];
  const structure = blocks.map(humanize).join(" → ");
  const variantsTitle = "Open this ad in the Ad Library, where Meta lists the ads that use this creative and text";
  const signalsNote = <>Tier, rank and days running are signals. Meta publishes no spend or results for other brands&apos; ads.</>;
  const restrictedNote = "There is no creative to analyze: Meta withholds it from logged-out viewers. The primary text above is all the Ad Library gives for this ad.";
  const analyzeNote = ad?.analysisStatus === "failed" ? "The last analysis failed." : "Only a brand's top ads are analyzed automatically.";

  if (paper) {
    const reads = ad ? [
      ["Hook type", ad.hookStyle && humanize(ad.hookStyle)],
      ["Format", ad.conceptClassification],
      ["Awareness stage", ad.awarenessStage && humanize(ad.awarenessStage)],
      ["Emotion", ad.emotionalTrigger],
    ].filter(([, value]) => value) : [];
    return (
      <DialogPrimitive.Root open={Boolean(adId)} onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="csp-adp-overlay" />
          <DialogPrimitive.Content className="csp-scope csp-adp" aria-describedby={undefined}>
            {/* The same raised band as your own ads' panel, in the library orange: name, pills, link and close. */}
            <header className="csp-adp__header csp-band-orange">
              <div className="csp-adp__band">
                <div className="csp-adp__band-top">
                  {ad || error
                    ? <DialogPrimitive.Title className="csp-adp__title" title={panelTitle}>{panelTitle}</DialogPrimitive.Title>
                    : <DialogPrimitive.Title className="csp-adp__title csp-is-adp-skel-title"><span className="sr-only">Loading ad</span></DialogPrimitive.Title>}
                  {ad && <a href={ad.adLibraryUrl} target="_blank" rel="noopener noreferrer" className="csp-adp__link">Ad Library <ExternalLink /></a>}
                  <DialogPrimitive.Close className="csp-adp__close" aria-label="Close"><X /></DialogPrimitive.Close>
                </div>
                <div className="csp-tagrow">
                  {ad ? <>
                    <PaperMedia ad={ad} />
                    <PaperTier tier={ad.winnerTier} />
                    {ad.isActive === false && <span className="csp-tag">Stopped</span>}
                    {ad.isActive == null && <span className="csp-tag is-outline" title="Not seen in the latest refresh; it may still be running.">Status unknown</span>}
                    {ad.starred && <span className="csp-tag">In your swipe file</span>}
                  </> : !error && <><span className="csp-tag csp-is-adp-skel-tag" aria-hidden="true" /><span className="csp-tag csp-is-adp-skel-tag" aria-hidden="true" /></>}
                </div>
              </div>
            </header>
            <CsScrollArea className="min-h-0 flex-1" viewportClassName="h-full">
              <div className="csp-adp__body">
                {error && <p className="csp-is-adp-error" role="alert">{error}</p>}
                {/* Placeholders in the shape of the loaded panel, so nothing jumps when the ad arrives. */}
                {!ad && !error && (
                  <div className="csp-is-adp-skel" aria-busy="true" aria-label="Loading ad">
                    <section className="csp-adp__hero">
                      <div className="csp-adp__media csp-skel" />
                      <div className="csp-adp__lead">
                        <div className="csp-skel csp-is-adp-skel-line is-short" />
                        <div className="csp-skel csp-is-adp-skel-line is-quote" />
                        <div className="csp-is-adp-skel-stats">{[0, 1, 2].map((i) => <div key={i} className="csp-skel" />)}</div>
                        <div className="csp-skel csp-is-adp-skel-line" />
                      </div>
                    </section>
                    {[132, 188].map((height) => <div key={height} className="csp-skel csp-is-adp-skel-box" style={{ height }} />)}
                  </div>
                )}
                {ad && (
                  <>
                    <section className="csp-adp__hero">
                      <AdMedia ad={ad} clientId={clientId} paper />
                      <div className="csp-adp__lead">
                        {hook && <div>
                          <p className="csp-adp__label">Hook</p>
                          <p className="csp-adp__quote">&ldquo;{hook}&rdquo;</p>
                        </div>}
                        <dl className="csp-adp__stats">
                          {ad.daysRunning != null && <div><dt>{ad.isActive === false ? "Ran for" : "Running"}</dt><dd>{ad.daysRunning}d</dd></div>}
                          {ad.bestRank != null && <div><dt>Rank by impressions</dt><dd>#{ad.bestRank}</dd></div>}
                          <div>
                            <dt>Variants live</dt>
                            <dd>
                              {(ad.collationCount || 1) > 1
                                ? <a href={ad.adLibraryUrl} target="_blank" rel="noopener noreferrer" className="csp-is-statlink" title={variantsTitle}>{ad.collationCount}<ExternalLink /></a>
                                : 1}
                            </dd>
                          </div>
                        </dl>
                        <p className="csp-muted">{signalsNote}</p>
                      </div>
                    </section>

                    {(ad.title || ad.bodyText || ad.ctaText || ad.landingDomain) && (
                      <section className="csp-adp__section csp-box">
                        <h3>Ad copy</h3>
                        <div className="csp-adp__copy">
                          <PaperField label="Headline">{ad.title}</PaperField>
                          <PaperField label="Primary text">{ad.bodyText}</PaperField>
                          <PaperField label="Button">{ad.ctaText}</PaperField>
                          <PaperField label="Sends people to">{ad.landingDomain}</PaperField>
                        </div>
                      </section>
                    )}

                    {/* Analyzed: one box per part, as on your own ads. Otherwise a single box that says why not. */}
                    {ad.analysisStatus === "analyzed" ? (
                      <>
                        {reads.length > 0 && (
                          <section className="csp-adp__section csp-box">
                            <h3>Creative read</h3>
                            <dl className="csp-adp__facts">{reads.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                          </section>
                        )}
                        {hookWhy && (
                          <section className="csp-adp__section csp-box">
                            <h3>Why the hook works</h3>
                            <p className="csp-adp__prose">{hookWhy}</p>
                          </section>
                        )}
                        {(ad.primaryAngle || ad.offer || ad.audienceSignal) && (
                          <section className="csp-adp__section csp-box">
                            <h3>Angle and audience</h3>
                            <div className="csp-adp__copy">
                              <PaperField label="Angle">{ad.primaryAngle}</PaperField>
                              <PaperField label="Offer">{ad.offer}</PaperField>
                              <PaperField label="Who it speaks to">{ad.audienceSignal}</PaperField>
                            </div>
                          </section>
                        )}
                        {blocks.length > 0 && (
                          <section className="csp-adp__section csp-box">
                            <h3>Structure</h3>
                            <div className="csp-tagrow">{blocks.map((block, index) => <span key={`${block}-${index}`} className="csp-tag">{humanize(block)}</span>)}</div>
                          </section>
                        )}
                        {ad.mediaDescription && (
                          <section className="csp-adp__section csp-box">
                            <h3>What it looks like</h3>
                            <p className="csp-adp__prose">{ad.mediaDescription}</p>
                          </section>
                        )}
                        {ad.transcript && (
                          <section className="csp-adp__section csp-box">
                            <h3>Transcript</h3>
                            <CsScrollArea className="csp-adp__transcript" viewportClassName="max-h-[340px]">
                              {timedLines(ad.transcript) ? <TimedTranscript lines={timedLines(ad.transcript)} hook={ad.firstSpokenSentence} /> : <p>{ad.transcript}</p>}
                            </CsScrollArea>
                          </section>
                        )}
                      </>
                    ) : (
                      <section className="csp-adp__section csp-box">
                        <h3>Analysis</h3>
                        {pending ? (
                          <p className="csp-is-pending"><Loader2 className="h-4 w-4 animate-spin" />Analyzing this ad…</p>
                        ) : isRestricted(ad) ? (
                          <p className="csp-muted">{restrictedNote}</p>
                        ) : ad.mediaType === "catalog" || ad.mediaType === "other" ? (
                          <p className="csp-muted">Catalog ads are product feeds, so they are not analyzed.</p>
                        ) : (
                          <div className="csp-is-analyze">
                            <p className="csp-muted">{analyzeNote}</p>
                            <button type="button" className="csp-btn is-outline" onClick={analyze} disabled={analyzing}>{analyzing ? "Starting…" : "Analyze this ad"}</button>
                          </div>
                        )}
                      </section>
                    )}
                  </>
                )}
              </div>
            </CsScrollArea>
            {ad && <GenerateActions ad={ad} clientId={clientId} productId={productId} onToggleStar={toggleStar} paper />}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  return (
    <DialogPrimitive.Root open={Boolean(adId)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="cs-ad-drawer-overlay" />
        <DialogPrimitive.Content className="cs-ad-drawer" aria-describedby={undefined}>
          <header className="cs-ad-drawer__header">
            <div className="min-w-0">
              <DialogPrimitive.Title className="cs-ad-drawer__title">{panelTitle}</DialogPrimitive.Title>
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
                              ? <a href={ad.adLibraryUrl} target="_blank" rel="noopener noreferrer" className="cs-comp-stats__link" title={variantsTitle}>{ad.collationCount}<ExternalLink className="h-3 w-3" /></a>
                              : 1}
                          </dd>
                        </div>
                      </dl>
                      <p className="cs-comp-note mt-3">{signalsNote}</p>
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
                        <Field label="Why the hook works">{hookWhy}</Field>
                        <Field label="Structure">{structure}</Field>
                        <Field label="What it looks like">{ad.mediaDescription}</Field>
                        <Field label="Transcript">{timedLines(ad.transcript) ? <TimedTranscript lines={timedLines(ad.transcript)} hook={ad.firstSpokenSentence} markClassName="cs-hook-mark" /> : ad.transcript}</Field>
                      </dl>
                    ) : pending ? (
                      <p className="flex items-center gap-2 text-sm text-neutral-500"><Loader2 className="h-4 w-4 animate-spin" />Analyzing this ad…</p>
                    ) : isRestricted(ad) ? (
                      <p className="cs-comp-note">{restrictedNote}</p>
                    ) : ad.mediaType === "catalog" || ad.mediaType === "other" ? (
                      <p className="cs-comp-note">Catalog ads are product feeds, so they are not analyzed.</p>
                    ) : (
                      <div className="grid gap-2 justify-items-start">
                        <p className="cs-comp-note">{analyzeNote}</p>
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
