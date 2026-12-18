// Research — run the research agents and present the captured intel through
// persona previews, detailed persona dialogs, and expandable research rows.
import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  AlertTriangle, BadgeCheck, Box, Compass, FileSearch, Flame, Heart, Loader2, Plus, Settings2, Smile, Sparkles,
  Star, Target, TrendingUp, Trophy, UserRound, Zap,
} from "../icons";
import { creativeApi, peekCached } from "@/lib/creativeApi";
import { toast } from "@/components/ui/toast";
import RunModelControls from "../RunModelControls";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { humanize } from "../JsonView";
import { CsScrollArea, EmptyState, ErrorBanner, PartialResultsNotice, ProgressiveSection } from "../ui";
import { ResearchSectionBody, researchSectionMeta } from "./ResearchSections";
import { useJobRunner } from "../JobsContext";
import redditIcon from "@/assets/icons/signup/reddit.svg";
import RunBy from "../run-by";
import AdCommentsSection from "./AdCommentsSection";
import { CompetitorAdsContext } from "./competitor-top-ads";
import { AudienceFitBlock, AudienceFitChip } from "./PersonaAudienceFit";
import { cn } from "@/lib/utils";
import { usePaperLook } from "../theme";
import { formatMoney, useCurrency } from "../currency";
import { PaperSection, SectionNav } from "../paper/parts";
import { ResearchRow } from "../paper/research-parts";
import "../paper/research.css";

const ORDER = [
  "reddit_sentiment", "competitor_scan", "brand_deep_dive", "consumer_research_report", "review_mining", "language_bank",
  "sentiment_alignment", "persona_cross_map", "secondary_audience_signals",
  "persona_summary_table", "market_analysis", "features", "benefits", "pricing",
  "branding", "pain_points", "objections", "testimonials",
];
// Stored per product but owned by other pages: personas render above, trending
// creative on Inspiration, and the ad audit on Insights.
// customer_avatars (the website ingest's persona list) repeats the personas
// shown at the top of the page, so it isn't listed again.
// ad_comment_sentiment has its own section (AdCommentsSection) with the ads and comments behind it.
const NON_RESEARCH_TYPES = new Set(["personas", "trending_creative", "creative_strategy_audit", "customer_avatars", "ad_comment_sentiment"]);

const PROGRESSIVE_RESEARCH_SECTIONS = [
  { type: "reddit_sentiment", title: "Reddit sentiment", phase: "mining_reddit", icon: redditIcon },
  // Starred: the two sections most worth opening.
  { type: "competitor_scan", title: "Competitor and market scan", phase: 3, starred: true },
  { type: "brand_deep_dive", title: "Brand deep dive", phase: 1, starred: true },
  { type: "review_mining", title: "Review mining", phase: 2 },
  { type: "language_bank", title: "Language bank", phase: 2 },
  { type: "sentiment_alignment", title: "Sentiment alignment", phase: 4 },
  { type: "consumer_research_report", title: "Consumer research report", phase: 5 },
  { type: "persona_summary_table", title: "Persona summary table", phase: 6 },
];

// Full-persona dialog: the source app's PersonaCards layout. List sections in
// a two-column grid, then the full-width paired/long-form sections.
const PERSONA_GRID_SECTIONS = [
  { key: "core_beliefs", label: "Core beliefs", icon: Heart },
  { key: "dreams", label: "Dreams", icon: Sparkles },
  { key: "desires", label: "Desires", icon: Target },
  { key: "key_usps", label: "Key USPs for this persona", icon: Star },
  { key: "life_force_8", label: "Life Force 8 emotions", icon: Flame },
  { key: "learned_desires", label: "9 learned desires", icon: TrendingUp },
  { key: "emotions", label: "Emotions the product creates", icon: Smile },
  { key: "common_objections", label: "Common objections", icon: AlertTriangle },
];
// Shown in the header, the dedicated sections, or not at all (bookkeeping).
const PERSONA_HANDLED_KEYS = new Set([
  "label", "name", "title", "source", "description", "human_edited", "ad_evidence", "client_named",
  "created_at", "updated_at", "created_by", "problems_solutions", "angles", "angle_outcomes", "evidence_for_persona",
  ...PERSONA_GRID_SECTIONS.map((section) => section.key),
]);
const PERSONA_SUMMARY_FIELDS = [
  ["description", "Description"], ["core_beliefs", "Core beliefs"], ["dreams", "Dreams"],
  ["desires", "Desires"], ["common_objections", "Common objections"], ["key_usps", "Key USPs"],
  ["life_force_8", "Life Force 8 emotions"], ["learned_desires", "Learned desires"],
  ["emotions", "Emotions"], ["problems_solutions", "Problems / solutions"], ["angle_outcomes", "Angle → outcomes"],
];

const daysSince = (at) => Math.max(0, Math.floor((Date.now() - new Date(at).getTime()) / 86_400_000));

// Hidden for now: the "Models" button beside Run Research. Its panel is untouched; true brings it back.
const SHOW_MODELS_BUTTON = false;

