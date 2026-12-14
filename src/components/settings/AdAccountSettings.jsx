"use client"

import { useEffect, useState, useMemo, useCallback, useRef } from "react"
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover"
import { Command, CommandInput, CommandList, CommandItem, CommandGroup } from "@/components/ui/command"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { ChevronsUpDown, Loader, CirclePlus, Info, RefreshCw, ChevronDown, CircleX, Folder, Pencil, CloudSync } from "lucide-react"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { useAppData } from "@/lib/AppContext"
import { useAuth } from "@/lib/AuthContext"
import TemplateLinkSync, { EMPTY_TEMPLATE_LINK_SYNC, validTemplateLinkPairs } from "./TemplateLinkSync"
import CopyTemplates from "./CopyTemplates"
import PageSelectors from "./PageSelectors"
import LinkParameters from "./LinkParameters"
import { getDefaultUtmPairs, normalizeUtmTemplates } from "@/lib/utmTemplates"
import MultiAdvertiserAds from "./MultiAdvertiserAds"
import DefaultAdStatus from "./DefaultAdStatus"
import DefaultCTA from "./DefaultCTA"
import { toast } from "sonner"
import { saveSettings } from "@/lib/saveSettings"
import useAdAccountSettings from "@/lib/useAdAccountSettings"
import useTeamSync from "@/lib/useTeamSync"
import CreativeEnhancements from "./CreativeEnhancements"
import PlacementPreferences, { normalizePlacementPreferences } from "./PlacementPreferences"
import PixelTracking from "./PixelTracking"
import ReorderAdNameParts from "@/components/ui/ReorderAdNameParts"
import LabelIcon from '@/assets/icons/label.svg?react';
import confetti from 'canvas-confetti'
import { createPortal } from "react-dom"
import FacebookReauthDialog from "@/components/FacebookReauthDialog"


// Constants moved outside component to prevent recreation

const DEFAULT_ENHANCEMENTS = {
  overlay: false,
  visual: false,
  text: false,
  cta: false,
  brightness: false,
  comments: false,
  backgroundGen: false,
  expandImage: false,
  catalogItems: false,
  productBrowsing: false,
  textGeneration: false,
  translate: false,
  reveal: false,
  summary: false,
  animation: false,
  flexMedia: false,
  dynamicDescriptions: false,
  siteExtensions: false,
  siteLinks: [],
  storeLocator: false,
  dynamicOverlays: false,
  highlightCard: false,
  profileEndCard: false,
};

const DEFAULT_PIXEL_TRACKING = {
  websitePixelId: null,
  offlineDatasetId: null,
};

// Pixel Tracking settings are currently limited to these user IDs.
const PIXEL_TRACKING_ALLOWED_USER_IDS = ["10236978990363167", "10234447959963619", "10163794086700369", "122113601127356755", "10162737276661695", "10165258246808665", "10163704737102804", "28883613861256118", "10235270203720983"];
const AD_SET_NAME_VARIABLE_TEAM_IDS = ["team_1777190523537_hmh1srk8j", "team_1787061148847_j1tmrxprb"];

// Single cache key for draft settings
const DRAFT_CACHE_KEY = 'adAccountSettings_draft';


