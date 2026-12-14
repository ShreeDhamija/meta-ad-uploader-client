import React, { useState, useEffect, useCallback, useRef } from "react"
import { toast, Toaster } from "sonner"
import { useBlocker } from "react-router"
import { useNavigate, useLocation } from "react-router-dom"
import { v4 as uuidv4 } from "uuid";
import pLimit from "p-limit";

import Header from "../components/header"
import AdAccountSettings from "../components/ad-account-settings"
import AdCreationForm from "../components/ad-creation-form"
import MediaPreview from "../components/media-preview"
import OnboardingWizard from "../components/onboarding-wizard"
import { ONBOARDING_CARDS } from "@/lib/onboardingCards"

import { useAuth } from "../lib/AuthContext"
import { useAppData } from "@/lib/AppContext"
import useGlobalSettings from "@/lib/useGlobalSettings"
import useAdAccountSettings from "@/lib/useAdAccountSettings"
import useSubscription from "@/lib/useSubscriptionSettings"
import { importVariantsFromCsv } from "@/lib/csvVariantImport"
import { saveSettings } from "@/lib/saveSettings"
import {
    createDraft,
    deleteDraft,
    discardDraftMedia,
    downloadDraftMedia,
    importDraftMedia,
    pruneDraftMedia,
    updateDraft,
    uploadLocalDraftMedia,
} from "@/lib/draftApi"
import AdAccountSelectionPopup from "../components/AdAccountSelectionPopup"
import { useIntercom } from "@/lib/useIntercom";
import DesktopIcon from '@/assets/Desktop.webp';
import TrialExpiredPopup from '../components/TrialExpiredPopup';
import { useTikTokAuth } from "@/lib/TikTokAuthContext"
import { getRequiredSelectionPlatforms } from "@/lib/accountSelection"
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://api.withblip.com';
const HOME_CACHE_KEY = 'home_adAccountSettings_cache';
// Last-entered page, link, CTA and copy for one ad account. Restored per field only
// where the ad account's saved preferences don't set a value.
const HOME_FORM_CACHE_KEY = 'home_adCreationForm_cache';

function readHomeFormCache(adAccountId) {
    try {
        const data = JSON.parse(localStorage.getItem(HOME_FORM_CACHE_KEY) || "null");
        if (!data || data.adAccountId !== adAccountId) return null;
        if (Date.now() - data.timestamp > 24 * 60 * 60 * 1000) return null;
        return data;
    } catch {
        return null;
    }
}

const hasText = (values) => Array.isArray(values) && values.some((value) => typeof value === "string" && value.trim());
const MEDIA_PREVIEW_LAUNCH_DURATION_MS = 560;
const EMPTY_PIXEL_TRACKING_OVERRIDE = {
    websitePixelId: null,
    offlineDatasetId: null,
};

// Normalize display/upload names without changing provider IDs, URLs or group keys.
function normalizeImportedFileNames(files) {
    return files.map((file) => typeof file.name === "string" && file.name.includes("/")
        ? { ...file, name: file.name.replace(/\//g, ":") }
        : file);
}

// Check if user has active access


class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true };
    }

    componentDidCatch(error, errorInfo) {
        console.error('Error caught:', error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="p-4 text-center">
                    <p className="text-red-600 mb-2">Something went wrong</p>
                    <button
                        onClick={() => this.setState({ hasError: false })}
                        className="px-4 py-2 bg-blue-500 text-white rounded"
                    >
                        Try Again
                    </button>
                </div>
            );
        }

        return this.props.children;
    }
}


const sortAdSets = (adSets) => {
    const priority = { ACTIVE: 1, PAUSED: 2 };
    return [...adSets].sort((a, b) => {
        const aPriority = priority[a.status] || 3;
        const bPriority = priority[b.status] || 3;
        if (aPriority !== bPriority) return aPriority - bPriority;
        const aSpend = parseFloat(a.spend || 0);
        const bSpend = parseFloat(b.spend || 0);
        return bSpend - aSpend;
    });
};

const fetchAdSetsForCampaigns = async (campaignIds, campaigns) => {
    const results = await Promise.all(
        campaignIds.map((id) =>
            fetch(`${API_BASE_URL}/auth/fetch-adsets?campaignId=${id}`, {
                credentials: "include"
            }).then((res) => res.json())
        )
    );

    return sortAdSets(results.flatMap((data, index) => {
        if (!data.adSets) return [];
        return data.adSets.map((adset) => ({
            ...adset,
            campaignId: campaignIds[index],
            campaignName: campaigns.find((campaign) => campaign.id === campaignIds[index])?.name
        }));
    }));
};

// Move these functions outside the component - around line 20, before the component
const sortCampaigns = (campaigns) => {
    const priority = { ACTIVE: 1, PAUSED: 2 };
    return [...campaigns].sort((a, b) => {
        const aPriority = priority[a.status] || 3;
        const bPriority = priority[b.status] || 3;
        if (aPriority !== bPriority) return aPriority - bPriority;
        if (a.status === "ACTIVE" && b.status === "ACTIVE") {
            const aSpend = parseFloat(a.spend) || 0;
            const bSpend = parseFloat(b.spend) || 0;
            return bSpend - aSpend;
        }
        return 0;
    });
};

const cloneSnapshotValue = (value) => {
    if (Array.isArray(value)) return [...value];
    if (value && typeof value === "object") {
        return JSON.parse(JSON.stringify(value));
    }
    return value;
};

const snapshotValuesEqual = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);

const draftMediaKey = (file) => {
    if (file?.draftKey) return file.draftKey;
    if (file?.isDrive) return file.id;
    if (file?.isDropbox) return file.dropboxId;
    if (file?.isFrameio) return file.frameioId;
    if (file?.isOneDrive) return file.oneDriveId;
    if (file?.isMetaLibrary) return file.type === "image" ? file.hash : file.id;
    return file?.uniqueId || file?.name;
};

/** Re-encodes a webp image as png (Meta rejects webp uploads). */
async function webpToPng(blob) {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    bitmap.close?.();
    return new Promise((resolve, reject) => canvas.toBlob((png) => (png ? resolve(png) : reject(new Error("png conversion failed"))), "image/png"));
}

