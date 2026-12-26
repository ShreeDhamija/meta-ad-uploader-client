// Creative-strategy module shell. Navigation, global account/product context,
// page headings, and cross-workflow status controls are shared here.
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppData } from "@/lib/AppContext";
import { useAuth } from "@/lib/AuthContext";
import { creativeApi } from "@/lib/creativeApi";
import { saveSettings } from "@/lib/saveSettings";
import useGlobalSettings from "@/lib/useGlobalSettings";
import { useIntercom } from "@/lib/useIntercom";
import { cn } from "@/lib/utils";
import { BookOpen, Box, CalendarRange, FlaskConical, LayoutDashboard, SearchCheck, Sparkles, Zap } from "./icons";
import { Binoculars, Lamp } from "@mynaui/icons-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Toaster } from "@/components/ui/toast";
import { createPortal } from "react-dom";
import { useBlocker, useNavigate, useSearchParams } from "react-router-dom";
import CostTracker from "./CostTracker";
import CreativeStrategyOnboarding from "./CreativeStrategyOnboarding";
import "./creative-strategy.css";
import "./paper/paper.css";
import "./paper/dark.css";
import "./paper/dark-neon.css";
import "./paper/tools.css";
import LookTools, { useLookTools } from "./paper/LookTools";
import PaperSidebar from "./paper/PaperSidebar";
import { DarkToggle, useCsBackdrop, useCsDark, useCsGlow, useCsLook } from "./theme";
import { JobsProvider } from "./JobsContext";
import JobsIndicator from "./JobsIndicator";
import ComingSoon from "./views/ComingSoon";
import GenerateView from "./views/GenerateView";
import InspirationView from "./views/InspirationView";
import IntelligenceView from "./views/IntelligenceView";
import LibraryView from "./views/LibraryView";
import ProductsView from "./views/ProductsView";
import ResearchView from "./views/ResearchView";
import WeeklyView from "./views/WeeklyView";
import ModelsView from "./views/ModelsView";
import SummaryView from "./views/SummaryView";
import MonthlyReviewView from "./views/MonthlyReviewView";
import { KpiContext, kpiOfBrand } from "./kpi";
import { CurrencyContext, currencyOfBrand } from "./currency";

// Internal cost tracker: shown only to these Facebook user ids (the API enforces the same list).
const COST_TRACKER_UIDS = new Set(["10236978990363167", "10237991305022107"]);

const NAV = [
  { key: "summary", label: "Summary", icon: LayoutDashboard, group: "Workspace" },
  { key: "products", label: "Products", icon: Box, group: "Workspace" },
  { key: "intelligence", label: "Insights", icon: Zap, group: "Analyse" },
  { key: "monthly", label: "Monthly Review", icon: CalendarRange, group: "Analyse" },
  { key: "research", label: "Research", icon: SearchCheck, group: "Analyse" },
  // Other brands' ads and the user's own references (the tab key stays "inspiration").
  { key: "inspiration", label: "Competitors", icon: Binoculars, group: "Analyse" },
  { key: "library", label: "Library", icon: BookOpen, group: "Create" },
  { key: "generate", label: "Generate", icon: Sparkles, group: "Create" },
  { key: "weekly", label: "Weekly Ideas", icon: Lamp, group: "Create" },
  { key: "models", label: "AI Models", icon: FlaskConical, group: "Setup" },
];

// These tabs lay themselves out on the canvas. The rest (AI Models) sit inside one white sheet.
const PAPER_NATIVE_TABS = new Set(["weekly", "intelligence", "summary", "products", "monthly", "research", "library", "generate", "inspiration"]);

