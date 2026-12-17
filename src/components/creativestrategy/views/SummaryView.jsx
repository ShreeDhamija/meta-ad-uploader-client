// Summary — the most useful part of every tab on one page. Each section is the
// component its own tab uses (same look, drawers and actions), given a short
// slice of that tab's data; the heading's button opens the full tab.
// Replaces the old Accounts tab, so linking more Meta accounts lives here too.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { ArrowRight, Box, ChevronLeft, ChevronRight, CirclePlus, Layers } from "../icons";
import { toast } from "@/components/ui/toast";
import FacebookReauthDialog from "@/components/FacebookReauthDialog";
import { creativeApi } from "@/lib/creativeApi";
import redditIcon from "@/assets/icons/signup/reddit.svg";
import { CsScrollArea, EmptyState, ViewLoading } from "../ui";
import { useJobs } from "../JobsContext";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { AdMediaProvider } from "../meta-media";
import { KpiContext, useKpi } from "../kpi";
import AdCommentsSection from "./AdCommentsSection";
import AdDetailDrawer, { computeAccountAverages } from "./AdDetailDrawer";
import { PersonaCard, PersonaDialog, ResearchIntelRow } from "./ResearchView";
import { ConceptCard } from "./WeeklyView";
import PaperConceptCard from "../paper/ConceptCard";
import { LibraryCard } from "./LibraryView";
import { GenerationGrid, TextResultsGrid, toTextEntries, useGenerationHistory, versionsOf } from "./GenerateView";
import { Section, TopPerformers } from "./InsightsPerformance";
import { StrategicPatterns, TopHooksSection, deriveHooksFromAds } from "./IntelligenceView";
import { CompetitorAdCard, CompetitorAdDrawer } from "./CompetitorAds";
import { usePaperLook } from "../theme";
import { WinningOverview } from "./CreativeMetricCharts";
import "../paper/overview.css";
import { PaperSection, SectionNav, StatTiles } from "../paper/parts";
import "../paper/summary.css";

// How much of each tab the overview shows.
const CONCEPTS = 4;
const COPY_ITEMS = 5;
const STATIC_GROUPS = 6;
const BRIEFS = 4;
const COMPETITOR_ADS = 12;
const HOOKS = 5;
const PATTERNS = 3;

const isActiveJob = (job) => job.status == null || job.status === "queued" || job.status === "running";
const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);
const sentenceCase = (value) => capitalize(value.toLowerCase());
// Library persona tags are slugs cut at 40 characters (as in LibraryView).
const personaKey = (name) => String(name).toLowerCase().replace(/\s+/g, "-").slice(0, 40);
const EMPTY_SET = new Set();
// Paper look: the jump row, one entry per section of the page.
const PAPER_SECTIONS = [
  { id: "csp-sm-personas", label: "Personas" },
  { id: "csp-sm-voice", label: "Customers" },
  { id: "csp-sm-untested", label: "Untested" },
  { id: "csp-sm-concepts", label: "Concepts" },
  { id: "csp-sm-copy", label: "Copy" },
  { id: "csp-sm-statics", label: "Statics" },
  { id: "csp-sm-briefs", label: "Briefs" },
  { id: "csp-sm-insights", label: "Ads and competitors" },
];

/** One request per section: its data, whether it is still loading, and a way to reload or patch it. */
// Switching product or brand (new `deps`) drops the old data at once so the section shows
// its placeholder, not the previous product's figures; `reload` refreshes in place.
// Each section's last result this session, so reopening the tab draws at once
// while the fresh answers load. In memory only: a page reload starts empty.
const sectionCache = new Map();
const SECTION_CACHE_MAX_AGE = 30 * 60 * 1000;

function useSection(load, deps) {
  const key = JSON.stringify(deps);
  // The loader's own text tells the sections apart; the deps tell the products apart.
  const cacheKey = `${String(load)}|${key}`;
  const [state, setState] = useState(() => {
    const seen = sectionCache.get(cacheKey);
    return seen && Date.now() - seen.at < SECTION_CACHE_MAX_AGE ? { data: seen.data, loading: false, key } : { data: null, loading: true, key };
  });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let active = true;
    load()
      .then((data) => {
        sectionCache.set(cacheKey, { data, at: Date.now() });
        if (sectionCache.size > 60) sectionCache.delete(sectionCache.keys().next().value);
        if (active) setState({ data, loading: false, key });
      })
      .catch(() => { if (active) setState((current) => ({ data: current.key === key ? current.data : null, loading: false, key })); });
    return () => { active = false; };
  }, [...deps, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((update) => setState((current) => ({ ...current, data: typeof update === "function" ? update(current.data) : update })), []);
  const stale = state.key !== key;
  return { data: stale ? null : state.data, loading: stale || state.loading, reload, setData };
}