export default function Home() {
    const { isLoggedIn, userName, userId, handleLogout, authLoading } = useAuth()
    const { showMessenger, hideMessenger } = useIntercom();
    const navigate = useNavigate()
    const location = useLocation()
    const [isLoading, setIsLoading] = useState(false)

    // Onboarding
    const [showOnboardingWizard, setShowOnboardingWizard] = useState(false)
    const {
        hasSeenOnboarding,
        setHasSeenOnboarding,
        hasSeenSettingsOnboarding,
        seenOnboardingCards,
        setSeenOnboardingCards,
        effectiveSeenOnboardingIds,
        loading,
        selectedAdAccountIds,
        selectedTikTokAdvertiserIds,
        uploadSources,
        setUploadSources,
    } = useGlobalSettings();
    const { isTikTokLoggedIn, isLoading: tiktokAuthLoading } = useTikTokAuth()
    const isNewOnboardingUser = !hasSeenOnboarding
    const newUserCards = ONBOARDING_CARDS.filter((c) => !c.existingUsersOnly)
    const unseenOnboardingCards = ONBOARDING_CARDS.filter(
        (c) => !effectiveSeenOnboardingIds.includes(c.id)
    )
    const {
        subscriptionData,
        isOnTrial,
        isTrialExpired,
        hasActiveAccess,
        isPaidSubscriber,
        isPastDue,
        loading: subscriptionLoading,
        canExtendTrial,
        extendTrial
    } = useSubscription()
    const [showTrialExpiredPopup, setShowTrialExpiredPopup] = useState(false);
    const [hasDismissedTrialPopup, setHasDismissedTrialPopup] = useState(false);
    const [showAdAccountPopup, setShowAdAccountPopup] = useState(false)
    const preferredTemplateRef = useRef(null);
    const campaignsLoadedForAccountRef = useRef(null);
    const adSetsLoadedForSelectionRef = useRef("");

    const getCachedState = () => {
        try {
            const cached = localStorage.getItem(HOME_CACHE_KEY);
            if (cached) {
                const data = JSON.parse(cached);
                const isRecent = Date.now() - data.timestamp < 24 * 60 * 60 * 1000;
                if (isRecent) return data;
            }
        } catch (e) {
            console.error('Failed to parse home cache:', e);
        }
        return null;
    };

    const cachedState = getCachedState();

    // Ad account selection and setup
    const [selectedAdAccount, setSelectedAdAccount] = useState(cachedState?.selectedAdAccount || "")
    const [campaigns, setCampaigns] = useState(cachedState?.campaigns || [])
    const [selectedCampaign, setSelectedCampaign] = useState(cachedState?.selectedCampaign || [])
    const [adSets, setAdSets] = useState(cachedState?.adSets || [])
    const [selectedAdSets, setSelectedAdSets] = useState(cachedState?.selectedAdSets || [])
    const [showDuplicateBlock, setShowDuplicateBlock] = useState(cachedState?.showDuplicateBlock || false)
    const [duplicateAdSet, setDuplicateAdSet] = useState(cachedState?.duplicateAdSet || "")
    const [shareNewAdSet, setShareNewAdSet] = useState(cachedState?.shareNewAdSet ?? true);
    const [newAdSetName, setNewAdSetName] = useState(cachedState?.newAdSetName || "")
    const [newAdSetSettings, setNewAdSetSettings] = useState(cachedState?.newAdSetSettings || null)
    const [campaignObjective, setCampaignObjective] = useState(cachedState?.campaignObjective || [])
    const [showDuplicateCampaignBlock, setShowDuplicateCampaignBlock] = useState(cachedState?.showDuplicateCampaignBlock || false)
    const [duplicateCampaign, setDuplicateCampaign] = useState(cachedState?.duplicateCampaign || "")
    const [newCampaignName, setNewCampaignName] = useState(cachedState?.newCampaignName || "")

    // A draft belongs to one source, destination campaign, and account.
    useEffect(() => {
        if (newAdSetSettings && (newAdSetSettings.sourceAdSetId !== duplicateAdSet ||
            newAdSetSettings.campaignId !== selectedCampaign[0] || newAdSetSettings.adAccountId !== selectedAdAccount)) {
            setNewAdSetSettings(null);
        }
    }, [duplicateAdSet, selectedCampaign, selectedAdAccount, newAdSetSettings]);

    // Ad creation form
    const [adName, setAdName] = useState("Default Ad Name With Blip")
    const [adNameFormulaV2, setAdNameFormulaV2] = useState({ rawInput: "" });
    const [headlines, setHeadlines] = useState([""])
    const [descriptions, setDescriptions] = useState([""])
    const [messages, setMessages] = useState([""])
    const [pageId, setPageId] = useState("")
    const [instagramAccountId, setInstagramAccountId] = useState("")
    const [link, setLink] = useState([""])
    const [displayLink, setDisplayLink] = useState("")
    // Saved UTM template name for this launch; "" uses the account's default UTMs
    const [utmTemplate, setUtmTemplate] = useState("")
    const [customLink, setCustomLink] = useState("")
    const [destinationType, setDestinationType] = useState("website")
    const [instantExperienceId, setInstantExperienceId] = useState("")
    const [phoneNumber, setPhoneNumber] = useState("")
    const [showCustomLink, setShowCustomLink] = useState(false)
    const [cta, setCta] = useState("LEARN_MORE")

    const [thumbnail, setThumbnail] = useState(null)
    const [selectedTemplate, setSelectedTemplate] = useState("")
    const [adOrder, setAdOrder] = useState(["adType", "dateType", "fileName", "iteration"]); // Remove "customText"
    const [selectedItems, setSelectedItems] = useState(["adType", "dateType", "fileName"]); // This is fine
    const [adValues, setAdValues] = useState({
        dateType: "MonthYYYY",
        customTexts: {} // Add this for consistency
    });
    const [driveFiles, setDriveFilesState] = useState([]);
    const [dropboxFiles, setDropboxFilesState] = useState([]);
    const setDriveFiles = useCallback((update) => {
        setDriveFilesState((previous) => normalizeImportedFileNames(typeof update === "function" ? update(previous) : update));
    }, []);
    const setDropboxFiles = useCallback((update) => {
        setDropboxFilesState((previous) => normalizeImportedFileNames(typeof update === "function" ? update(previous) : update));
    }, []);
    const [frameioFiles, setFrameioFiles] = useState([]);
    const [oneDriveFiles, setOneDriveFilesState] = useState([]);
    const setOneDriveFiles = useCallback((update) => {
        setOneDriveFilesState((previous) => normalizeImportedFileNames(typeof update === "function" ? update(previous) : update));
    }, []);
    const [launchPaused, setLaunchPaused] = useState(false); // <-- New state
    const [discloseAiMedia, setDiscloseAiMedia] = useState(false);
    const [isPoliticalAd, setIsPoliticalAd] = useState(false);
    const [pixelTrackingOverride, setPixelTrackingOverride] = useState({ ...EMPTY_PIXEL_TRACKING_OVERRIDE });
    const [isCarouselAd, setIsCarouselAd] = useState(false);
    const [adType, setAdType] = useState('regular'); // 'regular' | 'carousel' | 'flexible'
    const [enablePlacementCustomization, setEnablePlacementCustomization] = useState(false);
    const [fileGroups, setFileGroups] = useState([]);
    const [files, setFiles] = useState([])
    const [importedPosts, setImportedPosts] = useState([])
    const [importedFiles, setImportedFiles] = useState([]);
    const [videoThumbs, setVideoThumbs] = useState({})
    const { adAccounts, setAdAccounts, pages, setPages, pagesLoading, adAccountsLoading, refetchAdAccounts } = useAppData()
    const { settings: adAccountSettings, setSettings: setAdAccountSettings, loading: adAccountSettingsLoading, documentExists, refetchCopyTemplates } = useAdAccountSettings(selectedAdAccount)
    const [hasAnyAdAccountSettings, setHasAnyAdAccountSettings] = useState(false);
    const [selectedShopDestination, setSelectedShopDestination] = useState("")
    const [selectedShopDestinationType, setSelectedShopDestinationType] = useState("")
    const [selectedShopProductCatalogId, setSelectedShopProductCatalogId] = useState("")
    const [productExtensionProductSetId, setProductExtensionProductSetId] = useState("")
    const [productExtensionProductCatalogId, setProductExtensionProductCatalogId] = useState("")
    const userHasActiveAccess = hasActiveAccess();
    const [isLoadingAdSets, setIsLoadingAdSets] = useState(false);
    const [selectedFiles, setSelectedFiles] = useState(new Set());
    const [useExistingPosts, setUseExistingPosts] = useState(false);
    const [usePostID, setUsePostID] = useState(false);
    // "Edit Ad Creative while Duplicating": keep useExistingPosts on, but convert
    // the imported ads into Meta Media Library-style media (image hash / video id)
    // so the user builds a fresh creative around them. editCreativeBackupPosts holds
    // the full original import (incl. unsupported ones) so the toggle is reversible.
    const [editAdCreativeMode, setEditAdCreativeMode] = useState(false);
    const [editCreativeBackupPosts, setEditCreativeBackupPosts] = useState([]);
    const [selectedIgOrganicPosts, setSelectedIgOrganicPosts] = useState([]);
    const [isLaunchingMediaPreview, setIsLaunchingMediaPreview] = useState(false);
    const [selectedForm, setSelectedForm] = useState(null);
    const [isPartnershipAd, setIsPartnershipAd] = useState(false);
    const [partnerIgAccountId, setPartnerIgAccountId] = useState("");
    const [partnerFbPageId, setPartnerFbPageId] = useState("");
    const [partnerName, setPartnerName] = useState("");
    const [partnershipIdentityMode, setPartnershipIdentityMode] = useState("dynamic");
    const [partnershipPrimaryIdentity, setPartnershipPrimaryIdentity] = useState("brand");
    // Partnership ad codes: shared by the ad form (inputs, copy) and the media preview (thumbnails).
    const [partnershipSource, setPartnershipSource] = useState("creator");
    const [partnershipAdCodes, setPartnershipAdCodes] = useState([""]);
    const [partnershipCodeLookups, setPartnershipCodeLookups] = useState({}); // { [code]: { status, post?, error? } }
    const [partnershipCodeCaptions, setPartnershipCodeCaptions] = useState({}); // { [code]: edited caption }
    const [adScheduleStartTime, setAdScheduleStartTime] = useState(null);
    const [adScheduleEndTime, setAdScheduleEndTime] = useState(null);

    const [variants, setVariants] = useState([{ id: "default", name: "Default", snapshot: null }]);
    const [activeVariantId, setActiveVariantId] = useState("default");
    const activeVariantIdRef = useRef(activeVariantId);
    activeVariantIdRef.current = activeVariantId;
    const [showVariantOverview, setShowVariantOverview] = useState(false);
    const [variantOverviewHost, setVariantOverviewHost] = useState(null);
    const variantAdSetRequestRef = useRef({});
    const [fileVariantMap, setFileVariantMap] = useState({});
    const [groupVariantMap, setGroupVariantMap] = useState({});
    const [postVariantMap, setPostVariantMap] = useState({});

    const [showMobileBanner, setShowMobileBanner] = useState(true);
    const [adLaunchInProgress, setAdLaunchInProgress] = useState(false);
    const mediaPreviewLaunchTimeoutRef = useRef(null);

    useEffect(() => {
        return () => {
            if (mediaPreviewLaunchTimeoutRef.current) {
                clearTimeout(mediaPreviewLaunchTimeoutRef.current);
            }
        };
    }, []);

    // Enter "Edit Ad Creative while Duplicating": convert imported ads -> Meta
    // library-style media (reusing each ad's existing image hash / video id).
    // Ads without a single reusable asset (carousel / flex / IG boosted posts)
    // can't be edited this way and are set aside, then restored on exit.
    const enterEditAdCreativeMode = useCallback(async () => {
        const videoIds = [...new Set(importedPosts
            .map((post) => post.video_id || post.placement_primary_video_id)
            .filter(Boolean)
            .map(String))];
        const imageHashes = [...new Set(importedPosts.flatMap((post) => {
            if (post.placement_media_type === 'image') return post.placement_image_hashes || [post.placement_primary_image_hash];
            return !post.video_id && post.image_hash ? [post.image_hash] : [];
        }).filter(Boolean).map(String))];

        const fetchMediaNames = async (path, payload, resultKey, hasMedia) => {
            if (!hasMedia) return {};
            try {
                const response = await fetch(`${API_BASE_URL}/auth/${path}`, {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });
                if (!response.ok) throw new Error('Failed to fetch media names');
                const data = await response.json();
                return data[resultKey] || {};
            } catch (error) {
                console.warn(`Failed to load imported media names (${path}):`, error);
                toast.warning('Could not load some media file names. Ad names will be used instead.');
                return {};
            }
        };
        const [videoTitles, imageNames] = await Promise.all([
            fetchMediaNames('video-titles', { videoIds }, 'titles', videoIds.length > 0),
            fetchMediaNames('image-names', { adAccountId: selectedAdAccount, imageHashes }, 'names', imageHashes.length > 0),
        ]);

        const derived = [];
        let skippedCount = 0;
        importedPosts.forEach((post) => {
            if (post.placement_customized_creative_id && post.placement_media_type) {
                const templateKey = `placement:${post.placement_customized_creative_id}:${post.ad_id || post.id}`;
                const previewUrl = post.placement_preview_url || post.image_url;
                const videoTitle = post.placement_primary_video_id ? videoTitles[String(post.placement_primary_video_id)] : null;
                const imageName = post.placement_primary_image_hash ? imageNames[String(post.placement_primary_image_hash)] : null;
                derived.push({
                    type: post.placement_media_type,
                    ...(post.placement_media_type === 'video' ? { id: templateKey, thumbnail_url: previewUrl } : { hash: templateKey, url: previewUrl }),
                    name: videoTitle || imageName || post.ad_name,
                    previewUrl,
                    isPlacementCustomizedTemplate: true,
                    sourcePlacementCreativeId: post.placement_customized_creative_id,
                });
            } else if (post.video_id) {
                derived.push({
                    type: 'video',
                    id: post.video_id,
                    name: videoTitles[String(post.video_id)] || post.ad_name,
                    previewUrl: post.image_url,
                    thumbnail_url: post.image_url,
                });
            } else if (post.image_hash) {
                derived.push({ type: 'image', hash: post.image_hash, name: imageNames[String(post.image_hash)] || post.ad_name, previewUrl: post.image_url, url: post.image_url });
            } else {
                skippedCount += 1;
            }
        });

        if (skippedCount > 0) {
            toast[derived.length === 0 ? 'error' : 'warning'](
                `${skippedCount} ads might have been carousel/flex or instagram boosted posts for which editing is not yet supported.`
            );
        }

        if (derived.length === 0) return;

        setEditCreativeBackupPosts(importedPosts);
        setEnablePlacementCustomization(false);
        setFileGroups([]);
        setSelectedFiles(new Set());
        setImportedFiles(derived);
        setImportedPosts([]);
        setEditAdCreativeMode(true);
    }, [importedPosts, selectedAdAccount]);

    // Exit back to the ad duplication view: restore the full original import
    // (including the ads that couldn't be edited) and drop the derived media.
    const exitEditAdCreativeMode = useCallback(() => {
        setImportedPosts(editCreativeBackupPosts);
        setEditCreativeBackupPosts([]);
        setImportedFiles([]);
        setEditAdCreativeMode(false);
    }, [editCreativeBackupPosts]);

    // Safety net: if we leave Use Existing Posts or switch ad account while in
    // edit-creative mode, reset the mode and drop the (now stale) derived media.
    const editModeAdAccountRef = useRef(selectedAdAccount);
    useEffect(() => {
        if (!editAdCreativeMode) {
            editModeAdAccountRef.current = selectedAdAccount;
            return;
        }
        if (!useExistingPosts || editModeAdAccountRef.current !== selectedAdAccount) {
            setEditAdCreativeMode(false);
            setEditCreativeBackupPosts([]);
            setImportedFiles([]);
        }
        editModeAdAccountRef.current = selectedAdAccount;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [useExistingPosts, selectedAdAccount]);

    // Variants only live in this page's state, so leaving the page loses them.
    const hasVariantsSetUp = variants.length > 1;

    const blocker = useBlocker(({ currentLocation, nextLocation }) => {
        if (!adLaunchInProgress && !hasVariantsSetUp) return false;
        const currentPath = `${currentLocation.pathname}${currentLocation.search}${currentLocation.hash}`;
        const nextPath = `${nextLocation.pathname}${nextLocation.search}${nextLocation.hash}`;
        return currentPath !== nextPath;
    });

    // In-app navigation away with variants set up: native confirm (the launch dialog below covers launches).
    useEffect(() => {
        if (blocker.state !== "blocked" || adLaunchInProgress) return;
        if (window.confirm("You have variants set up. If you leave this page you will lose all progress. Leave anyway?")) {
            blocker.proceed();
        } else {
            blocker.reset();
        }
    }, [blocker, adLaunchInProgress]);

    useEffect(() => {
        if (!adLaunchInProgress && !hasVariantsSetUp) return;

        const handleBeforeUnload = (event) => {
            event.preventDefault();
            event.returnValue = "";
        };

        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }, [adLaunchInProgress, hasVariantsSetUp]);

    const handleStayOnLaunchPage = useCallback(() => {
        if (blocker.state === "blocked") {
            blocker.reset();
        }
    }, [blocker]);

    const handleExitLaunchPage = useCallback(() => {
        if (blocker.state === "blocked") {
            blocker.proceed();
        }
    }, [blocker]);

    const triggerMediaPreviewLaunch = useCallback(() => {
        const hasMediaToLaunch = (
            files.length > 0 ||
            driveFiles.length > 0 ||
            dropboxFiles.length > 0 ||
            frameioFiles.length > 0 ||
            oneDriveFiles.length > 0 ||
            importedPosts.length > 0 ||
            importedFiles.length > 0 ||
            selectedIgOrganicPosts.length > 0
        );

        if (!hasMediaToLaunch) {
            return Promise.resolve();
        }

        if (mediaPreviewLaunchTimeoutRef.current) {
            clearTimeout(mediaPreviewLaunchTimeoutRef.current);
        }

        const prefersReducedMotion = typeof window !== "undefined" &&
            window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        const launchDuration = prefersReducedMotion ? 140 : MEDIA_PREVIEW_LAUNCH_DURATION_MS;

        setIsLaunchingMediaPreview(true);

        return new Promise((resolve) => {
            mediaPreviewLaunchTimeoutRef.current = setTimeout(() => {
                setIsLaunchingMediaPreview(false);
                mediaPreviewLaunchTimeoutRef.current = null;
                resolve();
            }, launchDuration);
        });
    }, [
        files.length,
        driveFiles.length,
        dropboxFiles.length,
        frameioFiles.length,
        oneDriveFiles.length,
        importedPosts.length,
        importedFiles.length,
        selectedIgOrganicPosts.length,
    ]);


    useEffect(() => {
        if (!authLoading && !isLoggedIn) {
            navigate("/login");
        }
    }, [authLoading, isLoggedIn, navigate]);



    useEffect(() => {
        if (!isLoggedIn || loading) return
        if (!hasSeenOnboarding || unseenOnboardingCards.length > 0) {
            setShowOnboardingWizard(true)
        }
    }, [isLoggedIn, loading, hasSeenOnboarding, unseenOnboardingCards.length])

    useEffect(() => {
        if (loading || subscriptionLoading || tiktokAuthLoading) return;

        const requiredPlatforms = getRequiredSelectionPlatforms({
            planType: subscriptionData.planType,
            selectedMetaIds: selectedAdAccountIds,
            selectedTikTokIds: selectedTikTokAdvertiserIds,
            isTikTokConnected: isTikTokLoggedIn,
        })
        setShowAdAccountPopup(requiredPlatforms.length > 0)
    }, [
        isTikTokLoggedIn,
        loading,
        selectedAdAccountIds,
        selectedTikTokAdvertiserIds,
        subscriptionData.planType,
        subscriptionLoading,
        tiktokAuthLoading,
    ])

    useEffect(() => {
        if (!selectedAdAccount || adAccountSettingsLoading) return;
        setLaunchPaused(adAccountSettings.defaultAdStatus === "PAUSED");
    }, [selectedAdAccount, adAccountSettingsLoading, adAccountSettings.defaultAdStatus])

    useEffect(() => {

        if (
            !subscriptionLoading &&
            isTrialExpired &&
            !userHasActiveAccess &&
            !hasDismissedTrialPopup
        ) {
            setShowTrialExpiredPopup(true);
        }



    }, [subscriptionLoading, isTrialExpired, userHasActiveAccess, hasDismissedTrialPopup]);


    // Cache ad account settings state
    useEffect(() => {
        // Only cache if there's a selected ad account
        if (!selectedAdAccount) {
            localStorage.removeItem(HOME_CACHE_KEY);
            return;
        }

        const cacheData = {
            selectedAdAccount,
            campaigns,
            selectedCampaign,
            adSets,
            selectedAdSets,
            showDuplicateBlock,
            duplicateAdSet,
            newAdSetName,
            shareNewAdSet,
            newAdSetSettings,
            campaignObjective,
            showDuplicateCampaignBlock,
            duplicateCampaign,
            newCampaignName,
            timestamp: Date.now()
        };

        localStorage.setItem(HOME_CACHE_KEY, JSON.stringify(cacheData));
    }, [
        selectedAdAccount,
        campaigns,
        selectedCampaign,
        adSets,
        selectedAdSets,
        showDuplicateBlock,
        duplicateAdSet,
        newAdSetName,
        shareNewAdSet,
        newAdSetSettings,
        campaignObjective,
        showDuplicateCampaignBlock,
        duplicateCampaign,
        newCampaignName,

    ]);


    // Save the form fields when leaving the page (e.g. to Preferences) or reloading.
    // With variants set up nothing is remembered, since their media isn't stored either.
    const formCacheValuesRef = useRef(null);
    formCacheValuesRef.current = {
        adAccountId: selectedAdAccount, pageId, instagramAccountId, link, customLink, showCustomLink, cta, headlines, descriptions, messages,
        adNameFormulaV2, hasVariants: variants.length > 1,
    };
    const renderCountRef = useRef(0);
    renderCountRef.current += 1;
    useEffect(() => {
        const mountRenderCount = renderCountRef.current;
        const saveFormCache = () => {
            const { hasVariants, ...values } = formCacheValuesRef.current || {};
            try {
                if (!values.adAccountId || hasVariants) {
                    localStorage.removeItem(HOME_FORM_CACHE_KEY);
                    return;
                }
                localStorage.setItem(HOME_FORM_CACHE_KEY, JSON.stringify({ ...values, timestamp: Date.now() }));
            } catch {
                // Storage unavailable: the form just starts from preferences next time.
            }
        };
        window.addEventListener("pagehide", saveFormCache);
        return () => {
            window.removeEventListener("pagehide", saveFormCache);
            // StrictMode re-runs effects right after mount with no render in between; that isn't a real exit.
            if (renderCountRef.current !== mountRenderCount) saveFormCache();
        };
    }, []);

    useEffect(() => {
        const checkSettings = async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/settings/has-any-ad-account-settings`, {
                    credentials: "include",
                });
                const data = await res.json();
                setHasAnyAdAccountSettings(data.hasAnySettings || false);
            } catch (err) {
                console.error("Failed to check ad account settings:", err);
            }
        };

        if (isLoggedIn) {
            checkSettings();
        }
    }, [isLoggedIn]);

    useEffect(() => {
        if (selectedAdAccount) return;

        setPageId("");
        setInstagramAccountId("");
        setLink([""]);
        setDisplayLink("");
        setPhoneNumber("");
        setCta("LEARN_MORE");
        setSelectedTemplate(undefined);
        setMessages([""]);
        setHeadlines([""]);
        setDescriptions([""]);
        setAdOrder(["adType", "dateType", "fileName", "iteration"]);
        setSelectedItems([]);
        setAdValues({ dateType: "MonthYYYY", customTexts: {} });
        setAdNameFormulaV2({ rawInput: "" });
    }, [selectedAdAccount]);

    useEffect(() => {
        if (!selectedAdAccount) return;

        const cachedForm = readHomeFormCache(selectedAdAccount);
        if (adAccountSettings.defaultPage?.id || !cachedForm?.pageId) {
            setPageId(adAccountSettings.defaultPage?.id || "");
            setInstagramAccountId(adAccountSettings.defaultInstagram?.id || "");
        } else {
            setPageId(cachedForm.pageId);
            setInstagramAccountId(cachedForm.instagramAccountId || "");
        }

        const defaultLink = adAccountSettings.links?.find(link => link.isDefault);
        const linkToUse = defaultLink?.url || adAccountSettings.links?.[0]?.url || "";
        if (linkToUse || !hasText(cachedForm?.link)) {
            setLink([linkToUse]);
        } else {
            setLink(cachedForm.link);
            setCustomLink(cachedForm.customLink || "");
            setShowCustomLink(Boolean(cachedForm.showCustomLink));
        }
        setDisplayLink(adAccountSettings.displayLinks?.[0] || "");
        setUtmTemplate("");

        setCta(adAccountSettings.defaultCTA || cachedForm?.cta || "LEARN_MORE");
        setPixelTrackingOverride({
            websitePixelId: adAccountSettings.pixelTracking?.websitePixelId || null,
            offlineDatasetId: adAccountSettings.pixelTracking?.offlineDatasetId || null,
        });
        setAdNameFormulaV2(
            adAccountSettings.adNameFormulaV2?.rawInput?.trim() || !cachedForm?.adNameFormulaV2?.rawInput?.trim()
                ? adAccountSettings.adNameFormulaV2 || { rawInput: "" }
                : cachedForm.adNameFormulaV2,
        );

        const formula = adAccountSettings.adNameFormula;
        if (!formula || Object.keys(formula).length === 0) {
            setAdOrder(["adType", "dateType", "fileName", "iteration"]);
            setSelectedItems([]);
            setAdValues({ dateType: "MonthYYYY", customTexts: {} });
            return;
        }

        setAdValues({
            dateType: formula.values?.dateType || "MonthYYYY",
            customTexts: formula.values?.customTexts || {}
        });
        setAdOrder(formula.order || ["adType", "dateType", "fileName", "iteration"]);
        setSelectedItems(formula.selected || []);
    }, [
        selectedAdAccount,
        adAccountSettings.defaultPage,
        adAccountSettings.defaultInstagram,
        adAccountSettings.links,
        adAccountSettings.displayLinks,
        adAccountSettings.utmTemplates,
        adAccountSettings.defaultCTA,
        adAccountSettings.pixelTracking,
        adAccountSettings.adNameFormula,
        adAccountSettings.adNameFormulaV2,
    ]);

    useEffect(() => {
        if (!selectedAdAccount) return;

        const templates = adAccountSettings.copyTemplates || {};
        const keys = Object.keys(templates);

        if (keys.length === 0) {
            const cachedForm = readHomeFormCache(selectedAdAccount);
            setSelectedTemplate(undefined);
            setMessages(hasText(cachedForm?.messages) ? cachedForm.messages : [""]);
            setHeadlines(hasText(cachedForm?.headlines) ? cachedForm.headlines : [""]);
            setDescriptions(hasText(cachedForm?.descriptions) ? cachedForm.descriptions : [""]);
            return;
        }

        const preferredName = preferredTemplateRef.current;
        const initialTemplateName = preferredName && keys.includes(preferredName)
            ? preferredName
            : keys.includes(adAccountSettings.defaultTemplateName)
                ? adAccountSettings.defaultTemplateName
                : keys[0];

        preferredTemplateRef.current = null;

        setSelectedTemplate(initialTemplateName);
        const selectedTemplateData = templates[initialTemplateName];
        setMessages(selectedTemplateData?.primaryTexts || [""]);
        setHeadlines(selectedTemplateData?.headlines || [""]);
        setDescriptions(selectedTemplateData?.descriptions || [""]);
    }, [
        selectedAdAccount,
        adAccountSettings.copyTemplates,
        adAccountSettings.defaultTemplateName,
    ]);

    // When the ad account changes while variants exist, wipe each variant's saved snapshot
    // so that switching to it inherits the new account's defaults instead of restoring stale values
    // (page/IG/templates/ad sets that no longer apply to the new account).
    const previousAdAccountRef = useRef(selectedAdAccount);
    useEffect(() => {
        if (previousAdAccountRef.current === selectedAdAccount) return;
        const hadPrevious = Boolean(previousAdAccountRef.current);
        previousAdAccountRef.current = selectedAdAccount;
        setPixelTrackingOverride({ ...EMPTY_PIXEL_TRACKING_OVERRIDE });
        if (!hadPrevious) return;
        setVariants((prev) => prev.map((variant) => ({ ...variant, snapshot: null })));
        setSelectedShopDestination("");
        setSelectedShopDestinationType("");
        setSelectedShopProductCatalogId("");
        setProductExtensionProductSetId("");
        setProductExtensionProductCatalogId("");
        setCustomLink("");
        setDestinationType("website");
        setInstantExperienceId("");
        setShowCustomLink(false);
    }, [selectedAdAccount]);

    // Seed launcher state when arriving from Analytics "Scale Winners" pill.
    // Switches the selected ad account, opens the existing-posts post-ID flow,
    // and appends the chosen winners to importedPosts.
    useEffect(() => {
        const payload = location.state?.scaleWinners;
        if (!Array.isArray(payload) || payload.length === 0) return;

        const incomingAdAccount = location.state?.adAccountId;
        if (incomingAdAccount && incomingAdAccount !== selectedAdAccount) {
            setSelectedAdAccount(incomingAdAccount);
        }
        setUseExistingPosts(true);
        setUsePostID(true);
        setImportedPosts((prev) => {
            const existingIds = new Set(prev.map((p) => p.ad_id || p.id));
            const additions = payload.filter((p) => !existingIds.has(p.ad_id || p.id));
            return [...prev, ...additions];
        });

        // Clear router state so a refresh or re-mount doesn't re-seed.
        navigate(location.pathname, { replace: true, state: null });
    }, [location.state]);

    // Seed launcher state when arriving from Creative Strategy → Generate → Statics
    // ("Launch selected"). Each image is fetched from the creative service and
    // added as a local File, exactly as if it had been uploaded here.
    useEffect(() => {
        const payload = location.state?.creativeImages;
        if (!Array.isArray(payload) || payload.length === 0) return;

        const incomingAdAccount = location.state?.adAccountId;
        if (incomingAdAccount && incomingAdAccount !== selectedAdAccount) {
            setSelectedAdAccount(incomingAdAccount);
        }
        // Clear router state so a refresh or re-mount doesn't re-seed.
        navigate(location.pathname, { replace: true, state: null });

        const toastId = toast.loading(`Importing ${payload.length} image${payload.length === 1 ? "" : "s"} from Creative Strategy…`);
        const limit = pLimit(3);
        (async () => {
            const { creativeApi } = await import("@/lib/creativeApi");
            const results = await Promise.all(payload.map((item, index) => limit(async () => {
                try {
                    let blob = await creativeApi.downloadGenerated(item.id);
                    // Meta does not take webp: convert it to png first.
                    if (blob.type === "image/webp") blob = await webpToPng(blob);
                    const extension = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif" }[blob.type] || "png";
                    const base = String(item.name || `generated-ad-${index + 1}`).replace(/\.[a-z0-9]+$/i, "");
                    const file = new File([blob], `${base}.${extension}`, { type: blob.type || "image/png", lastModified: Date.now() });
                    file.uniqueId = `${file.name}-${file.lastModified}-${uuidv4()}`;
                    return file;
                } catch (error) {
                    console.error("Creative Strategy import failed:", item.id, error);
                    return null;
                }
            })));
            const imported = results.filter(Boolean);
            if (imported.length) setFiles((prev) => [...prev, ...imported]);
            const failed = payload.length - imported.length;
            if (failed === 0) toast.success(`${imported.length} image${imported.length === 1 ? "" : "s"} imported`, { id: toastId });
            else if (imported.length) toast.warning(`${imported.length} imported, ${failed} could not be fetched`, { id: toastId });
            else toast.error("Couldn't import the images from Creative Strategy", { id: toastId });
        })();
    }, [location.state]);

    // Seed launcher state when arriving from Analytics "Flex Ads — Winner Bundle".
    // Items in payload match the importedFiles shape consumed by ad-creation-form.jsx:
    //   { type: 'image', hash, name }   or   { type: 'video', id, name, thumbnailUrl? }
    // We deliberately do NOT preset adType to 'flexible' here — that depends on
    // the campaign/adset the user picks (only some campaigns allow flex), so we
    // let the user choose it from the ad type dropdown on the home page.
    useEffect(() => {
        const payload = location.state?.importedFiles;
        if (!Array.isArray(payload) || payload.length === 0) return;

        const incomingAdAccount = location.state?.adAccountId;
        if (incomingAdAccount && incomingAdAccount !== selectedAdAccount) {
            setSelectedAdAccount(incomingAdAccount);
        }
        setImportedFiles((prev) => {
            // Dedupe against anything already imported (e.g. user navigated back).
            // Images keyed by hash, videos by id — matches getMetaFileId in MetaMediaLibraryModal.
            const existingIds = new Set(
                prev.map((f) => (f.type === 'image' ? f.hash : f.id))
            );
            const additions = payload.filter(
                (f) => !existingIds.has(f.type === 'image' ? f.hash : f.id)
            );
            return [...prev, ...additions];
        });

        // Clear router state so a refresh or re-mount doesn't re-seed.
        navigate(location.pathname, { replace: true, state: null });
    }, [location.state]);



    const handleWizardFinish = async ({ seenIds, fullyCompleted }) => {
        // On new-user completion, mark every card as seen (including
        // existingUsersOnly cards that weren't shown) so they don't surface
        // later when this user becomes "existing".
        const idsToPersist = fullyCompleted && !hasSeenOnboarding
            ? ONBOARDING_CARDS.map((c) => c.id)
            : seenIds
        const mergedSeen = Array.from(new Set([...(seenOnboardingCards || []), ...idsToPersist]))
        const previousSeen = seenOnboardingCards
        const previousHasSeen = hasSeenOnboarding
        setSeenOnboardingCards(mergedSeen)
        if (fullyCompleted && !hasSeenOnboarding) setHasSeenOnboarding(true)
        setShowOnboardingWizard(false)

        try {
            const globalSettings = { seenOnboardingCards: mergedSeen }
            if (fullyCompleted && !previousHasSeen) globalSettings.hasSeenOnboarding = true
            await saveSettings({ globalSettings })
            window.dispatchEvent(new Event('globalSettingsUpdated'))
        } catch (err) {
            setSeenOnboardingCards(previousSeen)
            if (fullyCompleted && !previousHasSeen) setHasSeenOnboarding(previousHasSeen)
            console.error("Failed to save onboarding progress:", err)
        }
    }

    const handleWizardClose = () => {
        setShowOnboardingWizard(false)
    }
    const onItemToggle = (item) => {
        setSelectedItems((prev) =>
            prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
        );
    };

    const captureCurrentSnapshot = useCallback(() => ({
        adName,
        headlines: cloneSnapshotValue(headlines),
        descriptions: cloneSnapshotValue(descriptions),
        messages: cloneSnapshotValue(messages),
        link: cloneSnapshotValue(link),
        displayLink,
        utmTemplate,
        customLink,
        destinationType,
        instantExperienceId,
        showCustomLink,
        cta,
        phoneNumber,
        selectedAdAccount,
        selectedCampaign: cloneSnapshotValue(selectedCampaign),
        selectedAdSets: cloneSnapshotValue(selectedAdSets),
        adSets: cloneSnapshotValue(adSets),
        duplicateAdSet,
        newAdSetName,
        newAdSetSettings,
        showDuplicateBlock,
        duplicateCampaign,
        newCampaignName,
        showDuplicateCampaignBlock,
        campaignObjective: cloneSnapshotValue(campaignObjective),
        pageId,
        instagramAccountId,
        selectedShopDestination,
        selectedShopDestinationType,
        selectedShopProductCatalogId,
        productExtensionProductSetId,
        productExtensionProductCatalogId,
        selectedForm,
        selectedTemplate,
        isPartnershipAd,
        partnerIgAccountId,
        partnerFbPageId,
        partnershipIdentityMode,
        partnershipPrimaryIdentity,
        partnerName,
        adNameFormulaV2: cloneSnapshotValue(adNameFormulaV2),
        adValues: cloneSnapshotValue(adValues),
        adOrder: cloneSnapshotValue(adOrder),
        selectedItems: cloneSnapshotValue(selectedItems),
        adScheduleStartTime,
        adScheduleEndTime,
        launchPaused,
        discloseAiMedia,
        isPoliticalAd,
        pixelTrackingOverride: cloneSnapshotValue(pixelTrackingOverride),
    }), [
        adName,
        headlines,
        descriptions,
        messages,
        link,
        displayLink,
        utmTemplate,
        customLink,
        destinationType,
        instantExperienceId,
        showCustomLink,
        cta,
        phoneNumber,
        selectedAdAccount,
        selectedCampaign,
        selectedAdSets,
        adSets,
        duplicateAdSet,
        newAdSetName,
        newAdSetSettings,
        showDuplicateBlock,
        duplicateCampaign,
        newCampaignName,
        showDuplicateCampaignBlock,
        campaignObjective,
        pageId,
        instagramAccountId,
        selectedShopDestination,
        selectedShopDestinationType,
        selectedShopProductCatalogId,
        productExtensionProductSetId,
        productExtensionProductCatalogId,
        selectedForm,
        selectedTemplate,
        isPartnershipAd,
        partnerIgAccountId,
        partnerFbPageId,
        partnershipIdentityMode,
        partnershipPrimaryIdentity,
        partnerName,
        adNameFormulaV2,
        adValues,
        adOrder,
        selectedItems,
        adScheduleStartTime,
        adScheduleEndTime,
        launchPaused,
        discloseAiMedia,
        isPoliticalAd,
        pixelTrackingOverride,
    ]);

    const hydrateFromSnapshot = useCallback((snapshot) => {
        if (!snapshot) return;

        setAdName(snapshot.adName || "");
        setHeadlines(cloneSnapshotValue(snapshot.headlines) || [""]);
        setDescriptions(cloneSnapshotValue(snapshot.descriptions) || [""]);
        setMessages(cloneSnapshotValue(snapshot.messages) || [""]);
        setLink(cloneSnapshotValue(snapshot.link) || [""]);
        setDisplayLink(snapshot.displayLink || "");
        setUtmTemplate(snapshot.utmTemplate || "");
        setCustomLink(snapshot.customLink || "");
        setDestinationType(snapshot.destinationType === "instant_experience" ? "instant_experience" : "website");
        setInstantExperienceId(snapshot.instantExperienceId || "");
        setShowCustomLink(Boolean(snapshot.showCustomLink));
        setCta(snapshot.cta || "LEARN_MORE");
        setPhoneNumber(snapshot.phoneNumber || "");
        // Persisted drafts intentionally omit the account because it is encoded
        // in their Firestore path. Clearing it here triggers the account-default
        // effects below and wipes the snapshot we just restored.
        if (snapshot.selectedAdAccount) {
            setSelectedAdAccount(snapshot.selectedAdAccount);
        }
        setSelectedCampaign(cloneSnapshotValue(snapshot.selectedCampaign) || []);
        setSelectedAdSets(cloneSnapshotValue(snapshot.selectedAdSets) || []);
        if (snapshot.adSets) {
            setAdSets(cloneSnapshotValue(snapshot.adSets));
        }
        setDuplicateAdSet(snapshot.duplicateAdSet || "");
        setNewAdSetName(snapshot.newAdSetName || "");
        setNewAdSetSettings(cloneSnapshotValue(snapshot.newAdSetSettings) || null);
        setShowDuplicateBlock(Boolean(snapshot.showDuplicateBlock));
        setDuplicateCampaign(snapshot.duplicateCampaign || "");
        setNewCampaignName(snapshot.newCampaignName || "");
        setShowDuplicateCampaignBlock(Boolean(snapshot.showDuplicateCampaignBlock));
        setCampaignObjective(cloneSnapshotValue(snapshot.campaignObjective) || []);
        setPageId(snapshot.pageId || "");
        setInstagramAccountId(snapshot.instagramAccountId || "");
        setSelectedShopDestination(snapshot.selectedShopDestination || "");
        setSelectedShopDestinationType(snapshot.selectedShopDestinationType || "");
        setSelectedShopProductCatalogId(snapshot.selectedShopProductCatalogId || "");
        setProductExtensionProductSetId(snapshot.productExtensionProductSetId || "");
        setProductExtensionProductCatalogId(snapshot.productExtensionProductCatalogId || "");
        setSelectedForm(snapshot.selectedForm || null);
        setSelectedTemplate(snapshot.selectedTemplate ?? "");
        setIsPartnershipAd(Boolean(snapshot.isPartnershipAd));
        setPartnerIgAccountId(snapshot.partnerIgAccountId || "");
        setPartnerFbPageId(snapshot.partnerFbPageId || "");
        setPartnershipIdentityMode(snapshot.partnershipIdentityMode || "dynamic");
        setPartnershipPrimaryIdentity(snapshot.partnershipPrimaryIdentity || "brand");
        setPartnerName(snapshot.partnerName || "");
        setAdNameFormulaV2(cloneSnapshotValue(snapshot.adNameFormulaV2) || { rawInput: "" });
        setAdValues(cloneSnapshotValue(snapshot.adValues) || { dateType: "MonthYYYY", customTexts: {} });
        setAdOrder(cloneSnapshotValue(snapshot.adOrder) || ["adType", "dateType", "fileName", "iteration"]);
        setSelectedItems(cloneSnapshotValue(snapshot.selectedItems) || []);
        setAdScheduleStartTime(snapshot.adScheduleStartTime || null);
        setAdScheduleEndTime(snapshot.adScheduleEndTime || null);
        setLaunchPaused(Boolean(snapshot.launchPaused));
        setDiscloseAiMedia(Boolean(snapshot.discloseAiMedia));
        setIsPoliticalAd(Boolean(snapshot.isPoliticalAd));
        setPixelTrackingOverride(
            cloneSnapshotValue(snapshot.pixelTrackingOverride) || { ...EMPTY_PIXEL_TRACKING_OVERRIDE }
        );
    }, [
        setAdName,
        setHeadlines,
        setDescriptions,
        setMessages,
        setLink,
        setDisplayLink,
        setCustomLink,
        setDestinationType,
        setInstantExperienceId,
        setShowCustomLink,
        setCta,
        setPhoneNumber,
        setSelectedAdAccount,
        setSelectedCampaign,
        setSelectedAdSets,
        setAdSets,
        setDuplicateAdSet,
        setNewAdSetName,
        setShowDuplicateBlock,
        setDuplicateCampaign,
        setNewCampaignName,
        setShowDuplicateCampaignBlock,
        setCampaignObjective,
        setPageId,
        setInstagramAccountId,
        setSelectedShopDestination,
        setSelectedShopDestinationType,
        setSelectedShopProductCatalogId,
        setProductExtensionProductSetId,
        setProductExtensionProductCatalogId,
        setSelectedForm,
        setSelectedTemplate,
        setIsPartnershipAd,
        setPartnerIgAccountId,
        setPartnerFbPageId,
        setPartnershipIdentityMode,
        setPartnershipPrimaryIdentity,
        setPartnerName,
        setAdNameFormulaV2,
        setAdValues,
        setAdOrder,
        setSelectedItems,
        setAdScheduleStartTime,
        setAdScheduleEndTime,
        setLaunchPaused,
        setDiscloseAiMedia,
        setIsPoliticalAd,
        setPixelTrackingOverride,
    ]);

    const switchVariant = useCallback((targetId) => {
        if (targetId === activeVariantId) return;

        const targetVariant = variants.find((variant) => variant.id === targetId);
        if (!targetVariant) return;

        const currentSnapshot = captureCurrentSnapshot();

        setVariants((prev) => prev.map((variant) => {
            if (variant.id === activeVariantId) {
                return { ...variant, snapshot: currentSnapshot };
            }
            if (variant.id === targetId) {
                return { ...variant, snapshot: null };
            }
            return variant;
        }));

        hydrateFromSnapshot(targetVariant.snapshot);
        setActiveVariantId(targetId);
        setSelectedFiles(new Set());
    }, [activeVariantId, captureCurrentSnapshot, hydrateFromSnapshot, variants]);

    // Applies a partial snapshot to any variant: the active variant lives in form state,
    // every other variant lives in its saved snapshot. Used by the variant overview.
    const updateVariantFields = useCallback(async (variantId, patch) => {
        const liveSetters = {
            adNameFormulaV2: setAdNameFormulaV2,
            messages: setMessages,
            headlines: setHeadlines,
            descriptions: setDescriptions,
            link: setLink,
            customLink: setCustomLink,
            showCustomLink: setShowCustomLink,
            selectedTemplate: setSelectedTemplate,
            pageId: setPageId,
            instagramAccountId: setInstagramAccountId,
            partnerIgAccountId: setPartnerIgAccountId,
            partnerFbPageId: setPartnerFbPageId,
            partnerName: setPartnerName,
            isPartnershipAd: setIsPartnershipAd,
            partnershipIdentityMode: setPartnershipIdentityMode,
            partnershipPrimaryIdentity: setPartnershipPrimaryIdentity,
            cta: setCta,
            instantExperienceId: setInstantExperienceId,
            selectedShopDestination: setSelectedShopDestination,
            selectedShopDestinationType: setSelectedShopDestinationType,
            selectedShopProductCatalogId: setSelectedShopProductCatalogId,
            productExtensionProductSetId: setProductExtensionProductSetId,
            productExtensionProductCatalogId: setProductExtensionProductCatalogId,
            selectedCampaign: setSelectedCampaign,
            selectedAdSets: setSelectedAdSets,
            adSets: setAdSets,
            campaignObjective: setCampaignObjective,
            showDuplicateBlock: setShowDuplicateBlock,
            duplicateAdSet: setDuplicateAdSet,
            newAdSetName: setNewAdSetName,
            newAdSetSettings: setNewAdSetSettings,
            showDuplicateCampaignBlock: setShowDuplicateCampaignBlock,
            duplicateCampaign: setDuplicateCampaign,
            newCampaignName: setNewCampaignName,
        };

        // The active variant's ad sets are fetched by the selectedCampaign effect above.
        if (variantId === activeVariantIdRef.current) {
            Object.entries(patch).forEach(([key, value]) => liveSetters[key]?.(value));
            return;
        }

        const patchSnapshot = (nextPatch) => setVariants((prev) => prev.map((variant) => (
            variant.id === variantId && variant.snapshot
                ? { ...variant, snapshot: { ...variant.snapshot, ...nextPatch } }
                : variant
        )));
        patchSnapshot(patch);

        if (!Array.isArray(patch.selectedCampaign) || patch.selectedCampaign.length === 0) return;

        const requestId = (variantAdSetRequestRef.current[variantId] || 0) + 1;
        variantAdSetRequestRef.current[variantId] = requestId;
        try {
            const nextAdSets = await fetchAdSetsForCampaigns(patch.selectedCampaign, campaigns);
            if (variantAdSetRequestRef.current[variantId] !== requestId || variantId === activeVariantIdRef.current) return;
            patchSnapshot({ adSets: nextAdSets });
        } catch (err) {
            toast.error(`Failed to fetch ad sets: ${err.message || "Unknown error occurred"}`);
        }
    }, [campaigns]);

    useEffect(() => {
        if (variants.length <= 1) setShowVariantOverview(false);
    }, [variants.length]);

    const toggleVariantOverview = useCallback((open) => {
        setShowVariantOverview(open);
        window.scrollTo({ top: 0 });
    }, []);

    const getVariantSnapshot = useCallback((variantId) => {
        const current = captureCurrentSnapshot();
        const snapshot = variantId === activeVariantId ? current : variants.find((variant) => variant.id === variantId)?.snapshot || null;
        const defaultSnapshot = activeVariantId === "default" ? current : variants.find((variant) => variant.id === "default")?.snapshot;
        if (!shareNewAdSet || variants.length <= 1 || !(snapshot?.showDuplicateBlock ?? Boolean(snapshot?.duplicateAdSet))) return snapshot;
        const sourceAdSet = defaultSnapshot?.adSets?.find((adSet) => adSet.id === defaultSnapshot?.duplicateAdSet);
        const defaultCampaigns = defaultSnapshot?.selectedCampaign;
        return {
            ...snapshot,
            // The shared ad set is created in Default's campaign.
            ...(defaultSnapshot?.showDuplicateBlock && defaultCampaigns?.length === 1
                ? { selectedCampaign: [...defaultCampaigns], campaignObjective: defaultSnapshot.campaignObjective || [] }
                : {}),
            duplicateAdSet: defaultSnapshot?.duplicateAdSet || "",
            adSets: sourceAdSet
                ? [...(snapshot.adSets || []).filter((adSet) => adSet.id !== sourceAdSet.id), sourceAdSet]
                : snapshot.adSets,
            newAdSetName: defaultSnapshot?.newAdSetName || "",
            newAdSetSettings: defaultSnapshot?.newAdSetSettings || null,
        };
    }, [activeVariantId, captureCurrentSnapshot, variants, shareNewAdSet]);

    const effectiveAdSetVariant = getVariantSnapshot(activeVariantId);

    // Keep actual selections aligned as well as the displayed/published values,
    // so switching back to separate ad sets does not revive an old source.
    const defaultDuplicateAdSet = activeVariantId === "default"
        ? duplicateAdSet
        : variants.find((variant) => variant.id === "default")?.snapshot?.duplicateAdSet || "";
    useEffect(() => {
        if (!shareNewAdSet || variants.length <= 1) return;
        if (activeVariantId !== "default" && showDuplicateBlock && duplicateAdSet !== defaultDuplicateAdSet) {
            setDuplicateAdSet(defaultDuplicateAdSet);
        }
        setVariants((previous) => {
            let changed = false;
            const next = previous.map((variant) => {
                const snapshot = variant.snapshot;
                if (variant.id === "default" || variant.id === activeVariantId || !snapshot ||
                    !(snapshot.showDuplicateBlock ?? Boolean(snapshot.duplicateAdSet)) || snapshot.duplicateAdSet === defaultDuplicateAdSet) return variant;
                changed = true;
                return { ...variant, snapshot: { ...snapshot, duplicateAdSet: defaultDuplicateAdSet, newAdSetSettings: null } };
            });
            return changed ? next : previous;
        });
    }, [shareNewAdSet, variants.length, activeVariantId, showDuplicateBlock, duplicateAdSet, defaultDuplicateAdSet]);

    // With "Launch all in 1 new ad set", every variant launching in a new ad set
    // uses Default's campaign, since that's where the shared ad set is created.
    const defaultVariantSnapshot = variants.find((variant) => variant.id === "default")?.snapshot;
    const defaultCampaignSelection = activeVariantId === "default" ? selectedCampaign : defaultVariantSnapshot?.selectedCampaign;
    const defaultInNewAdSet = activeVariantId === "default" ? showDuplicateBlock : defaultVariantSnapshot?.showDuplicateBlock;
    const sharedAdSetCampaignId = defaultInNewAdSet && defaultCampaignSelection?.length === 1 ? defaultCampaignSelection[0] : "";
    useEffect(() => {
        if (!shareNewAdSet || variants.length <= 1 || !sharedAdSetCampaignId) return;
        const campaign = campaigns.find((item) => item.id === sharedAdSetCampaignId);
        const patch = { selectedCampaign: [sharedAdSetCampaignId], campaignObjective: campaign?.objective ? [campaign.objective] : [] };
        const needsSwitch = (campaignIds) => campaignIds?.length !== 1 || campaignIds[0] !== sharedAdSetCampaignId;
        const switched = [];
        if (activeVariantId !== "default" && showDuplicateBlock && needsSwitch(selectedCampaign)) {
            updateVariantFields(activeVariantId, patch);
            switched.push(variants.find((variant) => variant.id === activeVariantId)?.name || "This variant");
        }
        variants.forEach((variant) => {
            const snapshot = variant.snapshot;
            if (variant.id === "default" || variant.id === activeVariantId || !snapshot ||
                !(snapshot.showDuplicateBlock ?? Boolean(snapshot.duplicateAdSet)) || !needsSwitch(snapshot.selectedCampaign)) return;
            updateVariantFields(variant.id, patch);
            switched.push(variant.name);
        });
        if (switched.length) {
            toast.info(`${switched.join(", ")} switched to Default’s campaign${campaign?.name ? ` “${campaign.name}”` : ""}`, {
                id: "shared-ad-set-campaign-switch",
                description: "Default is set to launch all variants in 1 new ad set, which is created in Default’s campaign.",
            });
        }
    }, [shareNewAdSet, variants, activeVariantId, showDuplicateBlock, selectedCampaign, sharedAdSetCampaignId, campaigns, updateVariantFields]);


    const isFormFieldModified = useCallback((fieldKeys) => {
        if (activeVariantId === "default") return false;

        const activeSnapshot = getVariantSnapshot(activeVariantId);
        const defaultSnapshot = getVariantSnapshot("default");
        if (!activeSnapshot || !defaultSnapshot) return false;

        const keys = Array.isArray(fieldKeys) ? fieldKeys : [fieldKeys];
        return keys.some((key) => !snapshotValuesEqual(activeSnapshot[key], defaultSnapshot[key]));
    }, [activeVariantId, getVariantSnapshot]);

    const buildDraftState = useCallback((mediaItems = [], { resolvedAdName = "", creativeAdNames = {} } = {}) => {
        const orderedVariants = [
            variants.find((variant) => variant.id === "default"),
            ...variants.filter((variant) => variant.id !== "default"),
        ].filter(Boolean);

        const forms = orderedVariants.map((variant) => {
            const values = cloneSnapshotValue(getVariantSnapshot(variant.id)) || {};
            if (variant.id === activeVariantId && resolvedAdName) {
                values.adName = resolvedAdName;
            }
            const variantAdSets = Array.isArray(values.adSets) ? values.adSets : adSets;
            // Account scope is already encoded in the Firestore path, while
            // `adSets` is a fetched option catalogue rather than form state.
            // Keep both out of every persisted form to avoid redundant,
            // potentially large snapshots.
            const persistedValues = { ...values };
            delete persistedValues.selectedAdAccount;
            delete persistedValues.adSets;
            return {
                id: variant.id,
                name: variant.name,
                values: {
                    ...persistedValues,
                    selectionLabels: {
                        campaigns: (values.selectedCampaign || []).map((id) => ({
                            id,
                            name: campaigns.find((campaign) => campaign.id === id)?.name || id,
                        })),
                        adSets: (values.selectedAdSets || []).map((id) => ({
                            id,
                            name: variantAdSets.find((adSet) => adSet.id === id)?.name || id,
                        })),
                        duplicateCampaignName: values.newCampaignName || "",
                        duplicateAdSetName: values.newAdSetName || "",
                        partnerName: values.partnerName || "",
                        page: values.pageId
                            ? {
                                id: values.pageId,
                                name: pages.find((page) => page.id === values.pageId)?.name || values.pageId,
                            }
                            : null,
                        instagramAccount: values.instagramAccountId
                            ? (() => {
                                const account = pages
                                    .flatMap((page) => [
                                        ...(page.instagramAccount ? [page.instagramAccount] : []),
                                        ...(page.additionalInstagramAccounts || []),
                                    ])
                                    .find((item) => item.id === values.instagramAccountId);
                                return {
                                    id: values.instagramAccountId,
                                    name: account?.username || values.instagramAccountId,
                                };
                            })()
                            : null,
                    },
                },
            };
        });

        return {
            forms,
            configuration: {
                adAccount: {
                    id: selectedAdAccount,
                    name: adAccounts.find((account) => account.id === selectedAdAccount)?.name || selectedAdAccount,
                },
                adType,
                isCarouselAd,
                enablePlacementCustomization,
                useExistingPosts,
                usePostID,
                editAdCreativeMode,
                shareNewAdSet,
            },
            mediaLayout: {
                items: mediaItems,
                fileGroups: cloneSnapshotValue(fileGroups),
                fileVariantMap: cloneSnapshotValue(fileVariantMap),
                groupVariantMap: cloneSnapshotValue(groupVariantMap),
                postVariantMap: cloneSnapshotValue(postVariantMap),
                creativeAdNames: cloneSnapshotValue(creativeAdNames),
            },
            posts: {
                importedPosts: cloneSnapshotValue(importedPosts),
                importedFiles: cloneSnapshotValue(importedFiles),
                selectedIgOrganicPosts: cloneSnapshotValue(selectedIgOrganicPosts),
            },
        };
    }, [
        adSets,
        adAccounts,
        adType,
        activeVariantId,
        campaigns,
        editAdCreativeMode,
        enablePlacementCustomization,
        fileGroups,
        fileVariantMap,
        getVariantSnapshot,
        groupVariantMap,
        importedFiles,
        importedPosts,
        isCarouselAd,
        pages,
        postVariantMap,
        selectedAdAccount,
        selectedIgOrganicPosts,
        useExistingPosts,
        usePostID,
        variants,
        shareNewAdSet,
    ]);

    const saveCurrentDraft = useCallback(async (name, draftOptions = {}) => {
        if (!selectedAdAccount) throw new Error("Select an ad account before saving a draft");

        const { onProgress, signal, targetDraft = null } = draftOptions;
        const reportProgress = (value, message) => {
            onProgress?.({ value: Math.max(0, Math.min(100, Math.round(value))), message });
        };
        reportProgress(2, targetDraft ? "Preparing draft update..." : "Creating draft...");
        const created = targetDraft
            ? null
            : await createDraft({ adAccountId: selectedAdAccount, name, signal });
        const draftId = targetDraft?.id || created.id;
        const uploadedMediaIds = new Set();
        const allMedia = [
            ...files.map((file) => ({ file, source: "local", role: "form_media" })),
            ...driveFiles.map((file) => ({ file: { ...file, isDrive: true }, source: "drive", role: "form_media" })),
            ...dropboxFiles.map((file) => ({ file: { ...file, isDropbox: true }, source: "dropbox", role: "form_media" })),
            ...frameioFiles.map((file) => ({ file: { ...file, isFrameio: true }, source: "frameio", role: "form_media" })),
            ...oneDriveFiles.map((file) => ({
                file: { ...file, isOneDrive: true },
                source: "onedrive",
                role: "form_media",
                providerRef: { type: "onedrive_file", id: file.oneDriveItemId, accountId: file.oneDriveDriveId, driveId: file.oneDriveDriveId },
            })),
            ...importedFiles.map((file) => ({
                file: {
                    ...file,
                    isMetaLibrary: true,
                    mimeType: file.mimeType || (file.type === "video" ? "video/mp4" : "image/jpeg"),
                },
                source: "meta",
                role: "preview_only",
                providerRef: file.type === "image"
                    ? { type: "meta_image", hash: file.hash }
                    : { type: "meta_video", id: file.id },
            })),
            ...importedPosts.filter((post) => post.image_url).map((post) => ({
                file: {
                    name: post.ad_name || post.name || "Existing ad",
                    type: "image/jpeg",
                    source: post.image_url,
                    draftKey: `post:${post.id}`,
                },
                source: "meta",
                role: "preview_only",
                providerRef: { type: "existing_post", id: post.id },
            })),
            ...selectedIgOrganicPosts.filter((post) => post.image_url || post.previewUrl || post.thumbnail_url || post.media_url).map((post) => ({
                file: {
                    name: post.caption || "Instagram post",
                    type: "image/jpeg",
                    source: post.image_url || post.previewUrl || post.thumbnail_url || post.media_url,
                    draftKey: `igpost:${post.source_instagram_media_id}`,
                },
                source: "meta",
                role: "preview_only",
                providerRef: { type: "instagram_post", id: post.source_instagram_media_id },
            })),
        ];
        const seenKeys = new Set();
        const uniqueMedia = allMedia.filter(({ file }) => {
            const key = draftMediaKey(file);
            if (!key || seenKeys.has(key)) return false;
            seenKeys.add(key);
            return true;
        });

        try {
            const mediaProgress = new Map(uniqueMedia.map((_, index) => [index, 0]));
            const updateMediaProgress = (index, fraction, fileName) => {
                mediaProgress.set(index, Math.max(0, Math.min(1, fraction)));
                const completed = Array.from(mediaProgress.values()).reduce((sum, value) => sum + value, 0);
                const mediaPercent = uniqueMedia.length > 0 ? completed / uniqueMedia.length : 1;
                reportProgress(5 + (mediaPercent * 87), `Uploading ${fileName}...`);
            };
            const uploadLimit = pLimit(3);
            const localMediaRetryLimit = pLimit(1);
            const transferController = new AbortController();
            const forwardAbort = () => transferController.abort();
            if (signal?.aborted) forwardAbort();
            signal?.addEventListener("abort", forwardAbort, { once: true });
            const transferSignal = transferController.signal;
            const mediaTasks = uniqueMedia.map(({ file, source, role, providerRef }, index) =>
                uploadLimit(async () => {
                    try {
                        if (transferSignal.aborted) throw new DOMException("Draft save cancelled", "AbortError");
                        const originalKey = draftMediaKey(file);
                        const mediaId = uuidv4();
                        const preview = videoThumbs[originalKey];
                        const previewDataUrl = typeof preview === "string" && preview.startsWith("data:")
                            ? preview
                            : null;

                        if (source === "local" && file instanceof File) {
                            await uploadLocalDraftMedia({
                                draftId,
                                adAccountId: selectedAdAccount,
                                mediaId,
                                file,
                                previewDataUrl,
                                width: file.width,
                                height: file.height,
                                signal: transferSignal,
                                retryUploadLimit: localMediaRetryLimit,
                                onProgress: (fraction) => updateMediaProgress(index, fraction, file.name),
                            });
                        } else {
                            updateMediaProgress(index, 0.05, file.name);
                            await importDraftMedia({
                                draftId,
                                adAccountId: selectedAdAccount,
                                mediaId,
                                source: file.isDraftAsset ? "draft_url" : source,
                                file,
                                previewDataUrl,
                                providerRef,
                                signal: transferSignal,
                            });
                        }
                        updateMediaProgress(index, 1, file.name);
                        uploadedMediaIds.add(mediaId);
                        return { mediaId, originalKey, role };
                    } catch (error) {
                        // Let sibling files finish their own retry budgets. The draft is
                        // still finalized only when every media task succeeds.
                        throw error;
                    }
                })
            );
            const mediaResults = await Promise.allSettled(mediaTasks);
            signal?.removeEventListener("abort", forwardAbort);
            const failedMedia = mediaResults.flatMap((result, index) => result.status === "rejected"
                ? [{ fileName: uniqueMedia[index].file.name, reason: result.reason }]
                : []
            );
            if (failedMedia.length > 0) {
                if (signal?.aborted) {
                    throw new DOMException("Draft save cancelled", "AbortError");
                }
                const failureDetails = failedMedia.map(({ fileName, reason }) =>
                    `${fileName}: ${reason?.message || "Unknown media transfer error"}`
                ).join("; ");
                throw new Error(failedMedia.length === 1
                    ? `Failed to save ${failureDetails}`
                    : `Failed to save ${failedMedia.length} files — ${failureDetails}`
                );
            }
            const mediaItems = mediaResults.map((result) => result.value);

            reportProgress(95, "Saving form settings...");
            const state = buildDraftState(mediaItems, draftOptions);
            await updateDraft({
                draftId,
                adAccountId: selectedAdAccount,
                name,
                state,
                signal,
            });

            if (targetDraft) {
                pruneDraftMedia({
                    draftId,
                    adAccountId: selectedAdAccount,
                    keepMediaIds: mediaItems.map((item) => item.mediaId),
                }).catch((cleanupError) => {
                    console.warn("Draft updated, but superseded media could not be pruned:", cleanupError);
                });
            }

            if (!uploadSources.includes("drafts")) {
                const nextSources = [...uploadSources, "drafts"];
                setUploadSources(nextSources);
                try {
                    await saveSettings({ globalSettings: { uploadSources: nextSources } });
                    window.dispatchEvent(new Event("globalSettingsUpdated"));
                } catch (settingsError) {
                    console.warn("Draft saved, but the Drafts upload source preference could not be saved:", settingsError);
                }
            }
            reportProgress(100, targetDraft ? "Draft updated" : "Draft saved");
            return { id: draftId };
        } catch (error) {
            if (targetDraft) {
                await discardDraftMedia({
                    draftId,
                    adAccountId: selectedAdAccount,
                    mediaIds: Array.from(uploadedMediaIds),
                }).catch(() => {});
            } else {
                await deleteDraft({ draftId, adAccountId: selectedAdAccount }).catch(() => {});
            }
            throw error;
        }
    }, [
        buildDraftState,
        driveFiles,
        dropboxFiles,
        files,
        frameioFiles,
        oneDriveFiles,
        importedFiles,
        importedPosts,
        selectedAdAccount,
        selectedIgOrganicPosts,
        setUploadSources,
        uploadSources,
        videoThumbs,
    ]);

    const restoreDraftToForm = useCallback(async (draft) => {
        const state = draft?.state;
        const forms = Array.isArray(state?.forms) ? state.forms : [];
        if (forms.length === 0) throw new Error("This draft does not contain any forms");

        const mediaById = new Map((draft.media || []).map((media) => [media.id, media]));
        const mediaByOriginalKey = new Map(
            (state.mediaLayout?.items || [])
                .map((item) => [item.originalKey, mediaById.get(item.mediaId)])
                .filter(([, media]) => Boolean(media))
        );
        const restoredVideoThumbs = {};
        const restoreLimit = pLimit(3);
        const restoredFiles = (await Promise.all((state.mediaLayout?.items || []).map((item) =>
            restoreLimit(async () => {
                if (item.role === "preview_only") return null;
                const media = mediaById.get(item.mediaId);
                if (!media) return null;
                if ((media.mimeType || "").startsWith("video/")) {
                    restoredVideoThumbs[item.originalKey] = media.previewUrl || "https://api.withblip.com/thumbnail.jpg";
                    return {
                        name: media.name,
                        type: media.mimeType,
                        mimeType: media.mimeType,
                        size: 2 * 1024 * 1024,
                        uniqueId: item.originalKey,
                        isDraftAsset: true,
                        s3Url: media.url,
                        previewUrl: media.previewUrl,
                        width: media.width || null,
                        height: media.height || null,
                        draftId: draft.id,
                        draftMediaId: media.id,
                        draftAdAccountId: selectedAdAccount,
                        isMissingDraftAsset: Boolean(media.deletedAt),
                    };
                }

                let blob;
                let isMissingDraftAsset = Boolean(media.deletedAt);
                if (!isMissingDraftAsset) {
                    try {
                        blob = await downloadDraftMedia({
                            draftId: draft.id,
                            adAccountId: selectedAdAccount,
                            mediaId: media.id,
                        });
                    } catch (error) {
                        isMissingDraftAsset = true;
                        console.warn(`Draft media ${media.name} is no longer available:`, error);
                    }
                }
                const file = new File(
                    isMissingDraftAsset ? [] : [blob],
                    media.name,
                    { type: media.mimeType || blob?.type || "image/jpeg" }
                );
                file.uniqueId = item.originalKey;
                file.isDraftAsset = true;
                file.isMissingDraftAsset = isMissingDraftAsset;
                file.draftId = draft.id;
                file.draftMediaId = media.id;
                file.draftAdAccountId = selectedAdAccount;
                return file;
            })
        ))).filter(Boolean);

        const firstForm = forms[0];
        hydrateFromSnapshot(firstForm.values);
        setVariants(forms.map((form, index) => ({
            id: index === 0 ? "default" : form.id,
            name: index === 0 ? "Default" : form.name,
            snapshot: index === 0 ? null : cloneSnapshotValue(form.values),
        })));
        setActiveVariantId("default");

        // Older drafts retain their original per-variant duplication behavior.
        setShareNewAdSet(state.configuration?.shareNewAdSet ?? false);
        setAdType(state.configuration?.adType || "regular");
        setIsCarouselAd(Boolean(state.configuration?.isCarouselAd));
        setEnablePlacementCustomization(Boolean(state.configuration?.enablePlacementCustomization));
        setUseExistingPosts(Boolean(state.configuration?.useExistingPosts));
        setUsePostID(Boolean(state.configuration?.usePostID));
        setEditAdCreativeMode(Boolean(state.configuration?.editAdCreativeMode));
        setFiles(restoredFiles);
        setDriveFiles([]);
        setDropboxFiles([]);
        setFrameioFiles([]);
        setOneDriveFiles([]);
        setVideoThumbs(restoredVideoThumbs);
        setFileGroups(cloneSnapshotValue(state.mediaLayout?.fileGroups) || []);
        setFileVariantMap(cloneSnapshotValue(state.mediaLayout?.fileVariantMap) || {});
        setGroupVariantMap(cloneSnapshotValue(state.mediaLayout?.groupVariantMap) || {});
        setPostVariantMap(cloneSnapshotValue(state.mediaLayout?.postVariantMap) || {});
        setImportedPosts((cloneSnapshotValue(state.posts?.importedPosts) || []).map((post) => {
            const media = mediaByOriginalKey.get(`post:${post.id}`);
            return media ? { ...post, image_url: media.previewUrl || media.url } : post;
        }));
        setImportedFiles((cloneSnapshotValue(state.posts?.importedFiles) || []).map((file) => {
            const key = file.type === "image" ? file.hash : file.id;
            const media = mediaByOriginalKey.get(key);
            if (!media) return file;
            return file.type === "image"
                ? { ...file, url: media.url, previewUrl: media.previewUrl }
                : { ...file, source: media.url, thumbnail_url: media.previewUrl, previewUrl: media.previewUrl };
        }));
        setSelectedIgOrganicPosts((cloneSnapshotValue(state.posts?.selectedIgOrganicPosts) || []).map((post) => {
            const media = mediaByOriginalKey.get(`igpost:${post.source_instagram_media_id}`);
            return media ? { ...post, previewUrl: media.previewUrl || media.url } : post;
        }));
        setSelectedFiles(new Set());
    }, [hydrateFromSnapshot, selectedAdAccount, setDriveFiles, setDropboxFiles, setOneDriveFiles]);

    // In-memory copy of the whole launcher (every variant, media and its variant
    // assignment) taken when a batch is queued, so failed jobs can be restored.
    // Media arrays are copied shallowly: File objects are references, not data.
    const captureBatchSnapshot = useCallback(() => ({
        activeVariantId,
        variants: variants.map((variant) => ({
            id: variant.id,
            name: variant.name,
            snapshot: variant.id === activeVariantId ? captureCurrentSnapshot() : cloneSnapshotValue(variant.snapshot),
        })),
        configuration: {
            adType,
            isCarouselAd,
            enablePlacementCustomization,
            useExistingPosts,
            usePostID,
            editAdCreativeMode,
            shareNewAdSet,
            partnershipSource,
            partnershipAdCodes: [...partnershipAdCodes],
            partnershipCodeCaptions: { ...partnershipCodeCaptions },
        },
        media: {
            files: [...files],
            driveFiles: [...driveFiles],
            dropboxFiles: [...dropboxFiles],
            frameioFiles: [...frameioFiles],
            oneDriveFiles: [...oneDriveFiles],
            importedFiles: [...importedFiles],
            importedPosts: [...importedPosts],
            selectedIgOrganicPosts: [...selectedIgOrganicPosts],
            videoThumbs: { ...videoThumbs },
            thumbnail,
            fileGroups: fileGroups.map((group) => (Array.isArray(group) ? [...group] : { ...group, fileIds: [...(group.fileIds || [])] })),
            fileVariantMap: { ...fileVariantMap },
            groupVariantMap: { ...groupVariantMap },
            postVariantMap: { ...postVariantMap },
        },
    }), [
        activeVariantId, variants, captureCurrentSnapshot, adType, isCarouselAd, enablePlacementCustomization,
        useExistingPosts, usePostID, editAdCreativeMode, shareNewAdSet, partnershipSource, partnershipAdCodes,
        partnershipCodeCaptions, files, driveFiles, dropboxFiles, frameioFiles, oneDriveFiles, importedFiles,
        importedPosts, selectedIgOrganicPosts, videoThumbs, thumbnail, fileGroups, fileVariantMap, groupVariantMap,
        postVariantMap,
    ]);

    const restoreBatchSnapshot = useCallback((batch) => {
        if (!batch?.variants?.length) return;
        const activeId = batch.variants.some((variant) => variant.id === batch.activeVariantId)
            ? batch.activeVariantId
            : batch.variants[0].id;
        const activeSnapshot = batch.variants.find((variant) => variant.id === activeId)?.snapshot;

        // Restoring a batch from another ad account must not trigger the
        // account-change reset, which would wipe the variant snapshots set below.
        if (activeSnapshot?.selectedAdAccount) previousAdAccountRef.current = activeSnapshot.selectedAdAccount;

        hydrateFromSnapshot(activeSnapshot);
        setVariants(batch.variants.map((variant) => ({
            id: variant.id,
            name: variant.name,
            snapshot: variant.id === activeId ? null : cloneSnapshotValue(variant.snapshot),
        })));
        setActiveVariantId(activeId);

        const configuration = batch.configuration || {};
        setAdType(configuration.adType || "regular");
        setIsCarouselAd(Boolean(configuration.isCarouselAd));
        setEnablePlacementCustomization(Boolean(configuration.enablePlacementCustomization));
        setUseExistingPosts(Boolean(configuration.useExistingPosts));
        setUsePostID(Boolean(configuration.usePostID));
        setEditAdCreativeMode(Boolean(configuration.editAdCreativeMode));
        if (configuration.shareNewAdSet !== undefined) setShareNewAdSet(Boolean(configuration.shareNewAdSet));
        setPartnershipSource(configuration.partnershipSource || "creator");
        setPartnershipAdCodes(configuration.partnershipAdCodes?.length ? [...configuration.partnershipAdCodes] : [""]);
        setPartnershipCodeCaptions({ ...(configuration.partnershipCodeCaptions || {}) });

        const media = batch.media || {};
        setFiles([...(media.files || [])]);
        setDriveFiles([...(media.driveFiles || [])]);
        setDropboxFiles([...(media.dropboxFiles || [])]);
        setFrameioFiles([...(media.frameioFiles || [])]);
        setOneDriveFiles([...(media.oneDriveFiles || [])]);
        setImportedFiles([...(media.importedFiles || [])]);
        setImportedPosts([...(media.importedPosts || [])]);
        setSelectedIgOrganicPosts([...(media.selectedIgOrganicPosts || [])]);
        setVideoThumbs({ ...(media.videoThumbs || {}) });
        setThumbnail(media.thumbnail || null);
        setFileGroups((media.fileGroups || []).map((group) => (
            Array.isArray(group) ? { id: uuidv4(), fileIds: [...group] } : { ...group, fileIds: [...(group.fileIds || [])] }
        )));
        setFileVariantMap({ ...(media.fileVariantMap || {}) });
        setGroupVariantMap({ ...(media.groupVariantMap || {}) });
        setPostVariantMap({ ...(media.postVariantMap || {}) });
        setSelectedFiles(new Set());
    }, [hydrateFromSnapshot, setDriveFiles, setDropboxFiles, setOneDriveFiles]);

    const handleAddVariant = useCallback(() => {
        const usedLetters = new Set(
            variants
                .filter((variant) => variant.id !== "default")
                .map((variant) => variant.name.replace(/^(Form|Variant)\s+/, ""))
        );
        let letterIndex = 0;
        let nextLetter = "";
        while (!nextLetter) {
            let current = letterIndex;
            let candidate = "";
            do {
                candidate = String.fromCharCode(65 + (current % 26)) + candidate;
                current = Math.floor(current / 26) - 1;
            } while (current >= 0);
            letterIndex += 1;

            if (!usedLetters.has(candidate)) {
                nextLetter = candidate;
            }
        }

        const currentSnapshot = captureCurrentSnapshot();
        const defaultSnapshot = cloneSnapshotValue(getVariantSnapshot("default")) || cloneSnapshotValue(currentSnapshot);
        const newVariantId = uuidv4();

        setVariants((prev) => [
            ...prev.map((variant) => (
                variant.id === activeVariantId
                    ? { ...variant, snapshot: currentSnapshot }
                    : variant
            )),
            { id: newVariantId, name: `Variant ${nextLetter}`, snapshot: defaultSnapshot }
        ]);
        setSelectedFiles(new Set());
    }, [activeVariantId, captureCurrentSnapshot, getVariantSnapshot, variants]);

    // CSV → variants. Thin wrapper around the helper; passes the state + setters
    // it needs so all of the parsing/matching/Drive logic lives in csvVariantImport.
    const handleImportCsv = useCallback((file) => {
        return importVariantsFromCsv(file, {
            campaigns,
            pages,
            selectedAdAccount,
            apiBaseUrl: API_BASE_URL,
            adType,
            captureCurrentSnapshot,
            cloneSnapshotValue,
            hydrateFromSnapshot,
            makeId: uuidv4,
            existingVariants: variants,
            setVariants,
            setActiveVariantId,
            setFileVariantMap,
            setDriveFiles,
            setEnablePlacementCustomization,
            setFileGroups,
            setGroupVariantMap,
            toast,
        });
    }, [campaigns, pages, selectedAdAccount, adType, captureCurrentSnapshot, hydrateFromSnapshot, variants, setVariants, setActiveVariantId, setFileVariantMap, setDriveFiles, setEnablePlacementCustomization, setFileGroups, setGroupVariantMap]);

    const handleDeleteVariant = useCallback((variantId) => {
        if (variantId === "default") return;

        const defaultVariant = variants.find((variant) => variant.id === "default");
        const wasActive = variantId === activeVariantId;
        const reassignedCount =
            Object.values(fileVariantMap).filter((value) => value === variantId).length +
            Object.values(groupVariantMap).filter((value) => value === variantId).length +
            Object.values(postVariantMap).filter((value) => value === variantId).length;

        setFileVariantMap((prev) => {
            const next = { ...prev };
            Object.keys(next).forEach((key) => {
                if (next[key] === variantId) delete next[key];
            });
            return next;
        });

        setGroupVariantMap((prev) => {
            const next = { ...prev };
            Object.keys(next).forEach((key) => {
                if (next[key] === variantId) delete next[key];
            });
            return next;
        });

        setPostVariantMap((prev) => {
            const next = { ...prev };
            Object.keys(next).forEach((key) => {
                if (next[key] === variantId) delete next[key];
            });
            return next;
        });

        setVariants((prev) => prev.filter((variant) => variant.id !== variantId));

        if (wasActive) {
            hydrateFromSnapshot(defaultVariant?.snapshot);
            setActiveVariantId("default");
            setVariants((prev) => prev.map((variant) => (
                variant.id === "default" ? { ...variant, snapshot: null } : variant
            )));
        }

        toast.success(
            reassignedCount > 0
                ? `Variant deleted. ${reassignedCount} assignment${reassignedCount === 1 ? "" : "s"} moved to Default.`
                : "Variant deleted."
        );
    }, [activeVariantId, fileVariantMap, groupVariantMap, postVariantMap, hydrateFromSnapshot, variants]);

    const handleDeleteAllVariants = useCallback(() => {
        if (variants.length <= 1) return;

        const defaultVariant = variants.find((variant) => variant.id === "default");
        const defaultSnapshot = activeVariantId === "default"
            ? captureCurrentSnapshot()
            : defaultVariant?.snapshot;
        const clearedAssignments = Object.keys(fileVariantMap).length + Object.keys(groupVariantMap).length + Object.keys(postVariantMap).length;

        setFileVariantMap({});
        setGroupVariantMap({});
        setPostVariantMap({});
        setVariants([{ id: "default", name: "Default", snapshot: null }]);
        setSelectedFiles(new Set());

        if (activeVariantId !== "default" && defaultSnapshot) {
            hydrateFromSnapshot(defaultSnapshot);
        }

        setActiveVariantId("default");

        toast.success(
            clearedAssignments > 0
                ? `All variants deleted. ${clearedAssignments} assignment${clearedAssignments === 1 ? "" : "s"} moved to Default.`
                : "All variants deleted."
        );
    }, [
        activeVariantId,
        captureCurrentSnapshot,
        fileVariantMap,
        groupVariantMap,
        postVariantMap,
        hydrateFromSnapshot,
        variants,
    ]);

    useEffect(() => {
        const activeVariantIds = new Set(variants.map((variant) => variant.id));

        setFileVariantMap((prev) => {
            const next = { ...prev };
            let changed = false;

            Object.keys(next).forEach((key) => {
                if (!activeVariantIds.has(next[key])) {
                    delete next[key];
                    changed = true;
                }
            });

            return changed ? next : prev;
        });

        setGroupVariantMap((prev) => {
            const next = { ...prev };
            let changed = false;

            Object.keys(next).forEach((key) => {
                if (!activeVariantIds.has(next[key])) {
                    delete next[key];
                    changed = true;
                }
            });

            return changed ? next : prev;
        });

        setPostVariantMap((prev) => {
            const next = { ...prev };
            let changed = false;

            Object.keys(next).forEach((key) => {
                if (!activeVariantIds.has(next[key])) {
                    delete next[key];
                    changed = true;
                }
            });

            return changed ? next : prev;
        });
    }, [variants]);

    useEffect(() => {
        const validFileIds = new Set([
            ...files.map((file) => file.isDrive ? file.id : file.uniqueId || file.name),
            ...driveFiles.map((file) => file.id),
            ...dropboxFiles.map((file) => file.dropboxId),
            ...frameioFiles.map((file) => file.frameioId),
            ...oneDriveFiles.map((file) => file.oneDriveId),
            ...importedFiles.map((file) => file.type === "image" ? file.hash : file.id),
        ]);
        const groupedFileIds = new Set(
            fileGroups.flatMap((group) => group.fileIds || [])
        );

        setFileVariantMap((prev) => {
            const next = { ...prev };
            let changed = false;

            Object.keys(next).forEach((key) => {
                if (!validFileIds.has(key) || groupedFileIds.has(key)) {
                    delete next[key];
                    changed = true;
                }
            });

            return changed ? next : prev;
        });
    }, [files, driveFiles, dropboxFiles, frameioFiles, oneDriveFiles, importedFiles, fileGroups]);

    useEffect(() => {
        const validGroupIds = new Set(fileGroups.map((group) => group.id));

        setGroupVariantMap((prev) => {
            const next = { ...prev };
            let changed = false;

            Object.keys(next).forEach((key) => {
                if (!validGroupIds.has(key)) {
                    delete next[key];
                    changed = true;
                }
            });

            return changed ? next : prev;
        });
    }, [fileGroups]);

    useEffect(() => {
        const validPostKeys = new Set([
            ...importedPosts.map((post) => `post:${post.id}`),
            ...selectedIgOrganicPosts.map((post) => `igpost:${post.source_instagram_media_id}`),
        ]);

        setPostVariantMap((prev) => {
            const next = { ...prev };
            let changed = false;

            Object.keys(next).forEach((key) => {
                if (!validPostKeys.has(key)) {
                    delete next[key];
                    changed = true;
                }
            });

            return changed ? next : prev;
        });
    }, [importedPosts, selectedIgOrganicPosts]);

    useEffect(() => {
        if (!selectedAdAccount) {
            campaignsLoadedForAccountRef.current = null;
            setCampaigns([]);
            return;
        }

        if (campaignsLoadedForAccountRef.current === selectedAdAccount) {
            return;
        }

        let cancelled = false;

        const fetchCampaignsForSelectedAccount = async () => {
            try {
                const res = await fetch(
                    `${API_BASE_URL}/auth/fetch-campaigns?adAccountId=${selectedAdAccount}`,
                    { credentials: "include" }
                );
                const data = await res.json();
                if (!cancelled && data.campaigns) {
                    setCampaigns(sortCampaigns(data.campaigns));
                    campaignsLoadedForAccountRef.current = selectedAdAccount;
                }
            } catch (err) {
                if (!cancelled) {
                    console.error("Failed to fetch campaigns for selected ad account:", err);
                }
            }
        };

        fetchCampaignsForSelectedAccount();

        return () => {
            cancelled = true;
        };
    }, [selectedAdAccount, setCampaigns]);

    useEffect(() => {
        const selectionKey = `${selectedAdAccount}:${JSON.stringify([...selectedCampaign].sort())}`;

        if (!selectedAdAccount || selectedCampaign.length === 0) {
            adSetsLoadedForSelectionRef.current = "";
            setAdSets([]);
            return;
        }

        if (adSetsLoadedForSelectionRef.current === selectionKey) {
            return;
        }

        let cancelled = false;

        const fetchAdSetsForSelection = async () => {
            try {
                const allAdSets = await fetchAdSetsForCampaigns(selectedCampaign, campaigns);

                if (!cancelled) {
                    setAdSets(allAdSets);
                    adSetsLoadedForSelectionRef.current = selectionKey;
                }
            } catch (err) {
                if (!cancelled) {
                    console.error("Failed to fetch ad sets for selected campaigns:", err);
                }
            }
        };

        fetchAdSetsForSelection();

        return () => {
            cancelled = true;
        };
    }, [campaigns, selectedAdAccount, selectedCampaign, setAdSets]);


    const handleAdAccountChange = useCallback(async (value) => {
        const adAccountId = value
        setSelectedAdAccount(adAccountId)
        setCampaigns([])
        setAdSets([])
        // setSelectedCampaign("")
        setSelectedCampaign([])
        setSelectedAdSets([])
        if (!adAccountId) return

        // setIsAdAccountChanging(true);
        setIsLoading(true)
        try {
            const res = await fetch(
                `${API_BASE_URL}/auth/fetch-campaigns?adAccountId=${adAccountId}`,
                { credentials: "include" },
            )
            const data = await res.json()
            if (data.campaigns) {
                const priority = {
                    ACTIVE: 1,
                    PAUSED: 2,
                }

                const sortedCampaigns = sortCampaigns(data.campaigns);
                setCampaigns(sortedCampaigns);



            }
        } catch (err) {
            toast.error(`Failed to fetch campaigns: ${err.message || "Unknown error occurred"}`)
            console.error("Failed to fetch campaigns:", err)
        } finally {
            setIsLoading(false)
            // setIsAdAccountChanging(false);
        }
    });

    const handleOnboardingImport = async (adAccountId) => {
        try {
            // Set the selected ad account
            await handleAdAccountChange(adAccountId);
            setAdName("Ad Generated Through Blip");

            // Fetch copy
            const copyRes = await fetch(`${API_BASE_URL}/auth/fetch-single-recent-copy`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ adAccountId })
            });

            if (!copyRes.ok) {
                throw new Error('Failed to fetch copy');
            }

            const copyData = await copyRes.json();

            // Fetch URL
            const urlRes = await fetch(`${API_BASE_URL}/auth/fetch-single-recent-url?adAccountId=${adAccountId}`, {
                credentials: 'include'
            });

            if (!urlRes.ok) {
                throw new Error('Failed to fetch URL');
            }

            const urlData = await urlRes.json();

            // Fetch pages
            const pagesRes = await fetch(`${API_BASE_URL}/auth/fetch-recent-pages?adAccountId=${adAccountId}`, {
                credentials: 'include'
            });
            const pagesData = await pagesRes.json();

            // Set the imported values to state
            if (copyData && copyData.primaryText) {
                setMessages([copyData.primaryText]);
            }
            if (copyData && copyData.headline) {
                setHeadlines([copyData.headline]);
            }
            if (urlData && urlData.link) {
                setCustomLink(urlData.link);
                setShowCustomLink(true);
            }
            if (pagesData && pagesData.pageId) {
                setPageId(pagesData.pageId);
            }
            if (pagesData && pagesData.instagramAccountId) {
                setInstagramAccountId(pagesData.instagramAccountId);
            }

            toast.success('Ad data imported successfully');
        } catch (error) {
            console.error('Failed to import ad data:', error);
            toast.error('Failed to import ad data');
        }
    };
    const refreshAdSets = useCallback(async () => {
        if (!selectedCampaign) return
        setIsLoading(true)
        setIsLoadingAdSets(true);

        try {
            const res = await fetch(
                `${API_BASE_URL}/auth/fetch-adsets?campaignId=${selectedCampaign}`,
                { credentials: "include" },
            )
            const data = await res.json()
            if (data.adSets) {
                setAdSets(sortAdSets(data.adSets))
                toast.success("Ad sets updated!")
            }
        } catch (err) {
            toast.error(`Failed to fetch ad sets: ${err.message || "Unknown error"}`)
            console.error("Failed to fetch ad sets:", err)
        } finally {
            setIsLoading(false)
            setIsLoadingAdSets(false);

        }
    });

    const handleExtendTrial = async () => {
        const result = await extendTrial();
        if (result.success) {
            setShowTrialExpiredPopup(false);
            toast.success("Trial Extended Successfully, reloading...")
            setTimeout(() => {
                window.location.reload();
            }, 500);
        }
    };

    const handleUpdatePayment = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/stripe/customer-portal`, {
                method: 'POST',
                credentials: 'include',
            });
            if (!res.ok) {
                toast.error("Couldn't open payment update page");
                return;
            }
            const { url } = await res.json();
            window.location.href = url;
        } catch {
            toast.error("Couldn't open payment update page");
        }
    };

    const handleAdSetAdCountsUpdate = useCallback((countsByAdSet) => {
        if (!countsByAdSet || Object.keys(countsByAdSet).length === 0) {
            return;
        }

        setAdSets((prev) => {
            let didUpdate = false;

            const nextAdSets = prev.map((adSet) => {
                const increment = countsByAdSet[adSet.id];
                if (!increment) {
                    return adSet;
                }

                didUpdate = true;
                const currentTotalAds = Number(adSet.totalAds) || 0;

                return {
                    ...adSet,
                    totalAds: currentTotalAds + increment,
                };
            });

            return didUpdate ? sortAdSets(nextAdSets) : prev;
        });
    }, []);

    const handleLocalAdSetCreated = useCallback(({ newAdSetId, sourceAdSetId, name, campaignId, endTime }) => {
        if (!newAdSetId) {
            return;
        }

        setAdSets((prev) => {
            if (prev.some((adSet) => adSet.id === newAdSetId)) {
                return prev;
            }

            const sourceAdSet = prev.find((adSet) => adSet.id === sourceAdSetId);
            const fallbackCampaign = campaigns.find((campaign) => campaign.id === campaignId);

            const createdAdSet = {
                ...(sourceAdSet || {}),
                ...(endTime !== undefined ? { end_time: endTime || null } : {}),
                id: newAdSetId,
                name: name || sourceAdSet?.name || newAdSetId,
                campaignId: campaignId || sourceAdSet?.campaignId,
                campaignName: sourceAdSet?.campaignName || fallbackCampaign?.name,
                totalAds: 0,
                spend: 0,
            };

            return sortAdSets([...prev, createdAdSet]);
        });
    }, [campaigns]);




    if (authLoading) return null

    return (

        <>

            {/* Mobile message - hidden on desktop */}
            {showMobileBanner && (
                <div className="mobile-message fixed inset-0 bg-white flex-col items-center justify-center p-6 z-[100] hidden">
                    <div className="text-center max-w-md">
                        <img src={DesktopIcon} alt="Desktop computer" className="w-24 h-24 mb-4 mx-auto" />
                        <h1 className="text-2xl font-bold text-gray-900 mb-4">Desktop Recommended</h1>
                        <p className="text-gray-600 mb-6">
                            Thanks for signing up! <br></br>Blip works best on a bigger screen. <br></br> We've sent you an email to help you<br></br> pick up from here.
                        </p>
                        <button
                            onClick={() => setShowMobileBanner(false)}
                            className="mt-4 px-6 py-2 text-sm text-white bg-blue-600 rounded-xl hover:text-blue-700 transition-colors"
                        >
                            Continue Anyway
                        </button>
                    </div>
                </div>
            )}

            <div className={`w-full max-w-[1600px] mx-auto py-8 px-2 sm:px-4 md:px-6 ${showVariantOverview ? "flex h-dvh flex-col overflow-hidden" : ""}`}>
                <div className="shrink-0">
                    <Header isLoggedIn={isLoggedIn} userName={userName} handleLogout={handleLogout} showMessenger={showMessenger} hideMessenger={hideMessenger} />
                </div>
                {/* Collapsed rather than unmounted while the overview is open so form state, the
                    variant pill and the job queue (both position: fixed) stay alive. `relative` makes
                    this the containing block for absolutely positioned descendants (hidden inputs,
                    sr-only text) so they're clipped too instead of stretching the page height. */}
                <div className={`flex flex-col lg:flex-row gap-6 min-w-0 ${showVariantOverview ? "relative h-0 min-h-0 shrink-0 overflow-hidden" : ""}`}>
                    <div className={`flex-1 lg:flex-[55] min-w-0 space-y-6 ${!userHasActiveAccess ? 'pointer-events-none opacity-50 cursor-not-allowed' : ''}`}>
                        <AdAccountSettings
                            isLoading={isLoading}
                            setIsLoading={setIsLoading}
                            isLoadingAdSets={isLoadingAdSets}
                            adAccounts={adAccounts}
                            setAdAccounts={setAdAccounts}
                            selectedAdAccount={selectedAdAccount}
                            setSelectedAdAccount={setSelectedAdAccount}
                            adAccountsLoading={adAccountsLoading}
                            campaigns={campaigns}
                            setCampaigns={setCampaigns}
                            selectedCampaign={selectedCampaign}
                            setSelectedCampaign={setSelectedCampaign}
                            adSets={effectiveAdSetVariant?.adSets || adSets}
                            setAdSets={setAdSets}
                            selectedAdSets={selectedAdSets}
                            setSelectedAdSets={setSelectedAdSets}
                            showDuplicateBlock={showDuplicateBlock}
                            setShowDuplicateBlock={setShowDuplicateBlock}
                            duplicateAdSet={effectiveAdSetVariant?.duplicateAdSet || ""}
                            setDuplicateAdSet={setDuplicateAdSet}
                            campaignObjective={campaignObjective}
                            setCampaignObjective={setCampaignObjective}
                            newAdSetName={effectiveAdSetVariant?.newAdSetName || ""}
                            shareNewAdSet={shareNewAdSet}
                            setShareNewAdSet={setShareNewAdSet}
                            setNewAdSetName={setNewAdSetName}
                            newAdSetSettings={effectiveAdSetVariant?.newAdSetSettings || null}
                            setNewAdSetSettings={setNewAdSetSettings}
                            showDuplicateCampaignBlock={showDuplicateCampaignBlock}
                            setShowDuplicateCampaignBlock={setShowDuplicateCampaignBlock}
                            duplicateCampaign={duplicateCampaign}
                            setDuplicateCampaign={setDuplicateCampaign}
                            newCampaignName={newCampaignName}
                            setNewCampaignName={setNewCampaignName}
                            documentExists={documentExists}
                            refreshAdSets={refreshAdSets}
                            sortAdSets={sortAdSets}
                            sortCampaigns={sortCampaigns}
                            useExistingPosts={useExistingPosts}
                            setUseExistingPosts={setUseExistingPosts}
                            usePostID={usePostID}
                            importedPosts={importedPosts}
                            editAdCreativeMode={editAdCreativeMode}
                            enterEditAdCreativeMode={enterEditAdCreativeMode}
                            exitEditAdCreativeMode={exitEditAdCreativeMode}
                            isFormFieldModified={isFormFieldModified}
                            variants={variants}
                            activeVariantId={activeVariantId}
                        />

                        <AdCreationForm
                            isLoading={isLoading}
                            setIsLoading={setIsLoading}
                            adAccounts={adAccounts}
                            setAdAccounts={setAdAccounts}
                            pages={pages}
                            setPages={setPages}
                            pagesLoading={pagesLoading}
                            pageId={pageId}
                            setPageId={setPageId}
                            instagramAccountId={instagramAccountId}
                            setInstagramAccountId={setInstagramAccountId}
                            adName={adName}
                            setAdName={setAdName}
                            adOrder={adOrder}
                            setAdOrder={setAdOrder}
                            selectedItems={selectedItems}
                            setSelectedItems={setSelectedItems}
                            onItemToggle={onItemToggle}
                            adValues={adValues}
                            setAdValues={setAdValues}
                            messages={messages}
                            setMessages={setMessages}
                            headlines={headlines}
                            setHeadlines={setHeadlines}
                            descriptions={descriptions}
                            setDescriptions={setDescriptions}
                            link={link}
                            setLink={setLink}
                            displayLink={displayLink}
                            setDisplayLink={setDisplayLink}
                            utmTemplate={utmTemplate}
                            setUtmTemplate={setUtmTemplate}
                            customLink={customLink}
                            setCustomLink={setCustomLink}
                            destinationType={destinationType}
                            setDestinationType={setDestinationType}
                            instantExperienceId={instantExperienceId}
                            setInstantExperienceId={setInstantExperienceId}
                            phoneNumber={phoneNumber}
                            setPhoneNumber={setPhoneNumber}
                            showCustomLink={showCustomLink}
                            setShowCustomLink={setShowCustomLink}
                            cta={cta}
                            setCta={setCta}
                            thumbnail={thumbnail}
                            setThumbnail={setThumbnail}
                            files={files}
                            setFiles={setFiles}
                            importedPosts={importedPosts}
                            setImportedPosts={setImportedPosts}
                            importedFiles={importedFiles}
                            setImportedFiles={setImportedFiles}
                            selectedIgOrganicPosts={selectedIgOrganicPosts}
                            setSelectedIgOrganicPosts={setSelectedIgOrganicPosts}
                            videoThumbs={videoThumbs}
                            setVideoThumbs={setVideoThumbs}
                            selectedAdSets={selectedAdSets}
                            setSelectedAdSets={setSelectedAdSets}
                            duplicateAdSet={effectiveAdSetVariant?.duplicateAdSet || ""}
                            setDuplicateAdSet={setDuplicateAdSet}
                            showDuplicateBlock={showDuplicateBlock}
                            campaigns={campaigns}
                            selectedCampaign={selectedCampaign}
                            setSelectedCampaign={setSelectedCampaign}
                            selectedAdAccount={selectedAdAccount}
                            setSelectedAdAccount={setSelectedAdAccount}
                            adSets={effectiveAdSetVariant?.adSets || adSets}
                            copyTemplates={adAccountSettings.copyTemplates || {}}
                            defaultTemplateName={adAccountSettings.defaultTemplateName || ""}
                            selectedTemplate={selectedTemplate}
                            setSelectedTemplate={setSelectedTemplate}
                            driveFiles={driveFiles}
                            setDriveFiles={setDriveFiles}
                            dropboxFiles={dropboxFiles}
                            setDropboxFiles={setDropboxFiles}
                            frameioFiles={frameioFiles}
                            setFrameioFiles={setFrameioFiles}
                            oneDriveFiles={oneDriveFiles}
                            setOneDriveFiles={setOneDriveFiles}
                            selectedShopDestination={selectedShopDestination}
                            setSelectedShopDestination={setSelectedShopDestination}
                            selectedShopDestinationType={selectedShopDestinationType}
                            setSelectedShopDestinationType={setSelectedShopDestinationType}
                            selectedShopProductCatalogId={selectedShopProductCatalogId}
                            setSelectedShopProductCatalogId={setSelectedShopProductCatalogId}
                            productExtensionProductSetId={productExtensionProductSetId}
                            setProductExtensionProductSetId={setProductExtensionProductSetId}
                            productExtensionProductCatalogId={productExtensionProductCatalogId}
                            setProductExtensionProductCatalogId={setProductExtensionProductCatalogId}
                            selectedForm={selectedForm}
                            setSelectedForm={setSelectedForm}
                            newAdSetName={effectiveAdSetVariant?.newAdSetName || ""}
                            shareNewAdSet={shareNewAdSet}
                            setNewAdSetName={setNewAdSetName}
                            newAdSetSettings={effectiveAdSetVariant?.newAdSetSettings || null}
                            setNewAdSetSettings={setNewAdSetSettings}
                            launchPaused={launchPaused}
                            setLaunchPaused={setLaunchPaused}
                            discloseAiMedia={discloseAiMedia}
                            setDiscloseAiMedia={setDiscloseAiMedia}
                            isPoliticalAd={isPoliticalAd}
                            setIsPoliticalAd={setIsPoliticalAd}
                            pixelTrackingOverride={pixelTrackingOverride}
                            setPixelTrackingOverride={setPixelTrackingOverride}
                            isCarouselAd={isCarouselAd}
                            setIsCarouselAd={setIsCarouselAd}
                            adType={adType}
                            setAdType={setAdType}
                            enablePlacementCustomization={enablePlacementCustomization}
                            setEnablePlacementCustomization={setEnablePlacementCustomization}
                            fileGroups={fileGroups}
                            setFileGroups={setFileGroups}
                            adAccountSettings={adAccountSettings}
                            setAdAccountSettings={setAdAccountSettings}
                            refreshAdSets={refreshAdSets}
                            adNameFormulaV2={adNameFormulaV2}
                            setAdNameFormulaV2={setAdNameFormulaV2}
                            teamId={subscriptionData.teamId}
                            campaignObjective={campaignObjective}
                            selectedFiles={selectedFiles}
                            setSelectedFiles={setSelectedFiles}
                            useExistingPosts={useExistingPosts}
                            editAdCreativeMode={editAdCreativeMode}
                            usePostID={usePostID}
                            setUsePostID={setUsePostID}
                            refetchCopyTemplates={refetchCopyTemplates}
                            preferredTemplateRef={preferredTemplateRef}
                            onAdSetCountsCreated={handleAdSetAdCountsUpdate}
                            onAdSetCreated={handleLocalAdSetCreated}
                            isPartnershipAd={isPartnershipAd}
                            setIsPartnershipAd={setIsPartnershipAd}
                            partnerIgAccountId={partnerIgAccountId}
                            setPartnerIgAccountId={setPartnerIgAccountId}
                            partnerFbPageId={partnerFbPageId}
                            setPartnerFbPageId={setPartnerFbPageId}
                            partnerName={partnerName}
                            setPartnerName={setPartnerName}
                            partnershipIdentityMode={partnershipIdentityMode}
                            setPartnershipIdentityMode={setPartnershipIdentityMode}
                            partnershipPrimaryIdentity={partnershipPrimaryIdentity}
                            setPartnershipPrimaryIdentity={setPartnershipPrimaryIdentity}
                            partnershipSource={partnershipSource}
                            setPartnershipSource={setPartnershipSource}
                            partnershipAdCodes={partnershipAdCodes}
                            setPartnershipAdCodes={setPartnershipAdCodes}
                            partnershipCodeLookups={partnershipCodeLookups}
                            setPartnershipCodeLookups={setPartnershipCodeLookups}
                            partnershipCodeCaptions={partnershipCodeCaptions}
                            setPartnershipCodeCaptions={setPartnershipCodeCaptions}
                            adScheduleStartTime={adScheduleStartTime}
                            setAdScheduleStartTime={setAdScheduleStartTime}
                            adScheduleEndTime={adScheduleEndTime}
                            setAdScheduleEndTime={setAdScheduleEndTime}
                            variants={variants}
                            setVariants={setVariants}
                            activeVariantId={activeVariantId}
                            setActiveVariantId={setActiveVariantId}
                            switchVariant={switchVariant}
                            handleAddVariant={handleAddVariant}
                            handleDeleteVariant={handleDeleteVariant}
                            handleDeleteAllVariants={handleDeleteAllVariants}
                            isFormFieldModified={isFormFieldModified}
                            fileVariantMap={fileVariantMap}
                            setFileVariantMap={setFileVariantMap}
                            groupVariantMap={groupVariantMap}
                            setGroupVariantMap={setGroupVariantMap}
                            postVariantMap={postVariantMap}
                            setPostVariantMap={setPostVariantMap}
                            onImportCsv={handleImportCsv}
                            onBeforeMediaClear={triggerMediaPreviewLaunch}
                            onAdLaunchInProgressChange={setAdLaunchInProgress}
                            onSaveDraft={saveCurrentDraft}
                            onRestoreDraft={restoreDraftToForm}
                            captureBatchSnapshot={captureBatchSnapshot}
                            restoreBatchSnapshot={restoreBatchSnapshot}
                            showVariantOverview={showVariantOverview}
                            onToggleVariantOverview={toggleVariantOverview}
                            variantOverviewHost={variantOverviewHost}
                            updateVariantFields={updateVariantFields}


                        />
                    </div>

                    {/* <div className="flex-1 min-w-0"> */}
                    <div className={`flex-1 lg:flex-[45] min-w-0 ${!userHasActiveAccess ? 'pointer-events-none opacity-50 cursor-not-allowed' : ''}`}>
                        <ErrorBoundary>
                            <MediaPreview
                                files={[...files, ...driveFiles.map((f) => ({ ...f, isDrive: true }))]}
                                setFiles={setFiles}
                                importedPosts={importedPosts}
                                setImportedPosts={setImportedPosts}
                                driveFiles={driveFiles}
                                setDriveFiles={setDriveFiles}
                                dropboxFiles={dropboxFiles}
                                setDropboxFiles={setDropboxFiles}
                                frameioFiles={frameioFiles}
                                setFrameioFiles={setFrameioFiles}
                                oneDriveFiles={oneDriveFiles}
                                setOneDriveFiles={setOneDriveFiles}
                                importedFiles={importedFiles}
                                setImportedFiles={setImportedFiles}
                                videoThumbs={videoThumbs}
                                isCarouselAd={isCarouselAd}
                                adType={adType}
                                enablePlacementCustomization={enablePlacementCustomization}
                                setEnablePlacementCustomization={setEnablePlacementCustomization}
                                fileGroups={fileGroups}
                                setFileGroups={setFileGroups}
                                selectedAdSets={selectedAdSets}
                                adSets={effectiveAdSetVariant?.adSets || adSets}
                                duplicateAdSet={effectiveAdSetVariant?.duplicateAdSet || ""}
                                selectedFiles={selectedFiles}
                                setSelectedFiles={setSelectedFiles}
                                selectedIgOrganicPosts={selectedIgOrganicPosts}
                                setSelectedIgOrganicPosts={setSelectedIgOrganicPosts}
                                variants={variants}
                                activeVariantId={activeVariantId}
                                handleAddVariant={handleAddVariant}
                                handleDeleteAllVariants={handleDeleteAllVariants}
                                fileVariantMap={fileVariantMap}
                                setFileVariantMap={setFileVariantMap}
                                groupVariantMap={groupVariantMap}
                                setGroupVariantMap={setGroupVariantMap}
                                postVariantMap={postVariantMap}
                                setPostVariantMap={setPostVariantMap}
                                isLaunchingMedia={isLaunchingMediaPreview}
                                partnershipCodePosts={
                                    isPartnershipAd && partnershipSource === "code"
                                        ? [...new Set(partnershipAdCodes.map((code) => code.trim()).filter(Boolean))]
                                            .filter((code) => ["ok", "not_found"].includes(partnershipCodeLookups[code]?.status))
                                            .map((code) =>
                                                partnershipCodeLookups[code].status === "ok"
                                                    ? { code, ...partnershipCodeLookups[code].post }
                                                    : { code, previewNotFound: true },
                                            )
                                        : []
                                }
                                onRemovePartnershipCode={(code) =>
                                    setPartnershipAdCodes((prev) => {
                                        const next = prev.filter((value) => value.trim() !== code);
                                        return next.length > 0 ? next : [""];
                                    })
                                }
                            />
                        </ErrorBoundary>

                    </div>
                </div>
                {/* Keep the overview inside the viewport, with room below for the fixed variant pill. */}
                <div ref={setVariantOverviewHost} className={showVariantOverview ? "min-h-0 flex-1 pb-20" : "hidden"} />
            </div>

            {showOnboardingWizard && (isNewOnboardingUser || unseenOnboardingCards.length > 0) && (
                <OnboardingWizard
                    isNewUser={isNewOnboardingUser}
                    userName={userName}
                    cards={isNewOnboardingUser ? newUserCards : unseenOnboardingCards}
                    adAccounts={adAccounts}
                    onImport={handleOnboardingImport}
                    onGoToSettings={() => navigate("/settings")}
                    onNavigate={(path) => navigate(path)}
                    onFinish={handleWizardFinish}
                    onClose={handleWizardClose}
                />
            )}

            {showTrialExpiredPopup && (
                <TrialExpiredPopup
                    onClose={() => {
                        setShowTrialExpiredPopup(false);
                        setHasDismissedTrialPopup(true);
                    }}
                    onUpgrade={() => {
                        // Navigate to billing tab in settings
                        navigate("/settings?tab=billing");
                        setShowTrialExpiredPopup(false);
                        setHasDismissedTrialPopup(true);
                    }}
                    joinTeam={() => {
                        // Navigate to billing tab in settings
                        navigate("/settings?tab=team");
                        setShowTrialExpiredPopup(false);
                        setHasDismissedTrialPopup(true);
                    }}
                    onChatWithUs={() => {
                        showMessenger();
                        setShowTrialExpiredPopup(false);
                        setHasDismissedTrialPopup(true);
                    }}
                    canExtendTrial={canExtendTrial()}
                    onExtendTrial={handleExtendTrial}
                    isTeamOwner={!!(subscriptionData.canManageBilling ?? subscriptionData.isTeamOwner) && !!subscriptionData.teamId}
                    isTeamMember={!(subscriptionData.canManageBilling ?? subscriptionData.isTeamOwner) && !!subscriptionData.teamId}
                    isPastDue={isPastDue()}
                    onUpdatePayment={handleUpdatePayment}
                />
            )}

            <AdAccountSelectionPopup
                isOpen={showAdAccountPopup}
                onClose={() => setShowAdAccountPopup(false)}
                platforms={getRequiredSelectionPlatforms({
                    planType: subscriptionData.planType,
                    selectedMetaIds: selectedAdAccountIds,
                    selectedTikTokIds: selectedTikTokAdvertiserIds,
                    isTikTokConnected: isTikTokLoggedIn,
                })}
                planType={subscriptionData.planType}
                selectedAdAccountIds={selectedAdAccountIds}
                selectedTikTokAdvertiserIds={selectedTikTokAdvertiserIds}
            />

            {blocker.state === "blocked" && adLaunchInProgress && (
                <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4">
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="ad-launch-exit-warning-title"
                        className="w-full max-w-[460px] rounded-[28px] bg-white p-6 shadow-2xl"
                    >
                        <h2 id="ad-launch-exit-warning-title" className="text-xl font-semibold text-gray-950">
                            Ad launch in progress
                        </h2>
                        <p className="mt-3 text-sm leading-6 text-gray-600">
                            Stay on this page while your ads are being created or uploaded. If you leave now, the ad creation progress will be lost.
                        </p>
                        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row">
                            <button
                                type="button"
                                onClick={handleExitLaunchPage}
                                className="w-full rounded-full bg-red-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-red-700 sm:flex-[0.85]"
                            >
                                Exit Anyway
                            </button>
                            <button
                                type="button"
                                onClick={handleStayOnLaunchPage}
                                className="w-full rounded-full bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 sm:flex-[1.35]"
                            >
                                Stay And Continue Ad Launch
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <Toaster richColors position="bottom-left" closeButton />


        </>
    )
}