// Where each finished job's results live (job tracker → "View results").
const RESULT_TABS = {
  ingest_context: "products", analyze_ads: "intelligence", trending_creative: "intelligence",
  research: "research", ad_comments: "research", monthly_review: "monthly", generate_library: "library",
  generate_ad: "generate", edit_ad: "generate", generate_scripts: "generate", generate_brief: "generate",
  inspo_analyze: "inspiration", competitor_sync: "inspiration", competitor_analyze: "inspiration", competitor_research: "inspiration", weekly_strategy: "weekly", weekly_brief: "generate",
};
// The Generate sub-tab a generation job's results open in.
const GENERATE_MODES = { generate_ad: "statics", edit_ad: "statics", generate_scripts: "scripts", generate_brief: "briefs", weekly_brief: "briefs" };
const resultTabFor = (job) => (job?.only === "winners" ? "monthly" : RESULT_TABS[job?.type || job?.meta?.kind] || null);

const DESCRIPTIONS = {
  models: "Choose your preferred models and compare results on the same input.",
  summary: "The most useful findings from every tab for the selected product, in one place.",
  products: "Create and manage products for the selected account.",
  intelligence: "Your top spending Meta ads broken down (hook, angle, persona, formats etc.) and reviewed for patterns. Refreshes Monday.",
  monthly: "An overview of the angles, hooks and formats your top ads cover, so the empty gaps are easy to spot.",
  research: "Who buys this product and why: personas, a brand deep dive, what competitors run, and what people are saying about your brand.",
  library: "Generate draft hooks, headlines, and primary text from personas and analyzed ads.",
  generate: "Generate static image ads, video scripts, and creative briefs from brand/product context.",
  inspiration: "Track other brands' ads and upload your own references. Their top ads are analyzed and feed research and weekly strategy.",
  weekly: "New ad concepts for this account, built from your latest ad results and research. A fresh set lands every Monday.",
};