export default function ResearchView({ ctx }) {
  const {
    selectedProduct, selectedProductId, renderHeaderActions,
  } = ctx;
  const paper = usePaperLook();
  // Paper keeps the model choices behind a button in the page header.
  const [showModels, setShowModels] = useState(false);
  // Brand guidelines from product ingestion (colors, fonts) for the Branding section.
  const [guidelines, setGuidelines] = useState(null);
  useEffect(() => {
    let active = true;
    setGuidelines(null);
    if (ctx.selectedBrandId) creativeApi.getBranding(ctx.selectedBrandId).then((r) => { if (active) setGuidelines(r.guidelines || null); }).catch(() => {});
    return () => { active = false; };
  }, [ctx.selectedBrandId]);
  const models = useRunModels(selectedProductId);
  const [intel, setIntel] = useState({});
  const [lastRunBy, setLastRunBy] = useState(null);
  const [types, setTypes] = useState([]);
  const [err, setErr] = useState(null);
  const [personaBusy, setPersonaBusy] = useState(null);
  const [addForm, setAddForm] = useState(null);
  const [openPersona, setOpenPersona] = useState(null);
  // Audience fit per persona; the section simply stays hidden if it cannot load.
  const [fit, setFit] = useState(null);
  useEffect(() => {
    setFit(null);
    if (!selectedProductId) return undefined;
    let active = true;
    creativeApi.getAudienceFit(selectedProductId).then((r) => { if (active) setFit(r?.fit ?? null); }).catch(() => {});
    return () => { active = false; };
  }, [selectedProductId]);
  const [loading, setLoading] = useState(false);
  // The product whose research is on screen; while it differs from the selected one, sections show skeletons.
  const [loadedFor, setLoadedFor] = useState(null);
  const currentProduct = useRef(selectedProductId);
  currentProduct.current = selectedProductId;

  const load = useCallback(async (productId, { silent = false } = {}) => {
    const apply = (response) => {
      setIntel(response.intel || {});
      setLastRunBy(response.lastRunBy || null);
      setTypes(response.intelTypes || []);
      setLoadedFor(productId);
    };
    if (!silent) {
      // Opened before this session: draw the last answer at once, then refresh it quietly.
      const seen = peekCached(() => creativeApi.getResearch(productId));
      if (seen) { apply(seen); silent = true; } else setLoading(true);
    }
    try {
      const response = await creativeApi.getResearch(productId);
      if (currentProduct.current !== productId) return;
      apply(response);
    } catch (error) {
      if (currentProduct.current !== productId) return;
      setErr(error.message);
      setLoadedFor(productId);
    } finally {
      if (!silent && currentProduct.current === productId) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOpenPersona(null); setErr(null);
    setIntel({}); setTypes([]); setLastRunBy(null);
    if (selectedProductId) load(selectedProductId);
    else { setIntel({}); setTypes([]); }
  }, [load, selectedProductId]);

  const { job: researchJob, starting: researchStarting, launch: launchResearch } = useJobRunner({
    // Reload products too, so the sidebar's "(stale)" label clears.
    kind: "research", productId: selectedProductId, skipOldResults: true, onComplete: () => { load(selectedProductId); ctx.reloadProducts?.(); },
  });
  const researchActive = isActiveJob(researchJob);
  // On from the click, before the server has answered with the job.
  const researchBusy = researchActive || researchStarting;

  useEffect(() => {
    if (!researchActive || !selectedProductId) return undefined;
    // One question at a time: a tick is skipped while the last answer is still on its way.
    let waiting = false;
    const poll = async () => {
      if (waiting) return;
      waiting = true;
      try { await load(selectedProductId, { silent: true }); } finally { waiting = false; }
    };
    poll();
    const interval = window.setInterval(poll, 2500);
    return () => window.clearInterval(interval);
  }, [load, researchActive, selectedProductId]);

  const run = async () => {
    if (!selectedProductId) return;
    setErr(null);
    try {
      const jobId = await launchResearch(async () => (await creativeApi.runResearch(selectedProductId, models.forRun(RUN_OPERATIONS.research))).jobId);
      if (jobId) models.reset(RUN_OPERATIONS.research);
    } catch (error) { setErr(error.message); }
  };

  const refinePersona = async (index, instructions) => {
    setErr(null);
    setPersonaBusy(index);
    try {
      await creativeApi.expandPersona({
        productId: selectedProductId,
        aiSelections: models.forRun(RUN_OPERATIONS.persona),
        personaIndex: index,
        instructions: instructions || undefined,
      });
      models.reset(RUN_OPERATIONS.persona);
      await load(selectedProductId);
    } catch (error) {
      setErr(error.message);
    } finally {
      setPersonaBusy(null);
    }
  };

  const addPersona = async () => {
    if (!addForm?.name?.trim() || (addForm?.description || "").trim().length < 20) {
      setErr("Add persona: name and a description of at least 20 characters are required.");
      return;
    }
    setErr(null);
    setPersonaBusy("add");
    try {
      await creativeApi.expandPersona({
        productId: selectedProductId,
        aiSelections: models.forRun(RUN_OPERATIONS.persona),
        name: addForm.name.trim(),
        description: addForm.description.trim(),
      });
      setAddForm(null);
      models.reset(RUN_OPERATIONS.persona);
      await load(selectedProductId);
    } catch (error) {
      setErr(error.message);
    } finally {
      setPersonaBusy(null);
    }
  };

  const personas = intel.personas?.personas || (Array.isArray(intel.personas) ? intel.personas : []);
  // The summary compares research personas; cross-map requires ad-audit data.
  // Derive from the current personas so older runs and refinements also work.
  const researchIntel = {
    ...intel,
    ...(Array.isArray(personas) && personas.length ? {
      persona_summary_table: {
        columns: personas.map((persona, index) => ({ persona_label: persona.label || persona.name || persona.title || `Persona ${index + 1}` })),
        rows: PERSONA_SUMMARY_FIELDS.map(([field_key, field_label]) => ({
          field_key, field_label, values: personas.map((persona) => persona[field_key] ?? null),
        })),
      },
    } : {}),
  };
  const sectionTypes = types
    .filter((type) => !NON_RESEARCH_TYPES.has(type))
    .sort((a, b) => {
      const first = ORDER.indexOf(a);
      const second = ORDER.indexOf(b);
      return (first === -1 ? 999 : first) - (second === -1 ? 999 : second);
    });
  const researchPhase = researchJob?.progress?.phase;
  const progressiveTypes = new Set(PROGRESSIVE_RESEARCH_SECTIONS.map((section) => section.type));
  const extraSectionTypes = sectionTypes.filter((type) => !progressiveTypes.has(type));
  const readyCount = PROGRESSIVE_RESEARCH_SECTIONS.filter((section) => researchIntel[section.type]).length + (personas.length > 0 ? 1 : 0);
  // Switching products: every section shows a skeleton until the new product's research arrives.
  const switching = Boolean(selectedProductId) && loadedFor !== selectedProductId;
  const stageActive = (phase) => switching || (researchActive && String(researchPhase) === String(phase));

  const hasPersonas = Array.isArray(personas) && personas.length > 0;

  // Pieces both looks share.
  const headerActions = renderHeaderActions(
    <div className="cs-rs-run">
    <div className="flex items-center gap-3">
    {/* Paper: the model choices open from here, so the pinned section row holds only the pills. */}
    {SHOW_MODELS_BUTTON && paper && selectedProductId && (
      <button type="button" className={cn("csp-btn is-quiet csp-rs-btn", showModels && "is-on")} aria-expanded={showModels} onClick={() => setShowModels((value) => !value)}>
        <Settings2 />
        Models
      </button>
    )}
    <button type="button" onClick={run} disabled={!selectedProductId || researchBusy} className="cs-primary-button">
      {researchBusy && <Loader2 className="h-4 w-4 animate-spin" />}
      {researchBusy ? "Running Research…" : "Run Research"}
    </button>
    </div>
    {/* Right under the Run Research button. */}
    {selectedProductId && <p className={cn("cs-rs-run__note", paper ? "csp-muted" : "text-xs font-normal text-neutral-400")}>Complete research usually takes 5–10 minutes</p>}
    </div>
  );

  // Audiences research saw signs of without enough evidence for a persona; one that has since been built drops out.
  const personaNames = new Set((Array.isArray(personas) ? personas : []).map((persona, index) => personaName(persona, index).trim().toLowerCase()));
  const signalRows = Array.isArray(intel.personas?.secondary_audience_signals) ? intel.personas.secondary_audience_signals : [];
  const suggestedPersonas = signalRows.flatMap((signal) => {
    const label = typeof signal?.label === "string" ? signal.label.trim() : "";
    if (!label || personaNames.has(label.toLowerCase())) return [];
    const pick = (value) => (typeof value === "string" && value.trim() ? value.trim() : null);
    return [{ label, source: pick(signal.evidence_source), direction: pick(signal.suggested_creative_direction), why: pick(signal.why_not_a_persona) }];
  });
  const buildSuggested = async (signal) => {
    setErr(null);
    setPersonaBusy(`suggested|${signal.label}`);
    try {
      await creativeApi.expandPersona({
        productId: selectedProductId, name: signal.label,
        description: [`Audience signal found in research${signal.source ? ` (${signal.source} evidence)` : ""}.`, signal.direction && `Suggested creative direction: ${signal.direction}`].filter(Boolean).join(" "),
      });
      toast.success(`${signal.label} added as a persona`);
      await load(selectedProductId);
    } catch (error) { setErr(error.message); } finally { setPersonaBusy(null); }
  };
  const suggestedCard = suggestedPersonas.length > 0 && (
    <SuggestedPersonasCard signals={suggestedPersonas} busy={personaBusy} onBuild={buildSuggested} orange={hasPersonas && personas.length % 2 === 1} />
  );
  const staleMessage = selectedProduct?.researchStale && !researchBusy && (
    <span className="min-w-0 flex-1">
      <strong>This research is {daysSince(selectedProduct.researchAt)} days old.</strong>{" "}
      Your site, offers, reviews and competitors may have changed since. Re-run it so the language bank, the Library and each Monday&apos;s concepts work from current research.
    </span>
  );
  const toggleAddForm = () => setAddForm(addForm ? null : { name: "", description: "" });
  const personaCards = hasPersonas && personas.map((persona, index) => (
    <PersonaCard
      key={index}
      persona={persona}
      index={index}
      orange={index % 2 === 1}
      fit={fit}
      onOpen={() => setOpenPersona(index)}
    />
  ));
  const personasPending = (
    <ProgressiveSection
      title="Personas"
      description={researchActive ? "Built after the market and consumer evidence is synthesized." : "Run research to build evidence-backed customer personas."}
      active={stageActive(6) || (loading && types.length === 0)}
      cards={4}
    />
  );
  // Research sections in reading order; ones still being worked out show a placeholder.
  const intelRows = (
    <CompetitorAdsContext.Provider value={ctx.selectedBrandId || null}>
      {PROGRESSIVE_RESEARCH_SECTIONS.flatMap((section) => [researchIntel[section.type]
        ? <ResearchIntelRow key={section.type} type={section.type} title={section.title} icon={section.icon} starred={section.starred} data={researchIntel[section.type]} runBy={lastRunBy} />
        : paper ? (
          <div key={section.type} id={`rs-${section.type}`} className="csp-rs-anchor">
            <ProgressiveSection title={section.title} active={stageActive(section.phase)} lines={2} />
          </div>
        ) : (
          <div key={section.type} className="relative">
            {section.icon && <img src={section.icon} alt="" aria-hidden="true" className="absolute left-4 top-4 z-10 h-5 w-5" />}
            <ProgressiveSection title={section.title} active={stageActive(section.phase)} lines={2} className={`rounded-[20px] ${section.icon ? "[&_h3]:pl-7" : ""}`} />
          </div>
        ),
        // Ad comments sit right below the competitor scan, then a hairline sets the brand's own sections apart.
        ...(section.type === "competitor_scan" ? [
          <AdCommentsSection key={`ad_comments:${selectedProductId}`} productId={selectedProductId} />,
          <hr key="divider" className="cs-research-divider" />,
        ] : []),
      ])}
      {extraSectionTypes.map((type) => <ResearchIntelRow key={type} type={type} title={humanize(type)} data={intel[type]} guidelines={guidelines} runBy={lastRunBy} />)}
    </CompetitorAdsContext.Provider>
  );
  const crossMapNote = "Persona cross-map compares research personas with audiences found in your ads. Run ad analysis, then Research, to build it. The persona summary table above works from research alone.";
  const personaDialog = (
    <PersonaDialog
      models={models}
      fit={fit}
      persona={openPersona == null ? null : personas[openPersona]}
      index={openPersona}
      busy={openPersona != null && personaBusy === openPersona}
      onOpenChange={(open) => !open && setOpenPersona(null)}
      onRefine={(instructions) => refinePersona(openPersona, instructions)}
    />
  );

  // Paper: a sticky jump row, then personas and research sections as white cards on the canvas.
  if (paper) {
    const navItems = selectedProductId ? [
      { id: "rs-personas", label: "Personas" },
      ...PROGRESSIVE_RESEARCH_SECTIONS.flatMap((section) => [
        { id: `rs-${section.type}`, label: section.title },
        ...(section.type === "competitor_scan" ? [{ id: "rs-ad_comments", label: "Ad comments" }] : []),
      ]),
      ...extraSectionTypes.map((type) => ({ id: `rs-${type}`, label: humanize(type) })),
    ] : [];
    return (
      <div className="csp-rs-view">
        {headerActions}

        {selectedProductId && (
          <div className="csp-toolbar">
            <SectionNav items={navItems} label="Research sections" />
          </div>
        )}
        {selectedProductId && showModels && (
          <div className="csp-card csp-settings">
            <div>
              <h3 className="csp-subhead">AI models</h3>
              <RunModelControls models={models} operations={RUN_OPERATIONS.research} disabled={Boolean(researchActive)} />
            </div>
          </div>
        )}

        <ErrorBanner message={err} />
        {staleMessage && (
          <div className="csp-rs-stale" role="status">
            <AlertTriangle aria-hidden="true" />
            {staleMessage}
            <button type="button" onClick={run} className="cs-primary-button shrink-0">Re-run Research</button>
          </div>
        )}
        <PartialResultsNotice active={researchActive} completed={readyCount} total={PROGRESSIVE_RESEARCH_SECTIONS.length + 1} label="research sections" />

        {!selectedProductId ? (
          <EmptyState icon={Box} title="No product selected" hint="Select a product above to run the research agent." />
        ) : (
          <div className="csp-sections">
            {hasPersonas ? (
              <PaperSection
                id="rs-personas"
                title="Personas"
                description={`${personas.length} customer ${personas.length === 1 ? "profile" : "profiles"} built from the research. Open one to read it in full.`}
                actions={(
                  <button type="button" onClick={toggleAddForm} className={cn("csp-btn csp-rs-btn", addForm ? "is-quiet is-on" : "is-outline")} aria-expanded={Boolean(addForm)}>
                    {addForm ? "Cancel" : <><Plus /> Add persona</>}
                  </button>
                )}
              >
                {addForm && (
                  <div className="csp-card csp-rs-form">
                    <h3 className="csp-subhead">New persona</h3>
                    <label className="csp-field">
                      <span className="csp-label">Name</span>
                      <input
                        value={addForm.name}
                        onChange={(event) => setAddForm({ ...addForm, name: event.target.value })}
                        placeholder="Persona name"
                        className="csp-input"
                      />
                    </label>
                    <label className="csp-field">
                      <span className="csp-label">Description</span>
                      <textarea
                        value={addForm.description}
                        onChange={(event) => setAddForm({ ...addForm, description: event.target.value })}
                        placeholder="Who they are and what they want (minimum 20 characters)"
                        rows={3}
                        className="csp-textarea"
                      />
                    </label>
                    <div className="csp-models csp-rs-models">
                      <RunModelControls models={models} operations={RUN_OPERATIONS.persona} title="Model for this persona" disabled={personaBusy === "add"} />
                    </div>
                    <button type="button" onClick={addPersona} disabled={personaBusy === "add"} className="cs-primary-button self-start">
                      {personaBusy === "add" && <Loader2 className="h-4 w-4 animate-spin" />}
                      {personaBusy === "add" ? "Building…" : "Build Persona"}
                    </button>
                  </div>
                )}
                <div className="csp-rs-personas">{personaCards}{suggestedCard}</div>
              </PaperSection>
            ) : (
              <section id="rs-personas" className="csp-section">{personasPending}</section>
            )}

            <PaperSection
              id="rs-intel"
              title="Research intel"
              description={`${readyCount} ${readyCount === 1 ? "section" : "sections"} ready. Open one to read it; a star marks the best places to start.`}
            >
              <div className="csp-rs-rows">{intelRows}</div>
              {!intel.persona_cross_map && <p className="csp-caption csp-rs-measure">{crossMapNote}</p>}
            </PaperSection>
          </div>
        )}

        {personaDialog}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {headerActions}

      {selectedProductId && <RunModelControls models={models} operations={RUN_OPERATIONS.research} disabled={Boolean(researchActive)} />}
      <ErrorBanner message={err} />
      {staleMessage && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 max-md:flex-wrap">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {staleMessage}
          <button type="button" onClick={run} className="cs-primary-button shrink-0">Re-run Research</button>
        </div>
      )}
      <PartialResultsNotice active={researchActive} completed={readyCount} total={PROGRESSIVE_RESEARCH_SECTIONS.length + 1} label="research sections" />

      {!selectedProductId ? (
        <EmptyState icon={Box} title="No product selected" hint="Select a product above to run the research agent." />
      ) : (
        <div className="space-y-7">
          <section>
            {hasPersonas ? (
              <>
              <div className="cs-research-section-heading">
                <div className="flex items-center gap-2">
                  <h2>Personas</h2>
                  <span>{personas.length}</span>
                </div>
                <button type="button" onClick={toggleAddForm} className="cs-research-add-button">
                  {addForm ? "Cancel" : <><Plus className="h-3.5 w-3.5" /> Add Persona</>}
                </button>
              </div>

              {addForm && (
                <div className="cs-research-add-form">
                  <input
                    value={addForm.name}
                    onChange={(event) => setAddForm({ ...addForm, name: event.target.value })}
                    placeholder="Persona name"
                    className="cs-research-input"
                  />
                  <textarea
                    value={addForm.description}
                    onChange={(event) => setAddForm({ ...addForm, description: event.target.value })}
                    placeholder="Who they are and what they want (minimum 20 characters)"
                    rows={3}
                    className="cs-research-input"
                  />
                  <RunModelControls models={models} operations={RUN_OPERATIONS.persona} title="Model for this persona" disabled={personaBusy === "add"} />
                  <button type="button" onClick={addPersona} disabled={personaBusy === "add"} className="cs-primary-button self-start">
                    {personaBusy === "add" && <Loader2 className="h-4 w-4 animate-spin" />}
                    {personaBusy === "add" ? "Building…" : "Build Persona"}
                  </button>
                </div>
              )}

              <div className="cs-persona-grid">
                {personaCards}
                {suggestedCard}
              </div>
              </>
            ) : personasPending}
          </section>

          <section>
              <div className="cs-research-section-heading">
                <div className="flex items-center gap-2">
                  <h2>Research Intel</h2>
                  <span>{readyCount}</span>
                </div>
              </div>
              <div className="cs-research-intel-list">
                {intelRows}
              </div>
              {!intel.persona_cross_map && <p className="mt-3 text-xs text-neutral-500">{crossMapNote}</p>}
          </section>
        </div>
      )}

      {personaDialog}
    </div>
  );
}

function personaName(persona, index) {
  return persona?.label || persona?.name || persona?.title || (index != null ? `Persona ${index + 1}` : "Persona");
}

/** Source and validation tags, as on the source app's persona cards. */
function personaBadges(persona) {
  const badges = [];
  if (persona.source === "ad_derived") badges.push({ label: "From ads", title: "Found in this brand's live ads by the Insights audit; no research persona matched it" });
  if (persona.source === "custom") badges.push({ label: "Custom", title: "Added by your team" });
  if (persona.source === "client") badges.push({ label: "From client", title: "Described by the client" });
  if (persona.source !== "ad_derived" && persona.ad_evidence) badges.push({ label: "Validated by ads", title: "The latest Insights audit found live ads reaching this persona", check: true });
  if (persona.human_edited) badges.push({ label: "Edited", title: "Edited by a person; research re-runs keep this version" });
  return badges;
}

/** What the ad audit saw of a persona, one short fact each. */
function adEvidenceParts(evidence, currency) {
  if (!evidence) return [];
  const count = evidence.ad_count ?? evidence.ad_names?.length ?? 0;
  const parts = [`Seen in ${count} ad${count === 1 ? "" : "s"}`];
  if (evidence.total_spend) parts.push(`${formatMoney(evidence.total_spend, currency)} spend`);
  if (evidence.last_seen_at) parts.push(`last audit ${new Date(evidence.last_seen_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`);
  return parts;
}

function adEvidenceLine(evidence, currency) {
  return evidence ? adEvidenceParts(evidence, currency).join(" · ") : null;
}

const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);

