// Library — all generated hooks, headlines, and primary text shown together.
// Existing generation and status APIs are preserved behind a three-column board,
// with persona / status / date filters and a "create copy template" mode that
// saves picked headlines + primary texts as a Copy Template for the brand's
// Meta ad account (the same store Settings → Copy Templates reads).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { BookOpen, Box, Check, ChevronDown, Copy, Cpu, FilePlus2, Loader2, Sparkles, ThumbsDown, ThumbsUp, X } from "../icons";
import { DislikeSolid, LikeSolid, SparklesSolid } from "@mynaui/icons-react";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { creativeApi, peekCached } from "@/lib/creativeApi";
import { saveCopyTemplate } from "@/lib/saveCopyTemplate";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import RunModelControls from "../RunModelControls";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { CARD_LEAVE_MS, ViewLoading, EmptyState, ErrorBanner } from "../ui";
import { useJobRunner } from "../JobsContext";
import "./library.css";
import "../paper/library.css";
import { cn } from "@/lib/utils";
import { usePaperLook } from "../theme";
import { PaperEmpty, PaperFacts } from "../paper/parts";
import { RunByNote } from "../run-by";
import { FactWarnings } from "../FactWarnings";
import PaperGuide from "../paper/Guide";
import LibraryGenerateDialog from "./LibraryGenerateDialog";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://api.withblip.com";

const TYPES = [
  { key: "hook", label: "Hooks", description: "Opening lines and scroll-stopping ideas" },
  { key: "headline", label: "Headlines", description: "Short, focused conversion messages" },
  { key: "primary_text", label: "Primary Text", description: "Longer-form ad copy and narratives" },
];

// What a Generate run writes. `types: null` = the full library. Headlines +
// primary text is the static-ad pair; hooks + headlines is never needed.
const GENERATE_OPTIONS = [
  { key: "all", label: "All", types: null, button: "Generate Library" },
  { key: "hook", label: "Hooks", types: ["hook"], button: "Generate Hooks" },
  { key: "headline", label: "Headlines", types: ["headline"], button: "Generate Headlines" },
  { key: "primary_text", label: "Primary Text", types: ["primary_text"], button: "Generate Primary Text" },
  { key: "headline+primary_text", label: "Headlines + Primary Text", types: ["headline", "primary_text"], button: "Generate Headlines + Primary Text" },
];

const STATUS_FILTERS = [
  { key: "all", label: "All" },
  // Stored as "approved" and "archived"; shown as thumbs up and down, since
  // both steer what the writers produce next.
  { key: "approved", label: "Liked" },
  { key: "archived", label: "Disliked" },
];

const STATUS_LABELS = { approved: "Liked", archived: "Disliked" };

// Copy Templates hold up to 5 of each (same cap as Top Ad Copy → template).
const MAX_PER_TYPE = 5;
const TEMPLATE_TYPES = ["headline", "primary_text"];

// Persona tags are slugs; primary-text tags are cut at 40 chars, hook and
// headline tags are not, so the first 40 chars identify a persona.
const personaKey = (slug) => slug.slice(0, 40);
const slugify = (name) => String(name).toLowerCase().replace(/\s+/g, "-");
const prettySlug = (slug) => slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const itemPersonaKeys = (item) => (item.tags || [])
  .filter((tag) => tag.startsWith("persona:"))
  .map((tag) => personaKey(tag.slice("persona:".length)));

// Paper look: sentence-case names, and when long copy gets a "Show more".
const PAPER_LABELS = { hook: "Hooks", headline: "Headlines", primary_text: "Primary text" };
const LONG_COPY = 320;