export default function CreativeStrategyLayout() {
  const navigate = useNavigate();
  // The support chat bubble, shown here as on the Settings page.
  useIntercom(true);
  // The open tab lives in the URL (?tab=), so the browser's Back returns to the previous tab.
  const [searchParams] = useSearchParams();
  const urlTab = searchParams.get("tab");
  const { isLoggedIn, userId, userName, profilePicUrl, handleLogout } = useAuth();
  const { adAccounts, adAccountsLoading, refetchAdAccounts } = useAppData();
  const {
    loading: globalSettingsLoading,
    hasSeenCreativeStrategyOnboarding,
    setHasSeenCreativeStrategyOnboarding,
    hasSeenCreativeStrategySetupPopup,
    setHasSeenCreativeStrategySetupPopup,
  } = useGlobalSettings();
  // One-time "setup is running in the job tracker" popup after the first product.
  const showSetupPopup = !globalSettingsLoading && !hasSeenCreativeStrategySetupPopup;
  const markSetupPopupSeen = useCallback(() => {
    setHasSeenCreativeStrategySetupPopup(true);
    void saveSettings({ globalSettings: { hasSeenCreativeStrategySetupPopup: true } })
      .then(() => window.dispatchEvent(new Event("globalSettingsUpdated")))
      .catch((err) => console.error("Failed to save Creative Strategy setup popup flag:", err));
  }, [setHasSeenCreativeStrategySetupPopup]);
  // One-time, unskippable walkthrough the first time a user opens Creative Strategy.
  const showOnboarding = !globalSettingsLoading && !hasSeenCreativeStrategyOnboarding;
  const finishOnboarding = useCallback(() => {
    setHasSeenCreativeStrategyOnboarding(true);
    void saveSettings({ globalSettings: { hasSeenCreativeStrategyOnboarding: true } })
      .then(() => window.dispatchEvent(new Event("globalSettingsUpdated")))
      .catch((err) => console.error("Failed to save Creative Strategy onboarding flag:", err));
  }, [setHasSeenCreativeStrategyOnboarding]);

  const [activeTab, setActiveTab] = useState("summary");
  // Tags <body> so the page behind the app and popups rendered outside it match the canvas.
  useCsLook();
  // Dark mode; the moon button in the top bar switches it.
  const [dark, setDark] = useCsDark();
  const [tint, setTint] = useCsBackdrop();
  const lookTools = useLookTools();
  // A tab can tint the paper canvas (Insights is peach); <body> carries the tab so the page behind matches.
  useEffect(() => {
    document.body.dataset.csTab = activeTab;
    return () => { delete document.body.dataset.csTab; };
  }, [activeTab]);
  // Icon-only sidebar on wide screens (below lg it's always icon-only).
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem("cs-sidebar-collapsed") === "1"; } catch { return false; }
  });
  const toggleCollapsed = () => setCollapsed((current) => {
    try { localStorage.setItem("cs-sidebar-collapsed", current ? "0" : "1"); } catch { /* Keep session state. */ }
    return !current;
  });
  // Below Tailwind's lg breakpoint the sidebar is always icon-only.
  const [narrowScreen, setNarrowScreen] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const update = () => setNarrowScreen(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const compactSidebar = collapsed || narrowScreen;
  // Unsaved edits, by source (e.g. brand guidelines). Leaving the tab, switching
  // account/product, navigating away or closing the page asks first.
  const unsavedRef = useRef(new Map());
  const unsavedMessage = () => [...unsavedRef.current.values()][0] || null;
  const setUnsavedChanges = useCallback((key, message) => {
    if (message) unsavedRef.current.set(key, message); else unsavedRef.current.delete(key);
  }, []);
  const confirmLeave = useCallback(() => {
    const message = [...unsavedRef.current.values()][0];
    return !message || window.confirm(message);
  }, []);
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (!unsavedRef.current.size) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
  const blocker = useBlocker(useCallback(({ currentLocation, nextLocation }) =>
    unsavedRef.current.size > 0 && currentLocation.pathname !== nextLocation.pathname, []));
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm(unsavedMessage() || "Leave without saving your changes?")) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  const switchTab = useCallback((key) => {
    if (key !== activeTab && !confirmLeave()) return;
    setViewIntent(null);
    setActiveTab(key);
  }, [activeTab, confirmLeave]);
  const [creativeClients, setCreativeClients] = useState([]);
  const [creativeClientsLoading, setCreativeClientsLoading] = useState(false);
  const [selectedBrandId, setSelectedBrandId] = useState(null);
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [error, setError] = useState(null);
  const [productError, setProductError] = useState(null);
  const [headerActionsTarget, setHeaderActionsTarget] = useState(null);
  const [headerStatusTarget, setHeaderStatusTarget] = useState(null);
  const [restoredUser, setRestoredUser] = useState(null);
  const [brandsLoaded, setBrandsLoaded] = useState(false);
  const previousBrand = useRef(null);
  const productRequest = useRef(0);
  // A product to select once the newly selected account's products load.
  const pendingProductId = useRef(null);
  // Bumped to remount the active view (e.g. opening a job's results there).
  const [viewNonce, setViewNonce] = useState(0);
  // What the remounted view should open to, e.g. a product's editor.
  const [viewIntent, setViewIntent] = useState(null);
  // Opening a generation job from the tracker outlines what it made, once (Generate reads and clears it).
  const resultHighlight = useRef(null);
  // A weekly concept another tab asked to show in full (Weekly Ideas reads and clears it).
  const focusIdea = useRef(null);

  useEffect(() => {
    if (!userId) return;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(`cs-navigation:${userId}`) || "{}"); } catch { /* Use defaults. */ }
    setActiveTab(NAV.some((item) => item.key === urlTab) ? urlTab : NAV.some((item) => item.key === saved?.tab) ? saved.tab : "summary");
    const brandId = typeof saved?.brandId === "string" ? saved.brandId : null;
    previousBrand.current = brandId;
    setSelectedBrandId(brandId);
    setSelectedProductId(brandId && typeof saved?.productId === "string" ? saved.productId : null);
    setRestoredUser(userId);
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each tab change adds a history entry (the first one replaces the bare URL)...
  useEffect(() => {
    if (!userId || restoredUser !== userId || urlTab === activeTab) return;
    navigate({ search: `?tab=${activeTab}` }, { replace: !NAV.some((item) => item.key === urlTab) });
  }, [activeTab, restoredUser, userId]); // eslint-disable-line react-hooks/exhaustive-deps
  // ...and Back / Forward move between them, asking first if there are unsaved edits.
  useEffect(() => {
    if (!userId || restoredUser !== userId || !NAV.some((item) => item.key === urlTab) || urlTab === activeTab) return;
    if (!confirmLeave()) { navigate({ search: `?tab=${activeTab}` }); return; }
    // The sidebar button clicked earlier still has focus and would keep its ring.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setViewIntent(null);
    setActiveTab(urlTab);
  }, [urlTab]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!userId || restoredUser !== userId) return;
    try { localStorage.setItem(`cs-navigation:${userId}`, JSON.stringify({ tab: activeTab, brandId: selectedBrandId, productId: selectedProductId })); } catch { /* Storage may be unavailable. */ }
  }, [userId, restoredUser, activeTab, selectedBrandId, selectedProductId]);

  const normalizeMetaAccountId = (value) => String(value || "").replace(/^act_/, "");
  const accountFingerprint = useMemo(
    () =>
      adAccounts
        .map((account) => normalizeMetaAccountId(account.id))
        .sort()
        .join(","),
    [adAccounts],
  );

  // AppContext is authoritative for which accounts the user may see. Creative
  // Service clients remain the persistence layer and provide the UUID used by
  // products, analysis, research, and generation APIs.
  const brands = useMemo(() => {
    const clientsByMetaAccount = new Map(creativeClients.map((client) => [normalizeMetaAccountId(client.metaAdAccountId), client]));
    return adAccounts
      .map((account) => {
        const client = clientsByMetaAccount.get(normalizeMetaAccountId(account.id));
        if (!client) return null;
        return {
          ...client,
          name: account.name || client.name,
          metaAdAccountId: account.id,
          metaAdAccountName: account.name || client.metaAdAccountName,
        };
      })
      .filter(Boolean);
  }, [adAccounts, creativeClients]);
  const accountsWithProducts = useMemo(
    () => brands.filter((account) => Number(account.productCount) > 0),
    [brands],
  );
  const brandsLoading = adAccountsLoading || creativeClientsLoading;

  const loadBrands = useCallback(
    async (accounts = adAccounts) => {
      setCreativeClientsLoading(true);
      setError(null);
      try {
        if (!accounts.length) {
          setCreativeClients([]);
          setBrandsLoaded(true);
          return [];
        }
        const payload = accounts.map(({ id, name }) => ({ id, name }));
        const response = await creativeApi.syncBrands(payload);
        setCreativeClients(response.clients || []);
        setBrandsLoaded(true);
        return response.clients || [];
      } catch (syncError) {
        setError(`Could not reconcile Meta accounts (${syncError.message}) — showing existing Creative Strategy records`);
        try {
          const response = await creativeApi.listClients();
          setCreativeClients(response.clients || []);
          setBrandsLoaded(true);
          return response.clients || [];
        } catch {
          setCreativeClients([]);
          return [];
        }
      } finally {
        setCreativeClientsLoading(false);
      }
    },
    [adAccounts],
  );

  const refreshBrands = useCallback(async () => {
    const refreshedAccounts = await refetchAdAccounts();
    return loadBrands(refreshedAccounts || []);
  }, [loadBrands, refetchAdAccounts]);
  const loadProducts = (brandId) => {
    const request = ++productRequest.current;
    setProductsLoading(true);
    setProductError(null);
    return creativeApi
      .listProducts(brandId)
      .then((r) => {
        if (request !== productRequest.current) return;
        const next = r.products || [];
        setProducts(next);
        const pending = pendingProductId.current;
        pendingProductId.current = null;
        setSelectedProductId((id) => {
          const wanted = pending ?? id;
          if (next.some((product) => product.id === wanted)) return wanted;
          // An account with a single product: choose it, there is nothing else to pick.
          return next.length === 1 ? next[0].id : null;
        });
      })
      .catch((e) => { if (request === productRequest.current) setProductError(e.message); })
      .finally(() => { if (request === productRequest.current) setProductsLoading(false); });
  };

  useEffect(() => {
    if (!isLoggedIn || adAccountsLoading) return;
    loadBrands(adAccounts);
    // accountFingerprint intentionally represents the account list so account
    // object identity changes do not trigger duplicate syncs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, adAccountsLoading, accountFingerprint]);
  useEffect(() => {
    if (!isLoggedIn) navigate("/login", { replace: true });
  }, [isLoggedIn, navigate]);
  useEffect(() => {
    if (brandsLoaded && !brandsLoading && restoredUser === userId && selectedBrandId && !brands.some((brand) => brand.id === selectedBrandId)) {
      setSelectedBrandId(null);
    }
  }, [brands, brandsLoaded, brandsLoading, restoredUser, userId, selectedBrandId]);
  useEffect(() => {
    const allowsEmptyAccount = activeTab === "products";
    if (brandsLoaded && !brandsLoading && restoredUser === userId && !allowsEmptyAccount && selectedBrandId && !accountsWithProducts.some((account) => account.id === selectedBrandId)) {
      setSelectedBrandId(null);
    }
  }, [accountsWithProducts, brandsLoaded, brandsLoading, restoredUser, userId, activeTab, selectedBrandId]);
  useEffect(() => {
    if (!userId || restoredUser !== userId || !brandsLoaded || brandsLoading) return;
    setProductError(null);
    // A new account: its only product (when it has one) is selected at once, so tabs start
    // loading it instead of showing "No product selected" until the product list arrives.
    if (previousBrand.current !== selectedBrandId) setSelectedProductId(brands.find((brand) => brand.id === selectedBrandId)?.soleProductId || null);
    previousBrand.current = selectedBrandId;
    setProducts([]);
    if (selectedBrandId && brands.some((brand) => brand.id === selectedBrandId)) loadProducts(selectedBrandId);
    else { productRequest.current += 1; setProductsLoading(false); setSelectedProductId(null); }
  }, [selectedBrandId, restoredUser, userId, brandsLoaded, brandsLoading, brands]);

  // Job tracker → "View results": open the job's account, product and tab.
  const openJobResult = useCallback((job, tab) => {
    if (!tab || !confirmLeave()) return;
    const brandId = job.meta?.brandId || null;
    const productId = job.meta?.productId || null;
    const mode = GENERATE_MODES[job.type || job.meta?.kind];
    if (mode && userId) {
      try { localStorage.setItem(`cs-generate-mode:${userId}`, mode); } catch { /* Generate keeps its last mode. */ }
    }
    if (brandId && brandId !== selectedBrandId) {
      pendingProductId.current = productId;
      setSelectedBrandId(brandId);
    } else if (productId) {
      setSelectedProductId(productId);
    }
    setActiveTab(tab);
    setViewIntent(tab === "products" && productId ? "edit-product" : null);
    resultHighlight.current = mode && job.startedAt ? { since: job.startedAt - 5000, until: (job.finishedAt || Date.now()) + 5000 } : null;
    setViewNonce((n) => n + 1);
  }, [confirmLeave, selectedBrandId, userId]);

  const selectedBrand = brands.find((b) => b.id === selectedBrandId) || null;
  const selectedProduct = products.find((p) => p.id === selectedProductId) || null;
  // The backdrop's top right glow takes the selected product's primary brand color.
  const glow = useCsGlow(selectedBrandId, selectedProduct?.id || null, productsLoading);
  // Products lists every connected account (that's where an account gets its
  // first product); other tabs only list accounts with products.
  const showAllAccounts = activeTab === "products";
  const showProductSelector = activeTab !== "products" && activeTab !== "weekly";
  const selectorBrands = showAllAccounts ? brands : accountsWithProducts;
  const renderHeaderActions = useCallback(
    (actions) => (headerActionsTarget ? createPortal(actions, headerActionsTarget) : null),
    [headerActionsTarget],
  );
  const renderHeaderStatus = useCallback(
    (status) => (headerStatusTarget ? createPortal(status, headerStatusTarget) : null),
    [headerStatusTarget],
  );

  const ctx = {
    userId,
    brands: activeTab === "products" ? brands : accountsWithProducts,
    brandsLoading,
    selectedBrand,
    selectedBrandId,
    setSelectedBrandId,
    reloadBrands: refreshBrands,
    products,
    productsLoading,
    selectedProduct,
    selectedProductId,
    setSelectedProductId,
    reloadProducts: () => loadProducts(selectedBrandId),
    goTo: switchTab,
    goToIdea: (ideaId) => { focusIdea.current = ideaId; switchTab("weekly"); },
    peekFocusIdea: () => focusIdea.current,
    clearFocusIdea: () => { focusIdea.current = null; },
    viewIntent,
    peekResultHighlight: () => resultHighlight.current,
    clearResultHighlight: () => { resultHighlight.current = null; },
    showSetupPopup,
    markSetupPopupSeen,
    confirmLeave,
    setUnsavedChanges,
    renderHeaderActions,
    renderHeaderStatus,
  };

  if (!isLoggedIn) return null;

  const renderView = () => {
    switch (activeTab) {
      case "summary":
        return <SummaryView ctx={ctx} />;
      case "products":
        return <ProductsView ctx={ctx} />;
      case "intelligence":
        return <IntelligenceView ctx={ctx} />;
      case "monthly":
        return <MonthlyReviewView ctx={ctx} />;
      case "research":
        return <ResearchView ctx={ctx} />;
      case "library":
        return <LibraryView ctx={ctx} />;
      case "generate":
        return <GenerateView ctx={ctx} />;
      case "inspiration":
        return <InspirationView ctx={ctx} />;
      case "weekly":
        return <WeeklyView key={selectedBrandId || "no-account"} ctx={ctx} />;
      case "models":
        return <ModelsView ctx={ctx} />;
      default: {
        const item = NAV.find((n) => n.key === activeTab);
        return <ComingSoon label={item?.label} phase={item?.phase} />;
      }
    }
  };

  const active = NAV.find((n) => n.key === activeTab);
  const paperNative = PAPER_NATIVE_TABS.has(activeTab);
  // Generate fills the window and scrolls inside its own panels.
  const fixedTab = activeTab === "generate";
  const researchStale = Boolean(selectedProduct?.researchStale);

  // Account / product pickers and the job tracker: the same controls in both looks.
  const selectors = (
    <div className="cs-global-selector-card__selectors">
      <Select
        value={selectedBrandId || ""}
        onValueChange={(value) => { if (confirmLeave()) setSelectedBrandId(value || null); }}
      >
        <SelectTrigger className="cs-pill-control csp-top-select w-[230px] px-4">
          <SelectValue placeholder={brandsLoading ? "Loading Accounts…" : "Select Account"} />
        </SelectTrigger>
        <SelectContent className="cs-select-content csp-menu-lg bg-white">
          {!showAllAccounts && <p className="px-3 py-2 text-xs text-neutral-500">Only accounts with active products show up here.</p>}
          {selectorBrands.map((brand) => (
            <SelectItem key={brand.id} value={brand.id}>{brand.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {showProductSelector && (
        <Select
          value={selectedProductId || ""}
          onValueChange={(value) => { if (confirmLeave()) setSelectedProductId(value || null); }}
          disabled={!selectedBrandId || productsLoading}
        >
          <SelectTrigger className="cs-pill-control csp-top-select w-[230px] px-4">
            <SelectValue placeholder={productsLoading ? "Loading Products…" : "Select Product"} />
          </SelectTrigger>
          <SelectContent className="cs-select-content csp-menu-lg bg-white">
            {products.map((product) => (
              <SelectItem key={product.id} value={product.id}>{product.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
  const statusControls = (
    <div className="cs-global-selector-card__status">
      <JobsIndicator resultTabFor={resultTabFor} onOpenResult={openJobResult} />
      {COST_TRACKER_UIDS.has(String(userId)) && <CostTracker clientId={selectedBrandId} />}
      <LookTools tools={lookTools} tint={tint} onTintChange={setTint} />
      <DarkToggle dark={dark} onChange={setDark} />
    </div>
  );
  const viewErrors = (error || productError) ? <div className="mb-4 text-sm text-red-600">{error || productError}</div> : null;
  const view = (
    <KpiContext.Provider value={kpiOfBrand(selectedBrand)}>
      {/* The selected account's currency: every amount in the views is shown in it. */}
      <CurrencyContext.Provider value={currencyOfBrand(selectedBrand)}>{renderView()}</CurrencyContext.Provider>
    </KpiContext.Provider>
  );
  const viewportClassName = fixedTab ? "cs-main-viewport h-full" : "h-full [&>div]:!block";

  // A large title that scrolls away with the page (Generate keeps a
  // compact one in place, since its panels scroll on their own).
  const paperHeader = (
    <header className={cn("csp-header", fixedTab && "is-fixed")}>
      <div className="min-w-0">
        <h1 className="csp-title">{active?.label}</h1>
        {DESCRIPTIONS[activeTab] && <p className="csp-lede">{DESCRIPTIONS[activeTab]}</p>}
        <div ref={setHeaderStatusTarget} />
      </div>
      <div ref={setHeaderActionsTarget} className="csp-header__actions" />
    </header>
  );

  return (
    <JobsProvider key={userId} userId={userId} activeTab={activeTab} resultTabFor={resultTabFor}>
      <Toaster position="top-center" />
      <div className="creative-strategy csp-root flex min-h-screen" data-cs-theme="paper" data-cs-dark={dark ? "true" : undefined} data-cs-backdrop={tint ? "tint" : undefined} data-cs-tab={activeTab} style={glow ? { "--csp-glow": glow } : undefined}>
        {/* The first-run product setup sits outside the view, so it gets the account's currency here. */}
        {showOnboarding && <CurrencyContext.Provider value={currencyOfBrand(selectedBrand)}><CreativeStrategyOnboarding onFinish={finishOnboarding} productSetup={{
          brands, brandsLoading, brandsReady: brandsLoaded && !brandsLoading, selectedBrandId, setSelectedBrandId, setSelectedProductId,
          reloadBrands: refreshBrands, reloadProducts: () => loadProducts(selectedBrandId), showSetupPopup, markSetupPopupSeen,
        }} /></CurrencyContext.Provider>}
        <PaperSidebar
          nav={NAV}
          activeTab={activeTab}
          onSelect={switchTab}
          staleTabs={{ research: researchStale }}
          compact={compactSidebar}
          canCollapse={!narrowScreen}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          onLauncher={() => navigate("/")}
          userName={userName}
          profilePicUrl={profilePicUrl}
          onLogout={handleLogout}
        />

        {/* The page sits straight on the canvas. Pickers stay pinned on top; everything under them scrolls. */}
        <main className={cn("csp-main", paperNative && "is-native")}>
          <div className="cs-global-selector-card csp-topbar">
            {selectors}
            {statusControls}
          </div>
          <div className="csp-stage">
            {fixedTab && paperHeader}
            <ScrollArea key={`${activeTab}:${viewNonce}`} className="min-h-0 flex-1" viewportClassName={viewportClassName}>
              <div className={cn("csp-page", fixedTab && "is-fixed")}>
                {!fixedTab && paperHeader}
                {viewErrors}
                {paperNative ? view : <div className="csp-sheet">{view}</div>}
              </div>
            </ScrollArea>
          </div>
        </main>
      </div>
    </JobsProvider>
  );
}