/**
 * Every audience research saw signs of but could not call a persona, in one
 * card at the end of the personas. It is as tall as the cards beside it and
 * scrolls inside; each audience can be built into a full persona from here.
 */
function SuggestedPersonasCard({ signals, busy, onBuild, orange = false }) {
  const paper = usePaperLook();
  const rows = signals.map((signal) => {
    const building = busy === `suggested|${signal.label}`;
    return (
      <li key={signal.label}>
        <div className="cs-rs-suggested__text">
          <strong>{signal.label}</strong>
          {signal.source && <span className={paper ? "csp-tag is-plain" : "cs-rs-suggested__source"}>Signal from the {signal.source}</span>}
          {(signal.direction || signal.why) && <p>{signal.direction || signal.why}</p>}
        </div>
        <button type="button" className={paper ? "csp-btn is-outline is-small" : "cs-weekly-static-button"} disabled={busy != null} onClick={() => onBuild(signal)}>
          {building ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}{building ? "Building…" : "Build persona"}
        </button>
      </li>
    );
  });
  const note = "Audiences research saw signs of, without enough evidence yet to call a persona.";
  if (paper) {
    return (
      <article className={cn("csp-rs-persona cs-rs-suggested", orange && "is-alt")}>
        <header className="csp-rs-persona__head">
          <h3 className="csp-head-font">Suggested personas</h3>
          <div className="csp-tagrow"><span className="csp-tag is-plain">{signals.length} {signals.length === 1 ? "audience" : "audiences"}</span></div>
        </header>
        <div className="csp-rs-persona__body">
          <p className="csp-rs-persona__summary">{note}</p>
          <CsScrollArea className="cs-rs-suggested__scroll" viewportClassName="!absolute inset-0"><ul className="cs-rs-suggested__list">{rows}</ul></CsScrollArea>
        </div>
      </article>
    );
  }
  return (
    <article className="cs-rs-suggested is-classic">
      <header><h3>Suggested personas</h3><p>{note}</p></header>
      <CsScrollArea className="cs-rs-suggested__scroll" viewportClassName="!absolute inset-0"><ul className="cs-rs-suggested__list">{rows}</ul></CsScrollArea>
    </article>
  );
}
SuggestedPersonasCard.propTypes = { signals: PropTypes.array.isRequired, busy: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), onBuild: PropTypes.func.isRequired, orange: PropTypes.bool };