/** Paper board: three columns, two then one as the view narrows. Follows the view's own width. */
function useColumnCount(ref) {
  const [count, setCount] = useState(3);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const update = () => setCount(element.clientWidth >= 1000 ? 3 : element.clientWidth >= 640 ? 2 : 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return count;
}

// Hidden for now: the "AI models" button in the header. Its panel is untouched; true brings it back.
const SHOW_MODELS_BUTTON = false;

export default function LibraryView({ ctx }) {
  const { selectedProductId, selectedBrand, renderHeaderActions } = ctx;
  const paper = usePaperLook();
  const rootRef = useRef(null);
  const columnCount = useColumnCount(rootRef);
  // Paper only: model choices open from the header instead of sitting on the page.
  const [showModels, setShowModels] = useState(false);
  const adAccountId = selectedBrand?.metaAdAccountId || null;
  const models = useRunModels(selectedProductId);
  const [items, setItems] = useState([]);
  const [lastRun, setLastRun] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(false);
  // Cards animating out after a thumbs up or down (see setStatus).
  const [leaving, setLeaving] = useState(() => new Set());
  const [generateKey, setGenerateKey] = useState("all");
  const [generateMenuOpen, setGenerateMenuOpen] = useState(false);
  const [researchPersonas, setResearchPersonas] = useState([]);

  const [personaFilter, setPersonaFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");

  const [templateMode, setTemplateMode] = useState(false);
  const [picked, setPicked] = useState({ headline: [], primary_text: [] });
  const [nameDialogOpen, setNameDialogOpen] = useState(false);

  // The selected product, so a slow answer for one switched away from is dropped.
  const libraryProduct = useRef(selectedProductId);
  libraryProduct.current = selectedProductId;
  // `quiet` refreshes in place (after a run) instead of swapping the board for placeholders.
  const load = async (productId, { quiet = false } = {}) => {
    if (!productId) { setItems([]); setLastRun(null); return; }
    if (!quiet) {
      // Opened before this session: draw the last answer at once, then refresh it quietly.
      const seen = peekCached(() => creativeApi.getLibrary(productId));
      if (seen) { setItems(seen.items || []); setLastRun(seen.lastRun || null); quiet = true; } else setLoading(true);
    }
    try {
      const response = await creativeApi.getLibrary(productId);
      if (libraryProduct.current !== productId) return;
      setItems(response.items || []);
      setLastRun(response.lastRun || null);
    } catch (error) {
      if (libraryProduct.current === productId) setErr(error.message);
    } finally {
      if (!quiet && libraryProduct.current === productId) setLoading(false);
    }
  };

  useEffect(() => {
    setPersonaFilter("all");
    setTemplateMode(false);
    setPicked({ headline: [], primary_text: [] });
    if (selectedProductId) load(selectedProductId);
    else setItems([]);
  }, [selectedProductId]);

  // Research persona names give the persona filter proper labels (tags are slugs).
  useEffect(() => {
    let active = true;
    setResearchPersonas([]);
    if (!selectedProductId) return undefined;
    creativeApi.getResearch(selectedProductId)
      .then((response) => {
        if (!active) return;
        const found = response.intel?.personas?.personas || (Array.isArray(response.intel?.personas) ? response.intel.personas : []);
        setResearchPersonas(found.map((persona) => persona.name || persona.label).filter(Boolean));
      })
      .catch(() => { /* Labels fall back to the tag text. */ });
    return () => { active = false; };
  }, [selectedProductId]);

  const { job, start } = useJobRunner({
    kind: "generate_library",
    productId: selectedProductId,
    skipOldResults: true,
    onComplete: () => load(selectedProductId, { quiet: true }),
  });

  const generateOption = GENERATE_OPTIONS.find((option) => option.key === generateKey) || GENERATE_OPTIONS[0];

  // Generate opens the options popup first; `run` gets its answers.
  const [asking, setAsking] = useState(null);
  const askToRun = () => {
    if (!selectedProductId) return;
    setAsking({ title: generateOption.button, types: generateOption.types });
  };
  const run = async (options = {}) => {
    if (!selectedProductId) return;
    setAsking(null);
    setErr(null);
    try {
      const { jobId } = await creativeApi.runLibrary(selectedProductId, models.forRun(RUN_OPERATIONS.library), generateOption.types || undefined, options);
      start(jobId); models.reset(RUN_OPERATIONS.library);
    } catch (error) {
      setErr(error.message);
    }
  };

  // "More like this": a few new items of the card's type and persona, written from it.
  const [moreFrom, setMoreFrom] = useState(null);
  const moreLikeThis = async (item) => {
    setMoreFrom(item.id);
    setErr(null);
    try {
      const { jobId } = await creativeApi.runLibraryMoreLikeThis(item.id, models.forRun(RUN_OPERATIONS.library));
      start(jobId);
      toast.success("Writing more like this. They'll appear in this column when ready.");
    } catch (error) {
      setErr(error.message);
    } finally {
      setMoreFrom(null);
    }
  };

  // A thumbs up or down applies at once. When the card won't stay where it is
  // (the status filter hides it, or a thumbs down drops it to the bottom of
  // its column) it animates out first. The save runs behind it; a failed save
  // puts the card back.
  const markLeaving = (id, on) => setLeaving((current) => {
    const next = new Set(current);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  const setStatus = async (id, status) => {
    const before = items.find((item) => item.id === id)?.status ?? "draft";
    if (before === status) return;
    setErr(null);
    const moves = statusFilter !== "all" || status === "archived" || before === "archived";
    if (moves) {
      markLeaving(id, true);
      await new Promise((resolve) => { window.setTimeout(resolve, CARD_LEAVE_MS); });
    }
    setItems((current) => current.map((item) => (item.id === id ? { ...item, status } : item)));
    if (moves) markLeaving(id, false);
    try {
      await creativeApi.setLibraryStatus(id, status);
    } catch (error) {
      setItems((current) => current.map((item) => (item.id === id ? { ...item, status: before } : item)));
      setErr(error.message);
    }
  };

  const personaOptions = useMemo(() => {
    const names = new Map(researchPersonas.map((name) => [personaKey(slugify(name)), name]));
    const keys = new Set(items.flatMap(itemPersonaKeys));
    return [...keys]
      .map((key) => ({ key, label: names.get(key) || prettySlug(key) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [items, researchPersonas]);
  const personaLabels = useMemo(() => new Map(personaOptions.map((option) => [option.key, option.label])), [personaOptions]);

  // Keep a chosen persona only while it still exists for this product.
  useEffect(() => {
    if (personaFilter !== "all" && !personaOptions.some((option) => option.key === personaFilter)) setPersonaFilter("all");
  }, [personaOptions, personaFilter]);

  const personaScoped = useMemo(
    () => (personaFilter === "all" ? items : items.filter((item) => itemPersonaKeys(item).includes(personaFilter))),
    [items, personaFilter],
  );

  const statusCounts = useMemo(() => ({
    all: personaScoped.length,
    approved: personaScoped.filter((item) => item.status === "approved").length,
    archived: personaScoped.filter((item) => item.status === "archived").length,
  }), [personaScoped]);

  const grouped = useMemo(() => {
    const visible = statusFilter === "all" ? personaScoped : personaScoped.filter((item) => item.status === statusFilter);
    const time = (item) => new Date(item.createdAt).getTime() || 0;
    // Dismissed copy drops to the bottom of its column; date order otherwise.
    const archived = (item) => (item.status === "archived" ? 1 : 0);
    const sorted = [...visible].sort((a, b) => archived(a) - archived(b) || (sortOrder === "oldest" ? time(a) - time(b) : time(b) - time(a)));
    return TYPES.reduce((result, type) => {
      result[type.key] = sorted.filter((item) => item.itemType === type.key);
      return result;
    }, {});
  }, [personaScoped, statusFilter, sortOrder]);

  const filtersActive = personaFilter !== "all" || statusFilter !== "all" || sortOrder !== "newest";
  const jobActive = job && (job.status == null || job.status === "queued" || job.status === "running");

  // ── Template selection ──
  const isPicked = (item) => picked[item.itemType]?.some((entry) => entry.id === item.id);
  const togglePicked = (item) => {
    if (!TEMPLATE_TYPES.includes(item.itemType)) return;
    setPicked((current) => {
      const list = current[item.itemType];
      const next = list.some((entry) => entry.id === item.id)
        ? list.filter((entry) => entry.id !== item.id)
        : list.length >= MAX_PER_TYPE ? list : [...list, { id: item.id, text: item.content }];
      return { ...current, [item.itemType]: next };
    });
  };
  const startTemplate = () => { setTemplateMode(true); setPicked({ headline: [], primary_text: [] }); };
  const cancelTemplate = () => { setTemplateMode(false); setPicked({ headline: [], primary_text: [] }); setNameDialogOpen(false); };
  const pickedTotal = picked.headline.length + picked.primary_text.length;

  const resetFilters = () => { setPersonaFilter("all"); setStatusFilter("all"); setSortOrder("newest"); };
  const templateTarget = selectedBrand?.metaAdAccountName || selectedBrand?.name || "this ad account";

  // The same header actions in both looks; only the classes differ.
  const header = renderHeaderActions(
        <div className={paper ? "csp-lb-actions" : "flex flex-wrap items-center gap-3"}>
          {SHOW_MODELS_BUTTON && paper && selectedProductId && (
            <button type="button" className={cn("csp-btn is-quiet csp-lb-tall", showModels && "is-on")} aria-expanded={showModels} onClick={() => setShowModels((value) => !value)}>
              <Cpu />
              AI models
            </button>
          )}
          <button
            type="button"
            onClick={templateMode ? cancelTemplate : startTemplate}
            disabled={!selectedProductId || !adAccountId || loading || items.length === 0}
            title={!adAccountId ? "This brand has no Meta ad account to save templates to" : undefined}
            className={paper ? "csp-btn is-outline csp-lb-tall" : "cs-library-template-button"}
          >
            {templateMode ? <X className="h-4 w-4" /> : <FilePlus2 className="h-4 w-4" />}
            {templateMode ? "Cancel template" : "Create new template"}
          </button>
          <Popover open={generateMenuOpen} onOpenChange={setGenerateMenuOpen}>
            <PopoverAnchor asChild>
              <div className={`cs-library-split ${!selectedProductId || jobActive ? "is-disabled" : ""}`}>
                <button type="button" onClick={askToRun} disabled={!selectedProductId || jobActive} className="cs-library-split__main">
                  {jobActive ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {jobActive ? "Generating…" : generateOption.button}
                </button>
                <PopoverTrigger asChild>
                  <button type="button" disabled={!selectedProductId || Boolean(jobActive)} className="cs-library-split__toggle" aria-label="Choose what to generate">
                    <ChevronDown className={`h-4 w-4 transition-transform ${generateMenuOpen ? "rotate-180" : ""}`} />
                  </button>
                </PopoverTrigger>
              </div>
            </PopoverAnchor>
            <PopoverContent align="end" sideOffset={6} className={paper ? "csp-scope csp-lb-menu" : "cs-library-split__menu"}>
              <p className={paper ? "csp-lb-menu__label" : "cs-library-split__menu-label"}>What to generate</p>
              {GENERATE_OPTIONS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => { setGenerateKey(option.key); setGenerateMenuOpen(false); }}
                  className={`${paper ? "csp-lb-menu__option" : "cs-library-split__option"} ${generateKey === option.key ? "is-active" : ""}`}
                >
                  <span>{option.label}</span>
                  {generateKey === option.key && <Check className="h-4 w-4" />}
                </button>
              ))}
            </PopoverContent>
          </Popover>
          {lastRun && <RunByNote label="Last generated" at={lastRun.at} uid={lastRun.uid} auto={lastRun.auto} className={paper ? "csp-lb-runby" : "w-full text-right text-[11px] text-neutral-500"} />}
        </div>,
  );

  const dialog = (
    <>
    <LibraryGenerateDialog request={asking} personas={researchPersonas} onClose={() => setAsking(null)} onConfirm={run} />
    <TemplateNameDialog
      open={nameDialogOpen}
      onOpenChange={setNameDialogOpen}
      adAccountId={adAccountId}
      picked={picked}
      onSaved={(name) => {
        toast.success(`Template "${name}" saved to Copy Templates for this ad account`);
        cancelTemplate();
      }}
    />
    </>
  );

  // One card, with the same props in both looks.
  const renderCard = (item, type, selectable) => (
    <LibraryCard
      key={item.id}
      item={item}
      leaving={leaving.has(item.id)}
      setStatus={setStatus}
      personaLabels={personaLabels}
      selectable={selectable}
      picked={selectable && isPicked(item)}
      pickDisabled={selectable && !isPicked(item) && picked[type.key].length >= MAX_PER_TYPE}
      onTogglePick={() => togglePicked(item)}
      onMoreLikeThis={() => moreLikeThis(item)}
      moreBusy={moreFrom === item.id}
      moreDisabled={Boolean(jobActive) || Boolean(moreFrom)}
    />
  );

  if (paper) {
    const hasItems = Boolean(selectedProductId) && !loading && items.length > 0;
    return (
      <div ref={rootRef} className="csp-lb">
        {header}
        {selectedProductId && showModels && (
          <div className="csp-card csp-models csp-lb-models">
            <RunModelControls models={models} operations={RUN_OPERATIONS.library} disabled={Boolean(jobActive)} />
          </div>
        )}
        <ErrorBanner message={err} />

        {hasItems && (templateMode ? (
          <div className="csp-toolbar csp-lb-toolbar" role="region" aria-label="Create copy template">
            <div className="csp-card csp-lb-picker">
              <div className="min-w-0">
                <p className="csp-lb-picker__title">Pick up to {MAX_PER_TYPE} headlines and {MAX_PER_TYPE} primary texts</p>
                <PaperFacts items={[
                  `Headlines ${picked.headline.length}/${MAX_PER_TYPE}`,
                  `Primary text ${picked.primary_text.length}/${MAX_PER_TYPE}`,
                  `Saved to Copy Templates for ${templateTarget}`,
                ]} />
              </div>
              <div className="csp-lb-picker__actions">
                <button type="button" onClick={cancelTemplate} className="csp-btn is-quiet">Cancel</button>
                <button type="button" onClick={() => setNameDialogOpen(true)} disabled={pickedTotal === 0} className="cs-primary-button">Save template</button>
              </div>
            </div>
          </div>
        ) : (
          <div className="csp-toolbar csp-lb-toolbar">
            <div className="csp-pills" role="group" aria-label="Status">
              {STATUS_FILTERS.map((option) => (
                <button key={option.key} type="button" onClick={() => setStatusFilter(option.key)} aria-pressed={statusFilter === option.key} className={cn("csp-pill", statusFilter === option.key && "is-active")}>
                  {option.label} <span>{statusCounts[option.key] || 0}</span>
                </button>
              ))}
            </div>
            <div className="csp-lb-toolbar__side">
              {filtersActive && <button type="button" onClick={resetFilters} className="csp-btn is-quiet is-small">Clear filters</button>}
              <Select value={personaFilter} onValueChange={setPersonaFilter}>
                <SelectTrigger className="csp-pick csp-lb-select" aria-label="Persona">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="cs-select-content bg-white">
                  <SelectItem value="all">All personas</SelectItem>
                  {personaOptions.map((option) => <SelectItem key={option.key} value={option.key}>{option.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={sortOrder} onValueChange={setSortOrder}>
                <SelectTrigger className="csp-pick csp-lb-select" aria-label="Sort by date generated">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="cs-select-content bg-white">
                  <SelectItem value="newest">Newest first</SelectItem>
                  <SelectItem value="oldest">Oldest first</SelectItem>
                </SelectContent>
              </Select>
              <LibraryGuide />
            </div>
          </div>
        ))}

        {!selectedProductId ? (
          <EmptyState icon={Box} title="No product selected" hint="Select a product above to generate and manage copy." className="min-h-[420px]" />
        ) : loading ? (
          // The board's own columns, with placeholder cards until this product's copy arrives.
          <div className="csp-lb-board" data-cols={columnCount} role="status" aria-busy="true" aria-label="Loading library">
            {TYPES.map((type) => (
              <section key={type.key} className={cn("csp-lb-col", `is-${type.key}`)}>
                <header className="csp-lb-col__head">
                  <div className="csp-lb-col__title"><h2>{PAPER_LABELS[type.key]}</h2></div>
                  <p>{type.description}</p>
                </header>
                <div className="csp-lb-col__list">
                  {[0, 1, 2].map((n) => (
                    <div key={n} className="csp-card csp-lb-card is-skeleton" aria-hidden="true">
                      <span className="csp-skel" style={{ width: "34%", height: 14 }} />
                      <span className="csp-skel" style={{ width: "100%", height: 12 }} />
                      <span className="csp-skel" style={{ width: `${88 - n * 12}%`, height: 12 }} />
                      <span className="csp-skel" style={{ width: "52%", height: 12 }} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : items.length === 0 ? (
          <PaperEmpty icon={BookOpen} title="Nothing in the library yet" hint="Generate the library to fill it with hooks, headlines and primary text." />
        ) : (
          <div className="csp-lb-board" data-cols={columnCount}>
            {TYPES.map((type) => {
              const list = grouped[type.key] || [];
              const selectable = templateMode && TEMPLATE_TYPES.includes(type.key);
              const hasAny = items.some((item) => item.itemType === type.key);
              const label = PAPER_LABELS[type.key];
              return (
                <section key={type.key} aria-label={label} className={cn("csp-lb-col", `is-${type.key}`, templateMode && !selectable && "is-dimmed")}>
                  <header className="csp-lb-col__head">
                    <div className="csp-lb-col__title">
                      <h2>{label}</h2>
                      <span className="csp-lb-col__count">{list.length}</span>
                      {selectable && <span className="csp-tag is-accent">{picked[type.key].length}/{MAX_PER_TYPE} picked</span>}
                    </div>
                    <p>{templateMode && !selectable ? "Not part of copy templates" : type.description}</p>
                  </header>
                  {list.length === 0 ? (
                    <div className="csp-lb-none">
                      <strong>No {label.toLowerCase()} {hasAny ? "match these filters" : "yet"}</strong>
                      <span>{hasAny ? "Change or clear the filters above." : "Generate the library to add some."}</span>
                    </div>
                  ) : (
                    <div className="csp-lb-col__list">
                      {list.map((item) => renderCard(item, type, selectable))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {dialog}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="space-y-5">
      {header}
      {selectedProductId && <RunModelControls models={models} operations={RUN_OPERATIONS.library} disabled={Boolean(jobActive)} />}
      <ErrorBanner message={err} />

      {selectedProductId && !loading && items.length > 0 && (
        templateMode ? (
          <div className="cs-library-template-bar" role="region" aria-label="Create copy template">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#3b170b]">Pick up to {MAX_PER_TYPE} headlines and {MAX_PER_TYPE} primary texts</p>
              <p className="mt-0.5 text-xs text-[#6c3403]/75">
                Headlines {picked.headline.length}/{MAX_PER_TYPE} · Primary text {picked.primary_text.length}/{MAX_PER_TYPE} — saved to Copy Templates for {templateTarget}.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={cancelTemplate} className="cs-library-action is-archive">Cancel</button>
              <button type="button" onClick={() => setNameDialogOpen(true)} disabled={pickedTotal === 0} className="cs-library-action is-approve">
                Save template
              </button>
            </div>
          </div>
        ) : (
          <div className="cs-library-filters">
            <div className="cs-weekly-switcher" role="group" aria-label="Status">
              {STATUS_FILTERS.map((option) => (
                <button key={option.key} type="button" onClick={() => setStatusFilter(option.key)} aria-pressed={statusFilter === option.key} className={`cs-weekly-switcher__item ${statusFilter === option.key ? "is-active" : ""}`}>
                  {option.label} <span>{statusCounts[option.key] || 0}</span>
                </button>
              ))}
            </div>
            <Select value={personaFilter} onValueChange={setPersonaFilter}>
              <SelectTrigger className="cs-weekly-filter-select cs-library-filter-select px-3" aria-label="Persona">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="cs-select-content bg-white">
                <SelectItem value="all">All personas</SelectItem>
                {personaOptions.map((option) => <SelectItem key={option.key} value={option.key}>{option.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={sortOrder} onValueChange={setSortOrder}>
              <SelectTrigger className="cs-weekly-filter-select cs-library-filter-select px-3" aria-label="Sort by date generated">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="cs-select-content bg-white">
                <SelectItem value="newest">Newest first</SelectItem>
                <SelectItem value="oldest">Oldest first</SelectItem>
              </SelectContent>
            </Select>
            {filtersActive && (
              <button type="button" onClick={resetFilters} className="cs-weekly-clear">Clear filters</button>
            )}
          </div>
        )
      )}

      {!selectedProductId ? (
        <EmptyState icon={Box} title="No product selected" hint="Select a product above to generate and manage copy." className="min-h-[420px]" />
      ) : loading ? (
        <ViewLoading label="Loading library…" className="min-h-[420px]" />
      ) : (
        <div className="cs-library-board">
          {TYPES.map((type) => {
            const list = grouped[type.key] || [];
            const selectable = templateMode && TEMPLATE_TYPES.includes(type.key);
            const hasAny = items.some((item) => item.itemType === type.key);
            return (
              <section key={type.key} className={`cs-library-column ${templateMode && !selectable ? "is-dimmed" : ""}`}>
                <div className="cs-library-column__header">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-[#3b170b]">{type.label}</h2>
                      <span className="cs-library-count">{list.length}</span>
                      {selectable && <span className="cs-library-count is-picked">{picked[type.key].length}/{MAX_PER_TYPE} picked</span>}
                    </div>
                    <p className="mt-1 text-xs font-normal text-[#6c3403]/70">{templateMode && !selectable ? "Not part of copy templates" : type.description}</p>
                  </div>
                </div>

                <div className="cs-library-column__body">
                  {list.length === 0 ? (
                    <div className="cs-library-empty">
                      <BookOpen className="h-5 w-5 text-[#6c3403]/45" />
                      <p className="text-sm font-medium text-[#4f3329]">No {type.label.toLowerCase()} {hasAny ? "match these filters" : "yet"}</p>
                      <p className="text-xs leading-5 text-[#6c3403]/60">
                        {hasAny ? "Change or clear the filters above." : "Generate the library to populate this column."}
                      </p>
                    </div>
                  ) : (
                    list.map((item) => renderCard(item, type, selectable))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {dialog}
    </div>
  );
}

export function LibraryCard({ item, updating = null, setStatus, personaLabels, selectable, picked, pickDisabled, onTogglePick, onMoreLikeThis = null, moreBusy = false, moreDisabled = false, leaving = false }) {
  // Paper only: long copy opened in full.
  const [expanded, setExpanded] = useState(false);
  const personas = [...new Set(itemPersonaKeys(item))];
  const thumbs = <CopyThumbs item={item} updating={updating} setStatus={setStatus} />;
  const statusLabel = STATUS_LABELS[item.status];
  const copyContent = () => {
    navigator.clipboard?.writeText(item.content)
      .then(() => toast.success("Copied"))
      .catch(() => toast.error("Couldn't copy"));
  };
  const paper = usePaperLook();

  if (paper) {
    const created = item.createdAt ? new Date(item.createdAt) : null;
    const generated = created && !Number.isNaN(created.getTime()) ? `Generated ${created.toLocaleDateString(undefined, { dateStyle: "medium" })}` : null;
    // Long copy is cut short inside the library columns, with a toggle to read it all.
    const long = String(item.content || "").length > LONG_COPY;
    return (
      <article
        className={cn("csp-card csp-lb-card", item.status === "approved" && "is-approved", item.status === "archived" && "is-archived", leaving && "cs-card-leaving", selectable && "is-selectable", picked && "is-picked", pickDisabled && "is-pick-disabled")}
        onClick={selectable && !pickDisabled ? onTogglePick : undefined}
      >
        <div className="csp-lb-card__top">
          {selectable && (
            <Checkbox
              checked={picked}
              disabled={pickDisabled}
              onCheckedChange={onTogglePick}
              onClick={(event) => event.stopPropagation()}
              className="csp-lb-checkbox"
              aria-label="Add to template"
            />
          )}
          <div className="csp-lb-card__copy">
            <p className={cn("csp-lb-card__text", long && !expanded && "is-clamped")}>{item.content}</p>
            {long && (
              <button
                type="button"
                className="csp-lb-card__more"
                aria-expanded={expanded}
                onClick={(event) => { event.stopPropagation(); setExpanded((value) => !value); }}
              >
                {expanded ? "Show less" : "Show more"}
                <ChevronDown />
              </button>
            )}
          </div>
        </div>
        <FactWarnings flags={item.metadata?.fact_flags} className="csp-lb-warn" />

        <div className="csp-lb-card__meta">
          {(statusLabel || personas.length > 0) && (
            <span className="csp-tagrow">
              {statusLabel && (
                <span className={cn("csp-tag", item.status === "approved" ? "is-good" : "is-outline")}>
                  {item.status === "approved" ? <ThumbsUp /> : <ThumbsDown />}
                  {statusLabel}
                </span>
              )}
              {personas.map((key) => <span key={key} className="csp-tag is-plain">{personaLabels.get(key) || prettySlug(key)}</span>)}
            </span>
          )}
          <PaperFacts items={[generated]} />
        </div>

        {!selectable && (
          <div className="csp-lb-card__actions">
            {thumbs}
            {onMoreLikeThis && (
              <button type="button" onClick={onMoreLikeThis} disabled={moreDisabled} className="csp-btn is-outline is-small cs-more-btn" title="Write a few new ones from this one, for the same persona">
                {moreBusy ? <Loader2 className="animate-spin" /> : <span className="cs-spark" aria-hidden="true"><Sparkles className="cs-spark__line" /><SparklesSolid className="cs-spark__fill" /></span>} More like this
              </button>
            )}
            <button type="button" onClick={copyContent} className="csp-icon-btn csp-lb-card__copybtn" aria-label="Copy text" title="Copy text">
              <Copy />
            </button>
          </div>
        )}
      </article>
    );
  }

  return (
    <article
      className={`cs-library-card ${item.status === "archived" ? "is-archived" : ""} ${leaving ? "cs-card-leaving" : ""} ${selectable ? "is-selectable" : ""} ${picked ? "is-picked" : ""} ${pickDisabled ? "is-pick-disabled" : ""}`}
      onClick={selectable && !pickDisabled ? onTogglePick : undefined}
    >
      <div className="flex items-start gap-3">
        {selectable && (
          <Checkbox
            checked={picked}
            disabled={pickDisabled}
            onCheckedChange={onTogglePick}
            onClick={(event) => event.stopPropagation()}
            className="cs-library-checkbox mt-1"
            aria-label="Add to template"
          />
        )}
        <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm font-normal leading-6 text-[#342923]">{item.content}</p>
      </div>
      <FactWarnings flags={item.metadata?.fact_flags} className="mt-3" />

      {(statusLabel || personas.length > 0) && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {statusLabel && <span className={`cs-library-pill is-${item.status}`}>{statusLabel}</span>}
          {personas.map((key) => <span key={key} className="cs-library-pill">{personaLabels.get(key) || prettySlug(key)}</span>)}
        </div>
      )}

      {!selectable && (
        <div className="mt-4 flex items-center gap-2 border-t border-[#6c3403]/15 pt-3">
          {thumbs}
          {onMoreLikeThis && (
            <button type="button" onClick={onMoreLikeThis} disabled={moreDisabled} className="cs-library-more cs-more-btn" title="Write a few new ones from this one, for the same persona">
              {moreBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span className="cs-spark" aria-hidden="true"><Sparkles className="cs-spark__line" /><SparklesSolid className="cs-spark__fill" /></span>} More like this
            </button>
          )}
          <button type="button" onClick={copyContent} className="cs-library-copy" aria-label="Copy text" title="Copy text">
            <Copy className="h-4 w-4" />
          </button>
        </div>
      )}
    </article>
  );
}

/**
 * Thumbs up and down for one piece of copy. A filled thumb shows the current
 * choice; pressing it again puts the copy back to draft.
 */
function CopyThumbs({ item, updating = null, setStatus }) {
  const liked = item.status === "approved";
  const disliked = item.status === "archived";
  const busyWith = (status) => updating === `${item.id}:${status}`;
  const upBusy = busyWith("approved") || (liked && busyWith("draft"));
  const downBusy = busyWith("archived") || (disliked && busyWith("draft"));
  return (
    <span className="cs-thumbs">
      <button
        type="button"
        className={cn("cs-thumb is-up", liked && "is-on")}
        onClick={(event) => { event.stopPropagation(); setStatus(item.id, liked ? "draft" : "approved"); }}
        disabled={Boolean(updating)}
        aria-pressed={liked}
        aria-label={liked ? "Thumbs up. Press to take it back" : "Thumbs up"}
        title={liked ? "Liked. Click to take it back" : "Thumbs up: more like this"}
      >
        {upBusy ? <Loader2 className="animate-spin" /> : <><ThumbsUp className="cs-thumb__line" /><LikeSolid className="cs-thumb__fill" /></>}
      </button>
      <button
        type="button"
        className={cn("cs-thumb is-down", disliked && "is-on")}
        onClick={(event) => { event.stopPropagation(); setStatus(item.id, disliked ? "draft" : "archived"); }}
        disabled={Boolean(updating)}
        aria-pressed={disliked}
        aria-label={disliked ? "Thumbs down. Press to take it back" : "Thumbs down"}
        title={disliked ? "Disliked. Click to take it back" : "Thumbs down: steer away from this"}
      >
        {downBusy ? <Loader2 className="animate-spin" /> : <><ThumbsDown className="cs-thumb__line" /><DislikeSolid className="cs-thumb__fill" /></>}
      </button>
    </span>
  );
}
CopyThumbs.propTypes = { item: PropTypes.object.isRequired, updating: PropTypes.string, setStatus: PropTypes.func.isRequired };

/**
 * What approving and dismissing copy do. Unlike Weekly Strategy, approving
 * here asks for more like it: the hook, headline and primary-text writers read
 * the newest approved and dismissed items of their type before every run
 * (server: shared/copy-feedback.ts).
 */
function LibraryGuide() {
  return (
    <PaperGuide label="How reviewing copy works" title="How reviewing copy works">
      <p>Every time copy is generated for this product, the writers read your latest liked and disliked copy of the same kind.</p>
      <dl>
        <div><dt><ThumbsUp className="is-good" aria-hidden="true" />Thumbs up</dt><dd>Asks for more like it. The writers follow its voice, angle and level of detail. Liked copy is also used when you make static ads.</dd></div>
        <div><dt><ThumbsDown className="is-bad" aria-hidden="true" />Thumbs down</dt><dd>Tells the writers to steer away from its style, angle and claims. It moves to the bottom of its column.</dd></div>
        <div><dt><Sparkles aria-hidden="true" />More like this</dt><dd>Writes a few new ones from this one, for the same persona, without waiting for the next run.</dd></div>
        <div><dt>Leave it</dt><dd>Stays as a draft and doesn't steer future copy either way.</dd></div>
      </dl>
      <p className="csp-guide__foot">This is different from Weekly Strategy, where starring a concept only stops it being suggested again. Press a filled thumb again to take it back.</p>
    </PaperGuide>
  );
}

// Names the picked copy and saves it as a Copy Template, in the same shape
// Settings → Copy Templates writes ({ name, primaryTexts, headlines,
// descriptions, addDescriptions }). Refuses a name the account already uses,
// since saving would overwrite that template.
function TemplateNameDialog({ open, onOpenChange, adAccountId, picked, onSaved }) {
  const [name, setName] = useState("");
  const [existing, setExisting] = useState(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const paper = usePaperLook();

  useEffect(() => {
    if (!open || !adAccountId) return undefined;
    let active = true;
    setName("");
    setError(null);
    setExisting(null);
    setChecking(true);
    fetch(`${API_BASE_URL}/settings/ad-account?adAccountId=${encodeURIComponent(adAccountId)}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => { if (active) setExisting(Object.keys(data?.settings?.copyTemplates || {})); })
      .catch(() => { if (active) setExisting([]); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [open, adAccountId]);

  const trimmed = name.trim();
  const nameTaken = Boolean(trimmed) && (existing || []).includes(trimmed);
  const canSave = Boolean(trimmed) && !nameTaken && !checking && !saving && Boolean(adAccountId);

  const save = async (event) => {
    event?.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError(null);
    const template = {
      name: trimmed,
      primaryTexts: picked.primary_text.map((entry) => entry.text),
      headlines: picked.headline.map((entry) => entry.text),
      descriptions: [],
      addDescriptions: false,
    };
    try {
      await saveCopyTemplate(adAccountId, trimmed, template);
      onSaved(trimmed, template);
    } catch (saveError) {
      console.error(saveError);
      setError("Couldn't save the template. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const summary = `${picked.headline.length} headline${picked.headline.length === 1 ? "" : "s"} and ${picked.primary_text.length} primary text${picked.primary_text.length === 1 ? "" : "s"} will be saved to Copy Templates.`;

  if (paper) {
    return (
      <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
        <DialogContent disableSlide className="csp-scope csp-dialog csp-lb-dialog sm:max-w-md">
          <div>
            <DialogTitle>Name your template</DialogTitle>
            <DialogDescription>{summary}</DialogDescription>
          </div>
          <form onSubmit={save} className="csp-lb-dialog__form">
            <div className="csp-field">
              <label htmlFor="csp-lb-template-name" className="csp-label">Template name</label>
              <input
                id="csp-lb-template-name"
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Spring launch — headline set"
                maxLength={120}
                className="csp-input"
              />
              {nameTaken && <p className="csp-hint csp-lb-error">A template with this name already exists for this ad account.</p>}
              {error && <p className="csp-hint csp-lb-error">{error}</p>}
            </div>
            <div className="csp-dialog__actions">
              <button type="button" onClick={() => onOpenChange(false)} disabled={saving} className="csp-btn is-quiet">Cancel</button>
              <button type="submit" disabled={!canSave} className="cs-primary-button">
                {saving ? "Saving…" : "Save template"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <DialogContent className="cs-library-template-dialog bg-white sm:max-w-md">
        <DialogTitle className="text-lg font-semibold text-[#3b170b]">Name your template</DialogTitle>
        <DialogDescription className="text-sm text-neutral-500">
          {picked.headline.length} headline{picked.headline.length === 1 ? "" : "s"} and {picked.primary_text.length} primary text{picked.primary_text.length === 1 ? "" : "s"} will be saved to Copy Templates.
        </DialogDescription>
        <form onSubmit={save} className="mt-1 space-y-3">
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Spring launch — headline set"
            maxLength={120}
            className="cs-library-template-input"
            aria-label="Template name"
          />
          {nameTaken && <p className="text-xs text-red-600">A template with this name already exists for this ad account.</p>}
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="cs-library-dialog-actions">
            <button type="button" onClick={() => onOpenChange(false)} disabled={saving} className="cs-library-action is-archive">Cancel</button>
            <button type="submit" disabled={!canSave} className="cs-library-action is-approve">
              {saving ? "Saving…" : "Save template"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

LibraryView.propTypes = { ctx: PropTypes.object.isRequired };
LibraryCard.propTypes = {
  item: PropTypes.object.isRequired,
  updating: PropTypes.string,
  setStatus: PropTypes.func.isRequired,
  leaving: PropTypes.bool,
  personaLabels: PropTypes.instanceOf(Map).isRequired,
  selectable: PropTypes.bool,
  picked: PropTypes.bool,
  pickDisabled: PropTypes.bool,
  onTogglePick: PropTypes.func.isRequired,
  onMoreLikeThis: PropTypes.func,
  moreBusy: PropTypes.bool,
  moreDisabled: PropTypes.bool,
};
TemplateNameDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onOpenChange: PropTypes.func.isRequired,
  adAccountId: PropTypes.string,
  picked: PropTypes.shape({ headline: PropTypes.array, primary_text: PropTypes.array }).isRequired,
  onSaved: PropTypes.func.isRequired,
};