export default function SummaryView({ ctx }) {
  const { brands, brandsLoading, selectedProductId, goTo, renderHeaderActions } = ctx;
  const paper = usePaperLook();
  const [linkAccountsOpen, setLinkAccountsOpen] = useState(false);
  const linkAccountsButton = (
    <button type="button" onClick={() => setLinkAccountsOpen(true)} className="cs-primary-button cs-link-accounts-button">
      <CirclePlus className="h-4 w-4" /> Link More Accounts
    </button>
  );

  return (
    <>
      {renderHeaderActions(linkAccountsButton)}
      <FacebookReauthDialog open={linkAccountsOpen} onOpenChange={setLinkAccountsOpen} redirectState="settings" />
      {brandsLoading && brands.length === 0 ? (
        <ViewLoading label="Loading accounts from Meta…" />
      ) : brands.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No accounts with products yet"
          hint="Link a Meta ad account, then add a product to it in Products."
          action={<div className="flex flex-wrap justify-center gap-3">{linkAccountsButton}<button type="button" className={paper ? "csp-btn is-outline" : "cs-research-add-button"} onClick={() => goTo("products")}>Go to Products</button></div>}
          className="min-h-[360px] rounded-[28px]"
        />
      ) : !selectedProductId ? (
        <EmptyState icon={Box} title="No product selected" hint="Select an account and product above to see its overview." className="min-h-[360px]" />
      ) : (
        <SummaryBody key={selectedProductId} ctx={ctx} />
      )}
    </>
  );
}
SummaryView.propTypes = { ctx: PropTypes.object.isRequired };