export function PersonaCard({ persona, index, orange, fit, onOpen, chips = false }) {
  const paper = usePaperLook();
  const currency = useCurrency();
  const angles = toDisplayList(findValue(persona, ["angles", "angle"]));
  const name = personaName(persona, index);
  const summary = typeof persona.description === "string" ? persona.description.trim() : "";
  const evidence = adEvidenceLine(persona.ad_evidence, currency);

  // Paper: a tinted heading band, then labelled parts; works on any canvas (Research and Summary).
  if (paper) {
    const badges = personaBadges(persona);
    const facts = adEvidenceParts(persona.ad_evidence, currency);
    return (
      <article className={cn("csp-rs-persona", orange && "is-alt")}>
        <header className="csp-rs-persona__head">
          <h3 className="csp-head-font">{name}</h3>
          <div className="csp-tagrow">
            {index != null && <span className="csp-tag is-plain">Persona {index + 1}</span>}
            {badges.map((badge) => (
              <span key={badge.label} title={badge.title} className={cn("csp-tag", badge.check ? "is-good" : "is-plain")}>{badge.check && <BadgeCheck aria-hidden="true" />}{badge.label}</span>
            ))}
            <AudienceFitChip fit={fit} persona={persona} />
          </div>
        </header>
        <div className="csp-rs-persona__body">
          {(summary || facts.length > 0) && (
            <section className="csp-rs-persona__part">
              <h4>Summary</h4>
              {summary && <p className="csp-rs-persona__summary">{summary}</p>}
              {facts.length > 0 && (
                <div className="csp-tagrow">
                  {facts.map((fact) => <span key={fact} className="csp-tag is-plain">{capitalize(fact)}</span>)}
                </div>
              )}
            </section>
          )}
          <section className="csp-rs-persona__part csp-rs-persona__inset">
            <h4>Angles{angles.length > 0 && <span>{angles.length}</span>}</h4>
            {angles.length > 0 ? (
              chips
                ? <div className="csp-tagrow">{angles.map((angle, angleIndex) => <span key={angleIndex} className="csp-tag is-plain">{angle}</span>)}</div>
                : <ul className="csp-rs-persona__angles">{angles.map((angle, angleIndex) => <li key={angleIndex}>{angle}</li>)}</ul>
            ) : (
              <p className="csp-muted">No angles captured for this persona yet.</p>
            )}
          </section>
          <div className="csp-rs-persona__actions csp-rs-persona__open">
            <button type="button" onClick={onOpen} className="csp-btn is-raised csp-rs-btn"><UserRound aria-hidden="true" />View full persona</button>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className={`cs-persona-card ${orange ? "is-orange" : ""}`}>
      <header className="cs-persona-card__header">
        <h3>{name}</h3>
        <div className="cs-persona-card__badges">
          {personaBadges(persona).map((badge) => <span key={badge.label} title={badge.title}>{badge.label}</span>)}
        </div>
      </header>
      <div className="cs-persona-card__body">
        {(summary || evidence || fit?.mapped) && (
          <div className="cs-persona-card__summary">
            <h4>Summary</h4>
            {summary && <p>{summary}</p>}
            {evidence && <small>{evidence}</small>}
            <AudienceFitChip fit={fit} persona={persona} />
          </div>
        )}
        <h4>Angles</h4>
        {angles.length > 0 ? (
          chips
            ? <div className="cs-persona-chips">{angles.map((angle, angleIndex) => <span key={angleIndex}>{angle}</span>)}</div>
            : <ul>{angles.map((angle, angleIndex) => <li key={angleIndex}>{angle}</li>)}</ul>
        ) : (
          <p className="cs-research-muted">No angles captured for this persona yet.</p>
        )}
        <button type="button" onClick={onOpen} className="cs-persona-full-button">View Full Persona</button>
      </div>
    </article>
  );
}

export function PersonaDialog({ persona, index, busy, onOpenChange, onRefine, models, fit }) {
  const paper = usePaperLook();
  const currency = useCurrency();
  const [refining, setRefining] = useState(false);
  const [instructions, setInstructions] = useState("");
  const name = personaName(persona, index);
  const description = typeof persona?.description === "string" ? persona.description.trim() : "";
  const evidence = adEvidenceLine(persona?.ad_evidence, currency);

  useEffect(() => {
    setRefining(false);
    setInstructions("");
  }, [index]);

  // Paper: a white dialog (fade only) with the profile as open, readable blocks.
  if (paper) {
    const badges = persona ? personaBadges(persona) : [];
    const facts = adEvidenceParts(persona?.ad_evidence, currency);
    return (
      <Dialog open={Boolean(persona)} onOpenChange={onOpenChange}>
        <DialogContent disableSlide overlayClassName="bg-black/35 backdrop-blur-[1px]" className="csp-scope csp-dialog csp-rs-dialog sm:max-w-[920px]">
          <DialogHeader className="csp-rs-dialog__head">
            {(index != null || badges.length > 0) && (
              <div className="csp-tagrow">
                {index != null && <span className="csp-tag is-accent">Persona {index + 1}</span>}
                {badges.map((badge) => (
                  <span key={badge.label} title={badge.title} className={cn("csp-tag", badge.check ? "is-good" : "is-plain")}>{badge.check && <BadgeCheck aria-hidden="true" />}{badge.label}</span>
                ))}
              </div>
            )}
            <DialogTitle>{name}</DialogTitle>
            <DialogDescription className="csp-rs-dialog__lede">{description || "Complete persona research profile"}</DialogDescription>
            {facts.length > 0 && (
              <div className="csp-tagrow">
                {facts.map((fact) => <span key={fact} className="csp-tag is-plain">{capitalize(fact)}</span>)}
              </div>
            )}
          </DialogHeader>
          {persona && (
            <div className="csp-rs-dialog__body">
              <AudienceFitBlock fit={fit} persona={persona} />
              <PersonaProfile persona={persona} />
              <div className="csp-rs-refine">
                <button type="button" onClick={() => setRefining((current) => !current)} className={cn("csp-btn csp-rs-btn", refining ? "is-quiet is-on" : "is-raised")} aria-expanded={refining}>
                  {refining ? "Cancel refine" : <><Sparkles aria-hidden="true" />Refine persona</>}
                </button>
                {refining && (
                  <div className="csp-rs-refine__form">
                    <textarea
                      value={instructions}
                      onChange={(event) => setInstructions(event.target.value)}
                      placeholder="Optional direction, such as emphasizing price sensitivity or speed"
                      rows={3}
                      className="csp-textarea"
                      aria-label="Direction for the refinement"
                    />
                    <div className="csp-models csp-rs-models">
                      <RunModelControls models={models} operations={RUN_OPERATIONS.persona} title="Model for this refinement" disabled={busy} />
                    </div>
                    <button type="button" onClick={() => onRefine(instructions)} disabled={busy} className="cs-primary-button self-start">
                      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                      {busy ? "Refining…" : "Refine Persona"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={Boolean(persona)} onOpenChange={onOpenChange}>
      <DialogContent
        disableSlide
        overlayClassName="bg-black/35 backdrop-blur-[1px]"
        className="cs-research-modal sm:max-w-[900px]"
      >
        <DialogHeader className="cs-research-modal__header cs-persona-modal__header">
          <div className="cs-persona-modal__title">
            {index != null && <span className="cs-persona-modal__number">P{index + 1}</span>}
            <DialogTitle>{name}</DialogTitle>
          </div>
          {persona && personaBadges(persona).length > 0 && (
            <div className="cs-persona-modal__badges">
              {personaBadges(persona).map((badge) => (
                <span key={badge.label} title={badge.title}>{badge.check && <BadgeCheck className="h-3 w-3" />}{badge.label}</span>
              ))}
            </div>
          )}
          <DialogDescription className={description ? "cs-persona-modal__summary" : undefined}>
            {description || "Complete persona research profile"}
          </DialogDescription>
          {evidence && <p className="cs-persona-modal__evidence">{evidence}</p>}
        </DialogHeader>
        {persona && (
          <div className="cs-research-modal__scroll">
            <AudienceFitBlock fit={fit} persona={persona} />
            <PersonaProfile persona={persona} />
            <div className="cs-persona-refine">
              <button type="button" onClick={() => setRefining((current) => !current)} className="cs-research-add-button">
                {refining ? "Cancel Refine" : "Refine Persona"}
              </button>
              {refining && (
                <div className="mt-3 space-y-3">
                  <textarea
                    value={instructions}
                    onChange={(event) => setInstructions(event.target.value)}
                    placeholder="Optional direction, such as emphasizing price sensitivity or speed"
                    rows={3}
                    className="cs-research-input"
                  />
                  <RunModelControls models={models} operations={RUN_OPERATIONS.persona} title="Model for this refinement" disabled={busy} />
                  <button type="button" onClick={() => onRefine(instructions)} disabled={busy} className="cs-primary-button">
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    {busy ? "Refining…" : "Refine Persona"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The full persona, laid out like the source app's expanded PersonaCards. */
function PersonaProfile({ persona }) {
  const paper = usePaperLook();
  const pairs = (Array.isArray(persona.problems_solutions) ? persona.problems_solutions : [])
    .map((item) => typeof item === "string" ? { problem: item, solution: "" } : { problem: item?.problem ?? "", solution: item?.solution ?? "" })
    .filter((item) => item.problem || item.solution);
  const angles = toDisplayList(persona.angles);
  const outcomes = toDisplayList(persona.angle_outcomes);
  const extra = Object.fromEntries(Object.entries(persona).filter(([key, value]) => !PERSONA_HANDLED_KEYS.has(key) && value != null && value !== ""));
  const hasEvidence = persona.evidence_for_persona && (typeof persona.evidence_for_persona !== "object" || Object.keys(persona.evidence_for_persona).length > 0);

  const profile = (
    <div className="cs-persona-profile">
      <div className="cs-persona-profile__grid">
        {PERSONA_GRID_SECTIONS.map((section) => (
          <PersonaListSection key={section.key} icon={section.icon} label={section.label} items={persona[section.key]} />
        ))}
      </div>

      {pairs.length > 0 && (
        <PersonaBlock icon={Zap} label="Problems → solutions">
          <ol className="cs-persona-pairs">
            {pairs.map((pair, index) => (
              <li key={index}>
                {pair.problem && <p><span>Problem</span>{pair.problem}</p>}
                {pair.solution && <p><span>Solution</span>{pair.solution}</p>}
              </li>
            ))}
          </ol>
        </PersonaBlock>
      )}

      {angles.length > 0 && (
        <PersonaBlock icon={Compass} label="Angles">
          <div className="cs-persona-chips">{angles.map((angle, index) => <span key={index}>{angle}</span>)}</div>
        </PersonaBlock>
      )}

      {outcomes.length > 0 && (
        <PersonaBlock icon={Trophy} label="Angle → outcomes (ad angles for this persona)">
          <ul className="cs-research-value-list">{outcomes.map((outcome, index) => <li key={index}>{outcome}</li>)}</ul>
        </PersonaBlock>
      )}

      {hasEvidence && (
        <PersonaBlock icon={FileSearch} label="Research evidence">
          <ResearchValue data={persona.evidence_for_persona} />
        </PersonaBlock>
      )}

      {Object.keys(extra).length > 0 && (
        <PersonaBlock icon={FileSearch} label="More details">
          <ResearchDetails data={extra} />
        </PersonaBlock>
      )}
    </div>
  );
  // Paper restyles the same blocks through the csp-rs-prose wrapper.
  return paper ? <div className="csp-rs-prose">{profile}</div> : profile;
}

/** Full persona profile inside the customer avatars research section. */
function renderAvatarProfile(persona) {
  return <PersonaProfile persona={persona} />;
}

function PersonaBlock({ icon: Icon, label, children }) {
  return (
    <section className="cs-persona-block">
      <h4><Icon className="h-3.5 w-3.5" aria-hidden="true" />{label}</h4>
      {children}
    </section>
  );
}

function PersonaListSection({ icon, label, items }) {
  const list = (Array.isArray(items) ? items : toDisplayList(items)).filter((item) => item != null && item !== "");
  if (list.length === 0) return null;
  return (
    <PersonaBlock icon={icon} label={label}>
      <ul className="cs-research-value-list">
        {list.map((item, index) => (
          <li key={index}>
            {item && typeof item === "object" && "emotion" in item
              ? <><strong>{item.emotion}</strong>{item.why && <span className="cs-persona-why"> {item.why}</span>}</>
              : typeof item === "object" ? <ResearchValue data={item} /> : String(item)}
          </li>
        ))}
      </ul>
    </PersonaBlock>
  );
}

export function ResearchIntelRow({ type, title, data, icon, starred = false, guidelines, runBy }) {
  const paper = usePaperLook();
  // Sections start closed, so the page reads as a list; a star marks the ones most worth opening.
  const [open, setOpen] = useState(false);
  const [headerStuck, setHeaderStuck] = useState(false);
  const stickySentinelRef = useRef(null);
  const descriptors = researchSectionMeta(type, data);
  const lastRun = findValue(data, ["last_run", "lastRun", "generated_at", "generatedAt", "updated_at", "updatedAt"]);

  const toggle = () => setOpen((current) => !current);

  useEffect(() => {
    if (!open || !stickySentinelRef.current) {
      setHeaderStuck(false);
      return undefined;
    }

    const sentinel = stickySentinelRef.current;
    const root = findScrollParent(sentinel);
    const scrollTarget = root || window;
    let frame = null;
    const update = () => {
      frame = null;
      const rootTop = root ? root.getBoundingClientRect().top : 0;
      setHeaderStuck(sentinel.getBoundingClientRect().top <= rootTop);
    };
    const scheduleUpdate = () => {
      if (frame == null) frame = window.requestAnimationFrame(update);
    };

    update();
    scrollTarget.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      scrollTarget.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      if (frame != null) window.cancelAnimationFrame(frame);
    };
  }, [open]);

  // Paper: a white card; the heading opens the long-form body.
  if (paper) {
    return (
      <ResearchRow
        id={`rs-${type}`}
        open={open}
        onToggle={toggle}
        icon={icon ? <img src={icon} alt="" /> : null}
        title={title}
        mark={starred && <Star className="csp-rs-row__star" fill="currentColor" aria-label="Recommended" />}
        facts={(descriptors.length > 0 || lastRun) && (
          <span className="csp-rs-row__facts">
            {descriptors.map((item, itemIndex) => <span className="csp-tag is-plain" key={`${item}-${itemIndex}`}>{item}</span>)}
            {lastRun && <span className="csp-rs-row__when">Last run {formatDate(lastRun)}{runBy && <>{" "}<RunBy uid={runBy.uid} auto={runBy.auto} /></>}</span>}
          </span>
        )}
      >
        <ResearchSectionBody type={type} data={data} renderPersona={renderAvatarProfile} guidelines={guidelines} />
      </ResearchRow>
    );
  }

  return (
    <article className={`cs-research-intel ${open ? "is-open" : ""} ${headerStuck ? "is-stuck" : ""}`}>
      <span ref={stickySentinelRef} className="cs-research-sticky-sentinel" aria-hidden="true" />
      <button type="button" onClick={toggle} className="cs-research-intel__header" aria-expanded={open}>
        <div>
          <h3 className="flex items-center gap-2">{icon && <img src={icon} alt="" aria-hidden="true" className="h-5 w-5 shrink-0" />}{title}{starred && <Star className="h-4 w-4 shrink-0" style={{ color: "#d98a12" }} fill="currentColor" aria-label="Recommended" />}</h3>
          <p>
            {descriptors.length > 0 && <span>{descriptors.join(" · ")}</span>}
            {lastRun && <span>Last Run: {formatDate(lastRun)}{runBy && <>{" "}<RunBy uid={runBy.uid} auto={runBy.auto} /></>}</span>}
          </p>
        </div>
        <span className="cs-research-intel__toggle"><Plus className="h-5 w-5" /></span>
      </button>
      {open && (
        <div className="cs-research-intel__body">
          <ResearchSectionBody type={type} data={data} renderPersona={renderAvatarProfile} guidelines={guidelines} />
        </div>
      )}
    </article>
  );
}

function ResearchDetails({ data, exclude = new Set() }) {
  const entries = objectEntries(data).filter(([key]) => !exclude.has(key));
  if (entries.length === 0) return <ResearchValue data={data} />;

  return (
    <div className="cs-research-details">
      {entries.map(([key, value]) => (
        <section key={key} className="cs-research-detail-section">
          <h4>{humanize(key)}</h4>
          <ResearchValue data={value} />
        </section>
      ))}
    </div>
  );
}

function ResearchValue({ data }) {
  if (data == null || data === "") return <p className="cs-research-muted">—</p>;
  if (typeof data === "string" && /^https:\/\/(?:www\.)?reddit\.com\/r\//i.test(data)) {
    return <a href={data} target="_blank" rel="noopener noreferrer" className="break-words text-orange-600 underline">{data}</a>;
  }
  if (typeof data !== "object") return <p className="whitespace-pre-wrap break-words">{String(data)}</p>;

  if (Array.isArray(data)) {
    if (data.length === 0) return <p className="cs-research-muted">None captured</p>;
    return (
      <ul className="cs-research-value-list">
        {data.map((item, index) => (
          <li key={index}>{typeof item === "object" && item !== null ? <ResearchValue data={item} /> : String(item)}</li>
        ))}
      </ul>
    );
  }

  return (
    <div className="cs-research-nested">
      {Object.entries(data).map(([key, value]) => (
        <div key={key}>
          <h5>{humanize(key)}</h5>
          <ResearchValue data={value} />
        </div>
      ))}
    </div>
  );
}

function objectEntries(data) {
  if (data && typeof data === "object" && !Array.isArray(data)) return Object.entries(data);
  return [["details", data]];
}

function findValue(data, keys) {
  if (!data || typeof data !== "object") return undefined;
  const normalized = new Set(keys.map((key) => key.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const match = Object.entries(data).find(([key]) => normalized.has(key.toLowerCase().replace(/[^a-z0-9]/g, "")));
  return match?.[1];
}

function toDisplayList(value) {
  if (Array.isArray(value)) return value.map((item) => typeof item === "string" ? item : item?.name || item?.title || JSON.stringify(item));
  if (typeof value === "string") return value.split(/\n+/).map((item) => item.replace(/^[-•]\s*/, "").trim()).filter(Boolean);
  if (value && typeof value === "object") return Object.values(value).map(String);
  return [];
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }).format(date);
}

function isActiveJob(job) {
  return Boolean(job && (job.status == null || job.status === "queued" || job.status === "running"));
}

function findScrollParent(node) {
  let parent = node.parentElement;
  while (parent) {
    const { overflowY } = window.getComputedStyle(parent);
    if (/(auto|scroll|overlay)/.test(overflowY)) return parent;
    parent = parent.parentElement;
  }
  return null;
}

ResearchView.propTypes = { ctx: PropTypes.object.isRequired };
PersonaCard.propTypes = {
  persona: PropTypes.object.isRequired,
  index: PropTypes.number.isRequired,
  orange: PropTypes.bool,
  fit: PropTypes.object,
  onOpen: PropTypes.func.isRequired,
  chips: PropTypes.bool,
};
PersonaDialog.propTypes = {
  models: PropTypes.object.isRequired,
  persona: PropTypes.object,
  index: PropTypes.number,
  busy: PropTypes.bool,
  fit: PropTypes.object,
  onOpenChange: PropTypes.func.isRequired,
  onRefine: PropTypes.func.isRequired,
};
PersonaProfile.propTypes = { persona: PropTypes.object.isRequired };
PersonaBlock.propTypes = { icon: PropTypes.elementType.isRequired, label: PropTypes.string.isRequired, children: PropTypes.node };
PersonaListSection.propTypes = { icon: PropTypes.elementType.isRequired, label: PropTypes.string.isRequired, items: PropTypes.any };
ResearchIntelRow.propTypes = { type: PropTypes.string.isRequired, title: PropTypes.string.isRequired, data: PropTypes.any, icon: PropTypes.string, starred: PropTypes.bool, guidelines: PropTypes.object, runBy: PropTypes.object };
ResearchDetails.propTypes = { data: PropTypes.any, exclude: PropTypes.instanceOf(Set) };
ResearchValue.propTypes = { data: PropTypes.any };