export default function AdAccountSettings({ preselectedAdAccount, onTriggerAdAccountPopup, subscriptionData }) {
  const { adAccounts, pages, adAccountsLoading, refetchAdAccounts } = useAppData()
  const { userId, teamId: authTeamId } = useAuth()
  const showPixelTracking = PIXEL_TRACKING_ALLOWED_USER_IDS.includes(String(userId))
  const showAdSetNameVariable = AD_SET_NAME_VARIABLE_TEAM_IDS.includes(String(subscriptionData?.teamId || authTeamId || ""))
  const [selectedAdAccount, setSelectedAdAccount] = useState(() => {
    // If there's a preselected account, use that
    if (preselectedAdAccount) return preselectedAdAccount;

    // Otherwise, check for cached draft and auto-select that account
    try {
      const cachedDraft = localStorage.getItem(DRAFT_CACHE_KEY);
      if (cachedDraft) {
        const draft = JSON.parse(cachedDraft);
        const isRecent = Date.now() - draft.timestamp < 24 * 60 * 60 * 1000;
        if (isRecent && draft.adAccountId) {
          return draft.adAccountId;
        }
      }
    } catch (e) {
      console.error('Failed to read cached draft:', e);
    }

    return null;
  });
  const [openAdAccount, setOpenAdAccount] = useState(false)
  const [searchValue, setSearchValue] = useState("")
  const [selectedPage, setSelectedPage] = useState(null)
  const [multiAdvertiserAds, setMultiAdvertiserAds] = useState(false)
  const [defaultAdStatus, setDefaultAdStatus] = useState("ACTIVE")
  const [selectedInstagram, setSelectedInstagram] = useState(null)
  const [savingSettings, setSavingSettings] = useState(false)
  const { settings: adSettings, setSettings: setAdSettings, loading, isFirstEverSave } = useAdAccountSettings(selectedAdAccount)
  const [syncConfirmOpen, setSyncConfirmOpen] = useState(false)
  const [syncConfirmAction, setSyncConfirmAction] = useState(null)
  const {
    loading: syncLoading,
    toggling: syncToggling,
    inTeam,
    syncEnabled,
    isOwner,
    teamName,
    enableSync,
    disableSync,
    refetch: refetchSync,
  } = useTeamSync()

  const [templateLinkSync, setTemplateLinkSync] = useState(EMPTY_TEMPLATE_LINK_SYNC)
  const [links, setLinks] = useState([]) // Array of {url, isDefault}
  // const [utmPairs, setUtmPairs] = useState(DEFAULT_UTM_PAIRS)
  const [utmTemplates, setUtmTemplates] = useState([]) // [{ name, pairs, isDefault }]; defaultUTMs is saved as the default one's pairs
  const [displayLinks, setDisplayLinks] = useState([])
  const [defaultCTA, setDefaultCTA] = useState("Learn More")
  // const [copyTemplates, setCopyTemplates] = useState({})
  const [enhancements, setEnhancements] = useState(DEFAULT_ENHANCEMENTS)
  const [placementPreferences, setPlacementPreferences] = useState(null)
  const [adNameFormulaV2, setAdNameFormulaV2] = useState({ rawInput: "" }) // Add this line
  const [customVariables, setCustomVariables] = useState([])
  const [pixelTracking, setPixelTracking] = useState(DEFAULT_PIXEL_TRACKING)
  const [isDirty, setIsDirty] = useState(false)
  const [initialSettings, setInitialSettings] = useState({})
  const [isReauthOpen, setIsReauthOpen] = useState(false)

  // Add a ref to track template-only updates
  const skipFormResetRef = useRef(false);
  // Ref to track if we've already restored from cache for this account
  const cacheRestoredRef = useRef(false);


  // Create callback to pass to CopyTemplates
  const handleTemplateUpdate = useCallback(() => {
    skipFormResetRef.current = true;
  }, []);

  const handleRefreshAdAccounts = async () => {
    try {
      await refetchAdAccounts()
      toast.success("Ad accounts refreshed")
    } catch (err) {
      toast.error("Failed to refresh ad accounts")
    }
  }


  const handleSyncToggle = useCallback(() => {
    if (!isOwner) {
      toast.info("Only the team owner can change sync settings.")
      return
    }
    setSyncConfirmAction(syncEnabled ? "disable" : "enable")
    setSyncConfirmOpen(true)
  }, [isOwner, syncEnabled])

  const handleSyncConfirm = useCallback(async () => {
    setSyncConfirmOpen(false)
    let result
    if (syncConfirmAction === "enable") {
      result = await enableSync()
      if (result.success) {
        toast.success(
          result.seededCount > 0
            ? `Sync enabled! ${result.seededCount} account settings synced across Meta and TikTok.`
            : "Sync enabled! Settings will be shared when anyone saves next."
        )
      }
    } else {
      result = await disableSync()
      if (result.success) {
        toast.success("Sync disabled. Each member will use their own settings.")
      }
    }
    if (!result?.success) {
      toast.error(result?.error || "Something went wrong.")
    }
    // Re-trigger settings fetch
    if (selectedAdAccount) {
      const current = selectedAdAccount
      setSelectedAdAccount(null)
      setTimeout(() => setSelectedAdAccount(current), 50)
    }
  }, [syncConfirmAction, enableSync, disableSync, selectedAdAccount])



  // Memoized filtered ad accounts for dropdown
  const filteredAdAccounts = useMemo(() => {
    if (!searchValue) return adAccounts;

    const lowerSearchValue = searchValue.toLowerCase();
    return adAccounts.filter(
      (acct) =>
        (acct.name?.toLowerCase() || "").includes(lowerSearchValue) ||
        acct.id.toLowerCase().includes(lowerSearchValue),
    );
  }, [adAccounts, searchValue]);

  // Memoized selected ad account display name
  const selectedAdAccountName = useMemo(() => {
    if (!selectedAdAccount) return "Select an Ad Account";
    return adAccounts.find((acct) => acct.id === selectedAdAccount)?.name || selectedAdAccount;
  }, [selectedAdAccount, adAccounts]);

  // Memoized change detection
  const hasChanges = useMemo(() => {
    if (!selectedAdAccount || !Object.keys(initialSettings).length) return false;

    return (
      selectedPage?.id !== initialSettings.defaultPage?.id ||
      selectedInstagram?.id !== initialSettings.defaultInstagram?.id ||
      JSON.stringify(links) !== JSON.stringify(initialSettings.links) ||
      JSON.stringify(templateLinkSync) !== JSON.stringify(initialSettings.templateLinkSync) ||
      defaultCTA !== initialSettings.defaultCTA ||
      JSON.stringify(utmTemplates) !== JSON.stringify(initialSettings.utmTemplates) ||
      JSON.stringify(enhancements) !== JSON.stringify(initialSettings.creativeEnhancements) ||
      JSON.stringify(placementPreferences) !== JSON.stringify(initialSettings.placementPreferences) ||
      adNameFormulaV2?.rawInput !== initialSettings.adNameFormulaV2?.rawInput ||
      multiAdvertiserAds !== initialSettings.multiAdvertiserAds ||
      defaultAdStatus !== initialSettings.defaultAdStatus ||
      JSON.stringify(displayLinks) !== JSON.stringify(initialSettings.displayLinks) ||
      JSON.stringify(pixelTracking) !== JSON.stringify(initialSettings.pixelTracking)
    );
  }, [
    selectedPage,
    selectedInstagram,
    links,
    templateLinkSync,
    defaultCTA,
    utmTemplates,
    enhancements,
    placementPreferences,
    adNameFormulaV2,  // Add to dependencies
    initialSettings,
    multiAdvertiserAds,  // ADD THIS
    defaultAdStatus,
    selectedAdAccount,
    displayLinks,
    pixelTracking


  ]);

  // Memoized initial settings calculation
  const calculateInitialSettings = useCallback((adSettings) => {
    const utms = Array.isArray(adSettings.defaultUTMs) && adSettings.defaultUTMs.length > 0
      ? adSettings.defaultUTMs
      : [];




    return {
      defaultPage: adSettings.defaultPage || null,
      defaultInstagram: adSettings.defaultInstagram || null,
      links: adSettings.links || [],
      templateLinkSync: adSettings.templateLinkSync || EMPTY_TEMPLATE_LINK_SYNC,
      defaultCTA: adSettings.defaultCTA || "LEARN_MORE",
      defaultUTMs: utms,
      utmTemplates: normalizeUtmTemplates(adSettings),
      creativeEnhancements: adSettings.creativeEnhancements || DEFAULT_ENHANCEMENTS,
      placementPreferences: normalizePlacementPreferences(adSettings.placementPreferences),
      adNameFormulaV2: adSettings.adNameFormulaV2 || { rawInput: "" },
      multiAdvertiserAds: adSettings.multiAdvertiserAds || false,
      defaultAdStatus: adSettings.defaultAdStatus || "ACTIVE",
      customVariables: adSettings.customVariables || [],
      displayLinks: adSettings.displayLinks || [],
      pixelTracking: adSettings.pixelTracking || DEFAULT_PIXEL_TRACKING,


    };
  }, []);

  // Optimized ad account selection handler
  const handleAdAccountSelect = useCallback((accountId) => {
    // If switching to a different account, clear cache and reset form state
    if (selectedAdAccount && accountId !== selectedAdAccount) {
      localStorage.removeItem(DRAFT_CACHE_KEY);

      // Reset form state immediately to prevent showing stale values
      setSelectedPage(null);
      setSelectedInstagram(null);
      setLinks([]);
      setTemplateLinkSync(EMPTY_TEMPLATE_LINK_SYNC);
      setUtmTemplates([]);
      setDefaultCTA("LEARN_MORE");
      setEnhancements(DEFAULT_ENHANCEMENTS);
      setPlacementPreferences(null);
      setAdNameFormulaV2({ rawInput: "" });
      setMultiAdvertiserAds(false);
      setDefaultAdStatus("ACTIVE");
      setCustomVariables([]);  // ← ADD THIS
      setInitialSettings({});
      setDisplayLinks([]);
      setPixelTracking(DEFAULT_PIXEL_TRACKING);

    }

    // Reset cache restored flag when switching accounts
    cacheRestoredRef.current = false;
    setSelectedAdAccount(accountId);
    setOpenAdAccount(false);
  }, [selectedAdAccount]);

  // Optimized ad name formula handlers


  const handleFormulaInputChange = useCallback((newRawInput) => {
    setAdNameFormulaV2({
      rawInput: newRawInput
    });
  }, []);

  // Dismiss handler - resets all fields to initial values and clears cache
  const handleDismiss = useCallback(() => {
    setSelectedPage(initialSettings.defaultPage);
    setSelectedInstagram(initialSettings.defaultInstagram);
    setLinks(initialSettings.links);
    setTemplateLinkSync(initialSettings.templateLinkSync || EMPTY_TEMPLATE_LINK_SYNC);
    setUtmTemplates(initialSettings.utmTemplates || []);
    setDefaultCTA(initialSettings.defaultCTA);
    setEnhancements(initialSettings.creativeEnhancements);
    setPlacementPreferences(initialSettings.placementPreferences);
    setAdNameFormulaV2(initialSettings.adNameFormulaV2);
    setMultiAdvertiserAds(initialSettings.multiAdvertiserAds);
    setDefaultAdStatus(initialSettings.defaultAdStatus);
    setCustomVariables(initialSettings.customVariables);
    setDisplayLinks(initialSettings.displayLinks);
    setPixelTracking(initialSettings.pixelTracking || DEFAULT_PIXEL_TRACKING);


    // Clear the cached draft
    localStorage.removeItem(DRAFT_CACHE_KEY);
  }, [initialSettings]);

  // Optimized save handler
  const handleSave = useCallback(async () => {
    if (!selectedAdAccount) {
      toast.error("Select an Ad Account first");
      return;
    }

    if (enhancements.siteExtensions) {
      const siteLinks = Array.isArray(enhancements.siteLinks) ? enhancements.siteLinks : [];
      const hasIncompleteSiteLink = siteLinks.some(link =>
        !link.site_link_title?.trim() || !link.site_link_url?.trim()
      );
      if (siteLinks.length === 0 || hasIncompleteSiteLink) {
        toast.error("Add a title and URL for every enabled site link before saving");
        return;
      }
    }

    const savedDisplayLinks = [...new Set(displayLinks.map(url => url.trim()).filter(Boolean))];
    setSavingSettings(true);

    // 1. Construct settings object directly from state variables
    const adAccountSettings = {
      defaultPage: selectedPage,
      defaultInstagram: selectedInstagram,
      links: links,
      templateLinkSync: { ...templateLinkSync, pairs: validTemplateLinkPairs(templateLinkSync, adSettings.copyTemplates, links) },
      defaultCTA,
      defaultUTMs: getDefaultUtmPairs(utmTemplates),
      utmTemplates,
      creativeEnhancements: enhancements,
      placementPreferences,
      adNameFormulaV2: {
        rawInput: adNameFormulaV2?.rawInput || ""
      },
      multiAdvertiserAds: multiAdvertiserAds,
      defaultAdStatus,
      customVariables: customVariables,
      displayLinks: savedDisplayLinks,
      displayLink: savedDisplayLinks[0] || "",
      pixelTracking: pixelTracking,


    };

    try {
      await saveSettings({
        adAccountId: selectedAdAccount,
        adAccountSettings,
      });

      toast.success("Updates saved!");


      if (isFirstEverSave) {
        confetti({
          particleCount: 150,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#3b82f6', '#10b981', '#f59e0b']
        });
      }

      // 2. Update Initial Settings to match current state
      const newInitialSettings = {
        defaultPage: selectedPage,
        defaultInstagram: selectedInstagram,
        links: links,
        templateLinkSync: { ...templateLinkSync, pairs: validTemplateLinkPairs(templateLinkSync, adSettings.copyTemplates, links) },
        defaultCTA,
        defaultUTMs: getDefaultUtmPairs(utmTemplates),
        utmTemplates,
        creativeEnhancements: enhancements,
        placementPreferences,
        adNameFormulaV2: adNameFormulaV2,
        multiAdvertiserAds: multiAdvertiserAds,
        defaultAdStatus,
        customVariables: customVariables,
        displayLinks: savedDisplayLinks,
        pixelTracking: pixelTracking,


      };

      setTemplateLinkSync(newInitialSettings.templateLinkSync);
      setDisplayLinks(savedDisplayLinks);
      setInitialSettings(newInitialSettings);
      setIsDirty(false);

      // Clear cached draft after successful save
      localStorage.removeItem(DRAFT_CACHE_KEY);
    } catch (err) {
      toast.error("Failed to save settings: " + err.message);
    }
    finally {
      setSavingSettings(false);
    }
  }, [
    selectedAdAccount,
    selectedPage,
    selectedInstagram,
    links,
    templateLinkSync,
    defaultCTA,
    utmTemplates,
    enhancements,
    placementPreferences,
    adNameFormulaV2,
    multiAdvertiserAds,
    defaultAdStatus,
    isFirstEverSave,
    adSettings.copyTemplates,
    customVariables,
    displayLinks,
    pixelTracking
  ]);


  const handleCustomVariablesSave = useCallback(async (newVariables) => {
    setCustomVariables(newVariables);

    if (!selectedAdAccount) return;

    try {
      await saveSettings({
        adAccountId: selectedAdAccount,
        adAccountSettings: {
          customVariables: newVariables,
        },
        merge: true,  // see note below
      });
      toast.success("Custom variables saved!");

      // Update initialSettings so hasChanges doesn't flag this as dirty
      setInitialSettings(prev => ({
        ...prev,
        customVariables: newVariables,
      }));
    } catch (err) {
      toast.error("Failed to save custom variables: " + err.message);
    }
  }, [selectedAdAccount]);




  // Effect for dirty state tracking
  useEffect(() => {
    setIsDirty(hasChanges);
  }, [hasChanges]);

  // Effect to save draft to localStorage when there are unsaved changes
  // Effect to save/clear draft in localStorage based on unsaved changes
  useEffect(() => {
    if (!selectedAdAccount) return;

    if (!Object.keys(initialSettings).length) return;


    if (hasChanges) {
      // Save draft when there are unsaved changes
      const draft = {
        adAccountId: selectedAdAccount,
        selectedPage,
        selectedInstagram,
        links,
        templateLinkSync,
        utmTemplates,
        defaultCTA,
        enhancements,
        placementPreferences,
        adNameFormulaV2,
        multiAdvertiserAds,
        defaultAdStatus,
        customVariables,
        displayLinks,     // ← ADD THIS
        pixelTracking,
        timestamp: Date.now()
      };

      localStorage.setItem(DRAFT_CACHE_KEY, JSON.stringify(draft));
    } else {
      // Clear cache if no unsaved changes (and cache was for this account)
      try {
        const cached = localStorage.getItem(DRAFT_CACHE_KEY);
        if (cached) {
          const draft = JSON.parse(cached);
          if (draft.adAccountId === selectedAdAccount) {
            localStorage.removeItem(DRAFT_CACHE_KEY);
          }
        }
      } catch (e) {
        // Ignore parse errors
      }
    }
  }, [selectedAdAccount, hasChanges, selectedPage, selectedInstagram, links, templateLinkSync, utmTemplates, defaultCTA, enhancements, placementPreferences, adNameFormulaV2, multiAdvertiserAds, defaultAdStatus, customVariables, displayLinks, pixelTracking]);



  // Effect for loading initial settings (with cache restoration)
  useEffect(() => {
    if (!selectedAdAccount || !adSettings || loading) return;

    const initial = calculateInitialSettings(adSettings);
    console.log("adSettings.adNameFormulaV2:", adSettings.adNameFormulaV2);

    if (skipFormResetRef.current) {
      skipFormResetRef.current = false;
      return;
    }

    // If cache was already restored, only update initialSettings (for hasChanges comparison)
    // but don't overwrite the form values
    if (cacheRestoredRef.current) {
      setInitialSettings(initial);
      return;
    }

    // Try to restore from cache
    try {
      const cachedDraft = localStorage.getItem(DRAFT_CACHE_KEY);

      if (cachedDraft) {
        const draft = JSON.parse(cachedDraft);
        const isForCurrentAccount = draft.adAccountId === selectedAdAccount;
        const isRecent = Date.now() - draft.timestamp < 24 * 60 * 60 * 1000;

        if (isForCurrentAccount && isRecent) {
          setSelectedPage(draft.selectedPage);
          setSelectedInstagram(draft.selectedInstagram);
          setLinks(draft.links);
          setTemplateLinkSync(draft.templateLinkSync || initial.templateLinkSync);
          setUtmTemplates(Array.isArray(draft.utmTemplates) ? draft.utmTemplates : normalizeUtmTemplates({ defaultUTMs: draft.utmPairs }));
          setDefaultCTA(draft.defaultCTA);
          setEnhancements(draft.enhancements);
          setPlacementPreferences(Object.hasOwn(draft, "placementPreferences") ? normalizePlacementPreferences(draft.placementPreferences) : initial.placementPreferences);
          setAdNameFormulaV2(draft.adNameFormulaV2);
          setMultiAdvertiserAds(draft.multiAdvertiserAds);
          setDefaultAdStatus(draft.defaultAdStatus || initial.defaultAdStatus);
          setCustomVariables(draft.customVariables || []);
          setDisplayLinks(Array.isArray(draft.displayLinks) ? draft.displayLinks : draft.displayLink ? [draft.displayLink] : []);
          setPixelTracking(draft.pixelTracking || DEFAULT_PIXEL_TRACKING);
          setInitialSettings(initial);
          cacheRestoredRef.current = true;
          return;
        }
      }
    } catch (e) {
      console.error('Failed to parse cached draft:', e);
    }

    // No valid cache, use server values
    setSelectedPage(initial.defaultPage);
    setSelectedInstagram(initial.defaultInstagram);
    setLinks(initial.links);
    setTemplateLinkSync(initial.templateLinkSync);
    setUtmTemplates(initial.utmTemplates);
    setDefaultCTA(initial.defaultCTA);
    setEnhancements(initial.creativeEnhancements);
    setPlacementPreferences(initial.placementPreferences);
    setAdNameFormulaV2(initial.adNameFormulaV2);
    setInitialSettings(initial);
    setMultiAdvertiserAds(initial.multiAdvertiserAds);
    setDefaultAdStatus(initial.defaultAdStatus);
    setCustomVariables(initial.customVariables || []);  // ← ADD THIS
    setDisplayLinks(initial.displayLinks || []);
    setPixelTracking(initial.pixelTracking || DEFAULT_PIXEL_TRACKING);

  }, [adSettings, selectedAdAccount, calculateInitialSettings, loading]);


  const handleSaveTemplateLinkSync = async (nextSync) => {
    if (!selectedAdAccount) throw new Error("Select an ad account first.");
    const savedSync = { ...nextSync, pairs: validTemplateLinkPairs(nextSync, adSettings.copyTemplates, links) };
    if (savedSync.enabled && savedSync.pairs.length === 0) {
      throw new Error("Add a complete template and link pairing first.");
    }
    // A newly added link must be saved with its pairing so it is available on Home.
    // Other pending account settings remain in the existing Save Changes flow.
    const savedFields = savedSync.enabled
      ? { templateLinkSync: savedSync, links }
      : { templateLinkSync: savedSync };
    await saveSettings({ adAccountId: selectedAdAccount, adAccountSettings: savedFields });
    setTemplateLinkSync(savedSync);
    setInitialSettings(previous => ({ ...previous, ...savedFields }));
    skipFormResetRef.current = true;
    setAdSettings(previous => ({ ...previous, ...savedFields }));
    toast.success(savedSync.enabled ? "Template and link sync saved" : "Link sync disabled");
  };

  const handleTemplateRename = (oldName, newName) => {
    setTemplateLinkSync(previous => ({ ...previous, pairs: previous.pairs.map(pair => pair.templateName === oldName ? { ...pair, templateName: newName } : pair) }));
  };

  const handleTemplatesDelete = (names) => {
    setTemplateLinkSync(previous => ({ ...previous, pairs: previous.pairs.filter(pair => !names.includes(pair.templateName)) }));
  };

  // Add this effect after the existing useEffect hooks

  useEffect(() => {
    // Only check if we have a selected account and the adAccounts array has been populated
    if (selectedAdAccount && adAccounts.length > 0) {
      const accountStillExists = adAccounts.some(acc => acc.id === selectedAdAccount);
      if (!accountStillExists) {
        setSelectedAdAccount(null);
      }
    }
  }, [adAccounts]); // Only depend on adAccounts, not selectedAdAccount

  useEffect(() => {
    // Auto-select ad account if only one exists and none is currently selected
    if (adAccounts.length === 1 && !selectedAdAccount && !adAccountsLoading) {
      handleAdAccountSelect(adAccounts[0].id);
    }
  }, [adAccounts, selectedAdAccount, adAccountsLoading, handleAdAccountSelect]);


  return (
    <div className="space-y-6 w-full max-w-3xl">
      {/* Ad Account Dropdown */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-md font-medium text-gray-800">Select Ad Account</label>
          <div className="flex items-center gap-2">

            {/* Team sync button — owners always see, members only when synced */}
            {!syncLoading && inTeam && (isOwner || syncEnabled) && (
              syncEnabled ? (
                isOwner ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleSyncToggle}
                    disabled={syncToggling}
                    className="text-sm rounded-xl border-red-200 text-red-600 bg-white hover:bg-red-50 hover:text-red-700 shadow-xs"
                  >
                    {syncToggling ? (
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <CircleX className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    Disable Settings Sync With Team
                  </Button>
                ) : null
              ) : (
                <Button
                  size="sm"
                  onClick={handleSyncToggle}
                  disabled={syncToggling || !isOwner}
                  className="text-sm rounded-xl bg-blue-600 hover:bg-blue-700 shadow-xs text-white"
                >
                  <CloudSync className={`w-3.5 h-3.5 mr-1.5 ${syncToggling ? "animate-spin" : ""}`} />
                  Sync Settings with Team
                </Button>
              )
            )}

            {/* Dropdown: Edit Active Accounts */}
            {subscriptionData?.planType && (
              (subscriptionData.planType === 'brand' || subscriptionData.planType === 'starter') ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-sm rounded-xl border-gray-200 hover:bg-gray-50"
                    >
                      <Folder className="w-3.5 h-3.5 mr-1.5 opacity-80" />
                      Edit Active Accounts
                      <ChevronDown className="w-3.5 h-3.5 ml-1.5 opacity-50" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" side="bottom" className="rounded-xl bg-white" avoidCollisions={false}>
                    <DropdownMenuItem
                      onClick={() => setIsReauthOpen(true)}
                      className="cursor-pointer rounded-lg text-blue-600 hover:text-blue-700"
                    >
                      <CirclePlus className="w-4 h-4 text-blue-600 hover:text-blue-700" />
                      Link New Ad Accounts
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={onTriggerAdAccountPopup}
                      className="cursor-pointer rounded-lg"
                    >
                      <Pencil className="w-4 h-4" />
                      Change Selected Accounts in Plan
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsReauthOpen(true)}
                  className="text-sm rounded-xl border-gray-200 hover:border-blue-500 bg-white hover:bg-gray-50 text-blue-600 hover:text-blue-700"
                >
                  <CirclePlus className="w-4 h-4 mr-1.5 text-blue-600 hover:text-blue-700" />
                  Link New Ad Accounts
                </Button>
              )
            )}

            {/* Reauth dialog (opened from dropdown) */}
            <FacebookReauthDialog
              open={isReauthOpen}
              onOpenChange={setIsReauthOpen}
              redirectState="settings"
            />
          </div>
        </div>
        <div className="flex items-center gap-2">

          <Popover open={openAdAccount} onOpenChange={setOpenAdAccount}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                className="w-full justify-between rounded-2xl border border-gray-300 bg-white shadow-xs hover:bg-white px-3 py-4.5"
              >
                {selectedAdAccountName}
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              className="min-w-[--radix-popover-trigger-width] w-auto !max-w-none p-0 bg-white shadow-lg rounded-2xl"
              align="start"
              sideOffset={4}
              side="bottom"
              avoidCollisions={false}
              style={{
                minWidth: "var(--radix-popover-trigger-width)",
                width: "auto",
              }}
            >
              <Command filter={() => 1} loop={false} value="">
                <CommandInput
                  placeholder="Search ad accounts..."
                  value={searchValue}
                  onValueChange={setSearchValue}
                  className="bg-transparent"
                  wrapperClassName="bg-gray-50 border-gray-200 rounded-[20px]"
                />
                <CommandList className="max-h-[500px] overflow-y-auto rounded-2xl custom-scrollbar" selectOnFocus={false}>
                  {adAccountsLoading ? (
                    <div className="flex items-center justify-center py-6 gap-2 text-sm text-gray-500">
                      <Loader className="h-4 w-4 animate-spin" />
                      Fetching ad accounts...
                    </div>
                  ) : (

                    <CommandGroup>
                      {filteredAdAccounts.map((acct) => (
                        <CommandItem
                          key={acct.id}
                          value={acct.id}
                          onSelect={handleAdAccountSelect}
                          className={`
                        px-4 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150
                        hover:bg-gray-100
                        ${selectedAdAccount === acct.id ? "bg-gray-100 font-semibold" : ""}
                        `}
                          data-selected={acct.id === selectedAdAccount}
                        >
                          {acct.name || acct.id}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <button
            type="button"
            onClick={handleRefreshAdAccounts}
            disabled={adAccountsLoading}
            className="disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            <RefreshCw className={`w-4 h-4 text-gray-500 ${adAccountsLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        {!syncLoading && inTeam && syncEnabled && (
          <div className="flex items-center gap-1.5 mt-1.5">
            <RefreshCw className="w-3 h-3 text-blue-500" />
            <span className="text-xs text-gray-500">
              {isOwner
                ? "Settings sync is active. Changes will apply to all team members."
                : "Team admin turned on settings sync. Changes will apply to all team members."}
            </span>
          </div>
        )}


        {selectedAdAccount && loading && (
          <div className="flex items-center gap-2 text-sm text-gray-500 mt-2">
            <Loader className="h-4 w-4 animate-spin" />
            Loading settings...
          </div>
        )}
      </div>

      <fieldset disabled={!selectedAdAccount || loading}>
        <div className={!selectedAdAccount || loading ? "opacity-70 cursor-not-allowed space-y-6" : "space-y-6"}>
          <PageSelectors
            selectedPage={selectedPage}
            setSelectedPage={setSelectedPage}
            selectedInstagram={selectedInstagram}
            setSelectedInstagram={setSelectedInstagram}
            onLinkMorePages={() => setIsReauthOpen(true)}
          />

          <div>
            <CopyTemplates
              selectedAdAccount={selectedAdAccount}
              adSettings={adSettings}
              setAdSettings={setAdSettings}
              onTemplateUpdate={handleTemplateUpdate}
              onTemplateRename={handleTemplateRename}
              onTemplatesDelete={handleTemplatesDelete}

            />

            <TemplateLinkSync value={templateLinkSync} onChange={handleSaveTemplateLinkSync} templates={adSettings.copyTemplates || {}} links={links} />

            <LinkParameters
              links={links}
              setLinks={setLinks}
              utmTemplates={utmTemplates}
              setUtmTemplates={setUtmTemplates}
              selectedAdAccount={selectedAdAccount}
              displayLinks={displayLinks}
              setDisplayLinks={setDisplayLinks}
            />
          </div>

          {/* Ad Naming Convention */}
          <div className="bg-[#f7f7f7] rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <LabelIcon alt="Ad Name Icon" className="w-5 h-5 grayscale brightness-75 contrast-75 opacity-60" />
              <h3 className="font-medium text-[14px] text-zinc-950">
                Set up your default ad naming conventions
              </h3>
              <TooltipProvider delayDuration={200}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="text-gray-400 hover:text-gray-600 transition-colors"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent
                    side="top"
                    align="end"
                    className="max-w-xs p-3 text-xs leading-relaxed rounded-2xl bg-zinc-800 text-white border-black"
                  >
                    <p className="font-medium mb-1.5">Select the Custom Date option & replace 'custom' with any combination of the tokens below.</p>
                    <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-[11px]">
                      <span className="font-semibold">D</span><span className="text-gray-400">Day (1–31)</span>
                      <span className="font-semibold">DD</span><span className="text-gray-400">Day, zero-padded (01–31)</span>
                      <span className="font-semibold">M</span><span className="text-gray-400">Month (1–12)</span>
                      <span className="font-semibold">MM</span><span className="text-gray-400">Month, zero-padded (01–12)</span>
                      <span className="font-semibold">MMM</span><span className="text-gray-400">Month name (Jan, Feb…)</span>
                      <span className="font-semibold">YY</span><span className="text-gray-400">Year, 2-digit (25)</span>
                      <span className="font-semibold">YYYY</span><span className="text-gray-400">Year, 4-digit (2025)</span>
                    </div>
                    <p className="text-gray-400 mt-2">Use any separator: <span className="font-mono">/ - . _</span> or space</p>
                    <p className="mt-1.5 text-gray-400 italic">{"Example: {{Date(DD-MMM-YYYY)}} → 05-Mar-2025"}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>

            <ReorderAdNameParts
              formulaInput={adNameFormulaV2?.rawInput || ""}
              onFormulaChange={handleFormulaInputChange}
              variant="default"
              customVariables={customVariables}
              onCustomVariablesChange={handleCustomVariablesSave}
              hideInfoTooltip
              showAdSetNameVariable={showAdSetNameVariable}
            />
          </div>

          <DefaultCTA defaultCTA={defaultCTA} setDefaultCTA={setDefaultCTA} />

          <CreativeEnhancements
            enhancements={enhancements}
            setEnhancements={setEnhancements}
            selectedAdAccount={selectedAdAccount}
          />
          <PlacementPreferences value={placementPreferences} onChange={setPlacementPreferences} />
          <MultiAdvertiserAds enabled={multiAdvertiserAds} setEnabled={setMultiAdvertiserAds} />
          <DefaultAdStatus value={defaultAdStatus} onValueChange={setDefaultAdStatus} />
          {showPixelTracking && (
            <PixelTracking
              pixelTracking={pixelTracking}
              setPixelTracking={setPixelTracking}
              selectedAdAccount={selectedAdAccount}
            />
          )}


        </div>
      </fieldset>


      {/* Portal Save Bar */}
      {document.getElementById('settings-save-bar-portal') && createPortal(
        <div
          className={`absolute bottom-0 left-0 w-full z-40 w-full bg-blue-600 text-white transition-transform duration-300 ease-in-out ${hasChanges ? "translate-y-0" : "translate-y-full"
            }`}
        >
          <div className="mx-auto max-w-3xl px-6 py-1.5 flex flex-col items-center gap-1">
            <div className="flex items-center gap-4">
              <Button
                onClick={handleSave}
                className="bg-white text-blue-600 hover:bg-white rounded-xl px-6 h-9 text-sm font-semibold shadow-xs"
              >
                {savingSettings ? (
                  <>
                    <Loader className="h-4 w-4 animate-spin" />
                    <span className="block truncate flex-1 text-left">Saving changes...</span>
                  </>
                ) : (
                  <p className="text-blue-600 hover:text-blue-600">Save Changes</p>
                )}
              </Button>
              <Button
                onClick={handleDismiss}
                variant="ghost"
                className="text-white hover:bg-blue-700 hover:text-white rounded-xl px-4 h-9 text-sm font-medium"
              >
                Dismiss changes
              </Button>
            </div>

          </div>
        </div>,
        document.getElementById('settings-save-bar-portal')
      )}


      {/* Sync confirmation dialog */}
      {syncConfirmOpen && (
        <div
          className="fixed inset-0 z-[9999] bg-black/30 flex justify-center items-center"
          style={{ top: -25, left: 0, right: 0, bottom: 0, position: 'fixed' }}
          onClick={() => setSyncConfirmOpen(false)}
        >
          <div
            className="bg-white rounded-3xl w-[440px] shadow-xl border border-gray-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-8 space-y-4">
              <h3 className="text-base font-semibold">
                {syncConfirmAction === "enable" ? "Enable Team Sync" : "Disable team sync?"}
              </h3>
              <div className="text-sm text-gray-600 space-y-2">
                {syncConfirmAction === "enable" ? (
                  <>
                    <p>This single team sync setting applies to both Meta and TikTok account preferences and copy templates.</p>
                    <p className="font-semibold">For each account, the admin&apos;s saved settings will be used first. If the admin has no saved settings for that account, the first team member with saved settings will be used instead.</p>
                    <p>Existing shared settings will be preserved. Once enabled, any team member can edit shared settings.</p>
                  </>
                ) : (
                  <p>Sync will be disabled for both Meta and TikTok. Each member will receive a personal copy of the current shared settings before returning to personal preferences.</p>
                )}
              </div>
              <div className="flex gap-3 pt-2 w-full">
                <Button
                  variant="outline"
                  onClick={() => setSyncConfirmOpen(false)}
                  className="rounded-2xl flex-1 border-gray-200"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSyncConfirm}
                  className={`rounded-2xl flex-1 ${syncConfirmAction === "enable" ? "bg-blue-500 hover:bg-blue-600 text-white" : "bg-red-500 hover:bg-red-600 text-white"}`}
                >
                  {syncConfirmAction === "enable" ? "Enable sync" : "Disable sync"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}


    </div>
  )

}