function SummaryBody({ ctx }) {
  const { userId, selectedBrandId, selectedBrand, selectedProductId: productId, goTo } = ctx;
  const adAccountId = selectedBrand?.metaAdAccountId || null;
  const paper = usePaperLook();
  const models = useRunModels(productId);
  const { jobs: allJobs, track } = useJobs();

  // ── Data, one request per source tab ──
  const research = useSection(() => creativeApi.getResearch(productId), [productId]);
  const insights = useSection(() => creativeApi.getInsights(productId), [productId]);
  const map = useSection(() => creativeApi.getStrategyMap(productId), [productId]);
  const weekly = useSection(() => creativeApi.getWeekly(selectedBrandId), [selectedBrandId]);
  const library = useSection(() => creativeApi.getLibrary(productId).then((r) => r.items || []), [productId]);
  const statics = useSection(() => creativeApi.getGenerated(productId, 0).then((r) => r.items || []), [productId]);
  const competitors = useSection(() => creativeApi.getCompetitorAds(selectedBrandId, { sort: "score", limit: COMPETITOR_ADS, offset: 0 }).then((r) => r.items || []), [selectedBrandId]);
  const briefs = useGenerationHistory(productId, "all");
  const [fit, setFit] = useState(null);
  const [fatigue, setFatigue] = useState({ available: true, byAd: new Map() });
  useEffect(() => {
    let active = true;
    creativeApi.getAudienceFit(productId).then((r) => { if (active) setFit(r?.fit ?? null); }).catch(() => {});
    creativeApi.getFatigue(productId)
      .then((r) => { if (active) setFatigue({ available: r.available !== false, byAd: new Map((r.ads || []).map((ad) => [ad.adId, ad])) }); })
      .catch(() => { if (active) setFatigue({ available: false, byAd: new Map() }); });
    return () => { active = false; };
  }, [productId]);

  // ── Drawers ──
  const [drawerAd, setDrawerAd] = useState(null);
  const [openingAnchor, setOpeningAnchor] = useState(null);
  const [competitorAdId, setCompetitorAdId] = useState(null);

  // ── Research: personas validated by ads, Reddit sentiment ──
  const intel = research.data?.intel || {};
  const allPersonas = intel.personas?.personas || (Array.isArray(intel.personas) ? intel.personas : []);
  // Same rule as the "Validated by ads" badge on the persona card.
  const validated = allPersonas.map((persona, index) => ({ persona, index })).filter(({ persona }) => persona.source !== "ad_derived" && persona.ad_evidence);
  const [openPersona, setOpenPersona] = useState(null);
  const [refining, setRefining] = useState(false);
  const refinePersona = async (instructions) => {
    setRefining(true);
    try {
      await creativeApi.expandPersona({ productId, aiSelections: models.forRun(RUN_OPERATIONS.persona), personaIndex: openPersona, instructions: instructions || undefined });
      models.reset(RUN_OPERATIONS.persona);
      research.reload();
    } catch (error) {
      toast.error(error.message || "Couldn't refine the persona");
    } finally {
      setRefining(false);
    }
  };

  // ── Monthly Review: preset hook styles and formats this product has never run ──
  const untested = useMemo(() => {
    const strategyMap = map.data?.map;
    if (!strategyMap) return null;
    const used = (key) => new Set(strategyMap.creatives.map((c) => String(c[key] || "").toLowerCase()).filter(Boolean));
    const hooksUsed = used("hookStyle");
    const formatsUsed = used("format");
    return {
      hooks: (strategyMap.hookStyles || []).filter((value) => !hooksUsed.has(value.toLowerCase())),
      formats: (strategyMap.formats || []).filter((value) => !formatsUsed.has(value.toLowerCase())),
    };
  }, [map.data]);

  // ── Weekly Strategy: four pending concepts, this product's first ──
  // The four are fixed when the board first loads, so approving or dismissing
  // one keeps it on the page (with its new status) instead of swapping it out.
  const [conceptIds, setConceptIds] = useState(null);
  const ideas = weekly.data?.ideas;
  useEffect(() => {
    if (conceptIds || !ideas) return;
    const pending = ideas.filter((idea) => (idea.status ?? "pending") === "pending");
    const mine = pending.filter((idea) => (idea.productIds || []).includes(productId));
    const unassigned = pending.filter((idea) => !(idea.productIds || []).length);
    setConceptIds([...mine, ...unassigned].slice(0, CONCEPTS).map((idea) => idea.id));
  }, [ideas, conceptIds, productId]);
  const concepts = (conceptIds || []).map((id) => ideas?.find((idea) => idea.id === id)).filter(Boolean);
  // Every concept still waiting for review (this product's and unassigned ones), for the paper overview.
  const pendingCount = useMemo(() => (ideas || []).filter((idea) => (idea.status ?? "pending") === "pending"
    && (!(idea.productIds || []).length || idea.productIds.includes(productId))).length, [ideas, productId]);
  const [updating, setUpdating] = useState(null);
  const [startingBrief, setStartingBrief] = useState(null);
  const [startingStatic, setStartingStatic] = useState(null);
  const conceptJobs = Object.values(allJobs).filter((job) => job.meta?.brandId === selectedBrandId && (job.ideaId || job.meta?.ideaId)
    && (job.meta?.kind === "weekly_brief" || job.meta?.kind === "generate_ad"));
  const runningFor = (kind) => new Set(conceptJobs.filter((job) => job.meta?.kind === kind && isActiveJob(job)).map((job) => job.ideaId || job.meta?.ideaId));
  const briefing = runningFor("weekly_brief");
  if (startingBrief) briefing.add(startingBrief);
  const generatingStatics = runningFor("generate_ad");
  if (startingStatic) generatingStatics.add(startingStatic);
  const conceptAction = async (key, work) => {
    setUpdating(key);
    try { await work(); weekly.reload(); } catch (error) { toast.error(error.message || "That didn't work"); } finally { setUpdating(null); }
  };
  const approve = (id) => conceptAction(`${id}:approved`, () => creativeApi.approveIdea(id));
  const updateStatus = (id, status) => conceptAction(`${id}:${status}`, () => creativeApi.setIdeaStatus(id, status));
  const makeBrief = async (id) => {
    setStartingBrief(id);
    try {
      const { jobId } = await creativeApi.generateBrief(id, productId, models.forRun(RUN_OPERATIONS.weeklyBrief));
      track(jobId, { kind: "weekly_brief", brandId: selectedBrandId, ideaId: id });
    } catch (error) { toast.error(error.message || "The brief didn't start"); } finally { setStartingBrief(null); }
  };
  const makeStatic = async (id) => {
    setStartingStatic(id);
    try {
      const { jobId, productId: madeFor } = await creativeApi.generateIdeaStatic(id, productId, models.forRun(RUN_OPERATIONS.weeklyStatic));
      track(jobId, { kind: "generate_ad", brandId: selectedBrandId, productId: madeFor, ideaId: id });
    } catch (error) { toast.error(error.message || "The static didn't start"); } finally { setStartingStatic(null); }
  };
  const openAnchor = async (adId, ideaId) => {
    if (!adId || openingAnchor) return;
    setOpeningAnchor(ideaId);
    try {
      const { ad } = await creativeApi.getInsightAd(productId, adId);
      setDrawerAd(ad);
    } catch (error) {
      toast.error(error.message || "Couldn't load that ad");
    } finally {
      setOpeningAnchor(null);
    }
  };

  // ── Library: five headlines and five primary texts, approved first, then newest ──
  const copy = useMemo(() => {
    const items = library.data || [];
    const time = (item) => new Date(item.createdAt).getTime() || 0;
    const pick = (type) => items.filter((item) => item.itemType === type && item.status !== "archived")
      .sort((a, b) => Number(b.status === "approved") - Number(a.status === "approved") || time(b) - time(a))
      .slice(0, COPY_ITEMS);
    return { headline: pick("headline"), primary_text: pick("primary_text") };
  }, [library.data]);
  // Headlines and primary texts in the Library that are not archived, for the paper overview.
  const copyCount = useMemo(() => (library.data || []).filter((item) => (item.itemType === "headline" || item.itemType === "primary_text") && item.status !== "archived").length, [library.data]);
  const personaLabels = useMemo(() => new Map(allPersonas.map((persona) => persona.name || persona.label).filter(Boolean).map((name) => [personaKey(name), name])), [allPersonas]);
  const [libraryUpdating, setLibraryUpdating] = useState(null);
  const setLibraryStatus = async (id, status) => {
    setLibraryUpdating(`${id}:${status}`);
    try {
      await creativeApi.setLibraryStatus(id, status);
      library.setData((items) => (items || []).map((item) => (item.id === id ? { ...item, status } : item)));
    } catch (error) {
      toast.error(error.message || "Couldn't update that");
    } finally {
      setLibraryUpdating(null);
    }
  };

  // ── Generate: the latest statics (whole pairs) and briefs ──
  const staticItems = useMemo(() => {
    const groups = [];
    for (const item of statics.data || []) {
      const key = item.briefMeta?.pair_id || item.id;
      const group = groups.find((entry) => entry.key === key);
      if (group) group.items.push(item);
      else if (groups.length < STATIC_GROUPS) groups.push({ key, items: [item] });
    }
    return groups.flatMap((group) => group.items);
  }, [statics.data]);
  const [versionPick, setVersionPick] = useState({});
  const pickVersion = useCallback((adId, versionId) => setVersionPick((current) => ({ ...current, [adId]: versionId })), []);
  const rate = async (id, rating, note) => {
    try {
      if (rating) await creativeApi.rateGenerated(id, rating, note); else await creativeApi.unrateGenerated(id);
      const patch = rating ? { myRating: rating, ...(note !== undefined ? { myNote: note || null } : {}) } : { myRating: null, myNote: null };
      statics.setData((items) => (items || []).map((item) => ({
        ...item,
        ...(item.id === id ? patch : {}),
        ...(item.versions ? { versions: item.versions.map((version) => (version.id === id ? { ...version, ...patch } : version)) } : {}),
      })));
      return true;
    } catch (error) { toast.error(error.message || "Couldn't save that"); return false; }
  };
  const editJobs = Object.values(allJobs).filter((job) => (job.type || job.meta?.kind) === "edit_ad" && job.meta?.productId === productId);
  const adOfVersion = (versionId) => (statics.data || []).find((item) => versionsOf(item).some((version) => version.id === versionId))?.id;
  const editingAds = new Set(editJobs.filter(isActiveJob).map((job) => adOfVersion(job.adId)).filter(Boolean));
  const requestEdit = async (item, version, note, includePair) => {
    try {
      const { jobId, twin } = await creativeApi.editGenerated(version.id, note, includePair);
      const meta = { kind: "edit_ad", brandId: selectedBrandId, productId };
      track(jobId, meta, { adId: version.id });
      if (twin?.jobId) track(twin.jobId, meta, { adId: twin.adId });
      return true;
    } catch (error) { toast.error(error.message || "The edit didn't start"); return false; }
  };
  const briefEntries = useMemo(() => toTextEntries(briefs.batches).slice(0, BRIEFS), [briefs.batches]);
  const openGenerate = (mode) => {
    try { localStorage.setItem(`cs-generate-mode:${userId}`, mode); } catch { /* Generate keeps its last mode. */ }
    goTo("generate");
  };

  // A concept's brief or static, or a static's edit, finished: reload what it changed.
  const runningKey = [...conceptJobs, ...editJobs].filter(isActiveJob).map((job) => job.id).sort().join(",");
  const lastRunning = useRef(runningKey);
  useEffect(() => {
    if (lastRunning.current === runningKey) return;
    const finished = lastRunning.current.split(",").filter((id) => id && !runningKey.split(",").includes(id));
    lastRunning.current = runningKey;
    if (!finished.length) return;
    weekly.reload();
    statics.reload();
  }, [runningKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Insights: top ads, top hooks, most common patterns ──
  const ads = insights.data?.ads || [];
  const audit = insights.data?.audit || {};
  const goal = insights.data?.goal;
  const accountKpi = useKpi();
  const kpi = goal ? (goal.mode === "roas" ? "roas" : "cpa") : accountKpi;
  const topHooks = useMemo(() => deriveHooksFromAds(ads, audit.top_hooks), [ads, audit.top_hooks]);
  const patterns = useMemo(() => (Array.isArray(audit.patterns) ? [...audit.patterns].sort((x, y) =>
    ((y.spend_pct || 0) * 0.6 + (y.ad_count || 0) * 4) - ((x.spend_pct || 0) * 0.6 + (x.ad_count || 0) * 4)) : []), [audit.patterns]);
  const hookTextById = new Map(topHooks.map((hook) => [hook.adId, hook.hookText]));
  const openAd = (ad, openedFrom = "ad") => setDrawerAd({ ...ad, openedFrom, hookText: ad.hookText || hookTextById.get(ad.adId) || ad.firstSpokenSentence || ad.firstOverlayHeadline || ad.headlineText || "" });
  const trendingAds = insights.data?.trending?.trending_ads || [];

  // ── Pieces both looks share ──
  const personaCards = validated.map(({ persona, index }, position) => (
    <PersonaCard key={index} persona={persona} index={index} orange={position % 2 === 1} fit={fit} onOpen={() => setOpenPersona(index)} chips />
  ));
  const redditRow = intel.reddit_sentiment
    ? <ResearchIntelRow type="reddit_sentiment" title="Reddit sentiment" icon={redditIcon} data={intel.reddit_sentiment} runBy={research.data?.lastRunBy || null} />
    : <SectionState loading={research.loading} empty note="No Reddit sentiment yet. It comes from Research." />;
  const untestedRows = untested ? [["Hook styles", untested.hooks], ["Formats", untested.formats]].filter(([, values]) => values.length) : [];
  const untestedEmpty = !untested || (!untested.hooks.length && !untested.formats.length);
  const untestedNote = untested ? "Every hook style and format on the list has been tried." : "Run Insights to see which hook styles and formats this product hasn't tried.";
  const ConceptCardForLook = paper ? PaperConceptCard : ConceptCard;
  // Two columns, filled left to right.
  const conceptColumns = [concepts.filter((_, i) => i % 2 === 0), concepts.filter((_, i) => i % 2 === 1)].map((column) => column.map((idea) => (
    <ConceptCardForLook
      key={idea.id}
      idea={idea}
      brief={idea.sourceEvidence?.brief_copy}
      briefing={briefing}
      generatingStatics={generatingStatics}
      updating={updating}
      approve={approve}
      updateStatus={updateStatus}
      makeBrief={makeBrief}
      makeStatic={makeStatic}
      openAnchor={openAnchor}
      openingAnchor={openingAnchor}
      adAccountId={adAccountId}
    />
  )));
  const copyColumns = (
    <>
      <CopySwitcher title="Headlines" items={copy.headline} updating={libraryUpdating} setStatus={setLibraryStatus} personaLabels={personaLabels} />
      <CopySwitcher title="Primary Text" items={copy.primary_text} updating={libraryUpdating} setStatus={setLibraryStatus} personaLabels={personaLabels} />
    </>
  );
  const staticsGrid = (
    <GenerationGrid items={staticItems} rate={rate} selecting={false} selected={EMPTY_SET} toggle={() => {}} disabled={false}
      pick={versionPick} setPick={pickVersion} onEdit={requestEdit} editing={editingAds} />
  );
  const briefsGrid = <TextResultsGrid entries={briefEntries} />;
  const insightsParts = (
    <>
      <SectionState loading={insights.loading} empty={!ads.length && !trendingAds.length} note="No analyzed ads yet. Run Analysis in Insights.">
        <TopPerformers ads={ads} trending={trendingAds} onOpenAd={openAd} kpi={kpi} fatigue={fatigue.byAd} fatigueAvailable={fatigue.available} />
      </SectionState>
      {competitors.data?.length > 0 && <CompetitorStrip ads={competitors.data} clientId={selectedBrandId} productId={productId} onOpen={setCompetitorAdId} onAll={() => goTo("inspiration")} />}
      {topHooks.length > 0 && <TopHooksSection hooks={topHooks.slice(0, HOOKS)} onOpenAd={openAd} />}
      {patterns.length > 0 && <StrategicPatterns patterns={patterns.slice(0, PATTERNS)} ads={ads} onOpenAd={openAd} />}
    </>
  );
  const overlays = (
    <>
      <PersonaDialog
        models={models}
        fit={fit}
        persona={openPersona == null ? null : allPersonas[openPersona]}
        index={openPersona}
        busy={refining}
        onOpenChange={(open) => !open && setOpenPersona(null)}
        onRefine={refinePersona}
      />
      <AdDetailDrawer
        ad={drawerAd}
        onClose={() => setDrawerAd(null)}
        averages={computeAccountAverages(ads)}
        productId={productId}
        adAccountId={adAccountId}
        sourceAd={drawerAd ? ads.find((row) => row.adId === drawerAd.adId) || drawerAd : null}
      />
      <CompetitorAdDrawer adId={competitorAdId} clientId={selectedBrandId} productId={productId} onClose={() => setCompetitorAdId(null)} onChanged={competitors.reload} />
    </>
  );

  // Paper: a few headline numbers, a jump row, then one section per tab on the canvas.
  if (paper) {
    const open = (label, onOpen) => (
      <button type="button" onClick={onOpen} className="csp-btn is-quiet is-small">{label} <ArrowRight aria-hidden="true" /></button>
    );
    const figure = (loading, value) => (loading && !value ? <span className="csp-skel csp-sm-figure" aria-label="Loading" /> : value);
    return (
      <AdMediaProvider productId={productId}>
      <KpiContext.Provider value={kpi}>
      <div className="csp-sm">
        {/* What the ads say is working, with the ads themselves beside it. */}
        {map.data?.map && (
          <WinningOverview
            map={map.data.map} media={map.data.media || {}}
            onOpenAd={(adId) => openAnchor(adId, adId)} openingAd={openingAnchor}
            actions={open("Open Insights", () => goTo("intelligence"))}
          />
        )}
        <StatTiles items={[
          ["Validated personas", figure(research.loading, validated.length)],
          ["Concepts to review", figure(weekly.loading, pendingCount)],
          ["Untested hooks and formats", figure(map.loading, untested ? untested.hooks.length + untested.formats.length : 0)],
          ["Copy suggestions", figure(library.loading, copyCount)],
          ["Ads analyzed", figure(insights.loading, ads.length)],
        ]} />

        <div className="csp-toolbar">
          <SectionNav items={PAPER_SECTIONS} label="Summary sections" />
        </div>

        <div className="csp-sections">
          <PaperSection
            id="csp-sm-personas"
            title="Personas validated by ads"
            description="Research personas your live ads already speak to."
            actions={<>
              {validated.length > 0 && <span className="csp-muted">{validated.length} persona{validated.length === 1 ? "" : "s"}</span>}
              {open("Open Research", () => goTo("research"))}
            </>}
          >
            <SectionState loading={research.loading} empty={!validated.length} note="No persona is validated by ads yet. Run Insights, then Research: personas whose ads are live get this tag.">
              <div className="csp-sm-personas">{personaCards}</div>
            </SectionState>
          </PaperSection>

          <PaperSection
            id="csp-sm-voice"
            title="What customers say"
            description="Reddit sentiment and the comments under your own ads. Open a row to read it."
            actions={open("Open Research", () => goTo("research"))}
          >
            <div className="csp-sm-rows">
              {redditRow}
              <AdCommentsSection productId={productId} />
            </div>
          </PaperSection>

          <PaperSection
            id="csp-sm-untested"
            title="Untested hooks and formats"
            description="Preset hook styles and formats this product has never run."
            actions={open("Open Monthly Review", () => goTo("monthly"))}
          >
            <SectionState loading={map.loading} empty={untestedEmpty} note={untestedNote}>
              <div className="csp-card csp-sm-untested">
                {untestedRows.map(([label, values]) => (
                  <div key={label}>
                    <h3 className="csp-subhead">{label} <span>{values.length}</span></h3>
                    <div className="csp-tagrow">{values.map((value) => <span key={value} className="csp-tag">{capitalize(value)}</span>)}</div>
                  </div>
                ))}
              </div>
            </SectionState>
          </PaperSection>

          <PaperSection
            id="csp-sm-concepts"
            title="Weekly ideas"
            description="Waiting for your review. Approve or dismiss a concept, or turn it into a brief."
            actions={<>
              {concepts.length > 0 && <span className="csp-muted">{concepts.length} of {Math.max(pendingCount, concepts.length)} to review</span>}
              {open("Open Weekly Ideas", () => goTo("weekly"))}
            </>}
          >
            <SectionState loading={weekly.loading} empty={!concepts.length} note="No concepts waiting for review. A fresh set lands every Monday, or run it from Weekly Ideas.">
              <div className="csp-masonry csp-sm-concepts">
                {conceptColumns.map((column, columnIndex) => <div key={columnIndex} className="csp-masonry__col">{column}</div>)}
              </div>
            </SectionState>
          </PaperSection>

          <PaperSection
            id="csp-sm-copy"
            title="Suggested headlines and primary text"
            description="Approved copy first, then the newest. Use the arrows to flip through."
            actions={open("Open Library", () => goTo("library"))}
          >
            <SectionState loading={library.loading} empty={!copy.headline.length && !copy.primary_text.length} note="No headlines or primary text yet. Generate them in the Library.">
              <div className="csp-sm-copy">{copyColumns}</div>
            </SectionState>
          </PaperSection>

          <PaperSection
            id="csp-sm-statics"
            title="Generated statics"
            description="The latest statics for this product. Open one to see it full size, rate it or ask for an edit."
            actions={open("Open Generate", () => openGenerate("statics"))}
          >
            <SectionState loading={statics.loading} empty={!staticItems.length} note="No statics generated for this product yet.">
              {staticsGrid}
            </SectionState>
          </PaperSection>

          <PaperSection
            id="csp-sm-briefs"
            title="Briefs and scripts"
            description="The latest briefs and scripts. Open one to read it in full."
            actions={open("Open Generate", () => openGenerate("briefs"))}
          >
            <SectionState loading={briefs.loading && !briefs.batches.length} empty={!briefEntries.length} note="No briefs or scripts for this product yet.">
              {briefsGrid}
            </SectionState>
          </PaperSection>

          <PaperSection
            id="csp-sm-insights"
            title="From your ads and competitors"
            description="Your top ads, the strongest competitor ads, the hooks behind your spend and the patterns you use most."
            actions={open("Open Insights", () => goTo("intelligence"))}
          >
            <div className="csp-sm-sub">{insightsParts}</div>
          </PaperSection>
        </div>

        {overlays}
      </div>
      </KpiContext.Provider>
      </AdMediaProvider>
    );
  }

  return (
    <AdMediaProvider productId={productId}>
    <KpiContext.Provider value={kpi}>
    <div className="cs-summary space-y-9">
      <section>
        <SummaryHeading title="Personas validated by ads" count={validated.length || null} openLabel="Open Research" onOpen={() => goTo("research")} />
        <SectionState loading={research.loading} empty={!validated.length} note="No persona is validated by ads yet. Run Insights, then Research: personas whose ads are live get this tag.">
          <div className="cs-persona-grid is-three">
            {personaCards}
          </div>
        </SectionState>
      </section>

      <section>
        <SummaryHeading title="What customers say" openLabel="Open Research" onOpen={() => goTo("research")} />
        <div className="cs-research-intel-list">
          {redditRow}
          <AdCommentsSection productId={productId} />
        </div>
      </section>

      <section>
        <SummaryHeading title="Untested hooks and formats" openLabel="Open Monthly Review" onOpen={() => goTo("monthly")} />
        <SectionState loading={map.loading} empty={untestedEmpty} note={untestedNote}>
          <div className="cs-ov-untested">
            {untestedRows.map(([label, values]) => (
              <div key={label} className="cs-ov-untested__row">
                <h3>{label} <span>{values.length}</span></h3>
                <div className="flex flex-wrap gap-2">{values.map((value) => <span key={value} className="cs-weekly-pill">{capitalize(value)}</span>)}</div>
              </div>
            ))}
          </div>
        </SectionState>
      </section>

      <section>
        <SummaryHeading title="Weekly ideas" count={concepts.length || null} openLabel="Open Weekly Ideas" onOpen={() => goTo("weekly")} />
        <SectionState loading={weekly.loading} empty={!concepts.length} note="No concepts waiting for review. A fresh set lands every Monday, or run it from Weekly Ideas.">
          <div className="cs-weekly-grid">
            {conceptColumns.map((column, columnIndex) => (
              <div key={columnIndex} className="cs-weekly-grid__column">
                {column}
              </div>
            ))}
          </div>
        </SectionState>
      </section>

      <section>
        <SummaryHeading title="Suggested headlines and primary text" openLabel="Open Library" onOpen={() => goTo("library")} />
        <SectionState loading={library.loading} empty={!copy.headline.length && !copy.primary_text.length} note="No headlines or primary text yet. Generate them in the Library.">
          <div className="grid gap-5 md:grid-cols-2">
            {copyColumns}
          </div>
        </SectionState>
      </section>

      <section>
        <SummaryHeading title="Generated statics" openLabel="Open Generate" onOpen={() => openGenerate("statics")} />
        <SectionState loading={statics.loading} empty={!staticItems.length} note="No statics generated for this product yet.">
          {staticsGrid}
        </SectionState>
      </section>

      <section>
        <SummaryHeading title="Briefs and scripts" openLabel="Open Generate" onOpen={() => openGenerate("briefs")} />
        <SectionState loading={briefs.loading && !briefs.batches.length} empty={!briefEntries.length} note="No briefs or scripts for this product yet.">
          {briefsGrid}
        </SectionState>
      </section>

      <section className="space-y-5">
        <SummaryHeading title="From your ads and competitors" openLabel="Open Insights" onOpen={() => goTo("intelligence")} />
        {insightsParts}
      </section>

      {overlays}
    </div>
    </KpiContext.Provider>
    </AdMediaProvider>
  );
}
SummaryBody.propTypes = { ctx: PropTypes.object.isRequired };

/** A section's title (with an optional count) and the button to its full tab. */
function SummaryHeading({ title, count = null, openLabel, onOpen }) {
  return (
    <div className="cs-research-section-heading">
      <div className="flex items-center gap-2">
        <h2>{title}</h2>
        {count != null && <span>{count}</span>}
      </div>
      <button type="button" onClick={onOpen} className="cs-research-add-button">{openLabel} <ArrowRight className="h-3.5 w-3.5" /></button>
    </div>
  );
}
SummaryHeading.propTypes = { title: PropTypes.string.isRequired, count: PropTypes.number, openLabel: PropTypes.string.isRequired, onOpen: PropTypes.func.isRequired };

/** Spinner while the section loads, a short note when it has nothing, else the section. */
function SectionState({ loading, empty, note, children = null }) {
  const paper = usePaperLook();
  if (paper) {
    // Paper: quiet placeholder lines while loading, a soft note when there is nothing.
    if (loading && empty) {
      return (
        <div className="csp-sm-loading" role="status" aria-busy="true" aria-label="Loading">
          <span className="csp-skel" style={{ width: "36%", height: 18 }} />
          <span className="csp-skel" style={{ width: "82%", height: 13 }} />
          <span className="csp-skel" style={{ width: "58%", height: 13 }} />
        </div>
      );
    }
    if (empty) return <p className="csp-sm-note">{note}</p>;
    return children;
  }
  if (loading && empty) return <ViewLoading className="cs-ov-empty py-8" />;
  if (empty) return <p className="cs-ov-empty">{note}</p>;
  return children;
}
SectionState.propTypes = { loading: PropTypes.bool, empty: PropTypes.bool, note: PropTypes.string.isRequired, children: PropTypes.node };

/** A Library column that shows one card at a time, with arrows to switch. */
function CopySwitcher({ title, items, updating, setStatus, personaLabels }) {
  const [index, setIndex] = useState(0);
  const count = items.length;
  const shown = count ? Math.min(index, count - 1) : 0;
  const item = items[shown];
  const step = (direction) => setIndex((shown + direction + count) % count);
  const paper = usePaperLook();
  const card = item && (
    <LibraryCard key={item.id} item={item} updating={updating} setStatus={setStatus} personaLabels={personaLabels}
      selectable={false} picked={false} pickDisabled={false} onTogglePick={() => {}} />
  );
  // Paper: the title and arrows sit on the canvas above one white card.
  if (paper) {
    return (
      <section className="csp-sm-copy__col" aria-label={title}>
        <header className="csp-sm-copy__head">
          <h3>{sentenceCase(title)}</h3>
          {count > 0 && <span className="csp-muted" aria-live="polite">{shown + 1} of {count}</span>}
          {count > 1 && (
            <div className="csp-sm-copy__arrows">
              <button type="button" onClick={() => step(-1)} aria-label={`Previous ${title.toLowerCase()}`} className="cs-top-arrow"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" onClick={() => step(1)} aria-label={`Next ${title.toLowerCase()}`} className="cs-top-arrow"><ChevronRight className="h-4 w-4" /></button>
            </div>
          )}
        </header>
        {card || <p className="csp-sm-note">No {title.toLowerCase()} yet.</p>}
      </section>
    );
  }
  return (
    <section className="cs-library-column cs-ov-copy">
      <div className="cs-library-column__header cs-ov-copy__header">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-[#3b170b]">{title}</h2>
          {count > 0 && <span className="cs-library-count">{shown + 1} / {count}</span>}
        </div>
        {count > 1 && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => step(-1)} aria-label={`Previous ${title.toLowerCase()}`} className="cs-top-arrow"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" onClick={() => step(1)} aria-label={`Next ${title.toLowerCase()}`} className="cs-top-arrow"><ChevronRight className="h-4 w-4" /></button>
          </div>
        )}
      </div>
      <div className="cs-library-column__body">
        {item ? card : <p className="cs-ov-empty">No {title.toLowerCase()} yet.</p>}
      </div>
    </section>
  );
}
CopySwitcher.propTypes = { title: PropTypes.string.isRequired, items: PropTypes.array.isRequired, updating: PropTypes.string, setStatus: PropTypes.func.isRequired, personaLabels: PropTypes.instanceOf(Map).isRequired };

/** Tracked brands' strongest ads, in the same scrolling strip as Top performers (no filters). */
function CompetitorStrip({ ads, clientId, productId, onOpen, onAll }) {
  const paper = usePaperLook();
  const stripRef = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const update = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [update, ads.length]);
  const scroll = (direction) => {
    const el = stripRef.current;
    if (el) el.scrollBy({ left: direction * Math.max(el.clientWidth - 220, 220), behavior: "smooth" });
  };
  return (
    <Section
      title="Competitor ads"
      noDivider
      actions={(
        <div className="flex items-center gap-2">
          <button type="button" onClick={onAll} className={paper ? "csp-btn is-quiet is-small" : "cs-top-summary underline-offset-2 hover:underline"}>Strongest {ads.length} · see all in Competitors</button>
          <button type="button" onClick={() => scroll(-1)} disabled={!edges.left} aria-label="Scroll left" className="cs-top-arrow"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" onClick={() => scroll(1)} disabled={!edges.right} aria-label="Scroll right" className="cs-top-arrow"><ChevronRight className="h-4 w-4" /></button>
        </div>
      )}
    >
      <CsScrollArea axis="x" viewportClassName="cs-top-strip-viewport" viewportRef={stripRef} viewportProps={{ onScroll: update }}>
        <div className="cs-top-strip">
          {ads.map((ad) => (
            <div key={ad.id} className={paper ? "csp-sm-comp" : "cs-ov-comp-item"}>
              <CompetitorAdCard ad={ad} onOpen={(item) => onOpen(item.id)} clientId={clientId} productId={productId} />
            </div>
          ))}
        </div>
      </CsScrollArea>
    </Section>
  );
}
CompetitorStrip.propTypes = { ads: PropTypes.array.isRequired, clientId: PropTypes.string.isRequired, productId: PropTypes.string, onOpen: PropTypes.func.isRequired, onAll: PropTypes.func.isRequired };
