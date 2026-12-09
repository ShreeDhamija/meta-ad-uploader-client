"use client";

import { Button } from "@/components/ui/button";
import TikTokReauthDialog from "@/components/TikTokReauthDialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import TikTokReorderAdNameParts from "@/components/ui/TikTokReorderAdNameParts";
import { useNavigate } from "react-router-dom";
import TikTokPostSelectorInline from "./TikTokPostSelectorInline";
import TikTokExistingAdsSelector from "./TikTokExistingAdsSelector";
import { Switch } from "@/components/ui/switch";

import CheckBlackIcon from "@/assets/icons/CheckBlack.svg?react";
import CTAIcon from "@/assets/icons/cta.svg?react";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useTikTokVideoUpload } from "@/hooks/useTikTokVideoUpload";
import { useAppData } from "@/lib/AppContext";
import { readCache, writeCache } from "@/lib/dataCache";
import { deleteTikTokCopyTemplate, saveTikTokSettings } from "@/lib/saveTikTokSettings";
import { useTikTokAuth } from "@/lib/TikTokAuthContext";
import { isSmartPlusSelection, isSmartPlusCampaign } from "@/lib/tiktokSmartPlus";
import { cn } from "@/lib/utils";
import axios from "axios";
import {
  AlertTriangle,
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronsUpDown,
  CircleX,
  CloudUpload,
  Copy,
  CopyIcon,
  LayoutGrid,
  Link as LinkIcon,
  Loader,
  Plus,
  PlusCircle,
  RefreshCcw,
  Search,
  Store,
  Trash,
  Trash2,
  Upload,
  Users,
  X,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import pLimit from "p-limit";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import TextareaAutosize from "react-textarea-autosize";
import { toast } from "sonner";

import DesktopIcon from "@/assets/Desktop.webp";
import DropboxIcon from "@/assets/Dropbox.png";
import AdAccountIcon from "@/assets/icons/adaccount.svg?react";
import CogIcon from "@/assets/icons/cog.svg?react";
import TemplateIcon from "@/assets/icons/file.svg?react";
import CampaignIcon from "@/assets/icons/folder.svg?react";
import AdSetIcon from "@/assets/icons/grid.svg?react";
import LabelIcon from "@/assets/icons/label.svg?react";
import ConfigIcon from "@/assets/icons/plus.svg?react";
import TikTokIconUrl from "@/assets/icons/tiktok.svg";
import TikTokJobQueue from "./TikTokJobQueue";
import TikTokMusicPicker from "./TikTokMusicPicker";
import {
  filterTikTokImagesBySize,
  getDriveImageSize,
  isSupportedTikTokImageSize,
  isTikTokImageFile,
  readImageSize,
  tiktokImageSizeError,
} from "./tiktokImageSizes";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://api.withblip.com";
const TIKTOK_PINK = "#FE2C55";

const VARIANT_COLORS = ["#6b7280", "#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899"];

function VariantDot({ variantId, variants }) {
  const idx = variants.findIndex((v) => v.id === variantId);
  const color = VARIANT_COLORS[Math.max(0, idx) % VARIANT_COLORS.length];
  return <span className="inline-block h-2 w-2 rounded-full shrink-0" style={{ background: color }} />;
}

const isSalesObjective = (c) => {
  if (!c) return false;
  const obj = String(c.objective_type || c.objective || "").toUpperCase();
  return obj === "SALES" || obj === "PRODUCT_SALES" || obj === "CATALOG_SALES";
};

// Reach (Awareness) Smart+ ads take a single ad text: TikTok rejects more with 40002
// "Only 1 text is allowed." (the server also caps it, see smartPlusAdGroups.js).
const isSingleAdTextObjective = (c) => String(c?.objective_type || "").toUpperCase() === "REACH";

// `virtual_objective_type: "SALES"` is only TikTok's new objective *grouping* — a
// plain WEB_CONVERSIONS campaign pointing at a website reports SALES there too.
// So it must not be used to decide whether products come from a catalog, or the
// product catalog picker shows up on ordinary website conversion campaigns.
const isCatalogSalesCampaign = (c) => {
  if (!c) return false;

  // Any positive catalog signal is decisive. catalog_enabled is under-reported for
  // Smart+ campaigns on the list endpoint, so campaign_product_source and the real
  // catalog objectives act as backstops rather than relying on the flag alone.
  if (c.catalog_enabled === true || c.catalog_enabled === "true") return true;
  if (String(c.campaign_product_source || "").toUpperCase() === "CATALOG") return true;

  const objective = String(c.objective_type || c.objective || "").toUpperCase();
  return objective === "PRODUCT_SALES" || objective === "CATALOG_SALES";
};

// Direct evidence that a catalog is BOUND to the campaign — not merely that the campaign
// could involve products. A PRODUCT_SALES campaign can source products from a website or a
// TikTok Shop with no catalog at all, so the objective is not evidence and is left out.
// This is the signal the server uses to decide whether to send a product selection, so the
// picker must gate on exactly the same thing or the two disagree.
// Only the campaign says whether products can be attached. An ad group keeps
// product_source: CATALOG after the campaign's catalog is switched off, so it is not evidence.
// campaign_product_source is only returned for manual campaigns; Smart+ campaigns report the
// catalog through catalog_enabled / catalog_id, which /fetch-campaigns resolves from
// /smart_plus/campaign/get/ before the list reaches here.
const isCatalogSourcedCampaign = (c) => {
  if (!c) return false;
  if (String(c.campaign_product_source || "").toUpperCase() === "CATALOG") return true;
  if (c.catalog_enabled === true || c.catalog_enabled === "true") return true;
  // catalog_type comes from /smart_plus/campaign/get/ (merged in by /fetch-campaigns) and is
  // only present when a catalog is attached — the one field that separates a Smart+ catalog
  // campaign from an identical-looking one whose catalog is off.
  if (c.catalog_type && c.catalog_type !== "UNSET") return true;
  return !!(c.catalog_id && c.catalog_id !== "UNSET");
};

const hasCatalogBinding = (c) => {
  if (!c) return false;
  if (c.catalog_enabled === true || c.catalog_enabled === "true") return true;
  if (c.catalog_id && c.catalog_id !== "UNSET") return true;
  return String(c.campaign_product_source || "").toUpperCase() === "CATALOG";
};

// Image ads work on manual Reach/Traffic/Lead Gen and Smart+ Reach/Traffic; other campaigns get videos only.
const IMAGE_AD_OBJECTIVES = { REACH: "Reach", TRAFFIC: "Traffic", LEAD_GENERATION: "Lead Generation", LANDING_PAGE: "Reach" };
const PRODUCT_AD_SOURCES = new Set(["CATALOG", "STORE", "SHOWCASE"]);

const getImageAdSupport = (campaign, adGroupObjs = []) => {
  const objective = String(campaign?.objective_type || campaign?.objective || "").toUpperCase();
  const smart = isSmartPlusCampaign(campaign);
  const productAds =
    isCatalogSourcedCampaign(campaign) ||
    isSalesObjective(campaign) ||
    adGroupObjs.some((ag) => PRODUCT_AD_SOURCES.has(String(ag?.product_source || "").toUpperCase()));
  const supported = !productAds && (smart ? objective === "TRAFFIC" || objective === "REACH" :Boolean(IMAGE_AD_OBJECTIVES[objective]));
  return { supported };
};

// Ads a job creates: one per file or group in each ad group, minus image-only ads where images aren't supported.
const planTikTokAds = ({
  files = [],
  driveFiles = [],
  dropboxFiles = [],
  libraryFiles = [],
  fileGroups = [],
  getFileId,
  targetAdGroupIds = [],
  adGroups = [],
  campaigns = [],
  fallbackCampaignId,
}) => {
  const groupOf = new Map();
  fileGroups.forEach((g) => (g.fileIds || []).forEach((id) => groupOf.set(id, g.id)));

  const units = new Map();
  const media = [
    ...[...files, ...driveFiles, ...dropboxFiles].map((file) => ({ file, image: isTikTokImageFile(file) })),
    ...libraryFiles.map((file) => ({ file, image: false })),
  ];
  media.forEach(({ file, image }, i) => {
    const key = groupOf.get(getFileId(file)) || `file-${i}`;
    const unit = units.get(key) || { hasImage: false, hasVideo: false };
    if (image) unit.hasImage = true;
    else unit.hasVideo = true;
    units.set(key, unit);
  });

  let adCount = 0;
  const adGroupsWithAds = [];
  targetAdGroupIds.forEach((agId) => {
    const ag = adGroups.find((g) => g.adgroup_id === agId);
    const campaign = campaigns.find((c) => c.campaign_id === (ag?.campaignId || ag?.campaign_id || fallbackCampaignId));
    const imagesOk = !campaign || getImageAdSupport(campaign, ag ? [ag] : []).supported;
    let count = 0;
    units.forEach((u) => {
      if (u.hasVideo || (imagesOk && u.hasImage)) count += 1;
    });
    adCount += count;
    if (count > 0) adGroupsWithAds.push(agId);
  });
  return { adCount, adGroupsWithAds };
};

const CTA_ASSET_MAPPING = {
  LEARN_MORE: {
    asset_content: "Learn more ",
    asset_ids: ["201781", "201535"],
  },
  SHOP_NOW: {
    asset_content: "Shop now",
    asset_ids: ["201885", "201387"],
  },
  SIGN_UP: {
    asset_content: "Sign up",
    asset_ids: ["202162", "201512"],
  },
  DOWNLOAD_NOW: {
    asset_content: "Download",
    asset_ids: ["201902", "201404"],
  },
  CONTACT_US: {
    asset_content: "Contact us",
    asset_ids: ["202006", "201562"],
  },
  ORDER_NOW: {
    asset_content: "Order now",
    asset_ids: ["202046", "201641"],
  },
  BOOK_NOW: {
    asset_content: "Book now",
    asset_ids: ["201751", "201455"],
  },
  PLAY_GAME: {
    asset_content: "Play game",
    asset_ids: ["202005", "201561"],
  },
  APPLY_NOW: {
    asset_content: "Apply now",
    asset_ids: ["201963", "201489"],
  },
  WATCH_NOW: {
    asset_content: "Watch now",
    asset_ids: ["201964", "201490"],
  },
  INSTALL_NOW: {
    asset_content: "Install now",
    asset_ids: ["202114", "201743"],
  },
  GET_QUOTE: {
    asset_content: "Get quote",
    asset_ids: ["202023", "201579"],
  },
  SUBSCRIBE: {
    asset_content: "Subscribe",
    asset_ids: ["201753", "201457"],
  },
  LISTEN_NOW: {
    asset_content: "Listen now",
    asset_ids: ["201995", "201523"],
  },
  VISIT_STORE: {
    asset_content: "Visit store",
    asset_ids: ["201824", "201616"],
  },
  READ_MORE: {
    asset_content: "Read more",
    asset_ids: ["201829", "201621"],
  },
  GET_TICKETS_NOW: {
    asset_content: "Get tickets now",
    asset_ids: ["201913", "201415"],
  },
  GET_SHOWTIMES: {
    asset_content: "Get showtimes",
    asset_ids: ["201953", "201452"],
  },
  EXPERIENCE_NOW: {
    asset_content: "Experience now",
    asset_ids: ["202098", "201693"],
  },
  INTERESTED: {
    asset_content: "Interested",
    asset_ids: ["201867", "201369"],
  },
  VIEW_NOW: {
    asset_content: "View now",
    asset_ids: ["202001", "201529"],
  },
  PREORDER_NOW: {
    asset_content: "Pre-order now",
    asset_ids: ["202013", "201569"],
  },
  TAKE_A_LOOK: {
    asset_content: "Take a look",
    asset_ids: ["201960", "201486"],
  },
  GO_STREAM_IT: {
    asset_content: "Go stream it",
    asset_ids: ["201912", "201414"],
  },
  FOLLOW_US_TO_WATCH: {
    asset_content: "Follow us to watch",
    asset_ids: ["201924", "201426"],
  },
  CLICK_TO_WATCH: {
    asset_content: "Click to watch",
    asset_ids: ["201783", "201537"],
  },
  CLICK_TO_WATCH_NOW: {
    asset_content: "Click to watch now",
    asset_ids: ["201898", "201400"],
  },
  FOLLOW_FOR_MORE: {
    asset_content: "Follow for more",
    asset_ids: ["201789", "201545"],
  },
  FOLLOW_US_NOW: {
    asset_content: "Follow us now",
    asset_ids: ["201826", "201618"],
  },
  STREAM_NOW: {
    asset_content: "Stream now",
    asset_ids: ["202038", "201633"],
  },
  CHECK_IT_OUT: {
    asset_content: "Check it out",
    asset_ids: ["202156", "202150"],
  },
  DONATE_NOW: {
    asset_content: "Donate now",
    asset_ids: ["201865", "201367"],
  },
  COMPARE_NOW: {
    asset_content: "Compare now",
    asset_ids: ["205597", "205596"],
  },
};

const CTA_OPTIONS = [
  { value: "LEARN_MORE", label: "Learn More" },
  { value: "SHOP_NOW", label: "Shop Now" },
  { value: "SIGN_UP", label: "Sign Up" },
  { value: "DOWNLOAD_NOW", label: "Download" },
  { value: "CONTACT_US", label: "Contact Us" },
  { value: "ORDER_NOW", label: "Order Now" },
  { value: "BOOK_NOW", label: "Book Now" },
  { value: "PLAY_GAME", label: "Play Game" },
  { value: "APPLY_NOW", label: "Apply Now" },
  { value: "WATCH_NOW", label: "Watch Now" },
  { value: "INSTALL_NOW", label: "Install Now" },
  { value: "GET_QUOTE", label: "Get Quote" },
  { value: "SUBSCRIBE", label: "Subscribe" },
  { value: "LISTEN_NOW", label: "Listen Now" },
  { value: "VISIT_STORE", label: "Visit Store" },
  { value: "READ_MORE", label: "Read More" },
  { value: "GET_TICKETS_NOW", label: "Get Tickets Now" },
  { value: "GET_SHOWTIMES", label: "Get Showtimes" },
  { value: "EXPERIENCE_NOW", label: "Experience Now" },
  { value: "INTERESTED", label: "Interested" },
  { value: "VIEW_NOW", label: "View Now" },
  { value: "PREORDER_NOW", label: "Pre-order Now" },
  { value: "TAKE_A_LOOK", label: "Take a Look" },
  { value: "GO_STREAM_IT", label: "Go Stream It" },
  { value: "FOLLOW_US_TO_WATCH", label: "Follow Us to Watch" },
  { value: "CLICK_TO_WATCH", label: "Click to Watch" },
  { value: "CLICK_TO_WATCH_NOW", label: "Click to Watch Now" },
  { value: "FOLLOW_FOR_MORE", label: "Follow for More" },
  { value: "FOLLOW_US_NOW", label: "Follow Us Now" },
  { value: "STREAM_NOW", label: "Stream Now" },
  { value: "CHECK_IT_OUT", label: "Check It Out" },
  { value: "DONATE_NOW", label: "Donate Now" },
  { value: "COMPARE_NOW", label: "Compare Now" },
];

const UPLOAD_SOURCE_OPTIONS = [
  {
    id: "local",
    name: "My Computer",
    icon: DesktopIcon,
    fullLabel: "Upload from Computer",
    compactLabel: "Local PC",
  },
  {
    id: "drive",
    name: "Google Drive",
    icon: "https://api.withblip.com/googledrive.png",
    fullLabel: "Google Drive",
    compactLabel: "Google Drive",
  },
  {
    id: "dropbox",
    name: "Dropbox",
    icon: DropboxIcon,
    fullLabel: "Dropbox",
    compactLabel: "Dropbox",
  },
];

const TIKTOK_PLACEMENT_OPTIONS = [
  { id: "PLACEMENT_TIKTOK", label: "TikTok" },
  { id: "PLACEMENT_PANGLE", label: "TikTok Ad Network (Pangle)" },
  { id: "PLACEMENT_GLOBAL_APP_BUNDLE", label: "Global App Bundle" },
];

const getPlacementLabel = (id) =>
  TIKTOK_PLACEMENT_OPTIONS.find((p) => p.id === id)?.label ||
  id.replace(/^PLACEMENT_/, "").toLowerCase().replace(/(^|_)(\w)/g, (_, sep, c) => (sep ? " " : "") + c.toUpperCase());

// Placements an ad group runs on. TikTok lists them even for automatic placement
// (e.g. TikTok + Pangle for a website campaign); with no placement data, assume all of them.
// Must match TikTokDuplicationService.applyPlacementExclusions on the server.
const getAdGroupPlacements = (adGroup) => {
  const placements = Array.isArray(adGroup?.placements) ? adGroup.placements : [];
  if (placements.length === 0) {
    return TIKTOK_PLACEMENT_OPTIONS.map((p) => p.id);
  }
  return placements;
};

const ErrorFileName = ({ name }) => {
  const [expanded, setExpanded] = useState(false);
  const LIMIT = 50;
  const needsTruncation = name.length > LIMIT;
  const display = !needsTruncation || expanded ? name : name.slice(0, LIMIT) + "…";
  return (
    <li className="break-words text-[#FF0000] leading-snug">
      {display}
      {needsTruncation && !expanded && (
        <button type="button" onClick={() => setExpanded(true)} className="ml-1 text-[#FF8080] hover:text-[#FF0000] underline underline-offset-2">
          View Full Ad Name
        </button>
      )}
    </li>
  );
};

const useAdCreationProgress = (jobId) => {
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("idle");
  const [metaData, setMetadata] = useState({});

  const resetProgress = useCallback(() => {
    setProgress(0);
    setMessage("");
    setStatus("idle");
    setMetadata({});
  }, []);

  useEffect(() => {
    if (!jobId) {
      setProgress(0);
      setMessage("");
      setStatus("idle");
      return;
    }

    setProgress(0);
    setMessage("");
    setStatus("idle");

    let eventSource = null;
    let retryTimeoutId = null;
    let connectionTimeoutId = null;
    let isSubscribed = true;
    let retryCount = 0;
    let jobNotFoundCount = 0;

    const baseRetryDelay = 500;
    const maxRetryDelay = 5000;
    const maxConnectionRetries = 10;
    const maxJobNotFoundRetries = 50;
    const connectionTimeout = 10000;

    const cleanup = () => {
      isSubscribed = false;

      if (retryTimeoutId) {
        clearTimeout(retryTimeoutId);
        retryTimeoutId = null;
      }

      if (connectionTimeoutId) {
        clearTimeout(connectionTimeoutId);
        connectionTimeoutId = null;
      }

      if (eventSource && eventSource.readyState !== EventSource.CLOSED) {
        eventSource.close();
        eventSource = null;
      }
    };

    const scheduleConnectionRetry = (reason) => {
      if (!isSubscribed || retryCount >= maxConnectionRetries) {
        if (retryCount >= maxConnectionRetries) {
          setStatus("error");
          setMessage("Connection failed. Please check your internet connection.");
        }
        return;
      }

      retryCount++;
      const delay = Math.min(baseRetryDelay * Math.pow(2, retryCount - 1), maxRetryDelay);

      retryTimeoutId = setTimeout(() => {
        if (isSubscribed) connectSSE();
      }, delay);
    };

    const scheduleJobRetry = () => {
      if (!isSubscribed || jobNotFoundCount >= maxJobNotFoundRetries) {
        if (jobNotFoundCount >= maxJobNotFoundRetries) {
          setStatus("job-not-found");
          setMessage("Job not found. The task may have expired or been cancelled.");
        }
        return;
      }

      jobNotFoundCount++;
      const delay = Math.min(baseRetryDelay, 1000);

      retryTimeoutId = setTimeout(() => {
        if (isSubscribed) connectSSE();
      }, delay);
    };

    const connectSSE = () => {
      if (!isSubscribed) return;

      try {
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }

        eventSource = new EventSource(`${API_BASE_URL}/api/progress/${jobId}`);

        connectionTimeoutId = setTimeout(() => {
          if (eventSource && eventSource.readyState === EventSource.CONNECTING) {
            eventSource.close();
            scheduleConnectionRetry("Connection timeout");
          }
        }, connectionTimeout);

        eventSource.onopen = () => {
          retryCount = 0;

          if (connectionTimeoutId) {
            clearTimeout(connectionTimeoutId);
            connectionTimeoutId = null;
          }
        };

        eventSource.onmessage = (event) => {
          if (!isSubscribed) {
            cleanup();
            return;
          }

          try {
            const data = JSON.parse(event.data);

            if (data.message === "Job not found") {
              if (eventSource) {
                eventSource.close();
                eventSource = null;
              }

              retryCount = 0;
              scheduleJobRetry();
              return;
            }

            if (isSubscribed) {
              retryCount = 0;
              jobNotFoundCount = 0;
              setProgress(data.progress ?? 0);
              setMessage(data.message);
              setStatus(data.status);
              setMetadata({
                successCount: data.successCount,
                failureCount: data.failureCount,
                totalCount: data.totalCount,
                errorMessages: data.errorMessages,
              });

              if (data.status === "complete" || data.status === "error" || data.status === "partial-success" || data.status === "cancelled") {
                cleanup();
              }
            }
          } catch (err) {
            console.error("Failed to parse SSE message:", err);
          }
        };

        eventSource.onerror = (error) => {
          if (!isSubscribed) {
            cleanup();
            return;
          }

          if (eventSource) {
            eventSource.close();
            eventSource = null;
          }

          if (connectionTimeoutId) {
            clearTimeout(connectionTimeoutId);
            connectionTimeoutId = null;
          }

          scheduleConnectionRetry("Connection error");
        };
      } catch (error) {
        if (isSubscribed) {
          setStatus("error");
          setMessage("Failed to initialize progress tracking.");
        }
        cleanup();
      }
    };

    connectSSE();
    return cleanup;
  }, [jobId]);

  return { progress, message, status, metaData, resetProgress };
};

export default function TikTokAdCreationForm({
  advertiserId,
  advertisers,
  onAdvertiserChange,
  advertiserPrefs,
  refetchAdvertiserPrefs,
  documentExists,
  loadingPrefs,

  // Lifted Form State
  adName,
  setAdName,
  adTexts,
  setAdTexts,
  cta,
  setCta,
  landingUrl,
  setLandingUrl,
  videoFile,
  setVideoFile,
  videoPreview,
  setVideoPreview,
  driveFiles,
  setDriveFiles,
  dropboxFiles,
  setDropboxFiles,
  selectedIdentity,
  setSelectedIdentity,
  sparkAuthCodes,
  setSparkAuthCodes,
  urlMode,
  setUrlMode,
  adType,
  setAdType,
  adNameFormulaV2,
  setAdNameFormulaV2,
  selectedTemplate,
  setSelectedTemplate,
  showCustomLink,
  setShowCustomLink,
  customLink,
  setCustomLink,
  launchPaused,
  setLaunchPaused,
  importedPosts,
  setImportedPosts,

  // Form Fetching States
  campaigns,
  setCampaigns,
  adGroups,
  setAdGroups,
  selectedCampaign,
  setSelectedCampaign,
  selectedAdGroup,
  setSelectedAdGroup,
  duplicateAdGroup,
  setDuplicateAdGroup,
  newAdGroupName,
  excludedAdGroupPlacements,
  setNewAdGroupName,
  setExcludedAdGroupPlacements,
  showDuplicateAdGroupBlock,
  setShowDuplicateAdGroupBlock,
  duplicateCampaign,
  setDuplicateCampaign,
  newCampaignName,
  setNewCampaignName,
  showDuplicateCampaignBlock,
  setShowDuplicateCampaignBlock,
  identities,
  setIdentities,
  files,
  setFiles,
  onUpdateExistingAdsChange,

  // Variants Props
  variants,
  setVariants,
  activeVariantId,
  setActiveVariantId,
  switchVariant,
  handleAddVariant,
  handleDeleteVariant,
  handleDeleteAllVariants,
  isFormFieldModified,
  fileVariantMap,
  setFileVariantMap,
  groupVariantMap,
  setGroupVariantMap,
  postVariantMap,
  setPostVariantMap,

  // "Create group ads" (Smart+ only): each group of files becomes one Smart+ ad
  fileGroups = [],
  setFileGroups,
  groupAdsEnabled = false,
  setGroupAdsEnabled,

  // Lifted Product States
  productName,
  setProductName,
  productImageUrl,
  setProductImageUrl,
  sellingPoints,
  setSellingPoints,
  selectedSavedProductId,
  setSelectedSavedProductId,
  formStoreId,
  setFormStoreId,
  formStoreName,
  setFormStoreName,
  formStoreProductId,
  setFormStoreProductId,
  formStoreProductName,
  setFormStoreProductName,
  formStoreBcId,
  setFormStoreBcId,
  formStoreCatalogId,
  setFormStoreCatalogId,
  formCatalogId,
  setFormCatalogId,
  formCatalogName,
  setFormCatalogName,
  formProductId,
  setFormProductId,
  formProductName,
  setFormProductName,
  formCatalogProducts,
  setFormCatalogProducts,
  formProductSetId,
  setFormProductSetId,
  formProductSetName,
  setFormProductSetName,
  formCatalogProductSets,
  setFormCatalogProductSets,
  selectedFiles,
  setSelectedFiles,
  onBeforeMediaClear,
}) {
  const navigate = useNavigate();
  const formFieldChrome = "border-gray-300 rounded-2xl py-4.5 bg-white shadow";
  const formInputChrome = `${formFieldChrome} focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0`;
  const formTextareaChrome =
    "w-full border border-gray-300 rounded-2xl bg-white px-3 pt-2.5 pb-2.5 text-sm leading-5 resize-none shadow focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0";

  const addField = (setter, values) => {
    setter([...values, ""]);
  };

  const removeField = (setter, values, index) => {
    if (values.length > 1) {
      setter(values.filter((_, i) => i !== index));
    }
  };

  const updateField = (setter, values, index, newValue) => {
    const newValues = [...values];
    newValues[index] = newValue;
    setter(newValues);
  };

  const renderDiffMark = (fieldKeys) => {
    if (isFormFieldModified && isFormFieldModified(fieldKeys)) {
      return <span className="w-1.5 h-1.5 rounded-full bg-orange-500 inline-block shrink-0" style={{ transform: "translateY(-1px)" }} />;
    }
    return null;
  };

  const { tiktokFetch, isLoading: authLoading } = useTikTokAuth();
  const { tiktokIdentities, tiktokIdentitiesLoading, fetchTikTokIdentities, fetchTikTokAdvertisers } = useAppData();

  const [selectedAdvertiser, setSelectedAdvertiser] = useState(advertiserId || "");
  const [refreshingAdvertisers, setRefreshingAdvertisers] = useState(false);

  // Refetch in place (like Meta's refetchAdAccounts). Going through
  // refreshTikTokUser flips the auth loading flag, which unmounts the whole page.
  const handleRefreshAdvertisers = async () => {
    setRefreshingAdvertisers(true);
    try {
      await fetchTikTokAdvertisers();
      toast.success("Advertiser list refreshed successfully.");
    } catch (err) {
      console.error("Failed to refresh advertiser list:", err);
      toast.error("Failed to refresh advertiser list.");
    } finally {
      setRefreshingAdvertisers(false);
    }
  };

  // ---------------------------------------------------------------------------
  // formStateRef — always mirrors the latest form state so that
  // captureFormDataAsJob() reads the EXACT values present at publish-click time,
  // regardless of React's useCallback closure staleness.
  // ---------------------------------------------------------------------------
  const formStateRef = useRef({});
  const [newSellingPoint, setNewSellingPoint] = useState("");

  const campaignsLoadedForAdvertiserRef = useRef(campaigns.length > 0 ? selectedAdvertiser : null);
  const adGroupsLoadedForSelectionRef = useRef(
    adGroups.length > 0 && selectedCampaign.length > 0 ? `${selectedAdvertiser}:${JSON.stringify([...selectedCampaign].sort())}` : "",
  );
  const campaignsRef = useRef(campaigns);
  campaignsRef.current = campaigns;

  useEffect(() => {
    if (advertiserId) setSelectedAdvertiser(advertiserId);
  }, [advertiserId]);

  // Video upload hook
  const {
    uploadVideo: uploadVideoToTikTok,
    uploading: videoUploading,
    uploadProgress: videoUploadProgress,
  } = useTikTokVideoUpload(selectedAdvertiser);

  // Local state for combobox visibility
  const [openAdvertiser, setOpenAdvertiser] = useState(false);
  const [openCampaign, setOpenCampaign] = useState(false);
  const [openAdGroup, setOpenAdGroup] = useState(false);
  const [openIdentity, setOpenIdentity] = useState(false);
  const [isIdentityReauthOpen, setIsIdentityReauthOpen] = useState(false);
  const [openCta, setOpenCta] = useState(false);
  const [templateDropdownOpen, setTemplateDropdownOpen] = useState(false);

  useEffect(() => {
    if (variants.length > 1 && activeVariantId !== "default") {
      setOpenAdvertiser(false);
    }
  }, [activeVariantId, variants.length]);

  // Copy template state
  const [templateSearch, setTemplateSearch] = useState("");
  const [sortMode, setSortMode] = useState(() => localStorage.getItem("tiktokHomeTemplateSortMode") || "default");
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [bulkDeleteMode, setBulkDeleteMode] = useState(false);
  const [selectedForDelete, setSelectedForDelete] = useState(new Set());
  const [isDeletingTemplates, setIsDeletingTemplates] = useState(false);
  const [isSavingNew, setIsSavingNew] = useState(false);
  const [isUpdatingTemplate, setIsUpdatingTemplate] = useState(false);
  const [sparkSourceTab, setSparkSourceTab] = useState("video_list"); // "auth_codes" | "video_list"
  const [isResolvingCodes, setIsResolvingCodes] = useState(false);
  const [resolvedCodes, setResolvedCodes] = useState([]);
  const [showSaveNewDialog, setShowSaveNewDialog] = useState(false);
  const [newTemplateNameInput, setNewTemplateNameInput] = useState("");

  // Duplication local states
  const [duplicateIncludeAds, setDuplicateIncludeAds] = useState(false);
  // "Update existing ads" mode: pick ads from the selected campaign/ad groups instead of creating new ones
  const [updateExistingAds, setUpdateExistingAds] = useState(false);
  const [selectedExistingAds, setSelectedExistingAds] = useState([]);

  useEffect(() => {
    setSelectedExistingAds([]);
  }, [selectedAdvertiser]);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [openDuplicateCampaign, setOpenDuplicateCampaign] = useState(false);
  const [duplicateCampaignSearchValue, setDuplicateCampaignSearchValue] = useState("");
  const [openDuplicateAdGroup, setOpenDuplicateAdGroup] = useState(false);
  const [showAdGroupPlacements, setShowAdGroupPlacements] = useState(false);
  const reduceMotion = useReducedMotion();
  const [duplicateAdGroupSearchValue, setDuplicateAdGroupSearchValue] = useState("");

  // Search input local states
  const [advertiserSearch, setAdvertiserSearch] = useState("");
  const [campaignSearch, setCampaignSearch] = useState("");
  const [adGroupSearch, setAdGroupSearch] = useState("");

  // Library / Upload status local states
  const [tiktokLibraryFiles] = useState([]); // Keep library files array empty to default upload paths

  // Google/Dropbox state variables
  const [googleAuthStatus, setGoogleAuthStatus] = useState({ checking: true, authenticated: false, accessToken: null });
  const [uploadSources, setUploadSources] = useState(["local", "drive", "dropbox"]);
  const [uploadSourcesOpen, setUploadSourcesOpen] = useState(false);
  const [showFolderInput, setShowFolderInput] = useState(false);
  const [folderLinkValue, setFolderLinkValue] = useState("");
  const [isImportingFolder, setIsImportingFolder] = useState(false);

  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [loadingAdGroups, setLoadingAdGroups] = useState(false);
  const loadingIdentities = tiktokIdentitiesLoading[selectedAdvertiser] || false;
  const [instantPages, setInstantPages] = useState([]);
  const [loadingPages, setLoadingPages] = useState(false);
  const [lastWebsiteUrl, setLastWebsiteUrl] = useState("");
  const [lastInstantPageId, setLastInstantPageId] = useState("");
  const [showDeleteAllVariantsDialog, setShowDeleteAllVariantsDialog] = useState(false);

  // Job Queue / Progress tracking states
  const [jobId, setJobId] = useState(null);
  const [progress, setProgress] = useState(0);
  const [progressMessage, setProgressMessage] = useState("");
  const {
    progress: trackedProgress,
    message: trackedMessage,
    status: trackedStatus,
    metaData: trackedMetaData,
    resetProgress,
  } = useAdCreationProgress(jobId);

  const [jobQueue, setJobQueue] = useState([]);
  const [currentJob, setCurrentJob] = useState(null);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const [isJobTrackerExpanded, setIsJobTrackerExpanded] = useState(true);
  const [completedJobs, setCompletedJobs] = useState([]);
  const [hasStartedAnyJob, setHasStartedAnyJob] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [currentAbortController, setCurrentAbortController] = useState(null);
  const [isQueueingJobs, setIsQueueingJobs] = useState(false);
  const currentJobIdRef = useRef(null);
  const isInPromisePhase = useRef(false);
  const [liveProgress, setLiveProgress] = useState({
    completed: 0,
    succeeded: 0,
    failed: 0,
    total: 0,
    errors: [],
  });
  const [preserveMedia, setPreserveMedia] = useState(false);
  const [discloseAiMedia, setDiscloseAiMedia] = useState(false);
  const [creativeAuthorized, setCreativeAuthorized] = useState(false);

  const [formCatalogs, setFormCatalogs] = useState([]);
  const [loadingFormCatalogs, setLoadingFormCatalogs] = useState(false);
  const [loadingFormProducts, setLoadingFormProducts] = useState(false);
  const [openFormCatalog, setOpenFormCatalog] = useState(false);
  const [openFormProduct, setOpenFormProduct] = useState(false);
  const [formCatalogSearch, setFormCatalogSearch] = useState("");
  const [formProductSearch, setFormProductSearch] = useState("");
  const [loadingFormProductSets, setLoadingFormProductSets] = useState(false);

  const [formStores, setFormStores] = useState([]);
  const [formStoreProducts, setFormStoreProducts] = useState([]);
  const [loadingFormStores, setLoadingFormStores] = useState(false);
  const [loadingFormStoreProducts, setLoadingFormStoreProducts] = useState(false);
  const [openFormStore, setOpenFormStore] = useState(false);
  const [openFormStoreProduct, setOpenFormStoreProduct] = useState(false);
  const [formStoreSearch, setFormStoreSearch] = useState("");
  const [formStoreProductSearch, setFormStoreProductSearch] = useState("");

  const isShoppingAdGroup = useMemo(() => {
    const activeAdGroups = showDuplicateAdGroupBlock && duplicateAdGroup ? [duplicateAdGroup] : selectedAdGroup || [];

    if (activeAdGroups.length === 0) return false;

    return activeAdGroups.some((agId) => {
      const agObj = adGroups.find((g) => g.adgroup_id === agId);
      return (
        agObj && ((agObj.shopping_ads_type && agObj.shopping_ads_type !== "UNSET") || (agObj.product_source && agObj.product_source !== "UNSET"))
      );
    });
  }, [selectedAdGroup, adGroups, showDuplicateAdGroupBlock, duplicateAdGroup]);

  // Only product_source: "CATALOG" means catalog products can be attached to these ads.
  // isShoppingAdGroup is deliberately NOT used for the catalog picker: it is also true for
  // STORE / SHOWCASE ad groups (which have their own picker via showStoreProductSelection)
  // and for any ad group with a shopping_ads_type set, so it offered catalog product selection
  // on ad groups that have no catalog product source at all.
  const isCatalogAdGroup = useMemo(() => {
    const activeAdGroups = showDuplicateAdGroupBlock && duplicateAdGroup ? [duplicateAdGroup] : selectedAdGroup || [];

    if (activeAdGroups.length === 0) return false;

    return activeAdGroups.some((agId) => {
      const agObj = adGroups.find((g) => g.adgroup_id === agId);
      return agObj?.product_source === "CATALOG";
    });
  }, [selectedAdGroup, adGroups, showDuplicateAdGroupBlock, duplicateAdGroup]);

  const areAllSelectedAdGroupsShopping = useMemo(() => {
    const activeAdGroups = showDuplicateAdGroupBlock && duplicateAdGroup ? [duplicateAdGroup] : selectedAdGroup || [];

    if (activeAdGroups.length === 0) return false;

    // Only return true (disappear/hide landing URL) if ALL selected ad groups are product_source: "SHOWCASE"
    return activeAdGroups.every((agId) => {
      const agObj = adGroups.find((g) => g.adgroup_id === agId);
      return agObj && agObj.product_source === "SHOWCASE";
    });
  }, [selectedAdGroup, adGroups, showDuplicateAdGroupBlock, duplicateAdGroup]);

  const isShowcaseSelection = useMemo(() => {
    const activeAdGroups = showDuplicateAdGroupBlock && duplicateAdGroup ? [duplicateAdGroup] : selectedAdGroup || [];

    return activeAdGroups.some((agId) => {
      const agObj = adGroups.find((g) => g.adgroup_id === agId);
      return agObj && agObj.product_source === "SHOWCASE";
    });
  }, [selectedAdGroup, adGroups, showDuplicateAdGroupBlock, duplicateAdGroup]);

  const isStoreSelection = useMemo(() => {
    const activeAdGroups = showDuplicateAdGroupBlock && duplicateAdGroup ? [duplicateAdGroup] : selectedAdGroup || [];

    return activeAdGroups.some((agId) => {
      const agObj = adGroups.find((g) => g.adgroup_id === agId);
      return agObj && agObj.product_source === "STORE";
    });
  }, [selectedAdGroup, adGroups, showDuplicateAdGroupBlock, duplicateAdGroup]);

  const showStoreProductSelection = useMemo(() => {
    return isShowcaseSelection || isStoreSelection;
  }, [isShowcaseSelection, isStoreSelection]);

  const showProductCatalog = useMemo(() => {
    if (isCatalogAdGroup) return true;
    if (showStoreProductSelection) return true;

    if (selectedCampaign && selectedCampaign.length > 0) {
      const hasCatalogCampaign = selectedCampaign.some((campId) => {
        const c = campaigns.find((x) => x.campaign_id === campId);
        return isCatalogSalesCampaign(c);
      });
      if (hasCatalogCampaign) return true;
    }

    const activeAgId = selectedAdGroup?.[0] || (showDuplicateAdGroupBlock ? duplicateAdGroup : null);
    if (activeAgId) {
      const agObj = adGroups.find((g) => g.adgroup_id === activeAgId);
      if (agObj) {
        // A catalog_id alone is not enough: an ad group can carry one while its product
        // source is something else entirely, in which case its products are not usable here.
        if (agObj.catalog_id && agObj.product_source === "CATALOG") return true;

        const campId = agObj.campaignId || agObj.campaign_id;
        const c = campaigns.find((x) => x.campaign_id === campId);
        if (isCatalogSalesCampaign(c)) {
          return true;
        }
      }
    }

    return false;
  }, [
    selectedCampaign,
    campaigns,
    selectedAdGroup,
    showDuplicateAdGroupBlock,
    duplicateAdGroup,
    adGroups,
    showStoreProductSelection,
    isCatalogAdGroup,
  ]);

  const isSalesCampaignSelected = useMemo(() => {
    if (selectedCampaign && selectedCampaign.length > 0) {
      const hasSalesCampaign = selectedCampaign.some((campId) => {
        const c = campaigns.find((x) => x.campaign_id === campId);
        return isSalesObjective(c);
      });
      if (hasSalesCampaign) return true;
    }

    const activeAgId = selectedAdGroup?.[0] || (showDuplicateAdGroupBlock ? duplicateAdGroup : null);
    if (activeAgId) {
      const agObj = adGroups.find((g) => g.adgroup_id === activeAgId);
      if (agObj) {
        const campId = agObj.campaignId || agObj.campaign_id;
        const c = campaigns.find((x) => x.campaign_id === campId);
        if (isSalesObjective(c)) {
          return true;
        }
      }
    }

    return false;
  }, [selectedCampaign, campaigns, selectedAdGroup, showDuplicateAdGroupBlock, duplicateAdGroup, adGroups]);

  // Detect if any selected campaign or ad group belongs to a Smart+ campaign
  // Smart+ campaigns use a different API endpoint (/smart_plus/ad/create/)
  // and support up to 5 ad texts via ad_text_list
  const isSmartCampaign = useMemo(
    () => isSmartPlusSelection({ campaigns, selectedCampaign, adGroups, selectedAdGroup, showDuplicateAdGroupBlock, duplicateAdGroup }),
    [selectedCampaign, campaigns, selectedAdGroup, showDuplicateAdGroupBlock, duplicateAdGroup, adGroups],
  );

  // Whether every selected Smart+ campaign takes only 1 ad text (Reach). The server caps the
  // texts per campaign, so a mixed selection keeps all texts for the others and sends only the
  // first to the Reach ones.
  const allSingleAdTextCampaigns = useMemo(
    () =>
      isSmartCampaign &&
      Array.isArray(selectedCampaign) &&
      selectedCampaign.length > 0 &&
      selectedCampaign.every((campId) => isSingleAdTextObjective(campaigns.find((x) => x.campaign_id === campId))),
    [isSmartCampaign, selectedCampaign, campaigns],
  );
  // Smart+ takes up to 5 ad text options, unless every selected campaign only allows one (Reach).
  const allowMultipleAdTexts = isSmartCampaign && !allSingleAdTextCampaigns;

  // "Update existing ads" is offered only for Smart+ campaigns, and only when
  // launching into an existing campaign + ad group (not a new/duplicated one)
  const showUpdateExistingAdsToggle = isSmartCampaign;
  const canUpdateExistingAds = isSmartCampaign && !duplicateCampaign && !showDuplicateAdGroupBlock;

  useEffect(() => {
    if (!canUpdateExistingAds && updateExistingAds) setUpdateExistingAds(false);
  }, [canUpdateExistingAds, updateExistingAds]);

  // Only Smart+ ad groups (their campaign is Smart+) appear in the existing-ads view;
  // a selected non-Smart+ ad group gets no row at all, not even "No ads yet"
  const smartPlusSelectedAdGroupIds = useMemo(
    () =>
      (selectedAdGroup || []).filter((agId) => {
        const ag = adGroups.find((g) => g.adgroup_id === agId);
        if (!ag) return false;
        const campaign = campaigns.find((c) => c.campaign_id === (ag.campaignId || ag.campaign_id));
        return isSmartPlusCampaign(campaign) || isSmartPlusCampaign(ag);
      }),
    [selectedAdGroup, adGroups, campaigns],
  );

  // Let the page know, so the media preview can hide "Create group ads" in this mode
  useEffect(() => {
    onUpdateExistingAdsChange?.(updateExistingAds);
  }, [updateExistingAds, onUpdateExistingAdsChange]);

  // Bumped when an "Update existing ads" job finishes so the list refetches the new creatives
  const [existingAdsRefreshKey, setExistingAdsRefreshKey] = useState(0);

  const SMART_PLUS_MAX_CREATIVES = 50;

  // Checks for "Update existing ads". The create-ad checks (identity, ad text, CTA, URL) don't
  // apply: the selected ads keep their own settings and only get new creatives.
  const updateExistingAdsErrors = useMemo(() => {
    if (!updateExistingAds) return [];
    const errors = [];
    const media = [...(files || []), ...(driveFiles || []), ...(dropboxFiles || [])];
    if (selectedExistingAds.length === 0) errors.push("Select at least one ad to update");
    if (media.length === 0) errors.push("At least one media item is required");
    const overLimit = selectedExistingAds.find((ad) => (ad.creatives?.length || 0) + media.length > SMART_PLUS_MAX_CREATIVES);
    if (overLimit) {
      const total = (overLimit.creatives?.length || 0) + media.length;
      errors.push(
        `"${overLimit.ad_name || overLimit.smart_plus_ad_id}" would have ${total} creatives. Smart+ ads allow up to ${SMART_PLUS_MAX_CREATIVES}.`,
      );
    }
    return errors;
  }, [updateExistingAds, selectedExistingAds, files, driveFiles, dropboxFiles]);

  // Campaign objects behind the current selection — Smart+ keeps the catalog on the
  // campaign, so the ad group tells us nothing about it.
  const activeCampaignObjects = useMemo(() => {
    const out = [];
    (selectedCampaign || []).forEach((campId) => {
      const c = campaigns.find((x) => x.campaign_id === campId);
      if (c) out.push(c);
    });

    const activeAdGroups = showDuplicateAdGroupBlock && duplicateAdGroup ? [duplicateAdGroup] : selectedAdGroup || [];
    activeAdGroups.forEach((agId) => {
      const agObj = adGroups.find((g) => g.adgroup_id === agId);
      if (!agObj) return;
      const campId = agObj.campaignId || agObj.campaign_id;
      const c = campaigns.find((x) => x.campaign_id === campId);
      if (c && !out.includes(c)) out.push(c);
    });

    return out;
  }, [selectedCampaign, campaigns, selectedAdGroup, adGroups, showDuplicateAdGroupBlock, duplicateAdGroup]);

  // ── Image ads ────────────────────────────────────────────────────────────
  const hasImageMedia = useMemo(
    () => [...(files || []), ...(driveFiles || []), ...(dropboxFiles || [])].some(isTikTokImageFile),
    [files, driveFiles, dropboxFiles],
  );
  const hasVideoMedia = useMemo(
    () =>
      [...(files || []), ...(driveFiles || []), ...(dropboxFiles || [])].some((f) => !isTikTokImageFile(f)) ||
      (tiktokLibraryFiles || []).length > 0,
    [files, driveFiles, dropboxFiles, tiktokLibraryFiles],
  );

  const imageAdTargets = useMemo(() => {
    const activeAdGroupIds = showDuplicateAdGroupBlock && duplicateAdGroup ? [duplicateAdGroup] : selectedAdGroup || [];
    const activeAdGroupObjs = activeAdGroupIds.map((id) => adGroups.find((g) => g.adgroup_id === id)).filter(Boolean);
    return activeCampaignObjects.map((c) => ({
      campaignId: c.campaign_id,
      name: c.campaign_name || c.campaign_id,
      ...getImageAdSupport(
        c,
        activeAdGroupObjs.filter((ag) => (ag.campaignId || ag.campaign_id) === c.campaign_id),
      ),
    }));
  }, [activeCampaignObjects, selectedAdGroup, adGroups, showDuplicateAdGroupBlock, duplicateAdGroup]);

  const [imageAdMusic, setImageAdMusic] = useState(null);
  useEffect(() => {
    setImageAdMusic(null);
  }, [selectedAdvertiser]);

  const isCreateMode = !updateExistingAds && adType !== "SPARK";
  const imagesGoSomewhere = imageAdTargets.some((t) => t.supported);
  const showImageAdTargets = isCreateMode && hasImageMedia && imageAdTargets.some((t) => !t.supported);
  const showImageMusicPicker = isCreateMode && hasImageMedia && imagesGoSomewhere;
  const isImageMusicMissing = showImageMusicPicker && !imageAdMusic?.music_id;
  const isImageAdsNowhere = isCreateMode && hasImageMedia && !hasVideoMedia && imageAdTargets.length > 0 && !imagesGoSomewhere;
  const imageAdsNowhereMessage = "None of the selected campaigns accept image ads. Add a video or pick another campaign.";

  // A Smart+ campaign with catalog_enabled still needs a product selection on every ad,
  // even though none of the ad-group-level shopping fields are set.
  const isSmartCatalogCampaign = useMemo(() => {
    if (!isSmartCampaign) return false;
    // catalog_enabled is under-reported for Smart+ on the list endpoint, so accept the
    // campaign's other catalog-binding signals too — the same set the server uses when it
    // decides whether to send a product selection.
    return activeCampaignObjects.some(hasCatalogBinding);
  }, [isSmartCampaign, activeCampaignObjects]);

  const campaignSourcesFromCatalog = useMemo(
    () => activeCampaignObjects.some(isCatalogSourcedCampaign),
    [activeCampaignObjects],
  );

  // The picker only renders for catalog-sourced campaigns, and a pick is mandatory there.
  const requiresProductSelection = useMemo(
    () => isCatalogAdGroup && campaignSourcesFromCatalog,
    [isCatalogAdGroup, campaignSourcesFromCatalog],
  );

  // Catalog id for a Smart+ catalog campaign: from the campaign when TikTok returns one,
  // otherwise the advertiser's saved catalog from Settings.
  const smartCatalogCatalogId = useMemo(() => {
    if (!isSmartCatalogCampaign) return null;
    const fromCampaign = activeCampaignObjects.find((c) => c.catalog_id)?.catalog_id;
    return fromCampaign || advertiserPrefs?.catalogSelection?.catalog_id || null;
  }, [isSmartCatalogCampaign, activeCampaignObjects, advertiserPrefs]);

  useEffect(() => {
    const activeAdGroups = showDuplicateAdGroupBlock && duplicateAdGroup ? [duplicateAdGroup] : selectedAdGroup || [];

    if (activeAdGroups.length === 0) {
      setFormCatalogId(null);
      setFormCatalogName(null);
      return;
    }

    // Find the first selected ad group that has a catalog_id (catalog-based). The product
    // source must actually be CATALOG: an ad group can carry a stale catalog_id under a
    // different product source, and seeding the picker from it shows a catalog whose products
    // cannot be attached to these ads.
    const catalogAgId = activeAdGroups.find((agId) => {
      const agObj = adGroups.find((g) => g.adgroup_id === agId);
      return agObj && agObj.catalog_id && agObj.product_source === "CATALOG";
    });

    if (catalogAgId) {
      const agObj = adGroups.find((g) => g.adgroup_id === catalogAgId);
      setFormCatalogId(agObj.catalog_id);
      const matched = formCatalogs.find((c) => c.catalog_id === agObj.catalog_id);
      setFormCatalogName(matched ? matched.catalog_name : `Catalog ${agObj.catalog_id}`);
    } else {
      // Fallback: if no direct catalog ad group, but there is a showcase ad group with a store catalog
      const showcaseAgId = activeAdGroups.find((agId) => {
        const agObj = adGroups.find((g) => g.adgroup_id === agId);
        return agObj && (agObj.product_source === "SHOWCASE" || agObj.product_source === "STORE");
      });

      if (showcaseAgId) {
        const agObj = adGroups.find((g) => g.adgroup_id === showcaseAgId);
        const matchedStore = formStores.find((s) => s.store_id === agObj.store_id);
        const cid = matchedStore?.catalog_id || formStoreCatalogId;
        if (cid) {
          setFormCatalogId(cid);
          const matchedCat = formCatalogs.find((c) => c.catalog_id === cid);
          setFormCatalogName(matchedCat ? matchedCat.catalog_name : `Catalog ${cid}`);
        } else {
          setFormCatalogId(null);
          setFormCatalogName(null);
        }
      } else if (smartCatalogCatalogId) {
        // Smart+ catalog campaign: the catalog is bound to the campaign, so no ad group
        // carries a catalog_id. Clearing here would hide the product picker entirely and
        // ship the ad with no product selection, which TikTok rejects.
        setFormCatalogId(smartCatalogCatalogId);
        const matchedCat = formCatalogs.find((c) => c.catalog_id === smartCatalogCatalogId);
        setFormCatalogName(
          matchedCat ? matchedCat.catalog_name : advertiserPrefs?.catalogSelection?.catalog_name || `Catalog ${smartCatalogCatalogId}`,
        );
      } else {
        setFormCatalogId(null);
        setFormCatalogName(null);
      }
    }
  }, [
    selectedAdGroup,
    adGroups,
    showDuplicateAdGroupBlock,
    duplicateAdGroup,
    formCatalogs,
    formStores,
    formStoreCatalogId,
    smartCatalogCatalogId,
    advertiserPrefs,
  ]);

  useEffect(() => {
    if (formCatalogId && formCatalogs.length > 0) {
      const matched = formCatalogs.find((c) => c.catalog_id === formCatalogId);
      if (matched) {
        setFormCatalogName(matched.catalog_name);
      }
    }
  }, [formCatalogId, formCatalogs]);

  // Sync default selection from preferences once when loaded
  const activeFormProductImage = useMemo(() => {
    const firstId = Array.isArray(formProductId) ? formProductId[0] : formProductId;
    if (!firstId) return null;
    const matched = formCatalogProducts.find((p) => p.product_id === firstId);
    if (matched) return matched.image_url || null;

    const catSel = advertiserPrefs?.catalogSelection;
    if (catSel) {
      const savedProductId = catSel.product_id;
      const isProductMatched = Array.isArray(savedProductId) ? savedProductId.includes(firstId) : firstId === savedProductId;
      if (isProductMatched) {
        const products = catSel.products || [];
        const matchedProd = products.find((p) => p.product_id === firstId);
        return matchedProd?.product_image_url || catSel.product_image_url || null;
      }
    }
    return null;
  }, [formCatalogProducts, formProductId, advertiserPrefs]);

  const selectedProductsLabel = useMemo(() => {
    const productIds = Array.isArray(formProductId) ? formProductId : formProductId ? [formProductId] : [];
    if (productIds.length === 0) return "Select a Product";
    if (productIds.length === 1) {
      const matched = formCatalogProducts.find((p) => p.product_id === productIds[0]);
      if (matched) return matched.product_name;
      const catSel = advertiserPrefs?.catalogSelection;
      if (catSel) {
        const savedProductId = catSel.product_id;
        const isProductMatched = Array.isArray(savedProductId) ? savedProductId.includes(productIds[0]) : productIds[0] === savedProductId;
        if (isProductMatched) {
          const products = catSel.products || [];
          const matchedProd = products.find((p) => p.product_id === productIds[0]);
          return matchedProd?.product_name || catSel.product_name || productIds[0];
        }
      }
      return productIds[0];
    }
    return `${productIds.length} Products Selected`;
  }, [formProductId, formCatalogProducts, advertiserPrefs]);

  const formCatalogInitRef = useRef({});
  useEffect(() => {
    if (!selectedAdvertiser) return;
    if (formCatalogInitRef.current[selectedAdvertiser]) return;

    if (advertiserPrefs?.catalogSelection) {
      const sel = advertiserPrefs.catalogSelection;
      setFormCatalogId(sel.catalog_id || null);
      setFormCatalogName(sel.catalog_name || null);
      const initialProductIds = Array.isArray(sel.product_id) ? sel.product_id : sel.product_id ? [sel.product_id] : [];
      setFormProductId(initialProductIds);
      setFormProductName(sel.product_name || null);
      setFormProductSetId(sel.product_set_id || null);
      setFormProductSetName(sel.product_set_name || null);
      formCatalogInitRef.current[selectedAdvertiser] = true;
    }
  }, [advertiserPrefs, selectedAdvertiser]);

  // Fetch catalogs for creation form dropdown
  useEffect(() => {
    if (!selectedAdvertiser) {
      setFormCatalogs([]);
      return;
    }
    setLoadingFormCatalogs(true);
    fetch(`${API_BASE_URL}/api/tiktok/catalog/list?advertiserId=${selectedAdvertiser}`, {
      credentials: "include",
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setFormCatalogs(data.catalogs || []);
        }
      })
      .catch((err) => console.warn("[CreationForm] Failed to load catalogs:", err.message))
      .finally(() => setLoadingFormCatalogs(false));
  }, [selectedAdvertiser]);

  // Fetch products + product sets for the selected form catalog in one combined
  // tree fetch. Mirrors Meta's picker: product sets come back alongside a flat
  // product list where every product is tagged with the set it belongs to (or
  // left ungrouped), so the dropdown can show "Product Sets" then "Products"
  // subdivided per set with a small subheader — same structure as Meta's.
  useEffect(() => {
    if (!selectedAdvertiser || !formCatalogId) {
      setFormCatalogProducts([]);
      setFormCatalogProductSets([]);
      return;
    }
    setLoadingFormProducts(true);
    setLoadingFormProductSets(true);
    fetch(`${API_BASE_URL}/api/tiktok/catalog/product-tree?advertiserId=${selectedAdvertiser}&catalog_id=${formCatalogId}`, {
      credentials: "include",
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setFormCatalogProducts(data.products || []);
          setFormCatalogProductSets(data.product_sets || []);
        }
      })
      .catch((err) => console.warn("[CreationForm] Failed to load product/product-set tree:", err.message))
      .finally(() => {
        setLoadingFormProducts(false);
        setLoadingFormProductSets(false);
      });
  }, [selectedAdvertiser, formCatalogId]);

  // Clear the selected product set when the catalog it belonged to changes
  useEffect(() => {
    if (!formProductSetId) return;
    if (!formCatalogProductSets.some((set) => set.product_set_id === formProductSetId)) {
      setFormProductSetId(null);
      setFormProductSetName(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formCatalogProductSets]);

  // Group the tagged product list by the product set it belongs to, in the same
  // order as formCatalogProductSets, with an "Other products" bucket last for
  // products that aren't in any set.
  const formProductGroups = useMemo(() => {
    const bySet = new Map();
    const ungrouped = [];
    for (const product of formCatalogProducts) {
      if (product.product_set_id) {
        if (!bySet.has(product.product_set_id)) bySet.set(product.product_set_id, []);
        bySet.get(product.product_set_id).push(product);
      } else {
        ungrouped.push(product);
      }
    }
    const groups = formCatalogProductSets
      .map((set) => ({
        key: set.product_set_id,
        title: set.product_set_name,
        products: bySet.get(set.product_set_id) || [],
      }))
      .filter((group) => group.products.length > 0);
    if (ungrouped.length > 0) {
      groups.push({ key: "__ungrouped__", title: "Other Products", products: ungrouped });
    }
    return groups;
  }, [formCatalogProducts, formCatalogProductSets]);

  // ── Showcase Store & Store Products computation and fetches ──

  const activeFormStoreProductImage = useMemo(() => {
    const firstId = Array.isArray(formStoreProductId) ? formStoreProductId[0] : formStoreProductId;
    if (!firstId) return null;
    const matched = formStoreProducts.find((p) => p.item_group_id === firstId);
    if (matched) return matched.product_image_url || null;
    if (firstId === advertiserPrefs?.storeSelection?.product_id) {
      return advertiserPrefs?.storeSelection?.product_image_url || null;
    }
    return null;
  }, [formStoreProducts, formStoreProductId, advertiserPrefs]);

  const selectedStoreProductsLabel = useMemo(() => {
    const productIds = Array.isArray(formStoreProductId) ? formStoreProductId : formStoreProductId ? [formStoreProductId] : [];
    if (productIds.length === 0) return "Select a Store Product";
    if (productIds.length === 1) {
      const matched = formStoreProducts.find((p) => p.item_group_id === productIds[0]);
      if (matched) return matched.title;
      const storeSel = advertiserPrefs?.storeSelection;
      if (storeSel && storeSel.product_id === productIds[0]) {
        return storeSel.product_name || productIds[0];
      }
      if (formStoreProductName) return formStoreProductName;
      return productIds[0];
    }
    return `${productIds.length} Products Selected`;
  }, [formStoreProductId, formStoreProducts, advertiserPrefs, formStoreProductName]);

  const formStoreInitRef = useRef({});
  useEffect(() => {
    if (!selectedAdvertiser) return;
    if (formStoreInitRef.current[selectedAdvertiser]) return;

    if (advertiserPrefs?.storeSelection) {
      const sel = advertiserPrefs.storeSelection;
      setFormStoreId(sel.store_id || null);
      setFormStoreName(sel.store_name || null);
      const initialProductIds = Array.isArray(sel.product_id) ? sel.product_id : sel.product_id ? [sel.product_id] : [];
      setFormStoreProductId(initialProductIds);
      setFormStoreProductName(sel.product_name || null);
      setFormStoreBcId(sel.bc_id || null);
      setFormStoreCatalogId(sel.catalog_id || null);
      formStoreInitRef.current[selectedAdvertiser] = true;
    }
  }, [advertiserPrefs, selectedAdvertiser]);

  // Sync selected adgroup's store preferences if they are modified on ad group select
  useEffect(() => {
    const activeAdGroups = showDuplicateAdGroupBlock && duplicateAdGroup ? [duplicateAdGroup] : selectedAdGroup || [];

    if (activeAdGroups.length === 0) return;

    // Find the first selected ad group that is a showcase ad group
    const showcaseAgId = activeAdGroups.find((agId) => {
      const agObj = adGroups.find((g) => g.adgroup_id === agId);
      return agObj && (agObj.product_source === "SHOWCASE" || agObj.product_source === "STORE");
    });

    if (showcaseAgId) {
      const agObj = adGroups.find((g) => g.adgroup_id === showcaseAgId);
      // Find matches in formStores if loaded
      const matched = formStores.find((s) => s.store_id === agObj.store_id);
      if (matched) {
        setFormStoreId(matched.store_id);
        setFormStoreName(matched.store_name);
        setFormStoreBcId(matched.store_authorized_bc_id || null);
        setFormStoreCatalogId(matched.catalog_id || null);
      }
    }
  }, [selectedAdGroup, adGroups, showDuplicateAdGroupBlock, duplicateAdGroup, formStores]);

  // Fetch stores list
  useEffect(() => {
    if (!selectedAdvertiser) {
      setFormStores([]);
      return;
    }
    setLoadingFormStores(true);
    fetch(`${API_BASE_URL}/api/tiktok/store/list?advertiserId=${selectedAdvertiser}`, {
      credentials: "include",
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setFormStores(data.stores || []);
        }
      })
      .catch((err) => console.warn("[CreationForm] Failed to load stores:", err.message))
      .finally(() => setLoadingFormStores(false));
  }, [selectedAdvertiser]);

  const selectedLocationIds = useMemo(() => {
    const locs = new Set();
    selectedAdGroup.forEach((agId) => {
      const agObj = adGroups.find((g) => g.adgroup_id === agId);
      if (agObj && Array.isArray(agObj.location_ids)) {
        agObj.location_ids.forEach((loc) => locs.add(loc));
      }
    });
    return Array.from(locs);
  }, [selectedAdGroup, adGroups]);

  // Effect 1: Fetch SHOWCASE products (identity-based).
  // Intentionally does NOT depend on formStoreId so that setFormStoreId() called
  // during product selection never re-triggers this fetch.
  useEffect(() => {
    if (!selectedAdvertiser || !isShowcaseSelection) return;
    if (!selectedIdentity) {
      setFormStoreProducts([]);
      setFormStoreProductId([]);
      setFormStoreProductName(null);
      return;
    }

    const cacheKey = `tiktok_showcase_products_${selectedAdvertiser}_${selectedIdentity}`;
    const cached = readCache(cacheKey);
    if (cached) {
      setFormStoreProducts(cached);
      setFormStoreProductId((prev) => {
        const current = Array.isArray(prev) ? prev : prev ? [prev] : [];
        const valid = current.filter((id) => cached.some((p) => p.item_group_id === id));
        if (valid.length === 0) {
          setFormStoreProductName(null);
        } else {
          const matched = cached.find((p) => p.item_group_id === valid[0]);
          if (matched) setFormStoreProductName(matched.title || null);
        }
        return valid;
      });
      return;
    }

    setLoadingFormStoreProducts(true);
    const identityObj = identities.find((i) => i.identity_id === selectedIdentity);
    const identityType = identityObj?.identity_type || "BC_AUTH_TT";
    const url = `${API_BASE_URL}/api/tiktok/showcase/products?advertiserId=${selectedAdvertiser}&identityId=${selectedIdentity}&identityType=${identityType}`;

    fetch(url, {
      credentials: "include",
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          const mappedProducts = (data.products || [])
            .filter((p) => {
              const status = (p.status || p.product_status || "").toUpperCase();
              // Only show products explicitly marked AVAILABLE, or with no status field
              return !status || status === "AVAILABLE";
            })
            .map((p) => ({
              item_group_id: p.item_group_id || p.product_id || p.id,
              title: p.title || p.product_name || p.name || "Unnamed Product",
              product_image_url: p.product_image_url || p.image_url || p.logo_url || p.image_info?.web_uri || null,
              store_id: p.store_id || null,
              min_price: p.min_price || null,
              currency: p.currency || null,
            }));
          setFormStoreProducts(mappedProducts);
          writeCache(cacheKey, mappedProducts);

          setFormStoreProductId((prev) => {
            const current = Array.isArray(prev) ? prev : prev ? [prev] : [];
            const valid = current.filter((id) => mappedProducts.some((p) => p.item_group_id === id));
            if (valid.length === 0) {
              setFormStoreProductName(null);
            } else {
              const matched = mappedProducts.find((p) => p.item_group_id === valid[0]);
              if (matched) setFormStoreProductName(matched.title || null);
            }
            return valid;
          });
        }
      })
      .catch((err) => console.warn("[CreationForm] Failed to load showcase products:", err.message))
      .finally(() => setLoadingFormStoreProducts(false));
  }, [selectedAdvertiser, isShowcaseSelection, selectedIdentity, identities]);

  // Effect 2: Fetch regular STORE products (store-based).
  // Only runs when NOT in showcase mode, so identity/showcase changes don't re-trigger this.
  useEffect(() => {
    if (!selectedAdvertiser || !isStoreSelection) return;
    if (!formStoreId) {
      setFormStoreProducts([]);
      return;
    }

    const cacheKey = `tiktok_store_products_${selectedAdvertiser}_${formStoreId}`;
    const cached = readCache(cacheKey);
    if (cached) {
      setFormStoreProducts(cached);
      return;
    }

    setLoadingFormStoreProducts(true);
    let url = `${API_BASE_URL}/api/tiktok/store/products?advertiserId=${selectedAdvertiser}&store_id=${formStoreId}`;
    if (formStoreBcId) {
      url += `&bc_id=${formStoreBcId}`;
    }
    fetch(url, {
      credentials: "include",
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          const mappedProducts = (data.products || [])
            .filter((p) => {
              const status = (p.status || p.product_status || "").toUpperCase();
              return !status || status === "AVAILABLE";
            })
            .map((p) => ({
              item_group_id: p.item_group_id || p.product_id || p.id,
              title: p.title || p.product_name || p.name || "Unnamed Product",
              product_image_url: p.product_image_url || p.image_url || p.logo_url || p.image_info?.web_uri || null,
              store_id: p.store_id || null,
              min_price: p.min_price || null,
              currency: p.currency || null,
            }));
          setFormStoreProducts(mappedProducts);
          writeCache(cacheKey, mappedProducts);
        }
      })
      .catch((err) => console.warn("[CreationForm] Failed to load store products:", err.message))
      .finally(() => setLoadingFormStoreProducts(false));
  }, [selectedAdvertiser, isStoreSelection, formStoreId, formStoreBcId]);

  const fileRef = useRef();
  const pickerInstanceRef = useRef(null);

  const filteredCampaigns = useMemo(
    () => campaigns.filter((c) => (c.campaign_name || c.campaign_id || "").toLowerCase().includes(campaignSearch.toLowerCase())),
    [campaigns, campaignSearch],
  );

  const filteredAdGroups = useMemo(
    () => adGroups.filter((ag) => (ag.adgroup_name || ag.adgroup_id || "").toLowerCase().includes(adGroupSearch.toLowerCase())),
    [adGroups, adGroupSearch],
  );

  const countFilesForVariant = (variantId) => {
    const allFiles = [
      ...(files || []),
      ...(driveFiles || []).map((file) => ({ ...file, isDrive: true })),
      ...(dropboxFiles || []).map((file) => ({ ...file, isDropbox: true })),
      ...(tiktokLibraryFiles || []),
    ];
    const totalMediaCount = allFiles.length + (importedPosts || []).length;
    if (totalMediaCount === 1) return 1;

    const fileCount = allFiles.filter((file) => (fileVariantMap[getFileId(file)] || "default") === variantId).length;
    const postCount = (importedPosts || []).filter((post) => (postVariantMap[`post:${post.id}`] || "default") === variantId).length;

    return fileCount + postCount;
  };

  const getFileId = (file) => {
    if (!file) return "";
    if (file.isDrive) return file.id;
    if (file.isDropbox) return file.dropboxId;
    if (file.isFrameio) return file.frameioId;
    return file.uniqueId || file.id || file.videoId || file.name || "";
  };

  // Keep formStateRef in sync with every render so captureFormDataAsJob always
  // reads the absolutely latest values — not stale useCallback closure values.
  formStateRef.current = {
    campaigns,
    identities,
    updateExistingAds,
    selectedExistingAds,
    adName,
    adTexts,
    cta,
    landingUrl,
    sparkAuthCodes,
    urlMode,
    adType,
    files,
    driveFiles,
    dropboxFiles,
    tiktokLibraryFiles,
    importedPosts,
    selectedAdvertiser,
    selectedCampaign,
    selectedAdGroup,
    showDuplicateAdGroupBlock,
    duplicateAdGroup,
    newAdGroupName,
    excludedAdGroupPlacements,
    selectedIdentity,
    launchPaused,
    productName,
    productImageUrl,
    sellingPoints,
    adNameFormulaV2,
    formCatalogId,
    formCatalogName,
    formProductId,
    formProductName,
    formCatalogProducts,
    formProductSetId,
    formProductSetName,
    formCatalogProductSets,
    formStoreId,
    formStoreName,
    formStoreProductId,
    formStoreProductName,
    formStoreCatalogId,
    selectedTemplate,
    showCustomLink,
    customLink,
    variants,
    activeVariantId,
    fileVariantMap,
    groupVariantMap,
    postVariantMap,
    adGroups,
    fileGroups,
    groupAdsEnabled,
    imageAdMusic,
    liveVariantSnapshot: {
      adName,
      adTexts,
      cta,
      landingUrl,
      selectedIdentity,
      sparkAuthCodes,
      urlMode,
      selectedCampaign,
      selectedAdGroup,
      adGroups,
      duplicateAdGroup,
      newAdGroupName,
      excludedAdGroupPlacements,
      showDuplicateAdGroupBlock,
      productName,
      productImageUrl,
      sellingPoints,
      formCatalogId,
      formCatalogName,
      formProductId,
      formProductName,
      formCatalogProducts,
      formProductSetId,
      formProductSetName,
      formCatalogProductSets,
      formStoreId,
      formStoreName,
      formStoreProductId,
      formStoreProductName,
      formStoreCatalogId,
      adNameFormulaV2,
      selectedTemplate,
      showCustomLink,
      customLink,
      launchPaused,
    },
  };

  // captureFormDataAsJob reads exclusively from formStateRef.current so it
  // always captures the EXACT state present at publish-click time, immune to
  // useCallback closure staleness.
  const captureFormDataAsJob = useCallback((variantId = "default") => {
    // Read from the ref for guaranteed freshness
    const s = formStateRef.current;

    const getVariantState = (vid) => {
      if (vid === s.activeVariantId) return s.liveVariantSnapshot;
      const v = (s.variants || []).find((val) => val.id === vid);
      if (!v) return null;
      return v.snapshot || null;
    };

    const variantState = getVariantState(variantId);
    if (!variantState) return null;

    const totalMediaCount =
      (s.files || []).length +
      (s.driveFiles || []).length +
      (s.dropboxFiles || []).length +
      (s.tiktokLibraryFiles || []).length +
      (s.importedPosts || []).length;
    const isSingleMediaSplit = totalMediaCount === 1;

    // "Create group ads": a grouped file belongs to its group's variant, not its own.
    const activeFileGroups =
      s.groupAdsEnabled && s.adType !== "SPARK" ? (s.fileGroups || []).filter((g) => (g?.fileIds || []).length > 0) : [];
    const fileGroupIdByFileId = new Map();
    activeFileGroups.forEach((g) => g.fileIds.forEach((id) => fileGroupIdByFileId.set(id, g.id)));
    const groupVariantOf = (groupId) => (s.groupVariantMap || {})[groupId] || "default";
    const variantOfFile = (fileId) => {
      const groupId = fileGroupIdByFileId.get(fileId);
      return groupId ? groupVariantOf(groupId) : (s.fileVariantMap || {})[fileId] || "default";
    };

    const filterFiles = (items, mapper = (item) => item) =>
      items.filter((item) => {
        if (isSingleMediaSplit) return true;
        const file = mapper(item);
        const fileId = getFileId(file);
        return variantOfFile(fileId) === variantId;
      });

    const filterPosts = (items) =>
      items.filter((post) => {
        if (isSingleMediaSplit) return true;
        const postKey = `post:${post.id}`;
        return ((s.postVariantMap || {})[postKey] || "default") === variantId;
      });

    const variantFiles = filterFiles(s.files || []);
    const variantDriveFiles = filterFiles(s.driveFiles || [], (file) => ({ ...file, isDrive: true })).map((f) => ({ ...f, isDrive: true }));
    const variantDropboxFiles = filterFiles(s.dropboxFiles || [], (file) => ({ ...file, isDropbox: true })).map((f) => ({ ...f, isDropbox: true }));
    const variantLibraryFiles = filterFiles(s.tiktokLibraryFiles || []);
    const variantImportedPosts = filterPosts(s.importedPosts || []);
    const variantAdGroups = Array.isArray(variantState.adGroups) ? variantState.adGroups : s.adGroups || [];

    const formData = {
      adName: variantState.adName ?? "",
      adTexts: [...(variantState.adTexts || (variantState.adText ? [variantState.adText] : [""]))],
      cta: [...(variantState.cta || ["SHOP_NOW"])],
      landingUrl: variantState.landingUrl ?? "",
      sparkAuthCodes: [...(variantState.sparkAuthCodes || [""])],
      urlMode: variantState.urlMode || "WEBSITE",
      adType: s.adType || "NORMAL",

      files: [...variantFiles],
      driveFiles: [...variantDriveFiles],
      dropboxFiles: [...variantDropboxFiles],
      tiktokLibraryFiles: [...variantLibraryFiles],
      importedPosts: [...variantImportedPosts],
      fileGroups: activeFileGroups
        .filter((g) => groupVariantOf(g.id) === variantId)
        .map((g) => ({ id: g.id, fileIds: [...g.fileIds] })),

      selectedAdvertiser: s.selectedAdvertiser,
      selectedCampaign: [...(variantState.selectedCampaign || [])],
      selectedAdGroup: [...(variantState.selectedAdGroup || [])],
      adGroups: [...variantAdGroups],

      isDuplicatingAdGroupMode: Boolean(variantState.showDuplicateAdGroupBlock && variantState.duplicateAdGroup),
      duplicateAdGroup: variantState.duplicateAdGroup || "",
      newAdGroupName: variantState.newAdGroupName || "",
      excludedAdGroupPlacements: [...(variantState.excludedAdGroupPlacements || [])],
      selectedIdentity: variantState.selectedIdentity || "",
      // The identity's type and Business Center are saved with the job: when it runs, the page's
      // identity list may be loading or refreshed and no longer contain it.
      ...(() => {
        const identity = (s.identities || []).find((i) => i.identity_id === variantState.selectedIdentity);
        return {
          selectedIdentityType: identity?.identity_type || null,
          selectedIdentityAuthorizedBcId: identity?.identity_authorized_bc_id || "",
        };
      })(),
      launchPaused: Boolean(variantState.launchPaused),
      imageAdMusicId: s.imageAdMusic?.music_id || null,

      productName: variantState.productName ?? "",
      productImageUrl: variantState.productImageUrl ?? "",
      sellingPoints: [...(variantState.sellingPoints || [])],

      adNameFormulaV2: variantState.adNameFormulaV2 ? { ...variantState.adNameFormulaV2 } : null,
      formCatalogId: variantState.formCatalogId ?? null,
      formCatalogName: variantState.formCatalogName ?? null,
      formProductId: [...(variantState.formProductId || [])],
      formProductName: variantState.formProductName ?? null,
      formCatalogProducts: [...(variantState.formCatalogProducts || [])],
      formProductSetId: variantState.formProductSetId ?? null,
      formProductSetName: variantState.formProductSetName ?? null,
      formCatalogProductSets: [...(variantState.formCatalogProductSets || [])],
      formStoreId: variantState.formStoreId ?? null,
      formStoreName: variantState.formStoreName ?? null,
      formStoreProductId: [...(variantState.formStoreProductId || [])],
      formStoreProductName: variantState.formStoreProductName ?? null,
      formStoreCatalogId: variantState.formStoreCatalogId ?? null,
    };

    let fileCount = formData.files.length + formData.driveFiles.length + formData.dropboxFiles.length + formData.tiktokLibraryFiles.length;
    if (formData.adType === "SPARK") {
      fileCount = formData.importedPosts.length;
    } else {
      // Each group becomes a single ad however many files it holds.
      formData.fileGroups.forEach((g) => {
        fileCount -= g.fileIds.length - 1;
      });
    }

    // "Update existing ads": the job adds every uploaded video to each selected Smart+ ad,
    // so one ad is one unit of work for the job tracker.
    if (s.updateExistingAds) {
      formData.updateExistingAds = true;
      formData.existingAds = (s.selectedExistingAds || []).map((ad) => ({
        smart_plus_ad_id: ad.smart_plus_ad_id,
        adgroup_id: ad.adgroup_id,
        ad_name: ad.ad_name || "",
        creativeCount: ad.creatives?.length || 0,
      }));
      // Split Ad Data / grouping don't apply here: every uploaded file goes into this one job
      formData.files = [...(s.files || [])];
      formData.driveFiles = (s.driveFiles || []).map((f) => ({ ...f, isDrive: true }));
      formData.dropboxFiles = (s.dropboxFiles || []).map((f) => ({ ...f, isDropbox: true }));
      formData.tiktokLibraryFiles = [];
      formData.importedPosts = [];
      formData.adType = "NORMAL";
      formData.fileGroups = [];
    }

    const plan =
      formData.updateExistingAds || formData.adType === "SPARK"
        ? null
        : planTikTokAds({
            files: formData.files,
            driveFiles: formData.driveFiles,
            dropboxFiles: formData.dropboxFiles,
            libraryFiles: formData.tiktokLibraryFiles,
            fileGroups: formData.fileGroups,
            getFileId,
            targetAdGroupIds: formData.isDuplicatingAdGroupMode ? [formData.duplicateAdGroup] : formData.selectedAdGroup || [],
            adGroups: variantAdGroups,
            campaigns: s.campaigns || [],
            fallbackCampaignId: formData.selectedCampaign[0],
          });

    // An update job only touches the ad groups its selected ads live in, not every selected ad group
    const activeAdGroups = formData.updateExistingAds
      ? [...new Set(formData.existingAds.map((ad) => ad.adgroup_id).filter(Boolean))]
      : plan && !formData.isDuplicatingAdGroupMode
        ? plan.adGroupsWithAds
        : formData.selectedAdGroup || [];
    const adGroupDisplayName = formData.isDuplicatingAdGroupMode
      ? formData.newAdGroupName || "New Ad Group"
      : activeAdGroups.length === 1
        ? variantAdGroups.find((ag) => ag.adgroup_id === activeAdGroups[0])?.adgroup_name || "selected ad group"
        : `${activeAdGroups.length} ad groups`;

    return {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      variantId,
      variantName: (s.variants || []).find((v) => v.id === variantId)?.name || "Default",
      adCount: formData.updateExistingAds
        ? formData.existingAds.length
        : plan
          ? plan.adCount
          : fileCount * (formData.selectedAdGroup?.length || 1),
      adGroupDisplayName,
      formData,
    };
  }, []); // No deps — reads exclusively from formStateRef.current at call time

  const addCompletedJob = useCallback((completedJob) => {
    setCompletedJobs((prev) => {
      const updated = [...prev, completedJob];
      return updated.map((j, i) => (i < updated.length - 3 ? { ...j, formData: null } : j));
    });
  }, []);

  const handleRetryJob = useCallback(
    (job) => {
      const d = job.formData;
      if (!d) return;

      setAdName(d.adName || "");
      setAdTexts(d.adTexts || (d.adText ? [d.adText] : [""]));
      setCta(d.cta || ["SHOP_NOW"]);
      setLandingUrl(d.landingUrl || "");
      setSparkAuthCodes(d.sparkAuthCodes || [""]);
      setUrlMode(d.urlMode || "WEBSITE");
      setAdType(d.adType || "NORMAL");

      setFiles(d.files || []);
      setDriveFiles(d.driveFiles || []);
      setDropboxFiles(d.dropboxFiles || []);
      if (setSparkAuthCodes) setSparkAuthCodes(d.sparkAuthCodes || [""]);

      setSelectedAdvertiser(d.selectedAdvertiser || "");
      setSelectedCampaign(d.selectedCampaign || []);
      setSelectedAdGroup(d.selectedAdGroup || []);
      setAdGroups(d.adGroups || []);
      setShowDuplicateAdGroupBlock(Boolean(d.isDuplicatingAdGroupMode));
      setDuplicateAdGroup(d.duplicateAdGroup || "");
      setNewAdGroupName(d.newAdGroupName || "");
      setExcludedAdGroupPlacements(d.excludedAdGroupPlacements || []);
      setSelectedIdentity(d.selectedIdentity || "");
      setLaunchPaused(Boolean(d.launchPaused));
      setAdNameFormulaV2(d.adNameFormulaV2 || { rawInput: "" });
      setFormCatalogId(d.formCatalogId ?? null);
      setFormCatalogName(d.formCatalogName ?? null);
      setFormProductId(d.formProductId || []);
      setFormProductName(d.formProductName ?? null);
      setFormCatalogProducts(d.formCatalogProducts || []);
      setFormProductSetId(d.formProductSetId ?? null);
      setFormProductSetName(d.formProductSetName ?? null);
      setFormCatalogProductSets(d.formCatalogProductSets || []);
      setFormStoreId(d.formStoreId ?? null);
      setFormStoreName(d.formStoreName ?? null);
      setFormStoreProductId(d.formStoreProductId || []);
      setFormStoreProductName(d.formStoreProductName ?? null);
      setFormStoreCatalogId(d.formStoreCatalogId ?? null);

      setVariants([{ id: "default", name: "Default", snapshot: null }]);
      setActiveVariantId("default");
      setFileVariantMap({});
      setGroupVariantMap({});
      setPostVariantMap({});
      // Bring grouped ads back as groups, so a retry does not split them into single ads.
      const retryGroups = d.fileGroups || [];
      if (setFileGroups) setFileGroups(retryGroups.map((g) => ({ id: g.id, fileIds: [...g.fileIds] })));
      if (setGroupAdsEnabled) setGroupAdsEnabled(retryGroups.length > 0);
    },
    [
      setFileGroups,
      setGroupAdsEnabled,
      setAdName,
      setAdTexts,
      setCta,
      setLandingUrl,
      setSparkAuthCodes,
      setUrlMode,
      setAdType,
      setFiles,
      setDriveFiles,
      setDropboxFiles,
      setSelectedAdvertiser,
      setSelectedCampaign,
      setSelectedAdGroup,
      setAdGroups,
      setShowDuplicateAdGroupBlock,
      setDuplicateAdGroup,
      setNewAdGroupName,
      setExcludedAdGroupPlacements,
      setSelectedIdentity,
      setLaunchPaused,
      setAdNameFormulaV2,
      setFormCatalogId,
      setFormCatalogName,
      setFormProductId,
      setFormProductName,
      setFormCatalogProducts,
      setFormProductSetId,
      setFormProductSetName,
      setFormCatalogProductSets,
      setFormStoreId,
      setFormStoreName,
      setFormStoreProductId,
      setFormStoreProductName,
      setFormStoreCatalogId,
      setVariants,
      setActiveVariantId,
      setFileVariantMap,
      setGroupVariantMap,
      setPostVariantMap,
    ],
  );

  // Sequentially process the publishing job queue
  // Sequentially process the publishing job queue
  const handleCreateAd = async (jobToProcess) => {
    const abortController = new AbortController();
    const signal = abortController.signal;
    setCurrentAbortController(abortController);
    currentJobIdRef.current = jobToProcess.id;

    const {
      adName,
      adTexts,
      cta,
      landingUrl,
      sparkAuthCodes,
      urlMode,
      adType,
      files,
      driveFiles,
      dropboxFiles,
      tiktokLibraryFiles,
      importedPosts,
      selectedAdvertiser,
      selectedCampaign,
      selectedAdGroup,
      adGroups: jobAdGroups = [],
      isDuplicatingAdGroupMode,
      duplicateAdGroup,
      newAdGroupName,
      excludedAdGroupPlacements,
      selectedIdentity,
      selectedIdentityType: jobIdentityType = null,
      selectedIdentityAuthorizedBcId: jobIdentityAuthorizedBcId = "",
      launchPaused,
      imageAdMusicId: jobImageAdMusicId = null,
      adNameFormulaV2: jobAdNameFormula,
      formCatalogId: jobFormCatalogId,
      formCatalogName: jobFormCatalogName,
      formProductId: jobFormProductId,
      formProductName: jobFormProductName,
      formCatalogProducts: jobFormCatalogProducts,
      formProductSetId: jobFormProductSetId,
      formStoreId: jobFormStoreId,
      formStoreName: jobFormStoreName,
      formStoreProductId: jobFormStoreProductId,
      formStoreProductName: jobFormStoreProductName,
      formStoreCatalogId: jobFormStoreCatalogId,
      fileGroups: jobFileGroups = [],
    } = jobToProcess.formData;

    const campaignObj = campaigns.find((c) => c.campaign_id === selectedCampaign[0]);

    // "Create group ads": file id → group id. Every file of a group goes into one Smart+ ad.
    const groupIdByFileId = new Map();
    (adType === "SPARK" ? [] : jobFileGroups).forEach((g) => (g.fileIds || []).forEach((id) => groupIdByFileId.set(id, g.id)));
    const groupAdNames = new Map();

    setProgress(0);
    setProgressMessage("Starting TikTok ad creation...");

    const itemsToUpload = [];
    if (adType === "SPARK") {
      (importedPosts || []).forEach((post) => {
        itemsToUpload.push({
          type: "spark",
          file: {
            name: post.ad_name || "Spark Ad",
            id: post.id,
            authCode: post.auth_code,
            identityId: post.identity_id,
            identityType: post.identity_type,
            identityAuthorizedBcId: post.identity_authorized_bc_id || "",
            itemType: post.item_type || "VIDEO",
          },
        });
      });
    } else {
      (files || []).forEach((f) => itemsToUpload.push({ type: "local", file: f }));
      (driveFiles || []).forEach((f) => itemsToUpload.push({ type: "drive", file: f }));
      (dropboxFiles || []).forEach((f) => itemsToUpload.push({ type: "dropbox", file: f }));
      (tiktokLibraryFiles || []).forEach((f) => itemsToUpload.push({ type: "library", file: f }));
    }

    // A group of files is one ad.
    const groupedMemberCount = itemsToUpload.filter((item) => groupIdByFileId.has(getFileId(item.file))).length;
    const groupedUnitCount = new Set(itemsToUpload.map((item) => groupIdByFileId.get(getFileId(item.file))).filter(Boolean)).size;
    const adUnitCount = itemsToUpload.length - groupedMemberCount + groupedUnitCount;
    // "Update existing ads" job: each selected Smart+ ad is one unit of work
    const isUpdateJob = Boolean(jobToProcess.formData.updateExistingAds);
    let totalCount = isUpdateJob
      ? (jobToProcess.formData.existingAds || []).length
      : adType === "SPARK"
        ? adUnitCount * (isDuplicatingAdGroupMode ? 1 : selectedAdGroup.length)
        : planTikTokAds({
            files,
            driveFiles,
            dropboxFiles,
            libraryFiles: tiktokLibraryFiles,
            fileGroups: jobFileGroups,
            getFileId,
            targetAdGroupIds: isDuplicatingAdGroupMode ? [duplicateAdGroup] : selectedAdGroup,
            adGroups: jobAdGroups,
            campaigns,
            fallbackCampaignId: selectedCampaign[0],
          }).adCount;

    setLiveProgress({
      completed: 0,
      succeeded: 0,
      failed: 0,
      total: totalCount,
      errors: [],
    });

    const updateProgress = (pct, msg) => {
      setProgress(pct);
      setProgressMessage(msg);
    };

    try {
      const uploadedItems = [];
      const uploadErrors = [];

      // Calculate total chunks to track upload progress across parallel uploads
      const totalChunks = itemsToUpload.reduce((sum, item) => {
        if (adType === "SPARK" || item.type === "library") return sum;
        if (item.type === "local") {
          return sum + Math.ceil((item.file.size || 0) / (10 * 1024 * 1024));
        }
        return sum + 1; // Google Drive / Dropbox are counted as 1 step
      }, 0);

      if (totalChunks > 0) {
        let uploadedChunks = 0;

        const handleChunkUploaded = (pct) => {
          if (signal.aborted) return;
          if (pct === 0) return; // Ignore initial 0% progress call from uploadVideo
          uploadedChunks++;
          const percent = totalChunks > 0 ? Math.min(Math.round((uploadedChunks / totalChunks) * 100), 100) : 100;
          setProgress(percent);
          setProgressMessage("Uploading files for processing...");
        };

        // Stage 1: Upload media files in parallel using pLimit(3)
        const limit = pLimit(3);
        const uploadPromises = itemsToUpload.map((item) =>
          limit(async () => {
            if (signal.aborted) throw new DOMException("Job cancelled.", "AbortError");

            let videoId = null;
            let currentS3Url = null;

            try {
              if (item.type === "local") {
                const isImage = !!(item.file?.type?.startsWith("image/") || /\.(png|jpg|jpeg|gif|webp|bmp)($|\?)/i.test(item.file?.name || ""));

                if (isImage) {
                  const uploadParams = new URLSearchParams({ advertiserId: selectedAdvertiser });
                  const bodyFormData = new FormData();
                  bodyFormData.append("image", item.file);

                  const uploadRes = await fetch(`${API_BASE_URL}/api/tiktok/upload-image?${uploadParams}`, {
                    method: "POST",
                    credentials: "include",
                    body: bodyFormData,
                    signal,
                  });
                  const uploadData = await uploadRes.json();
                  if (!uploadRes.ok || !uploadData.success) {
                    throw new Error(uploadData.error || `Image upload failed for "${item.file.name}"`);
                  }
                  videoId = uploadData.imageId || uploadData.image_id;
                  currentS3Url = null;
                  handleChunkUploaded();
                } else {
                  const uploadResult = await uploadVideoToTikTok(item.file, signal, handleChunkUploaded);
                  if (!uploadResult?.videoId) {
                    throw new Error(`Video upload failed for "${item.file.name}"`);
                  }
                  videoId = uploadResult.videoId;
                  currentS3Url = uploadResult.s3Url || null;
                }
              } else if (item.type === "drive" || item.type === "dropbox") {
                const uploadParams = new URLSearchParams({ advertiserId: selectedAdvertiser });

                let uploadUrl, uploadBody;
                if (item.type === "drive") {
                  uploadUrl = `${API_BASE_URL}/api/tiktok/upload-from-drive?${uploadParams}`;
                  uploadBody = JSON.stringify({
                    driveFileUrl: `https://www.googleapis.com/drive/v3/files/${item.file.id}?alt=media`,
                    fileName: item.file.name,
                    mimeType: item.file.mimeType,
                    googleAccessToken: item.file.accessToken || item.file.googleAccessToken,
                    size: item.file.size,
                  });
                } else {
                  uploadUrl = `${API_BASE_URL}/api/tiktok/upload-from-dropbox?${uploadParams}`;
                  uploadBody = JSON.stringify({
                    fileId: item.file.dropboxId || item.file.id,
                    fileName: item.file.name,
                    directLink: item.file.directLink || item.file.link,
                    link: item.file.link,
                    dropboxAccessToken: item.file.accessToken || item.file.dropboxAccessToken,
                  });
                }

                const uploadRes = await tiktokFetch(uploadUrl, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: uploadBody,
                  signal,
                });
                const uploadData = await uploadRes.json();
                if (!uploadRes.ok || !uploadData.success || !uploadData.videoId) {
                  throw new Error(uploadData.error || `Upload failed for "${item.file.name}"`);
                }
                videoId = uploadData.videoId;
                currentS3Url = uploadData.s3Url || null;
                handleChunkUploaded();
              } else if (item.type === "library") {
                videoId = item.file.videoId;
              }

              return {
                item,
                videoId,
                s3Url: currentS3Url,
                success: true,
              };
            } catch (err) {
              if (err.name === "AbortError" || signal.aborted) {
                throw err;
              }
              console.error(`Upload failed for ${item.file.name}:`, err);
              const errDetail = err.message || "Upload failed";
              // In an update job a failed upload isn't a failed ad: the ads still get the other videos
              const failedAdCount = isUpdateJob ? 0 : isDuplicatingAdGroupMode ? 1 : selectedAdGroup.length;

              setLiveProgress((prev) => ({
                ...prev,
                completed: prev.completed + failedAdCount,
                failed: prev.failed + failedAdCount,
                errors: [...prev.errors, { error: errDetail, fileName: item.file.name }],
              }));

              return {
                item,
                error: errDetail,
                success: false,
              };
            }
          }),
        );

        const uploadResults = await Promise.all(uploadPromises);

        uploadResults.forEach((res) => {
          if (res.success) {
            uploadedItems.push({
              item: res.item,
              videoId: res.videoId,
              s3Url: res.s3Url,
            });
          } else {
            uploadErrors.push({ error: res.error, fileName: res.item.file.name });
          }
        });

        if (signal.aborted) throw new DOMException("Job cancelled.", "AbortError");
        setProgress(100);
        setProgressMessage("File upload complete! Creating ads...");
      } else {
        // No uploading needed (Spark Ads or TikTok Library files)
        itemsToUpload.forEach((item) => {
          let videoId = null;
          if (adType === "SPARK") {
            videoId = item.file.id;
          } else if (item.type === "library") {
            videoId = item.file.videoId;
          }
          uploadedItems.push({
            item,
            videoId,
            s3Url: null,
          });
        });
      }

      // "Update existing ads": add the uploaded videos to the selected Smart+ ads instead of
      // creating new ads. The server reports progress on this job ID, so the job tracker and
      // the SSE completion listener below work exactly as they do for ad creation.
      if (isUpdateJob) {
        const newCreatives = uploadedItems
          .filter((u) => u.videoId)
          .map((u) => ({ video_id: u.videoId, file_name: u.item.file?.name || "" }));
        if (newCreatives.length === 0) {
          throw new Error(uploadErrors[0]?.error || "No videos could be uploaded");
        }

        isInPromisePhase.current = true;
        setJobId(jobToProcess.id);
        await new Promise((resolve) => setTimeout(resolve, 100));
        setProgressMessage("Adding new creatives to the selected ads...");

        const updateRes = await tiktokFetch(`${API_BASE_URL}/api/tiktok/smart-plus/ad/add-creatives`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            advertiserId: selectedAdvertiser,
            jobId: jobToProcess.id,
            ads: jobToProcess.formData.existingAds || [],
            newCreatives,
            initialErrorMessages: uploadErrors.map((e) => ({ error: e.error, fileName: e.fileName })),
            s3Urls: uploadedItems.map((u) => u.s3Url).filter(Boolean),
          }),
          signal,
        });
        const updateData = await updateRes.json();
        if (!updateRes.ok || !updateData.success) {
          throw new Error(updateData.error || "Updating ads failed");
        }
        return;
      }

      // Connect SSE tracking now that uploading is finished/skipped
      isInPromisePhase.current = true;
      setJobId(jobToProcess.id);
      // Small delay to let SSE connect
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Stage 2: Compilation & bulk ad group submission
      setProgressMessage("Compiling ad groups payload... ");

      // Prefer the identity as saved with the job; the current list only covers jobs queued before that existed.
      const selectedIdentityObj = jobIdentityType
        ? { identity_id: selectedIdentity, identity_type: jobIdentityType, identity_authorized_bc_id: jobIdentityAuthorizedBcId }
        : identities.find((i) => i.identity_id === selectedIdentity);
      const isCustomized = !selectedIdentity || selectedIdentity === "CUSTOMIZED_USER";
      // Guessing the type sends a Business Center account as TT_USER, which TikTok rejects (40002).
      if (adType !== "SPARK" && !isCustomized && !selectedIdentityObj?.identity_type) {
        throw new Error("Couldn't confirm the selected TikTok identity. Reselect the identity and launch again.");
      }
      const finalUrl = urlMode === "WEBSITE" ? applyUtmsToUrl(landingUrl, advertiserPrefs?.defaultUTMs || []) : landingUrl;

      let adGroupIdsToSubmit = [...selectedAdGroup];

      if (isDuplicatingAdGroupMode && uploadedItems.length > 0) {
        setProgressMessage("Duplicating ad group on-the-fly...");
        const dupRes = await tiktokFetch(`${API_BASE_URL}/api/tiktok/adgroup/duplicate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            advertiser_id: selectedAdvertiser,
            source_adgroup_id: duplicateAdGroup,
            new_campaign_id: selectedCampaign[0],
            new_adgroup_name: newAdGroupName.trim(),
            is_smart: isSmartCampaign,
            // Only sent when the user removed placements; the server keeps the source's placements otherwise
            ...(excludedAdGroupPlacements?.length > 0 && { excluded_placements: excludedAdGroupPlacements }),
          }),
          signal,
        });
        const dupData = await dupRes.json();
        if (!dupRes.ok || !dupData.success || !dupData.copied_adgroup_id) {
          throw new Error(dupData.error || "Ad group duplication failed");
        }
        adGroupIdsToSubmit = [dupData.copied_adgroup_id];

        // Proactively add the newly duplicated ad group to local state and cache with ad_count = 0
        const sourceAg = jobAdGroups.find((ag) => ag.adgroup_id === duplicateAdGroup);
        if (sourceAg) {
          const newAgObj = {
            ...sourceAg,
            adgroup_id: dupData.copied_adgroup_id,
            adgroup_name: dupData.adgroup_name || newAdGroupName.trim(),
            campaignId: selectedCampaign[0],
            campaign_id: selectedCampaign[0],
            campaignName: campaigns.find((c) => c.campaign_id === selectedCampaign[0])?.campaign_name || sourceAg.campaignName,
            ad_count: 0,
            // The server copies the source ad group's status.
            operation_status: dupData.operation_status || "DISABLE",
            secondary_status: dupData.operation_status || "DISABLE",
            // Mirrors the server: exclusions or an automatic source make the copy manual placement
            ...((excludedAdGroupPlacements?.length > 0 || sourceAg.placement_type === "PLACEMENT_TYPE_AUTOMATIC") && {
              placement_type: "PLACEMENT_TYPE_NORMAL",
              placements: getAdGroupPlacements(sourceAg).filter((id) => !excludedAdGroupPlacements.includes(id)),
            }),
          };
          if (setAdGroups) {
            setAdGroups((prev) => {
              if (prev.some((ag) => ag.adgroup_id === newAgObj.adgroup_id)) return prev;
              return [newAgObj, ...prev];
            });
          }
        }
      }

      const adGroupsMap = {};

      for (let idx = 0; idx < uploadedItems.length; idx++) {
        const { item, videoId, s3Url } = uploadedItems[idx];

        const isImage = !!(
          item.file?.type?.startsWith("image/") ||
          item.file?.mimeType?.startsWith("image/") ||
          /\.(png|jpg|jpeg|gif|webp|bmp)($|\?)/i.test(item.file?.name || "")
        );

        const currentIdentityId = adType === "SPARK" ? item.file.identityId : isCustomized ? undefined : selectedIdentity;
        const currentIdentityType =
          adType === "SPARK" ? item.file.identityType : isCustomized ? "CUSTOMIZED_USER" : selectedIdentityObj.identity_type;
        const currentIdentityAuthorizedBcId =
          adType === "SPARK" ? item.file.identityAuthorizedBcId : isCustomized ? undefined : selectedIdentityObj?.identity_authorized_bc_id || "";

        const finalAdName = computeAdNameFromFormula(item.file, idx, landingUrl, jobAdNameFormula, adType, adName);

        // A grouped ad is named after the first of its files.
        const fileGroupId = groupIdByFileId.get(getFileId(item.file)) || null;
        if (fileGroupId && !groupAdNames.has(fileGroupId)) {
          groupAdNames.set(fileGroupId, finalAdName);
        }

        const sourceAgForDuplication = isDuplicatingAdGroupMode ? jobAdGroups.find((ag) => ag.adgroup_id === duplicateAdGroup) : null;

        for (const adgroupId of adGroupIdsToSubmit) {
          const adGroupObj = jobAdGroups.find((ag) => ag.adgroup_id === adgroupId) || sourceAgForDuplication;
          const shoppingAdsType = adGroupObj?.shopping_ads_type || null;
          const productSource = adGroupObj?.product_source || null;
          // Resolved before the catalog block below: Smart+ ad groups carry no
          // shopping_ads_type / product_source / catalog_id (in Smart+ the catalog is bound to
          // the campaign), so the campaign is the only place the catalog context can come from.
          const currentAgCampaignId = adGroupObj?.campaignId || adGroupObj?.campaign_id || selectedCampaign[0];
          const targetCampaignObj = campaigns.find((c) => c.campaign_id === currentAgCampaignId) || campaignObj;

          if (isImage && !getImageAdSupport(targetCampaignObj, adGroupObj ? [adGroupObj] : []).supported) continue;

          const isSmartForThisCampaign = Boolean(
            targetCampaignObj?.is_smart_performance_campaign === true ||
            targetCampaignObj?.is_smart_performance_campaign === "true" ||
            targetCampaignObj?.is_smart_performance_campaign === 1 ||
            targetCampaignObj?.campaign_automation_type === "UPGRADED_SMART_PLUS" ||
            targetCampaignObj?.campaign_automation_type === "SMART_PLUS" ||
            targetCampaignObj?.campaign_automation_type === "SMART_PERFORMANCE_CAMPAIGN" ||
            targetCampaignObj?.is_smart === true ||
            targetCampaignObj?.is_smart === "true",
          );

          // Smart+ catalog campaign: the ad-group-level shopping flags are absent, so the
          // campaign's catalog signals are what say this ad still needs a product selection.
          const isSmartCatalogAg = Boolean(isSmartForThisCampaign && hasCatalogBinding(targetCampaignObj));

          const isShoppingAg = !!(
            (shoppingAdsType && shoppingAdsType !== "UNSET") ||
            (productSource && productSource !== "UNSET") ||
            isSmartCatalogAg
          );

          // The picker is hidden unless the campaign sources from a catalog, so nothing
          // catalog-related is attached either — a stale saved catalog or product would
          // otherwise still ride along in the request.
          const skipCatalogFields = productSource !== "SHOWCASE" && !isCatalogSourcedCampaign(targetCampaignObj);

          let catalogIdToUse = null;
          let skuIdToUse = null;
          let itemGroupIdToUse = null;
          let productSetIdToUse = null;
          // TikTok's Smart+ ad_configuration.product_ids field requires the catalog's
          // internal numeric product_id (int64) — NOT the merchant's sku_id string
          // (e.g. "SKU 234"), which is what skuIdToUse below resolves to for the
          // regular /ad/create/ API. Keep the raw numeric selection separately so
          // Smart+ ads get the ID TikTok actually accepts.
          let catalogProductIdsToUse = null;

          if (isShoppingAg) {
            if (productSource === "SHOWCASE") {
              catalogIdToUse = jobFormStoreCatalogId || adGroupObj?.catalog_id || null;
              const productIds = Array.isArray(jobFormStoreProductId) ? jobFormStoreProductId : jobFormStoreProductId ? [jobFormStoreProductId] : [];
              if (productIds.length > 0) {
                skuIdToUse = productIds.join(",");
              }
            } else if (jobFormCatalogId) {
              catalogIdToUse = jobFormCatalogId;

              if (jobFormProductSetId) {
                // A product set was picked instead of individual products — TikTok's
                // product_specific_type=PRODUCT_SET takes this ID directly, no per-product lookup needed.
                productSetIdToUse = jobFormProductSetId;
              }

              const productIds = jobFormProductSetId
                ? []
                : Array.isArray(jobFormProductId)
                  ? jobFormProductId
                  : jobFormProductId
                    ? [jobFormProductId]
                    : [];
              if (productIds.length > 0) {
                catalogProductIdsToUse = productIds;
              }
              const skuIds = [];
              const itemGroupIds = [];

              productIds.forEach((id) => {
                const matchedProd = jobFormCatalogProducts.find((p) => p.product_id === id);
                if (matchedProd) {
                  if (matchedProd.item_group_id) {
                    itemGroupIds.push(matchedProd.item_group_id);
                  }
                  const resolvedSku = matchedProd.sku_id || matchedProd.product_id;
                  if (resolvedSku) {
                    skuIds.push(resolvedSku);
                  }
                } else {
                  const catSel = advertiserPrefs?.catalogSelection;
                  if (catSel) {
                    const products = catSel.products || [];
                    const matchedProd = products.find((p) => p.product_id === id);
                    if (matchedProd) {
                      if (matchedProd.item_group_id) {
                        itemGroupIds.push(matchedProd.item_group_id);
                      }
                      const resolvedSku = matchedProd.sku_id || matchedProd.product_id;
                      if (resolvedSku) {
                        skuIds.push(resolvedSku);
                      }
                    } else {
                      const savedProductId = catSel.product_id;
                      const isProductMatched = Array.isArray(savedProductId) ? savedProductId.includes(id) : id === savedProductId;
                      if (isProductMatched) {
                        if (catSel.item_group_id) {
                          itemGroupIds.push(catSel.item_group_id);
                        }
                        const resolvedSku = catSel.sku_id || catSel.product_id;
                        if (resolvedSku) {
                          skuIds.push(resolvedSku);
                        }
                      } else {
                        skuIds.push(id);
                      }
                    }
                  } else {
                    skuIds.push(id);
                  }
                }
              });

              if (skuIds.length > 0) {
                skuIdToUse = skuIds.join(",");
              }
              if (itemGroupIds.length > 0) {
                itemGroupIdToUse = itemGroupIds.join(",");
              }
            } else {
              if (adGroupObj?.catalog_id) {
                catalogIdToUse = adGroupObj.catalog_id;
              }
              if (adGroupObj?.sku_ids) {
                if (Array.isArray(adGroupObj.sku_ids) && adGroupObj.sku_ids.length > 0) {
                  skuIdToUse = adGroupObj.sku_ids[0];
                } else if (typeof adGroupObj.sku_ids === "string" && adGroupObj.sku_ids.trim() !== "") {
                  skuIdToUse = adGroupObj.sku_ids;
                }
              }
              if (adGroupObj?.item_group_ids) {
                if (Array.isArray(adGroupObj.item_group_ids) && adGroupObj.item_group_ids.length > 0) {
                  itemGroupIdToUse = adGroupObj.item_group_ids[0];
                } else if (typeof adGroupObj.item_group_ids === "string" && adGroupObj.item_group_ids.trim() !== "") {
                  itemGroupIdToUse = adGroupObj.item_group_ids;
                }
              }
            }
          }

          const isSalesCampaign = !!((campaignObj && isSalesObjective(campaignObj)) || isShoppingAg);
          let creativeCTAs = Array.isArray(cta) ? cta : [cta];

          if (isSalesCampaign && !isSmartForThisCampaign && creativeCTAs.length > 0) {
            creativeCTAs = [creativeCTAs[0]];
          }
          // For Smart+ campaigns: send up to 5 texts in 1 creative object (ad_text_list).
          // For normal campaigns: only send the first text.

          const activeCaptions = (adTexts || []).filter((t) => t.trim() !== "");
          const seenTexts = new Set();
          const uniqueCaptions = [];
          for (const t of activeCaptions) {
            const lower = t.trim().toLowerCase();
            if (!seenTexts.has(lower)) {
              seenTexts.add(lower);
              uniqueCaptions.push(t.trim());
            }
          }
          let finalCaptions = uniqueCaptions.length > 0 ? (isSmartForThisCampaign ? uniqueCaptions.slice(0, 5) : [uniqueCaptions[0]]) : [""];

          const creatives = [];
          const useMultipleTextsNative = isSmartForThisCampaign;

          // Spark Ads on a TikTok photo post use the carousel ad format
          const isSparkPhotoPost = adType === "SPARK" && item.file.itemType === "CAROUSEL";

          const creative = {
            adFormat: isSparkPhotoPost || isImage ? "CAROUSEL_ADS" : "SINGLE_VIDEO",
            ...(isImage ? { image_ids: [videoId] } : { video_id: videoId }),
            ...(isImage && jobImageAdMusicId ? { music_id: jobImageAdMusicId } : {}),
            ad_text: finalCaptions[0] || "",
            ad_texts: finalCaptions,
            call_to_action: creativeCTAs,
            ad_name: adType === "SPARK" ? " " : finalAdName,
            identity_type: currentIdentityType,
            landing_page_type: urlMode === "WEBSITE" ? "EXTERNAL_WEBSITE" : "INSTANT_PAGE",
            operation_status: launchPaused ? "DISABLE" : "ENABLE",
            ...(urlMode === "WEBSITE" ? { landing_page_url: finalUrl } : { page_id: landingUrl }),
            ...(adType === "SPARK"
              ? {
                is_spark_ad: true,
                spark_ad_auth_code: item.file.authCode,
                tiktok_item_id: videoId,
                adType: "SPARK",
              }
              : {}),
            ...(shoppingAdsType ? { shopping_ads_type: shoppingAdsType } : {}),
            ...(productSource ? { product_source: productSource } : {}),
            ...(adType !== "SPARK" && productSource !== "SHOWCASE" ? { aigc_disclosure_type: discloseAiMedia ? "SELF_DISCLOSURE" : "NOT_DECLARED" } : {}),
            ...(!creativeAuthorizedDisabled ? { creative_authorized: creativeAuthorized } : {}),
          };
          if (currentIdentityId) creative.identity_id = currentIdentityId;
          if (currentIdentityAuthorizedBcId) creative.identity_authorized_bc_id = currentIdentityAuthorizedBcId;

          // Grouping is Smart+ only; in any other ad group the files stay one ad each.
          if (fileGroupId && isSmartForThisCampaign) {
            creative.groupKey = fileGroupId;
            creative.groupAdName = groupAdNames.get(fileGroupId);
            creative.fileName = item.file?.name || finalAdName;
          }

          if (isShoppingAg) {
            if (!skipCatalogFields) {
              if (catalogIdToUse) creative.catalog_id = catalogIdToUse;
              if (productSetIdToUse) creative.product_set_id = productSetIdToUse;
              if (skuIdToUse) creative.sku_id = skuIdToUse;
              if (itemGroupIdToUse) creative.item_group_id = itemGroupIdToUse;
              if (catalogProductIdsToUse) creative.product_ids = catalogProductIdsToUse;
            }
            if (productSource === "SHOWCASE") {
              creative.store_id = jobFormStoreId || adGroupObj?.store_id || null;
            }
          }

          creatives.push(creative);

          if (!adGroupsMap[adgroupId]) {
            const adGroupObj = jobAdGroups.find((ag) => ag.adgroup_id === adgroupId) || sourceAgForDuplication;
            adGroupsMap[adgroupId] = {
              adgroupId: adgroupId,
              adName: adType === "SPARK" ? " " : finalAdName,
              adType: adType,
              s3Url: s3Url,
              ad_count: adGroupObj?.ad_count !== undefined ? adGroupObj.ad_count : 0,
              creatives: [],
            };
          }
          adGroupsMap[adgroupId].creatives.push(...creatives);
        }
      }

      const adGroupsPayload = Object.values(adGroupsMap);

      if (adGroupsPayload.length === 0) {
        throw new Error("All video uploads failed. Cannot create TikTok ads.");
      }

      setProgressMessage("Creating TikTok ads...");

      const createPayload = {
        advertiserId: selectedAdvertiser,
        jobId: jobToProcess.id,
        campaignAutomationType: campaignObj?.campaign_automation_type || null,
        isSmartCampaign: (() => {
          const t = campaignObj?.campaign_automation_type;
          return t === "UPGRADED_SMART_PLUS" || t === "SMART_PLUS" || t === "SMART_PERFORMANCE_CAMPAIGN";
        })(),
        cta: Array.isArray(cta) ? cta : [cta],
        initialFailureCount: uploadErrors.length * (isDuplicatingAdGroupMode ? 1 : selectedAdGroup.length),
        initialErrorMessages: uploadErrors.map((e) => ({ error: e.error, fileName: e.fileName })),
        adGroups: adGroupsPayload,
        s3Urls: uploadedItems.map((item) => item.s3Url).filter(Boolean),
        campaignId: selectedCampaign[0],
        campaignName: campaignObj?.campaign_name || "Unknown Campaign",
      };

      console.log(
        `[TikTok create-ads frontend] Campaign: "${createPayload.campaignName}" (ID: ${createPayload.campaignId}), CTA: [${createPayload.cta.join(", ")}]`,
      );
      console.log("📋 [TikTokAdCreationForm] Copyable JSON Payload:", JSON.stringify(createPayload, null, 2));

      const createRes = await tiktokFetch(`${API_BASE_URL}/api/tiktok/create-ads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createPayload),
        signal,
      });
      const createData = await createRes.json();
      if (!createRes.ok || !createData.success) {
        throw new Error(createData.error || "Batch ad creation failed");
      }

      // ad_count update is deferred to SSE job-completion listener (see trackedStatus === 'complete' effect)
      // so the badge only updates after the ads are actually created, not optimistically on API call.
    } catch (err) {
      if (err.name === "AbortError" || signal.aborted) {
        updateProgress(100, "Job cancelled.");

        await fetch(`${API_BASE_URL}/auth/cancel-job`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: jobToProcess.id }),
        }).catch(() => { });
      } else {
        updateProgress(100, `Job Failed: ${err.message}`);

        await fetch(`${API_BASE_URL}/auth/complete-job`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jobId: jobToProcess.id,
            message: `Job Failed: ${err.message}`,
            status: "error",
            successCount: 0,
            failureCount: totalCount,
            totalCount,
            errorMessages: [{ error: err.message }],
          }),
        }).catch(() => { });
      }
      throw err;
    } finally {
      isInPromisePhase.current = false;
      setCurrentAbortController(null);
      currentJobIdRef.current = null;
    }
  };

  // Store handleCreateAd in a ref so the queue-processor useEffect always
  // invokes the latest version of the function, preventing stale closures from
  // bleeding in live-state values that belong to a later job.
  const handleCreateAdRef = useRef(handleCreateAd);
  handleCreateAdRef.current = handleCreateAd;

  useEffect(() => {
    if (jobQueue.length === 0 || isProcessingQueue) {
      return;
    }

    const jobToProcess = jobQueue[0];

    setIsProcessingQueue(true);
    setCurrentJob(jobToProcess);
    setHasStartedAnyJob(true);

    resetProgress();
    setProgress(0);
    setProgressMessage("Initializing...");
    setJobId(null);
    setIsCancelling(false);
    setLiveProgress({ completed: 0, succeeded: 0, failed: 0, total: 0, errors: [] });

    handleCreateAdRef.current(jobToProcess).catch((err) => {
      // Don't treat cancellation as a critical error
      if (err.name === "AbortError" || axios.isCancel(err)) {
        const cancelledJob = {
          id: jobToProcess.id,
          message: "Job cancelled. Some Ads might still have been made.",
          completedAt: Date.now(),
          status: "cancelled",
          formData: jobToProcess.formData,
          selectedAdvertiser: jobToProcess.formData?.selectedAdvertiser || "",
          selectedAdGroup: jobToProcess.formData?.selectedAdGroup || [],
          successCount: 0,
          failureCount: 0,
          totalCount: jobToProcess.adCount,
          errorMessages: [],
        };
        addCompletedJob(cancelledJob);
        setJobQueue((prev) => prev.slice(1));
        setCurrentJob(null);
        setIsProcessingQueue(false);
        setIsCancelling(false);
        return;
      }

      const failedJob = {
        id: jobToProcess.id,
        message: `Job Failed: ${err.message || "An initialization error occurred."}`,
        completedAt: Date.now(),
        status: "error",
        formData: jobToProcess.formData,
        selectedAdvertiser: jobToProcess.formData?.selectedAdvertiser || "",
        selectedAdGroup: jobToProcess.formData?.selectedAdGroup || [],
        successCount: 0,
        failureCount: 0,
        totalCount: jobToProcess.adCount,
        errorMessages: [{ error: err.message }],
      };
      addCompletedJob(failedJob);
      setJobQueue((prev) => prev.slice(1));
      setCurrentJob(null);
      setIsProcessingQueue(false);
      setIsCancelling(false);
    });
  }, [jobQueue, isProcessingQueue, resetProgress]);

  // Sync SSE progress to local progress state
  useEffect(() => {
    if (currentJob && trackedStatus !== "idle") {
      setProgress(trackedProgress);
      setProgressMessage(trackedMessage);
    }
  }, [trackedProgress, trackedMessage, currentJob, trackedStatus]);

  // Listen to final status updates from SSE to complete the job and advance the queue
  useEffect(() => {
    if (!isProcessingQueue || !currentJob) {
      return;
    }

    if (trackedStatus === "idle") {
      return;
    }

    if (
      trackedStatus === "complete" ||
      trackedStatus === "partial-success" ||
      trackedStatus === "error" ||
      trackedStatus === "job-not-found" ||
      trackedStatus === "cancelled"
    ) {
      const successCount = trackedMetaData?.successCount || 0;
      const failureCount = trackedMetaData?.failureCount || 0;
      const totalCount = trackedMetaData?.totalCount || currentJob.adCount || 1;
      const errorMessages = trackedMetaData?.errorMessages || [];

      let completedJob = {
        id: currentJob.id,
        completedAt: Date.now(),
        formData: currentJob.formData,
        selectedAdvertiser: currentJob.formData.selectedAdvertiser,
        selectedAdGroup: currentJob.formData.selectedAdGroup,
        successCount,
        failureCount,
        totalCount,
        errorMessages: errorMessages.map((msg) => (typeof msg === "string" ? { error: msg } : msg)),
      };

      const isUpdateJob = Boolean(currentJob.formData?.updateExistingAds);

      if (trackedStatus === "complete" || trackedStatus === "partial-success") {
        const isPartial = trackedStatus === "partial-success";
        const verb = isUpdateJob ? "updated in" : "posted to";
        completedJob.status = isPartial ? "partial-success" : "success";
        completedJob.message = isPartial
          ? `${successCount} Ad${successCount !== 1 ? "s" : ""} successfully ${verb} ${currentJob.adGroupDisplayName} (with ${failureCount} failure${failureCount !== 1 ? "s" : ""})`
          : `${currentJob.adCount || 1} Ad${currentJob.adCount !== 1 ? "s" : ""} successfully ${verb} ${currentJob.adGroupDisplayName}`;

        if (isPartial) toast.warning(completedJob.message);

        // Updated ads already exist: no new ads for the ad_count badge, just reload the list
        // so the new creatives show up
        if (isUpdateJob) {
          setSelectedExistingAds([]);
          setExistingAdsRefreshKey((k) => k + 1);
        }

        // 1. Immediately update ad_count badge in state
        const effectiveCount = successCount > 0 ? successCount : currentJob.adCount || 1;
        if (!isUpdateJob && setAdGroups && effectiveCount > 0) {
          const targetAdGroups = currentJob.formData?.selectedAdGroup || [];
          const adGroupCount = targetAdGroups.length || 1;
          const perAdGroup = Math.max(1, Math.round(effectiveCount / adGroupCount));
          setAdGroups((prevAdGroups) =>
            prevAdGroups.map((ag) => {
              if (targetAdGroups.includes(ag.adgroup_id)) {
                return { ...ag, ad_count: (ag.ad_count || 0) + perAdGroup };
              }
              return ag;
            }),
          );
        }
      } else if (trackedStatus === "partial-success") {
        completedJob.status = "partial-success";
        completedJob.message = `${successCount} Ad${successCount !== 1 ? "s" : ""} successfully posted to ${currentJob.adGroupDisplayName} (with ${failureCount} failure${failureCount !== 1 ? "s" : ""})`;
        toast.warning(completedJob.message);
      } else if (trackedStatus === "cancelled") {
        if (isInPromisePhase.current) {
          return; // Let the promise .catch() handler handle it
        }
        completedJob.status = "cancelled";
        completedJob.message = trackedMessage || "Job cancelled.";
      } else if (trackedStatus === "job-not-found") {
        completedJob.status = "retry";
        completedJob.message = "Job timed out. Refresh page to try again.";
      } else {
        completedJob.status = "error";
        completedJob.message = `Job Failed: ${trackedMessage || "An unknown error occurred."}`;
        toast.error(completedJob.message);
      }

      addCompletedJob(completedJob);

      // Advance queue
      setJobQueue((prev) => prev.slice(1));
      setCurrentJob(null);
      setIsProcessingQueue(false);
      setIsCancelling(false);
    }
  }, [trackedStatus, trackedMessage, trackedMetaData, isProcessingQueue, currentJob, addCompletedJob, setAdGroups]);

  // Sync SSE metadata updates to liveProgress
  useEffect(() => {
    if (currentJob && trackedMetaData && (trackedMetaData.successCount !== undefined || trackedMetaData.failureCount !== undefined)) {
      setLiveProgress((prev) => ({
        ...prev,
        succeeded: trackedMetaData.successCount || 0,
        failed: trackedMetaData.failureCount || 0,
        completed: (trackedMetaData.successCount || 0) + (trackedMetaData.failureCount || 0),
        errors: (trackedMetaData.errorMessages || []).map((err) => (typeof err === "string" ? { error: err } : err)),
      }));
    }
  }, [trackedMetaData, currentJob]);

  // Handle advertiser account change
  const handleAdvertiserChange = useCallback(
    (value) => {
      setSelectedAdvertiser(value);
      if (onAdvertiserChange) {
        onAdvertiserChange(value);
      }
      setSelectedCampaign([]);
      setSelectedAdGroup([]);
      setCampaigns([]);
      setAdGroups([]);

      // Reset duplicate states
      setShowDuplicateAdGroupBlock(false);
      setDuplicateAdGroup("");
      setNewAdGroupName("");
      setExcludedAdGroupPlacements([]);
      setShowDuplicateCampaignBlock(false);
      setDuplicateCampaign("");
      setNewCampaignName("");
    },
    [
      onAdvertiserChange,
      setCampaigns,
      setAdGroups,
      setSelectedCampaign,
      setSelectedAdGroup,
      setShowDuplicateAdGroupBlock,
      setDuplicateAdGroup,
      setNewAdGroupName,
      setExcludedAdGroupPlacements,
      setShowDuplicateCampaignBlock,
      setDuplicateCampaign,
      setNewCampaignName,
    ],
  );

  // Fetch Campaigns on Advertiser change
  useEffect(() => {
    if (!selectedAdvertiser) {
      campaignsLoadedForAdvertiserRef.current = null;
      setCampaigns([]);
      setSelectedCampaign([]);
      return;
    }

    if (campaignsLoadedForAdvertiserRef.current === selectedAdvertiser) {
      return;
    }

    setLoadingCampaigns(true);
    const params = new URLSearchParams({ advertiserId: selectedAdvertiser, page: "1", pageSize: "100" });
    tiktokFetch(`${API_BASE_URL}/api/tiktok/fetch-campaigns?${params}`)
      .then((r) => r.json())
      .then((d) => {
        const list = d.campaigns || [];
        setCampaigns(list);
        campaignsLoadedForAdvertiserRef.current = selectedAdvertiser;
      })
      .catch(() => toast.error("Failed to load campaigns"))
      .finally(() => setLoadingCampaigns(false));
  }, [selectedAdvertiser, setCampaigns, setSelectedCampaign, tiktokFetch]);

  // Fetch Identities on Advertiser change
  useEffect(() => {
    if (!selectedAdvertiser) {
      setIdentities([]);
      return;
    }

    fetchTikTokIdentities(selectedAdvertiser).then((list) => {
      const filtered = list || [];
      // DISABLED: console.log('[IDENTITY DEBUG] fetchTikTokIdentities .then:', { count: filtered.length, selectedIdentity, ids: filtered.map(i => i.identity_id).slice(0, 3) });
      setIdentities(filtered);
    });
  }, [selectedAdvertiser, setIdentities, fetchTikTokIdentities]);

  // Automatically sync identities from context cache when selectedAdvertiser or context value changes
  useEffect(() => {
    if (selectedAdvertiser && tiktokIdentities[selectedAdvertiser]) {
      const filtered = tiktokIdentities[selectedAdvertiser];
      // DISABLED: console.log('[IDENTITY DEBUG] context sync:', { count: filtered.length, selectedIdentity, ids: filtered.map(i => i.identity_id).slice(0, 3) });
      setIdentities(filtered);
    }
  }, [selectedAdvertiser, tiktokIdentities, setIdentities]);

  // Clear selectedIdentity if it is no longer valid or if identities list went empty
  useEffect(() => {
    if (loadingPrefs) return;

    const isFetched = tiktokIdentities[selectedAdvertiser] !== undefined;
    const rawList = tiktokIdentities[selectedAdvertiser] || [];
    const filteredList = rawList;

    if (isFetched) {
      if (filteredList.length > 0) {
        const currentExists = filteredList.some((i) => i.identity_id === selectedIdentity);
        if (!currentExists && selectedIdentity && selectedIdentity !== "CUSTOMIZED_USER") {
          setSelectedIdentity("");
        }
      } else if (!loadingIdentities) {
        setSelectedIdentity("");
        if (adType === "SPARK") {
          setAdType("NORMAL");
        }
      }
    }
  }, [selectedAdvertiser, tiktokIdentities, loadingIdentities, selectedIdentity, adType, setSelectedIdentity, setAdType, loadingPrefs]);

  // Fetch Ad Groups on Campaign change
  useEffect(() => {
    let active = true;

    if (!selectedCampaign || selectedCampaign.length === 0) {
      adGroupsLoadedForSelectionRef.current = "";
      setAdGroups([]);
      setSelectedAdGroup([]);
      return;
    }

    const selectionKey = `${selectedAdvertiser}:${JSON.stringify([...selectedCampaign].sort())}`;
    if (adGroupsLoadedForSelectionRef.current === selectionKey) {
      return;
    }

    // Synchronously set the ref to prevent re-entrant loops triggered by subsequent setAdGroups/setLoadingAdGroups re-renders
    adGroupsLoadedForSelectionRef.current = selectionKey;

    setLoadingAdGroups(true);
    setAdGroups([]); // Clear old ad groups immediately to avoid showing stale data from the previous campaign!

    const fetchPromises = selectedCampaign.map((campId) => {
      return tiktokFetch(`${API_BASE_URL}/api/tiktok/fetch-adgroups?advertiserId=${selectedAdvertiser}&campaignId=${campId}`)
        .then((r) => r.json())
        .then((d) => {
          const list = d.adGroups || d.adgroups || [];
          return list.map((ag) => ({
            ...ag,
            campaignId: campId,
            campaignName: campaignsRef.current.find((c) => c.campaign_id === campId)?.campaign_name || campId,
          }));
        });
    });

    Promise.all(fetchPromises)
      .then((results) => {
        if (!active) return;
        const combined = results.flat();
        // Unique by adgroup_id
        const unique = [];
        const seen = new Set();
        for (const ag of combined) {
          if (!seen.has(ag.adgroup_id)) {
            seen.add(ag.adgroup_id);
            unique.push(ag);
          }
        }
        setAdGroups(unique);

        setSelectedAdGroup((prevSelected) => {
          // Keep any currently selected ad groups that are actually present in the newly fetched ad groups
          return prevSelected.filter((id) => unique.some((g) => g.adgroup_id === id));
        });
      })
      .catch(() => {
        if (!active) return;
        // Reset ref so that if fetching failed, a retry is possible
        adGroupsLoadedForSelectionRef.current = "";
        toast.error("Failed to load ad groups");
      })
      .finally(() => {
        if (active) setLoadingAdGroups(false);
      });

    return () => {
      active = false;
    };
  }, [selectedCampaign, selectedAdvertiser, tiktokFetch, setAdGroups, setSelectedAdGroup]);

  // Fetch Instant Pages when advertiser changes or urlMode switches to INSTANT_PAGE
  useEffect(() => {
    if (!selectedAdvertiser) return;
    setLoadingPages(true);
    tiktokFetch(`${API_BASE_URL}/api/tiktok/instant-pages?advertiserId=${selectedAdvertiser}`)
      .then((r) => r.json())
      .then((d) => setInstantPages(d.pages || []))
      .catch(() => { })
      .finally(() => setLoadingPages(false));
  }, [selectedAdvertiser, tiktokFetch]);

  // Sync advertiser preferences for Ad Name Formula — only update when the formula actually changes
  useEffect(() => {
    if (advertiserPrefs) {
      const incoming = advertiserPrefs.adNameFormulaV2 || { rawInput: "" };
      setAdNameFormulaV2((prev) => {
        const prevStr = JSON.stringify(prev);
        const nextStr = JSON.stringify(incoming);
        return prevStr === nextStr ? prev : incoming;
      });
    }
  }, [advertiserPrefs]);

  // Consolidated Landing URL & Tab Switch Synchronization Hook
  const lastUrlModeRef = useRef(urlMode);

  useEffect(() => {
    const isUrlModeSwitch = lastUrlModeRef.current !== urlMode;
    lastUrlModeRef.current = urlMode;

    const availableLinks = advertiserPrefs?.links || [];
    const isUrl = /^https?:\/\//i.test(landingUrl || "");
    const isWebsiteUrl = availableLinks.some((l) => l.url === landingUrl);

    console.log("[URL_MODE_DEBUG] Synchronization triggered:", {
      urlMode,
      isUrlModeSwitch,
      landingUrl,
      showCustomLink,
      isUrl,
      isWebsiteUrl,
      lastWebsiteUrl,
      lastInstantPageId,
      availableLinksCount: availableLinks.length,
      instantPagesCount: instantPages.length,
      advertiserId,
    });

    if (urlMode === "WEBSITE") {
      const defaultLink = availableLinks.find((l) => l.isDefault) || availableLinks[0];
      const defaultUrl = defaultLink?.url || "";

      if (isUrl) {
        if (isWebsiteUrl) {
          if (landingUrl !== lastWebsiteUrl) {
            setLastWebsiteUrl(landingUrl);
          }
          if (showCustomLink) {
            setShowCustomLink(false);
          }
        } else {
          if (landingUrl !== lastWebsiteUrl) {
            setLastWebsiteUrl(landingUrl);
          }
          if (!showCustomLink) {
            setShowCustomLink(true);
          }
        }
      } else {
        // Only auto-restore if the user is NOT in custom-link typing mode
        const isCustomLinkVisible = showCustomLink || availableLinks.length === 0;
        if (isUrlModeSwitch || !isCustomLinkVisible) {
          const urlToRestore = lastWebsiteUrl && /^https?:\/\//i.test(lastWebsiteUrl) ? lastWebsiteUrl : defaultUrl;
          setLandingUrl(urlToRestore);
        }
      }
    } else if (urlMode === "INSTANT_PAGE") {
      const defaultPageId = instantPages[0]?.page_id || "";

      // If INSTANT_PAGE mode but landingUrl is empty or is a website URL
      if (!landingUrl || isUrl) {
        const idToRestore = lastInstantPageId || defaultPageId;
        console.log("[URL_MODE_DEBUG] Restoring Instant Page ID to:", idToRestore);
        setLandingUrl(idToRestore);
      } else {
        // Valid instant page ID
        if (landingUrl) {
          console.log("[URL_MODE_DEBUG] Saving lastInstantPageId:", landingUrl);
          setLastInstantPageId(landingUrl);
        }
      }
      setShowCustomLink(false);
    }
  }, [urlMode, landingUrl, advertiserPrefs?.links, instantPages, showCustomLink, lastWebsiteUrl, lastInstantPageId, advertiserId]);

  // Sync copy templates — use defaultTemplateName if set, otherwise fall back to first template
  useEffect(() => {
    if (advertiserPrefs?.defaultTemplateName) {
      setSelectedTemplate(advertiserPrefs.defaultTemplateName);
    } else if (advertiserPrefs?.copyTemplates) {
      const firstKey = Object.keys(advertiserPrefs.copyTemplates)[0];
      setSelectedTemplate(firstKey || "");
    } else {
      setSelectedTemplate("");
    }
  }, [selectedAdvertiser, advertiserPrefs]);

  const copyTemplates = advertiserPrefs?.copyTemplates || {};
  const defaultTemplateName = advertiserPrefs?.defaultTemplateName || "";

  const hasAnyContent = adTexts.some((t) => t.trim() !== "");

  const hasUnsavedTemplateChangesRaw = useMemo(() => {
    if (!selectedTemplate || !copyTemplates[selectedTemplate]) return false;
    const tpl = copyTemplates[selectedTemplate];
    const currentTexts = adTexts.map((t) => t.trim()).filter(Boolean);
    const originalTexts = tpl.texts && tpl.texts.length > 0 ? tpl.texts.map((t) => t.trim()).filter(Boolean) : tpl.text ? [tpl.text.trim()] : [];

    if (currentTexts.length !== originalTexts.length) return true;
    return currentTexts.some((t, i) => t !== originalTexts[i]);
  }, [adTexts, copyTemplates, selectedTemplate]);

  const [hasUnsavedTemplateChanges, setHasUnsavedTemplateChanges] = useState(false);

  useEffect(() => {
    if (!hasUnsavedTemplateChangesRaw) {
      setHasUnsavedTemplateChanges(false);
      return;
    }
    const timer = setTimeout(() => setHasUnsavedTemplateChanges(true), 300);
    return () => clearTimeout(timer);
  }, [hasUnsavedTemplateChangesRaw]);

  // Does this exact combo already exist in another template?
  const existingDuplicateTemplate = useMemo(() => {
    const currentTexts = adTexts.map((t) => t.trim()).filter(Boolean);
    if (currentTexts.length === 0) return null;
    const currentJoined = currentTexts.join("|||");

    for (const [name, tpl] of Object.entries(copyTemplates)) {
      if (name === selectedTemplate) continue;
      const originalTexts = tpl.texts && tpl.texts.length > 0 ? tpl.texts.map((t) => t.trim()).filter(Boolean) : tpl.text ? [tpl.text.trim()] : [];
      if (currentJoined === originalTexts.join("|||")) {
        return name;
      }
    }
    return null;
  }, [adTexts, copyTemplates, selectedTemplate]);

  const handleSaveAsNewTemplate = async () => {
    const name = newTemplateNameInput.trim();
    if (!name) return;
    if (copyTemplates && copyTemplates[name]) {
      toast.error("Template name already exists");
      return;
    }
    setIsSavingNew(true);
    try {
      const activeTexts = adTexts.map((t) => t.trim()).filter(Boolean);
      const templateData = {
        name,
        text: activeTexts[0] || "",
        texts: activeTexts,
      };
      const updated = { ...(copyTemplates || {}) };
      updated[name] = templateData;

      const nextSettings = { copyTemplates: updated };
      await saveTikTokSettings(selectedAdvertiser, nextSettings);

      if (refetchAdvertiserPrefs) {
        await refetchAdvertiserPrefs();
      }

      setSelectedTemplate(name);
      toast.success("Template saved!");
      setShowSaveNewDialog(false);
      setNewTemplateNameInput("");
    } catch (err) {
      console.error(err);
      toast.error("Failed to save template");
    } finally {
      setIsSavingNew(false);
    }
  };

  const handleUpdateSelectedTemplate = async () => {
    if (!selectedTemplate || !copyTemplates[selectedTemplate]) return;
    setIsUpdatingTemplate(true);
    try {
      const activeTexts = adTexts.map((t) => t.trim()).filter(Boolean);
      const templateData = {
        name: selectedTemplate,
        text: activeTexts[0] || "",
        texts: activeTexts,
      };
      const updated = { ...(copyTemplates || {}) };
      updated[selectedTemplate] = templateData;

      const nextSettings = { copyTemplates: updated };
      await saveTikTokSettings(selectedAdvertiser, nextSettings);

      if (refetchAdvertiserPrefs) {
        await refetchAdvertiserPrefs();
      }

      toast.success("Template updated!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to update template");
    } finally {
      setIsUpdatingTemplate(false);
    }
  };

  const handleBulkDeleteTemplates = async () => {
    if (selectedForDelete.size === 0) return;
    setIsDeletingTemplates(true);
    try {
      const namesToDelete = [...selectedForDelete];
      for (const name of namesToDelete) {
        await deleteTikTokCopyTemplate(selectedAdvertiser, name);
      }

      if (refetchAdvertiserPrefs) {
        await refetchAdvertiserPrefs();
      }

      toast.success(`Deleted ${namesToDelete.length} template${namesToDelete.length > 1 ? "s" : ""}`);
      setSelectedForDelete(new Set());
      setBulkDeleteMode(false);
      if (namesToDelete.includes(selectedTemplate)) {
        setSelectedTemplate("");
      }
    } catch (err) {
      toast.error("Failed to delete templates");
      console.error(err);
    } finally {
      setIsDeletingTemplates(false);
    }
  };

  const toggleDeleteSelection = useCallback((name) => {
    setSelectedForDelete((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  const sortedFilteredTemplates = useMemo(() => {
    let entries = Object.entries(copyTemplates);

    // Filter by search
    if (templateSearch.trim()) {
      const query = templateSearch.toLowerCase();
      entries = entries.filter(([name]) => name.toLowerCase().includes(query));
    }

    // Sort — default template always pinned at top
    entries.sort(([a, aData], [b, bData]) => {
      if (a === defaultTemplateName) return -1;
      if (b === defaultTemplateName) return 1;
      return 0;
    });

    if (sortMode === "oldest") {
      const defaultEntry = entries.find(([name]) => name === defaultTemplateName);
      const rest = entries.filter(([name]) => name !== defaultTemplateName);
      entries = defaultEntry ? [defaultEntry, ...rest.reverse()] : rest.reverse();
    }

    return entries;
  }, [copyTemplates, defaultTemplateName, templateSearch, sortMode]);

  // Setup Campaign Duplication name automatic suffixing
  useEffect(() => {
    if (selectedCampaign && selectedCampaign.length === 1) {
      const campId = selectedCampaign[0];
      const camp = campaigns.find((c) => c.campaign_id === campId);
      if (camp) {
        let generatedName = (camp.campaign_name || "") + "_Copy";
        while (campaigns.some((c) => c.campaign_name === generatedName)) {
          generatedName += "_Copy";
        }
        setNewCampaignName(generatedName);
      }
    } else {
      setNewCampaignName("");
    }
  }, [selectedCampaign, campaigns]);

  // Setup Ad Group Duplication name automatic suffixing
  useEffect(() => {
    if (duplicateAdGroup) {
      const adGroup = adGroups.find((ag) => ag.adgroup_id === duplicateAdGroup);
      if (adGroup) {
        let generatedName = (adGroup.adgroup_name || "") + "_Copy";
        while (adGroups.some((ag) => ag.adgroup_name === generatedName)) {
          generatedName += "_Copy";
        }
        setNewAdGroupName(generatedName);
      }
    } else {
      setNewAdGroupName("");
      setExcludedAdGroupPlacements([]);
    }
  }, [duplicateAdGroup, adGroups, setNewAdGroupName]);

  // Force refreshes
  const forceRefreshCampaigns = (e) => {
    e.stopPropagation();
    if (!selectedAdvertiser) return;
    setLoadingCampaigns(true);
    const params = new URLSearchParams({ advertiserId: selectedAdvertiser, page: "1", pageSize: "100" });
    tiktokFetch(`${API_BASE_URL}/api/tiktok/fetch-campaigns?${params}`)
      .then((r) => r.json())
      .then((d) => {
        const list = d.campaigns || [];
        setCampaigns(list);
        // Prune any selectedCampaign IDs that no longer exist in the fresh list
        setSelectedCampaign((prev) => prev.filter((id) => list.some((c) => c.campaign_id === id)));
        toast.success("Campaigns refreshed!");
      })
      .catch(() => toast.error("Failed to refresh campaigns"))
      .finally(() => setLoadingCampaigns(false));
  };

  function forceRefreshAdGroups(e, showToast = true) {
    if (e && typeof e.stopPropagation === "function") {
      e.stopPropagation();
    }
    if (!selectedCampaign || selectedCampaign.length === 0) return;
    setLoadingAdGroups(true);

    const fetchPromises = selectedCampaign.map((campId) => {
      return tiktokFetch(`${API_BASE_URL}/api/tiktok/fetch-adgroups?advertiserId=${selectedAdvertiser}&campaignId=${campId}`)
        .then((r) => r.json())
        .then((d) => {
          const list = d.adGroups || d.adgroups || [];
          return list.map((ag) => ({
            ...ag,
            campaignId: campId,
            campaignName: campaigns.find((c) => c.campaign_id === campId)?.campaign_name || campId,
          }));
        });
    });

    Promise.all(fetchPromises)
      .then((results) => {
        const combined = results.flat();
        const unique = [];
        const seen = new Set();
        for (const ag of combined) {
          if (!seen.has(ag.adgroup_id)) {
            seen.add(ag.adgroup_id);
            unique.push(ag);
          }
        }
        setAdGroups(unique);
        if (showToast) {
          toast.success("Ad Groups refreshed!");
        }
      })
      .catch(() => {
        if (showToast) {
          toast.error("Failed to refresh ad groups");
        }
      })
      .finally(() => setLoadingAdGroups(false));
  }

  const forceRefreshIdentities = (e) => {
    e.stopPropagation();
    if (!selectedAdvertiser || loadingIdentities) return;
    fetchTikTokIdentities(selectedAdvertiser, true)
      .then((list) => {
        const filtered = list || [];
        setIdentities(filtered);
        if (filtered.length > 0) {
          setSelectedIdentity(filtered[0].identity_id);
        } else {
          setSelectedIdentity("");
        }
        toast.success("Identities refreshed!");
      })
      .catch(() => toast.error("Failed to refresh identities"));
  };

  const forceRefreshStoreProducts = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!selectedAdvertiser || loadingFormStoreProducts) return;

    setLoadingFormStoreProducts(true);

    if (isShowcaseSelection) {
      if (!selectedIdentity) {
        setFormStoreProducts([]);
        setLoadingFormStoreProducts(false);
        return;
      }
      const identityObj = identities.find((i) => i.identity_id === selectedIdentity);
      const identityType = identityObj?.identity_type || "BC_AUTH_TT";
      const url = `${API_BASE_URL}/api/tiktok/showcase/products?advertiserId=${selectedAdvertiser}&identityId=${selectedIdentity}&identityType=${identityType}`;

      fetch(url, {
        credentials: "include",
      })
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            const mappedProducts = (data.products || [])
              .filter((p) => {
                const status = (p.status || p.product_status || "").toUpperCase();
                return !status || status === "AVAILABLE";
              })
              .map((p) => ({
                item_group_id: p.item_group_id || p.product_id || p.id,
                title: p.title || p.product_name || p.name || "Unnamed Product",
                product_image_url: p.product_image_url || p.image_url || p.logo_url || p.image_info?.web_uri || null,
                store_id: p.store_id || null,
                min_price: p.min_price || null,
                currency: p.currency || null,
              }));
            setFormStoreProducts(mappedProducts);
            writeCache(`tiktok_showcase_products_${selectedAdvertiser}_${selectedIdentity}`, mappedProducts);

            setFormStoreProductId((prev) => {
              const current = Array.isArray(prev) ? prev : prev ? [prev] : [];
              const valid = current.filter((id) => mappedProducts.some((p) => p.item_group_id === id));
              if (valid.length === 0) {
                setFormStoreProductName(null);
              } else {
                const matched = mappedProducts.find((p) => p.item_group_id === valid[0]);
                if (matched) setFormStoreProductName(matched.title || null);
              }
              return valid;
            });
            toast.success("Showcase products refreshed!");
          } else {
            toast.error("Failed to refresh showcase products");
          }
        })
        .catch((err) => {
          console.warn("[CreationForm] Failed to refresh showcase products:", err.message);
          toast.error("Failed to refresh showcase products");
        })
        .finally(() => setLoadingFormStoreProducts(false));
    } else {
      if (!formStoreId) {
        setFormStoreProducts([]);
        setLoadingFormStoreProducts(false);
        return;
      }
      let url = `${API_BASE_URL}/api/tiktok/store/products?advertiserId=${selectedAdvertiser}&store_id=${formStoreId}`;
      if (formStoreBcId) {
        url += `&bc_id=${formStoreBcId}`;
      }

      fetch(url, {
        credentials: "include",
      })
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            const mappedProducts = (data.products || [])
              .filter((p) => {
                const status = (p.status || p.product_status || "").toUpperCase();
                return !status || status === "AVAILABLE";
              })
              .map((p) => ({
                item_group_id: p.item_group_id || p.product_id || p.id,
                title: p.title || p.product_name || p.name || "Unnamed Product",
                product_image_url: p.product_image_url || p.image_url || p.logo_url || p.image_info?.web_uri || null,
                store_id: p.store_id || null,
                min_price: p.min_price || null,
                currency: p.currency || null,
              }));
            setFormStoreProducts(mappedProducts);
            writeCache(`tiktok_store_products_${selectedAdvertiser}_${formStoreId}`, mappedProducts);
            toast.success("Store products refreshed!");
          } else {
            toast.error("Failed to refresh store products");
          }
        })
        .catch((err) => {
          console.warn("[CreationForm] Failed to refresh store products:", err.message);
          toast.error("Failed to refresh store products");
        })
        .finally(() => setLoadingFormStoreProducts(false));
    }
  };

  // Separate function for duplicating Smart Performance / Smart Plus Campaigns
  const handleDuplicateSmartCampaign = useCallback(
    async (campaignId) => {
      if (!campaignId || !selectedAdvertiser || !newCampaignName.trim()) {
        toast.error("Missing required parameters for Campaign duplication");
        return;
      }
      const campaign = campaigns.find((c) => c.campaign_id === campaignId);
      if (!campaign) {
        toast.error("Source Campaign not found");
        return;
      }
      setIsDuplicating(true);
      const duplicatedName = newCampaignName.trim();
      try {
        const payload = {
          advertiser_id: selectedAdvertiser,
          source_campaign_id: campaignId,
          new_campaign_name: duplicatedName,
          duplicate_ads: duplicateIncludeAds,
          is_smart: true,
        };

        const res = await tiktokFetch(`${API_BASE_URL}/api/tiktok/campaign/duplicate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || " campaign duplication failed");
        }
        toast.success("Campaign duplicated successfully!");
        setNewCampaignName("");
        setDuplicateCampaign("");
        setShowDuplicateCampaignBlock(false);

        const newCampaignObj = {
          campaign_id: data.new_campaign_id,
          campaign_name: duplicatedName,
          operation_status: "DISABLE",
          is_smart_performance_campaign: true,
          campaign_automation_type: campaign.campaign_automation_type || "SMART_PLUS",
        };

        if (data.new_campaign_id) {
          if (data.new_adgroups && data.new_adgroups.length > 0) {
            const mappedNewAdGroups = data.new_adgroups.map((ag) => {
              return {
                ...ag,
                campaignId: data.new_campaign_id,
                campaign_id: data.new_campaign_id,
                campaignName: duplicatedName,
                operation_status: ag.operation_status || "DISABLE",
                secondary_status: ag.secondary_status || "DISABLE",
                ad_count: 0,
              };
            });
            setAdGroups(mappedNewAdGroups);
            adGroupsLoadedForSelectionRef.current = `${selectedAdvertiser}:${JSON.stringify([data.new_campaign_id])}`;
          }

          setCampaigns((prev) => {
            if (prev.some((c) => c.campaign_id === data.new_campaign_id)) return prev;
            return [newCampaignObj, ...prev];
          });
          setSelectedCampaign([data.new_campaign_id]);
          setSelectedAdGroup([]);
          setOpenCampaign(false);
        }

        const params = new URLSearchParams({ advertiserId: selectedAdvertiser, page: "1", pageSize: "100" });
        try {
          const listRes = await tiktokFetch(`${API_BASE_URL}/api/tiktok/fetch-campaigns?${params}`);
          const listData = await listRes.json();
          const list = listData.campaigns || [];
          const mergedList = [newCampaignObj, ...list.filter((c) => c.campaign_id !== data.new_campaign_id)];
          setCampaigns(mergedList);
        } catch (err) {
          console.error("Failed to refetch campaigns after smart duplication:", err);
        }
      } catch (err) {
        toast.error(err.message);
      } finally {
        setIsDuplicating(false);
      }
    },
    [
      selectedAdvertiser,
      campaigns,
      duplicateIncludeAds,
      newCampaignName,
      tiktokFetch,
      setCampaigns,
      setSelectedCampaign,
      setSelectedAdGroup,
      setAdGroups,
    ],
  );

  // Handle Regular or Delegated Campaign Duplication request
  const handleDuplicateCampaign = useCallback(
    async (campaignId) => {
      if (!campaignId || !selectedAdvertiser || !newCampaignName.trim()) return;
      const campaign = campaigns.find((c) => c.campaign_id === campaignId);
      if (!campaign) return;

      const isSmart =
        campaign.is_smart_performance_campaign === true ||
        campaign.is_smart_performance_campaign === "true" ||
        campaign.is_smart_performance_campaign === 1 ||
        campaign.campaign_automation_type === "UPGRADED_SMART_PLUS" ||
        campaign.campaign_automation_type === "SMART_PLUS" ||
        campaign.campaign_automation_type === "SMART_PERFORMANCE_CAMPAIGN";

      if (isSmart) {
        return handleDuplicateSmartCampaign(campaignId);
      }

      if (campaign.adgroup_count >= 20) {
        return toast.error(`Cannot duplicate this campaign. It has ${campaign.adgroup_count} ad groups, which reaches or exceeds the limit of 20.`);
      }
      setIsDuplicating(true);
      const duplicatedName = newCampaignName.trim();
      try {
        const res = await tiktokFetch(`${API_BASE_URL}/api/tiktok/campaign/duplicate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            advertiser_id: selectedAdvertiser,
            source_campaign_id: campaignId,
            new_campaign_name: duplicatedName,
            duplicate_ads: duplicateIncludeAds,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Duplication failed");
        }
        toast.success("Campaign duplicated successfully!");
        setNewCampaignName("");
        setDuplicateCampaign("");
        setShowDuplicateCampaignBlock(false);

        const newCampaignObj = {
          campaign_id: data.new_campaign_id,
          campaign_name: duplicatedName,
          operation_status: "DISABLE",
        };

        if (data.new_campaign_id) {
          if (data.new_adgroups && data.new_adgroups.length > 0) {
            const mappedNewAdGroups = data.new_adgroups.map((ag) => {
              return {
                ...ag,
                campaignId: data.new_campaign_id,
                campaign_id: data.new_campaign_id,
                campaignName: duplicatedName,
                operation_status: ag.operation_status || "DISABLE",
                secondary_status: ag.secondary_status || "DISABLE",
                ad_count: 0,
              };
            });

            setAdGroups(mappedNewAdGroups);
            adGroupsLoadedForSelectionRef.current = `${selectedAdvertiser}:${JSON.stringify([data.new_campaign_id])}`;
          }

          setCampaigns((prev) => {
            if (prev.some((c) => c.campaign_id === data.new_campaign_id)) return prev;
            return [newCampaignObj, ...prev];
          });
          setSelectedCampaign([data.new_campaign_id]);
          setSelectedAdGroup([]);
          setOpenCampaign(false);
        }

        const params = new URLSearchParams({ advertiserId: selectedAdvertiser, page: "1", pageSize: "100" });
        try {
          const listRes = await tiktokFetch(`${API_BASE_URL}/api/tiktok/fetch-campaigns?${params}`);
          const listData = await listRes.json();
          const list = listData.campaigns || [];
          const mergedList = [newCampaignObj, ...list.filter((c) => c.campaign_id !== data.new_campaign_id)];
          setCampaigns(mergedList);
        } catch (err) {
          console.error("Failed to refetch campaigns:", err);
        }
      } catch (err) {
        toast.error(err.message);
      } finally {
        setIsDuplicating(false);
      }
    },
    [
      selectedAdvertiser,
      campaigns,
      duplicateIncludeAds,
      newCampaignName,
      tiktokFetch,
      setCampaigns,
      setSelectedCampaign,
      setSelectedAdGroup,
      adGroups,
      setAdGroups,
      handleDuplicateSmartCampaign,
    ],
  );

  const getMimeFromName = (name) => {
    const ext = name.split(".").pop().toLowerCase();
    const map = {
      mp4: "video/mp4",
      mov: "video/quicktime",
      webm: "video/webm",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      gif: "image/gif",
    };
    return map[ext] || "application/octet-stream";
  };

  // Supported TikTok file types — videos and JPG/PNG images
  const TIKTOK_SUPPORTED_EXTENSIONS = /\.(mp4|mov|webm|png|jpe?g)$/i;
  const TIKTOK_SUPPORTED_MIME = /^(video\/(mp4|quicktime|webm)|image\/(png|jpeg))$/;
  const TIKTOK_FILE_INPUT_ACCEPT = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,image/jpeg,image/png,.jpg,.jpeg,.png";

  const isTikTokSupportedFile = (file) => {
    const nameOk = TIKTOK_SUPPORTED_EXTENSIONS.test(file.name);
    const mimeOk = file.type ? TIKTOK_SUPPORTED_MIME.test(file.type) : nameOk;
    return nameOk || mimeOk;
  };

  const rejectUnsupportedFile = (file) => {
    const isImage = file.type?.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|heic)$/i.test(file.name);
    toast.error(
      isImage
        ? `Only JPG and PNG images are supported. (${file.name})`
        : `Job Failed: The type of file is not supported. (${file.name})`,
      { duration: 6000 },
    );
  };

  const keepSupportedImageSizes = async (candidates, getSize) => {
    const { kept, errors } = await filterTikTokImagesBySize(candidates, getSize);
    errors.forEach((msg) => toast.error(msg, { duration: 8000 }));
    return kept;
  };

  const handleVideoSelect = async (e) => {
    const input = e.target;
    const selectedFiles = Array.from(input.files);
    input.value = "";
    if (selectedFiles.length === 0) return;

    // Filter out unsupported file types
    const typeOkFiles = [];
    const rejectedFiles = [];
    selectedFiles.forEach((file) => {
      if (isTikTokSupportedFile(file)) {
        typeOkFiles.push(file);
      } else {
        rejectedFiles.push(file);
      }
    });

    rejectedFiles.forEach(rejectUnsupportedFile);

    const supportedFiles = await keepSupportedImageSizes(typeOkFiles);
    if (supportedFiles.length === 0) return;

    supportedFiles.forEach((file) => {
      if (file.type.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(file.name)) {
        const url = URL.createObjectURL(file);
        const tempVideo = document.createElement("video");
        tempVideo.src = url;
        tempVideo.onloadedmetadata = () => {
          const width = tempVideo.videoWidth;
          const height = tempVideo.videoHeight;
          const ratio = width / height;
          const targetRatio = 9 / 16;
          const diff = Math.abs(ratio - targetRatio);
          if (diff > 0.05) {
            toast.warning(
              `"${file.name}" has an aspect ratio of ${width}x${height} (${ratio.toFixed(2)}). TikTok strongly recommends a vertical 9:16 ratio (0.56) for optimal delivery.`,
              {
                duration: 8000,
              },
            );
          }
          URL.revokeObjectURL(url);
        };
      }
    });

    const taggedFiles = supportedFiles.map((file) => {
      if (file.uniqueId) return file;
      file.uniqueId = `${file.name}-${file.lastModified || Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
      return file;
    });

    if (setFiles) {
      setFiles((prev) => [...(prev || []), ...taggedFiles]);
    } else {
      setVideoFile(taggedFiles[0]);
      setVideoPreview(URL.createObjectURL(taggedFiles[0]));
    }
  };

  const onDrop = useCallback(
    async (acceptedFiles) => {
      if (acceptedFiles.length === 0) return;

      // Filter out unsupported file types and show error for rejected ones
      const typeOkFiles = [];
      const rejectedFiles = [];
      acceptedFiles.forEach((file) => {
        if (isTikTokSupportedFile(file)) {
          typeOkFiles.push(file);
        } else {
          rejectedFiles.push(file);
        }
      });

      rejectedFiles.forEach(rejectUnsupportedFile);

      const supportedFiles = await keepSupportedImageSizes(typeOkFiles);
      if (supportedFiles.length === 0) return;

      supportedFiles.forEach((file) => {
        if (file.type.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(file.name)) {
          const url = URL.createObjectURL(file);
          const tempVideo = document.createElement("video");
          tempVideo.src = url;
          tempVideo.onloadedmetadata = () => {
            const width = tempVideo.videoWidth;
            const height = tempVideo.videoHeight;
            const ratio = width / height;
            const targetRatio = 9 / 16;
            const diff = Math.abs(ratio - targetRatio);
            if (diff > 0.05) {
              toast.warning(
                `"${file.name}" has an aspect ratio of ${width}x${height} (${ratio.toFixed(2)}). TikTok strongly recommends a vertical 9:16 ratio (0.56) for optimal delivery.`,
                {
                  duration: 8000,
                },
              );
            }
            URL.revokeObjectURL(url);
          };
        }
      });

      const taggedFiles = supportedFiles.map((file) => {
        if (file.uniqueId) return file;
        file.uniqueId = `${file.name}-${file.lastModified || Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
        return file;
      });

      if (setFiles) {
        setFiles((prev) => [...(prev || []), ...taggedFiles]);
      } else {
        setVideoFile(taggedFiles[0]);
        setVideoPreview(URL.createObjectURL(taggedFiles[0]));
      }
    },
    [setFiles, setVideoFile, setVideoPreview],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: true,
    // No 'accept' filter — unsupported types are handled manually inside onDrop
    // so the user gets a proper error message instead of silent rejection
  });

  const applyUtmsToUrl = (url, pairs = []) => {
    if (!url || !pairs || pairs.length === 0) return url;
    try {
      const urlObj = new URL(url.startsWith("http") ? url : `https://${url}`);
      pairs.forEach(({ key, value }) => {
        if (key && value && !urlObj.searchParams.has(key)) {
          urlObj.searchParams.set(key, value);
        }
      });
      return urlObj.toString();
    } catch (e) {
      console.error("Failed to apply UTMs:", e);
      return url;
    }
  };

  const toggleUploadSource = (id) => {
    setUploadSources((prev) => (prev.includes(id) ? (prev.length > 1 ? prev.filter((s) => s !== id) : prev) : [...prev, id]));
  };

  const handleUploadSourcesOpenChange = (open) => {
    setUploadSourcesOpen(open);
  };

  // Google Drive Auth Status
  useEffect(() => {
    const checkGoogleAuth = async () => {
      try {
        const response = await axios.get(`${API_BASE_URL}/auth/google/status`, { withCredentials: true });
        setGoogleAuthStatus({
          checking: false,
          authenticated: response.data.authenticated,
          accessToken: response.data.accessToken,
        });
      } catch (error) {
        setGoogleAuthStatus({ checking: false, authenticated: false, accessToken: null });
      }
    };
    checkGoogleAuth();
  }, []);

  // Google Picker Logic
  const createPicker = useCallback(
    (token, initialFolderId = null) => {
      if (pickerInstanceRef.current) {
        try {
          pickerInstanceRef.current.setVisible(false);
        } catch (e) { }
      }
      setShowFolderInput(true);
      const mimeTypes = [
        "application/vnd.google-apps.folder",
        "video/mp4",
        "video/webm",
        "video/quicktime",
        "image/jpeg",
        "image/png",
      ].join(",");

      let mainView;
      if (initialFolderId) {
        mainView = new google.picker.DocsView()
          .setIncludeFolders(true)
          .setMimeTypes(mimeTypes)
          .setSelectFolderEnabled(false)
          .setParent(initialFolderId);
      } else {
        mainView = new google.picker.DocsView().setIncludeFolders(true).setMimeTypes(mimeTypes).setSelectFolderEnabled(false);
      }

      const myFolders = new google.picker.DocsView().setOwnedByMe(true).setIncludeFolders(true).setMimeTypes(mimeTypes).setSelectFolderEnabled(false);

      const sharedDriveFolders = new google.picker.DocsView()
        .setOwnedByMe(true)
        .setIncludeFolders(true)
        .setMimeTypes(mimeTypes)
        .setSelectFolderEnabled(false)
        .setEnableDrives(true);

      const onlySharedFolders = new google.picker.DocsView()
        .setOwnedByMe(false)
        .setIncludeFolders(true)
        .setMimeTypes(mimeTypes)
        .setSelectFolderEnabled(false);

      const pickerBuilder = new google.picker.PickerBuilder()
        .setOAuthToken(token)
        .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
        .enableFeature(google.picker.Feature.SUPPORT_DRIVES)
        .hideTitleBar()
        .setAppId("102886794705")
        .setCallback(async (data) => {
          if (data.action === "picked") {
            const picked = data.docs.map((doc) => {
              const thumb = doc.thumbnails && doc.thumbnails.length > 0 ? doc.thumbnails[doc.thumbnails.length - 1].url : null;

              return {
                id: doc.id,
                name: doc.name,
                mimeType: doc.mimeType,
                size: doc.sizeBytes,
                accessToken: token,
                isDrive: true,
                pickerThumbnail: thumb,
              };
            });
            const selected = await keepSupportedImageSizes(picked, (f) => getDriveImageSize(f.id, token));
            setDriveFiles((prev) => [...prev, ...selected]);
            if (selected.length > 0) {
              setVideoFile(null);
              // Do NOT clear dropboxFiles — both sources can accumulate together
            }
          }
          if (data.action === "picked" || data.action === "cancel") {
            setShowFolderInput(false);
            setFolderLinkValue("");
            pickerInstanceRef.current = null;
          }
        });

      if (initialFolderId) {
        pickerBuilder.addView(mainView);
      }
      pickerBuilder.addView(myFolders).addView(sharedDriveFolders).addView(onlySharedFolders);

      const picker = pickerBuilder.build();
      pickerInstanceRef.current = picker;
      picker.setVisible(true);
    },
    [setDriveFiles, setVideoFile, setDropboxFiles],
  );

  const openPicker = useCallback(
    (token) => {
      if (!window.google || !window.google.picker) {
        const script = document.createElement("script");
        script.src = "https://apis.google.com/js/api.js?onload=onApiLoad";
        document.body.appendChild(script);
        window.onApiLoad = () => {
          window.gapi.load("picker", () => createPicker(token));
        };
      } else {
        createPicker(token);
      }
    },
    [createPicker],
  );

  const handleDriveClick = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/auth/google/status`, { withCredentials: true });
      if (res.data.authenticated && res.data.accessToken) {
        setGoogleAuthStatus({ authenticated: true, checking: false, accessToken: res.data.accessToken });
        openPicker(res.data.accessToken);
        return;
      }
    } catch (err) { }

    const authWindow = window.open(`${API_BASE_URL}/auth/google?popup=true`, "_blank", "width=1100,height=750");
    if (!authWindow) return toast.error("Popup blocked. Please allow popups and try again.");

    const listener = (event) => {
      if (event.origin !== `${API_BASE_URL}`) return;
      const { type, accessToken } = event.data || {};
      if (type === "google-auth-success") {
        window.removeEventListener("message", listener);
        authWindow.close();
        setGoogleAuthStatus({ authenticated: true, checking: false, accessToken });
        openPicker(accessToken);
      }
    };
    window.addEventListener("message", listener);
  }, [openPicker]);

  const handleImportFromFolder = useCallback(async () => {
    if (!googleAuthStatus.accessToken) return toast.error("Not authenticated with Google Drive");
    const link = folderLinkValue || "";
    const fileMatch = link.match(/\/file\/d\/([a-zA-Z0-9-_]+)/);
    const fileId = fileMatch ? fileMatch[1] : null;

    if (fileId) {
      try {
        setIsImportingFolder(true);
        const response = await fetch(
          `https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,name,mimeType,size,thumbnailLink,imageMediaMetadata(width,height,rotation)&supportsAllDrives=true`,
          {
            headers: { Authorization: `Bearer ${googleAuthStatus.accessToken}` },
          },
        );
        if (!response.ok) throw new Error("File not found or permission denied.");
        const data = await response.json();
        if (!isTikTokSupportedFile({ name: data.name || "", type: data.mimeType })) {
          rejectUnsupportedFile({ name: data.name || "", type: data.mimeType });
          return;
        }
        const meta = data.imageMediaMetadata;
        if (isTikTokImageFile({ name: data.name, mimeType: data.mimeType }) && meta?.width && meta?.height) {
          const turned = meta.rotation === 1 || meta.rotation === 3;
          const size = turned ? { width: meta.height, height: meta.width } : { width: meta.width, height: meta.height };
          if (!isSupportedTikTokImageSize(size)) {
            toast.error(tiktokImageSizeError(data.name, size), { duration: 8000 });
            return;
          }
        }
        const newFile = {
          id: data.id,
          name: data.name,
          mimeType: data.mimeType,
          size: parseInt(data.size || "0", 10),
          accessToken: googleAuthStatus.accessToken,
          isDrive: true,
          pickerThumbnail: data.thumbnailLink || null,
        };
        setDriveFiles((prev) => [...prev, newFile]);
        setVideoFile(null);
        // Do NOT clear dropboxFiles — both sources can accumulate together
        setShowFolderInput(false);
        setFolderLinkValue("");
      } catch (error) {
        toast.error("Failed to import file.");
      } finally {
        setIsImportingFolder(false);
      }
      return;
    }

    const folderId = link.match(/folders\/([a-zA-Z0-9-_]+)/) ? link.match(/folders\/([a-zA-Z0-9-_]+)/)[1] : null;
    if (!folderId) return toast.error("Invalid Google Drive link");
    createPicker(googleAuthStatus.accessToken, folderId);
  }, [folderLinkValue, googleAuthStatus.accessToken, createPicker, setDriveFiles, setVideoFile]);

  // Dropbox Logic
  useEffect(() => {
    if (document.getElementById("dropboxjs")) return;
    const script = document.createElement("script");
    script.src = "https://www.dropbox.com/static/api/2/dropins.js";
    script.id = "dropboxjs";
    script.setAttribute("data-app-key", import.meta.env.VITE_DROPBOX_APP_KEY || "YOUR_DROPBOX_APP_KEY");
    script.async = true;
    document.head.appendChild(script);
  }, []);

  const openDropboxChooser = useCallback(
    (accessToken) => {
      window.Dropbox.choose({
        success: async (selectedFiles) => {
          const chosen = selectedFiles.map((file) => ({
            dropboxId: file.id,
            name: file.name,
            link: file.link,
            directLink: file.link,
            size: file.bytes,
            isDropbox: true,
            mimeType: getMimeFromName(file.name),
            accessToken,
          }));
          const dropboxFilesData = await keepSupportedImageSizes(chosen, (f) => readImageSize(f.directLink));
          setDropboxFiles((prev) => [...prev, ...dropboxFilesData]);
          if (dropboxFilesData.length > 0) {
            setVideoFile(null);
            // Do NOT clear driveFiles — both sources can accumulate together
          }
        },
        linkType: "direct",
        multiselect: true,
        extensions: [".mp4", ".mov", ".webm", ".jpg", ".jpeg", ".png"],
      });
    },
    [setDropboxFiles, setVideoFile],
  );

  const handleDropboxClick = useCallback(async () => {
    if (!window.Dropbox) return toast.error("Dropbox is still loading.");
    try {
      const statusRes = await fetch(`${API_BASE_URL}/auth/dropbox/status`, { credentials: "include" });
      const statusData = await statusRes.json();
      if (statusData.authenticated && statusData.accessToken) {
        openDropboxChooser(statusData.accessToken);
        return;
      }
    } catch (err) { }

    const authWindow = window.open(`${API_BASE_URL}/auth/dropbox?popup=true`, "dropbox-auth", "width=600,height=700");
    const handleMessage = (event) => {
      if (event.origin !== API_BASE_URL) return;
      if (event.data?.type === "dropbox-auth-success") {
        window.removeEventListener("message", handleMessage);
        openDropboxChooser(event.data.accessToken);
      }
    };
    window.addEventListener("message", handleMessage);
  }, [openDropboxChooser]);

  const computeAdNameFromFormula = useCallback(
    (file, iterationIndex = 0, link = "", formula = null, adType = "", staticAdName = null) => {
      if (adType === "SPARK") {
        return " ";
      }
      const formulaToUse = formula || adNameFormulaV2;
      if (!formulaToUse?.rawInput?.trim()) {
        const nameToUse = staticAdName !== null ? staticAdName : adName;
        if (nameToUse && nameToUse.trim() !== "") {
          return nameToUse;
        }
        // No formula and no ad name entered — never fall back to file name
        return "Ad Generated Through Blip";
      }

      let fileName = "";
      if (adType !== "SPARK" && file && file.name) {
        fileName = file.name.replace(/\.[^/.]+$/, "");
      }

      let fileType = "";
      if (file) {
        const type = file.type || file.mimeType || "";
        if (type.startsWith("video/") || type === "video/quicktime" || /\.(mov|mp4|avi|webm|mkv|m4v)$/i.test(file.name || "")) {
          fileType = "Video";
        } else {
          fileType = "Static";
        }
      }

      let urlSlug = "";
      if (link) {
        try {
          const urlWithoutProtocol = link.replace(/^https?:\/\//, "");
          const lastSlashIndex = urlWithoutProtocol.lastIndexOf("/");
          if (lastSlashIndex > 0 && lastSlashIndex < urlWithoutProtocol.length - 1) {
            urlSlug = urlWithoutProtocol.substring(lastSlashIndex + 1);
          }
        } catch (e) {
          urlSlug = "";
        }
      }

      let adTypeLabel = "Video";
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const now = new Date();
      const monthAbbrev = monthNames[now.getMonth()];
      const date = String(now.getDate()).padStart(2, "0");
      const year = now.getFullYear();

      const formatDate = (formatStr) => {
        const day = now.getDate();
        const month = now.getMonth();
        const year = now.getFullYear();
        const fmt = formatStr === "custom" ? "MMDDYYYY" : formatStr.toUpperCase();
        return fmt
          .replace(/YYYY/g, String(year))
          .replace(/YY/g, String(year).slice(-2))
          .replace(/MMM/g, monthNames[month])
          .replace(/MM/g, String(month + 1).padStart(2, "0"))
          .replace(/M/g, String(month + 1))
          .replace(/DD/g, String(day).padStart(2, "0"))
          .replace(/D/g, String(day));
      };

      let calculatedName = formulaToUse.rawInput
        .replace(/\{\{File Name\}\}/gi, fileName)
        .replace(/\{\{File Type\}\}/gi, fileType)
        .replace(/\{\{Date \(MonthYYYY\)\}\}/gi, `${monthAbbrev}${year}`)
        .replace(/\{\{Date \(MonthDDYYYY\)\}\}/gi, `${monthAbbrev}${date}${year}`)
        .replace(/\{\{Date\(([^)]+)\)\}\}/gi, (match, fmt) => formatDate(fmt))
        .replace(/\{\{Iteration\}\}/gi, String(iterationIndex + 1).padStart(2, "0"))
        .replace(/\{\{URL Slug\}\}/gi, urlSlug)
        .replace(/\{\{Ad Type\}\}/gi, adTypeLabel);

      calculatedName = calculatedName.replace(/\{\{([^}]+)\}\}/g, "");
      const finalCalculatedName = calculatedName.trim();
      if (!finalCalculatedName) {
        return adType === "SPARK" ? " " : "Ad Generated Through Blip";
      }
      if (adType === "SPARK" && finalCalculatedName === "Ad Generated Through Blip") {
        return " ";
      }
      return finalCalculatedName;
    },
    [adNameFormulaV2, adName],
  );

  const hasMediaInFormData = (fd) => {
    if (fd.adType === "SPARK") return true;
    return fd.files.length > 0 || fd.driveFiles.length > 0 || fd.dropboxFiles.length > 0 || fd.tiktokLibraryFiles.length > 0;
  };

  const clearQueuedMedia = () => {
    setVideoFile(null);
    setVideoPreview(null);
    if (setFiles) setFiles([]);
    setDriveFiles([]);
    setDropboxFiles([]);
    if (setImportedPosts) setImportedPosts([]);
    setFileVariantMap({});
    setGroupVariantMap({});
    setPostVariantMap({});
    if (setSelectedFiles) setSelectedFiles(new Set());
    if (setFileGroups) setFileGroups([]);
  };

  // Submit form handler to queue background jobs
  const handleQueueJob = async (e) => {
    if (e) e.preventDefault();

    if (isQueueingJobs) {
      return;
    }
    setIsQueueingJobs(true);

    try {
      // "Update existing ads": one job that adds the uploaded videos to the selected Smart+ ads.
      // It goes through the same queue, upload stage and job tracker as creating ads.
      if (updateExistingAds) {
        if (updateExistingAdsErrors.length > 0) {
          toast.error(updateExistingAdsErrors[0]);
          return;
        }
        const job = captureFormDataAsJob("default");
        if (!job || !hasMediaInFormData(job.formData)) {
          toast.error("At least one media item is required");
          return;
        }
        setJobQueue((prev) => [...prev, { ...job, showVariantLabel: false }]);
        if (!preserveMedia) {
          try {
            await onBeforeMediaClear?.();
          } catch (error) {
            console.error("Failed to launch media preview animation:", error);
          }
          clearQueuedMedia();
        }
        return;
      }

      const orderedVariants = [
        variants.find((variant) => variant.id === "default"),
        ...variants.filter((variant) => variant.id !== "default"),
      ].filter(Boolean);

      const newJobs = [];

      for (const variant of orderedVariants) {
        const job = captureFormDataAsJob(variant.id);
        if (!job || job.adCount === 0 || !hasMediaInFormData(job.formData)) {
          continue;
        }

        const fd = job.formData;
        const variantAdGroups = fd.adGroups || [];
        const activeVariantAdGroupIds = fd.isDuplicatingAdGroupMode ? [fd.duplicateAdGroup] : fd.selectedAdGroup || [];
        const areAllVariantAdGroupsShopping =
          activeVariantAdGroupIds.length > 0 &&
          activeVariantAdGroupIds.every(
            (adgroupId) => variantAdGroups.find((adGroup) => adGroup.adgroup_id === adgroupId)?.product_source === "SHOWCASE",
          );

        // if (!fd.selectedAdvertiser) {
        //   toast.error(`${variant.name}: please select an advertiser account`);
        //   return;
        // }

        if (!fd.isDuplicatingAdGroupMode && (!fd.selectedAdGroup || fd.selectedAdGroup.length === 0)) {
          toast.error(`${variant.name}: please select at least one ad group`);
          return;
        }

        let fileCount = fd.files.length + fd.driveFiles.length + fd.dropboxFiles.length + fd.tiktokLibraryFiles.length;
        if (fd.adType === "SPARK") {
          fileCount = fd.importedPosts.length;
        }

        const adsToBeCreated = fileCount;
        // Grouped files are fewer ads, but every file is still uploaded, so the cap stays on files.
        const countLabel = fd.fileGroups?.length > 0 ? "files" : "ads";

        if (adsToBeCreated > 50) {
          toast.error(`${variant.name}: you cannot launch more than 50 ${countLabel} at once (current selection: ${adsToBeCreated} ${countLabel}).`);
          return;
        }

        if (fd.isDuplicatingAdGroupMode && !fd.newAdGroupName.trim()) {
          toast.error(`${variant.name}: please enter a name for the new duplicated ad group`);
          return;
        }

        if (!fd.selectedIdentity || fd.selectedIdentity === "CUSTOMIZED_USER") {
          toast.error(
            fd.adType === "NORMAL" ? `${variant.name}: please select a TikTok identity` : `${variant.name}: please select a linked TikTok account`,
          );
          return;
        }

        if (fd.adType === "SPARK") {
          if (!fd.importedPosts || fd.importedPosts.length === 0) {
            toast.error(`${variant.name}: spark ads require at least one selected organic post.`);
            return;
          }
        }

        const hasFormula = fd.adNameFormulaV2?.rawInput?.trim();
        // Spark ads don't use an ad name (submitted as " "), so skip the check for them
        if (fd.adType !== "SPARK" && !hasFormula && !fd.adName.trim()) {
          toast.error(`${variant.name}: ad name is required`);
          return;
        }

        if (!fd.cta || fd.cta.length === 0) {
          toast.error(`${variant.name}: please select at least one Call to Action`);
          return;
        }

        if (fd.adType !== "SPARK") {
          const activeTexts = fd.adTexts ? fd.adTexts.filter((t) => t.trim() !== "") : [];
          if (activeTexts.length === 0) {
            toast.error(`${variant.name}: please enter ad text`);
            return;
          }
          for (const singleText of activeTexts) {
            if (singleText.length > 100) {
              toast.error(`${variant.name}: text cannot exceed 100 characters ("${singleText.substring(0, 15)}...")`);
              return;
            }
          }
          if (isSmartCampaign && activeTexts.length > 1) {
            const seen = new Set();
            for (const t of activeTexts) {
              const lower = t.trim().toLowerCase();
              if (seen.has(lower)) {
                toast.error("Duplicate values found in your text fields — this can lead to errors when making ads. Please remove duplicates before publishing.");
                return;
              }
              seen.add(lower);
            }
          }
        }

        if (fd.urlMode === "WEBSITE" && !areAllVariantAdGroupsShopping) {
          if (!fd.landingUrl || !fd.landingUrl.trim() || fd.landingUrl.trim() === "https://") {
            toast.error(`${variant.name}: link (URL) is required`);
            return;
          }

          let urlError = "";
          const urlString = fd.landingUrl.trim();
          if (!/^https:\/\//i.test(urlString)) {
            urlError = "must start with https://";
          } else {
            try {
              const urlObj = new URL(urlString);
              if (!urlObj.hostname.includes(".")) {
                urlError = "must contain a valid domain with a dot (.)";
              }
            } catch (_) {
              urlError = "must be a complete and valid URL";
            }
          }

          if (urlError) {
            toast.error(`${variant.name}: link (URL) ${urlError}`);
            return;
          }
        }

        if (fd.urlMode === "INSTANT_PAGE" && !areAllVariantAdGroupsShopping) {
          if (!fd.landingUrl || !fd.landingUrl.trim()) {
            toast.error(`${variant.name}: instant page is required`);
            return;
          }

          const isNumeric = /^\d+$/.test(fd.landingUrl.trim());
          if (!isNumeric) {
            toast.error(`${variant.name}: instant page ID must be a valid integer`);
            return;
          }
        }

        if (areAllVariantAdGroupsShopping) {
          if (!fd.formStoreId) {
            toast.error(`${variant.name}: store is required`);
            return;
          }
          if (!Array.isArray(fd.formStoreProductId) || fd.formStoreProductId.length === 0) {
            toast.error(`${variant.name}: showcase product is required`);
            return;
          }
        }

        newJobs.push(job);
      }

      if (newJobs.length === 0) {
        toast.error("No variants have files assigned. Nothing to publish.");
        return;
      }

      const shouldShowVariantLabel = newJobs.some((job) => job.variantId !== "default");
      const queuedJobs = newJobs.map((job) => ({
        ...job,
        showVariantLabel: shouldShowVariantLabel,
      }));

      setJobQueue((prev) => [...prev, ...queuedJobs]);
      if (!preserveMedia) {
        try {
          await onBeforeMediaClear?.();
        } catch (error) {
          console.error("Failed to launch media preview animation:", error);
        }
        clearQueuedMedia();
      }
    } finally {
      setIsQueueingJobs(false);
    }
  };

  const refreshPage = () => {
    window.location.reload();
  };

  const formatQueuedJobLabel = (job, prefix) => {
    const summary = `${job.adCount} ad${job.adCount !== 1 ? "s" : ""} to ${job.adGroupDisplayName || "ad group"}`;
    return job.showVariantLabel && job.variantName ? `${prefix} ${job.variantName}: ${summary}` : `${prefix} ${summary}`;
  };

  const duplicateCaptionIndices = useMemo(() => {
    const dupes = new Set();
    const seen = {};
    adTexts.forEach((val, i) => {
      const normalized = val.trim().toLowerCase();
      if (!normalized) return;
      if (normalized in seen) {
        dupes.add(i);
      } else {
        seen[normalized] = i;
      }
    });
    return dupes;
  }, [adTexts]);

  const hasDuplicateCaptions = duplicateCaptionIndices.size > 0;

  const handleResolveAuthCodes = async () => {
    // Split any entries in sparkAuthCodes by commas/newlines/spaces if multiple are typed/pasted
    const lines = [];
    sparkAuthCodes.forEach((code) => {
      if (!code) return;
      const parts = code
        .split(/[\n\r,]+/)
        .map((p) => p.trim())
        .filter(Boolean);
      lines.push(...parts);
    });

    if (lines.length === 0) {
      toast.error("Please enter at least one authorization code.");
      return;
    }

    setIsResolvingCodes(true);
    const newResolved = [];

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      let authCode = line;
      let originalPostAuthCode = "";
      if (line.includes(",")) {
        const parts = line.split(",").map((p) => p.trim());
        authCode = parts[0];
        originalPostAuthCode = parts[1] || "";
      }

      // Skip if already in resolved/imported posts
      const isAlreadyResolved = importedPosts.some((p) => p.auth_code === authCode);
      if (isAlreadyResolved) {
        continue;
      }

      try {
        // Step 1: Authorize Spark Ad post
        const authRes = await tiktokFetch(`${API_BASE_URL}/api/tiktok/spark-authorize`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            advertiserId: selectedAdvertiser,
            authCode,
            originalPostAuthCode,
          }),
        });
        const authData = await authRes.json();
        if (!authRes.ok || !authData.success) {
          throw new Error(authData.error || authData.message || "Failed to authorize organic post");
        }

        // Step 2: Fetch video info
        const infoParams = new URLSearchParams({
          advertiserId: selectedAdvertiser,
          authCode,
        });
        const infoRes = await tiktokFetch(`${API_BASE_URL}/api/tiktok/spark-video-info?${infoParams}`);
        const infoData = await infoRes.json();
        if (!infoRes.ok || !infoData.success) {
          throw new Error(infoData.error || infoData.message || "Failed to retrieve organic video information");
        }

        const videoObj = infoData.video || {};
        const itemId =
          (typeof videoObj.item_id === "string" ? videoObj.item_id : "") ||
          (typeof videoObj.video_id === "string" ? videoObj.video_id : "") ||
          (typeof infoData.videoId === "string" ? infoData.videoId : "") ||
          authCode;
        const caption = videoObj.text || videoObj.title || videoObj.caption || `Spark Post ${itemId}`;
        const likes = videoObj.like_count || 0;
        const views = videoObj.view_count || 0;
        const tiktokName = videoObj.user_info?.tiktok_name || videoObj.display_name || "TikTok Creator";
        const postIdentityId = videoObj.user_info?.identity_id || selectedIdentity;
        const postIdentityType = videoObj.user_info?.identity_type || "BC_AUTH_TT";
        const newPost = {
          id: itemId,
          item_type: videoObj.item_type || "VIDEO",
          image_url: videoObj.poster_url || videoObj.cover_image_url || "",
          preview_url: videoObj.preview_url || "",
          previewUrl: videoObj.preview_url || "",
          ad_name: caption,
          tiktok_name: tiktokName,
          auth_code: authCode,
          original_post_auth_code: originalPostAuthCode,
          identity_id: postIdentityId,
          identity_type: postIdentityType,
          likes: likes,
          views: views,
          auth_end_time: videoObj.auth_info?.auth_end_time || null,
          status: "success",
        };

        newResolved.push(newPost);
      } catch (err) {
        console.error("Error resolving TikTok authorization code:", err.message);
        newResolved.push({
          id: `error-${Date.now()}-${index}`,
          ad_name: `Error resolving: ${line}`,
          auth_code: authCode,
          original_post_auth_code: originalPostAuthCode,
          status: "error",
          error: err.message || "Failed to resolve post",
        });
      }
    }

    setIsResolvingCodes(false);
    // Append successful ones to importedPosts
    const successfulPosts = newResolved.filter((p) => p.status === "success");
    if (successfulPosts.length > 0) {
      setImportedPosts((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const uniqueNew = successfulPosts.filter((p) => !existingIds.has(p.id));
        return [...prev, ...uniqueNew];
      });
      toast.success(`Successfully resolved ${successfulPosts.length} posts.`);
    }

    setResolvedCodes((prev) => {
      const existing = [...prev];
      newResolved.forEach((p) => {
        const idx = existing.findIndex((e) => e.auth_code === p.auth_code);
        if (idx > -1) {
          existing[idx] = p;
        } else {
          existing.push(p);
        }
      });
      return existing;
    });

    if (newResolved.some((p) => p.status === "error")) {
      toast.error("Some auth codes could not be resolved. See details below.");
    }
  };

  const handleRetryResolve = async (failedItem) => {
    setIsResolvingCodes(true);
    try {
      const authRes = await tiktokFetch(`${API_BASE_URL}/api/tiktok/spark-authorize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          advertiserId: selectedAdvertiser,
          authCode: failedItem.auth_code,
          originalPostAuthCode: failedItem.original_post_auth_code,
        }),
      });
      const authData = await authRes.json();
      if (!authRes.ok || !authData.success) {
        throw new Error(authData.error || authData.message || "Failed to authorize organic post");
      }

      const infoParams = new URLSearchParams({
        advertiserId: selectedAdvertiser,
        authCode: failedItem.auth_code,
      });
      const infoRes = await tiktokFetch(`${API_BASE_URL}/api/tiktok/spark-video-info?${infoParams}`);
      const infoData = await infoRes.json();
      if (!infoRes.ok || !infoData.success) {
        throw new Error(infoData.error || infoData.message || "Failed to retrieve organic video information");
      }

      const videoObj = infoData.video || {};
      const itemId =
        (typeof videoObj.item_id === "string" ? videoObj.item_id : "") ||
        (typeof videoObj.video_id === "string" ? videoObj.video_id : "") ||
        (typeof infoData.videoId === "string" ? infoData.videoId : "") ||
        failedItem.auth_code;
      const caption = videoObj.text || videoObj.title || videoObj.caption || `Spark Post ${itemId}`;
      const posterUrl = videoObj.poster_url || videoObj.cover_image_url || videoObj.preview_url || "";
      const likes = videoObj.like_count || 0;
      const views = videoObj.view_count || 0;
      const tiktokName = videoObj.user_info?.tiktok_name || videoObj.display_name || "TikTok Creator";
      const postIdentityId = videoObj.user_info?.identity_id || selectedIdentity;
      const postIdentityType = videoObj.user_info?.identity_type || "BC_AUTH_TT";

      const updatedPost = {
        id: itemId,
        item_type: videoObj.item_type || "VIDEO",
        image_url: posterUrl,
        preview_url: videoObj.preview_url || "",
        previewUrl: videoObj.preview_url || "",
        ad_name: caption,
        tiktok_name: tiktokName,
        auth_code: failedItem.auth_code,
        original_post_auth_code: failedItem.original_post_auth_code,
        identity_id: postIdentityId,
        identity_type: postIdentityType,
        likes: likes,
        views: views,
        auth_end_time: videoObj.auth_info?.auth_end_time || null,
        status: "success",
      };

      setResolvedCodes((prev) => prev.map((p) => (p.auth_code === failedItem.auth_code ? updatedPost : p)));

      setImportedPosts((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        if (existingIds.has(updatedPost.id)) return prev;
        return [...prev, updatedPost];
      });

      toast.success(`Successfully resolved code ${failedItem.auth_code}!`);
    } catch (err) {
      console.error("Retry failed:", err);
      setResolvedCodes((prev) =>
        prev.map((p) => (p.auth_code === failedItem.auth_code ? { ...p, error: err.message || "Failed to resolve post", status: "error" } : p)),
      );
      toast.error(`Retry failed: ${err.message}`);
    } finally {
      setIsResolvingCodes(false);
    }
  };

  const lastEditedTextIndexRef = useRef(null);

  const duplicateTextIndices = useMemo(() => {
    if (!isSmartCampaign || !adTexts || adTexts.length <= 1) return new Set();

    const dupes = new Set();
    const valueMap = new Map();

    adTexts.forEach((val, i) => {
      const normalized = (val || "").trim().toLowerCase();
      if (!normalized) return;
      if (!valueMap.has(normalized)) {
        valueMap.set(normalized, []);
      }
      valueMap.get(normalized).push(i);
    });

    valueMap.forEach((indices) => {
      if (indices.length > 1) {
        const lastEdited = lastEditedTextIndexRef.current;
        if (lastEdited !== null && indices.includes(lastEdited)) {
          dupes.add(lastEdited);
        } else {
          for (let k = 1; k < indices.length; k++) {
            dupes.add(indices[k]);
          }
        }
      }
    });

    return dupes;
  }, [isSmartCampaign, adTexts]);

  const hasDuplicates = useMemo(() => duplicateTextIndices.size > 0, [duplicateTextIndices]);
  const hasDuplicateTexts = hasDuplicates;

  const hasTextTooLong = useMemo(() => {
    if (adType === "SPARK" || !adTexts) return false;
    return adTexts.some((t) => t && t.length > 100);
  }, [adType, adTexts]);

  const isMediaMissing =
    adType === "SPARK"
      ? !importedPosts || importedPosts.length === 0
      : (!files || files.length === 0) &&
      (!driveFiles || driveFiles.length === 0) &&
      (!dropboxFiles || dropboxFiles.length === 0) &&
      (!tiktokLibraryFiles || tiktokLibraryFiles.length === 0);

  const isAdTextMissing =
    adType !== "SPARK" && (!adTexts || adTexts.filter((t) => t.trim() !== "").length === 0);

  const hasFormula = adNameFormulaV2?.rawInput?.trim();
  const isAdNameMissing = adType !== "SPARK" && !hasFormula && !adName.trim();
  const isCtaMissing = !cta || cta.length === 0;

  const isWebsiteUrlMissing =
    !areAllSelectedAdGroupsShopping &&
    urlMode === "WEBSITE" &&
    (!landingUrl || !landingUrl.trim() || landingUrl.trim() === "https://");
  const isWebsiteUrlInvalidScheme =
    !areAllSelectedAdGroupsShopping &&
    urlMode === "WEBSITE" &&
    landingUrl &&
    landingUrl.trim() &&
    landingUrl.trim() !== "https://" &&
    !/^https:\/\//i.test(landingUrl.trim());
  const isWebsiteUrlInvalidDomain =
    !areAllSelectedAdGroupsShopping &&
    urlMode === "WEBSITE" &&
    landingUrl &&
    landingUrl.trim() &&
    landingUrl.trim() !== "https://" &&
    /^https:\/\//i.test(landingUrl.trim()) &&
    !(() => {
      try {
        const u = new URL(landingUrl.trim());
        return Boolean(u.hostname && u.hostname.includes("."));
      } catch (_) {
        return false;
      }
    })();

  const isInstantPageMissing =
    !areAllSelectedAdGroupsShopping && urlMode === "INSTANT_PAGE" && (!landingUrl || !landingUrl.trim());
  const isInstantPageInvalid =
    !areAllSelectedAdGroupsShopping &&
    urlMode === "INSTANT_PAGE" &&
    landingUrl &&
    landingUrl.trim() &&
    !/^\d+$/.test(landingUrl.trim());

  const isStoreMissing = areAllSelectedAdGroupsShopping && !formStoreId;
  const isShowcaseProductMissing =
    areAllSelectedAdGroupsShopping &&
    (!formStoreProductId || (Array.isArray(formStoreProductId) && formStoreProductId.length === 0));

  const isCatalogProductMissing =
    requiresProductSelection &&
    !formProductSetId &&
    (!formProductId || (Array.isArray(formProductId) && formProductId.length === 0));

  const isDuplicatingAdGroup = showDuplicateAdGroupBlock && duplicateAdGroup;
  const isDuplicatedAdGroupNameMissing = isDuplicatingAdGroup && !newAdGroupName.trim();
  const isAdGroupMissing = !isDuplicatingAdGroup && (!selectedAdGroup || selectedAdGroup.length === 0);
  const isCampaignMissing = !selectedCampaign || selectedCampaign.length === 0;
  const isAdvertiserMissing = !selectedAdvertiser;
  const hasSelectedFilesUngrouped = selectedFiles && selectedFiles.size > 0;
  const isIdentityMissing = !selectedIdentity || selectedIdentity === "CUSTOMIZED_USER";

  const hasAdNameFormulaConfigured = Boolean(
    adNameFormulaV2?.rawInput?.trim() || advertiserPrefs?.adNameFormulaV2?.rawInput?.trim()
  );

  // Mirrors Meta's hasPublishBlockingIssueBeforePage — gates identity/campaign/adgroup
  // warnings so they only surface once primary blocking issues (media, duplicates, ungrouped files, destination) are resolved.
  const hasPublishBlockingIssueBeforeIdentity =
    isMediaMissing ||
    hasDuplicates ||
    hasTextTooLong ||
    hasSelectedFilesUngrouped ||
    isWebsiteUrlMissing ||
    isWebsiteUrlInvalidScheme ||
    isWebsiteUrlInvalidDomain ||
    isInstantPageMissing ||
    isInstantPageInvalid ||
    isStoreMissing ||
    isShowcaseProductMissing;

  const getValidationErrors = useCallback(() => {
    const errors = [];

    if (!selectedAdvertiser) {
      errors.push("Select an advertiser account");
    }

    if (!selectedCampaign || selectedCampaign.length === 0) {
      errors.push("Select a campaign");
    }

    const isDuplicatingAdGroup = showDuplicateAdGroupBlock && duplicateAdGroup;
    if (!isDuplicatingAdGroup && (!selectedAdGroup || selectedAdGroup.length === 0)) {
      errors.push("Select at least one ad group");
    }

    if (isDuplicatingAdGroup && !newAdGroupName.trim()) {
      errors.push("Enter a name for the duplicated ad group");
    }

    if (!selectedIdentity || selectedIdentity === "CUSTOMIZED_USER") {
      errors.push(adType === "NORMAL" ? "Select an identity" : "Select an account to Promote From");
    }

    if (adType === "SPARK") {
      if (!importedPosts || importedPosts.length === 0) {
        errors.push("At least one selected organic post is required");
      }
    } else {
      const hasMedia =
        (files && files.length > 0) ||
        (driveFiles && driveFiles.length > 0) ||
        (dropboxFiles && dropboxFiles.length > 0) ||
        (tiktokLibraryFiles && tiktokLibraryFiles.length > 0);
      if (!hasMedia) {
        errors.push("At least one media item is required");
      }
      const activeTexts = adTexts ? adTexts.filter((t) => t.trim() !== "") : [];
      if (activeTexts.length === 0) {
        errors.push("Enter ad text");
      }
      for (const singleText of activeTexts) {
        if (singleText.length > 100) {
          errors.push(`Text cannot exceed 100 characters ("${singleText.substring(0, 15)}...")`);
        }
      }
      if (isSmartCampaign && hasDuplicates) {
        errors.push("Duplicate values found in ad texts");
      }
      if (isImageAdsNowhere) {
        errors.push(imageAdsNowhereMessage);
      }
      if (isImageMusicMissing) {
        errors.push("Select a music track for your image ads");
      }
    }

    const hasFormula = adNameFormulaV2?.rawInput?.trim();
    // Spark ads don't use an ad name (submitted as " "), and the input is disabled for them
    if (adType !== "SPARK" && !hasFormula && !adName.trim()) {
      errors.push("Ad name is required");
    }

    if (!cta || cta.length === 0) {
      errors.push("Select at least one Call to Action");
    }

    if (!areAllSelectedAdGroupsShopping && urlMode === "WEBSITE") {
      if (!landingUrl || !landingUrl.trim() || landingUrl.trim() === "https://") {
        errors.push("Link (URL) is required");
      } else {
        let urlError = "";
        const urlString = landingUrl.trim();
        if (!/^https:\/\//i.test(urlString)) {
          urlError = "Link (URL) must start with https://";
        } else {
          try {
            const urlObj = new URL(urlString);
            if (!urlObj.hostname.includes(".")) {
              urlError = "Invalid Link (URL)";
            }
          } catch (_) {
            urlError = "Invalid Link (URL)";
          }
        }
        if (urlError) {
          errors.push(urlError);
        }
      }
    }

    if (!areAllSelectedAdGroupsShopping && urlMode === "INSTANT_PAGE") {
      if (!landingUrl || !landingUrl.trim()) {
        errors.push("Instant Page is required");
      } else {
        const isNumeric = /^\d+$/.test(landingUrl.trim());
        if (!isNumeric) {
          errors.push("Instant Page ID must be a valid integer");
        }
      }
    }

    if (areAllSelectedAdGroupsShopping) {
      if (!formStoreId) {
        errors.push("Store is required");
      }
      const productIds = Array.isArray(formStoreProductId) ? formStoreProductId : formStoreProductId ? [formStoreProductId] : [];
      if (productIds.length === 0) {
        errors.push("Showcase Product is required");
      }
    }

    if (requiresProductSelection) {
      const productIds = Array.isArray(formProductId) ? formProductId : formProductId ? [formProductId] : [];
      if (!formProductSetId && productIds.length === 0) {
        errors.push("Product or Product Set is required");
      }
    }

    return errors;
  }, [
    selectedAdvertiser,
    selectedCampaign,
    showDuplicateAdGroupBlock,
    duplicateAdGroup,
    selectedAdGroup,
    newAdGroupName,
    excludedAdGroupPlacements,
    selectedIdentity,
    adType,
    importedPosts,
    adTexts,
    isSmartCampaign,
    adNameFormulaV2,
    adName,
    cta,
    urlMode,
    landingUrl,
    files,
    driveFiles,
    dropboxFiles,
    tiktokLibraryFiles,
    areAllSelectedAdGroupsShopping,
    formStoreId,
    formStoreProductId,
    requiresProductSelection,
    formProductId,
    formProductSetId,
    isImageAdsNowhere,
    isImageMusicMissing,
  ]);

  const validationErrors =updateExistingAds ? updateExistingAdsErrors : getValidationErrors();
  const isFormValid = validationErrors.length === 0;
  const publishDisabled = !isFormValid || loadingAdGroups || (selectedFiles && selectedFiles.size > 0);
  const isAdvertiserLocked = variants.length > 1 && activeVariantId !== "default";
  const shouldScrollVariantPicker = variants.length > 5;
  const selectedCampaignForAuth = campaigns.find((c) => c.campaign_id === selectedCampaign[0]);
  const isSmartPlusCampaignSelected = Boolean(
    selectedCampaignForAuth?.campaign_automation_type === "UPGRADED_SMART_PLUS" ||
    selectedCampaignForAuth?.campaign_automation_type === "SMART_PLUS" ||
    selectedCampaignForAuth?.campaign_automation_type === "SMART_PERFORMANCE_CAMPAIGN" ||
    selectedCampaignForAuth?.is_smart_performance_campaign === true ||
    selectedCampaignForAuth?.is_smart_performance_campaign === "true",
  );
  const creativeAuthorizedDisabled = adType === "SPARK" || isSmartPlusCampaignSelected;

  // Upload area + source buttons, shared by the new-ad form and "Update existing ads"
  const uploadMediaSection = (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Label className="flex items-center gap-2">
          {renderDiffMark("videoFile")}
          Upload Media
        </Label>
        <Popover open={uploadSourcesOpen} onOpenChange={handleUploadSourcesOpenChange}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              size="sm"
              className={cn("h-9 px-3 flex items-center gap-1.5 text-black hover:bg-white border !border-gray-200", formFieldChrome)}
            >
              <CloudUpload className="h-4 w-4" />
              Manage Upload Sources
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            side="bottom"
            avoidCollisions={false}
            className="bg-white rounded-xl p-2 w-64 border border-gray-200 shadow-lg"
          >
            <div className="flex flex-col">
              {UPLOAD_SOURCE_OPTIONS.map((src) => {
                const checked = uploadSources.includes(src.id);
                return (
                  <label key={src.id} className="flex items-center gap-2 px-2 py-2 rounded-lg cursor-pointer hover:bg-gray-100">
                    <Checkbox checked={checked} onCheckedChange={() => toggleUploadSource(src.id)} />
                    <img src={src.icon} alt="" className={"h-4 w-4 object-contain"} />
                    <span className="text-sm text-gray-800">{src.compactLabel}</span>
                  </label>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {uploadSources.includes("local") && (
        <div
          {...getRootProps()}
          className={`group cursor-pointer border-2 border-dashed rounded-2xl p-6 text-center transition-colors ${isDragActive ? "border-primary bg-primary/5" : "border-gray-300 hover:border-primary/50"
            }`}
        >
          <input {...getInputProps({ accept: TIKTOK_FILE_INPUT_ACCEPT })} />
          <div className="flex flex-col items-center gap-2">
            <Upload className="h-6 w-6 text-gray-500 group-hover:text-black" />
            {isDragActive ? (
              <p className="text-sm text-gray-500 group-hover:text-black">Drop files here ...</p>
            ) : (
              <p className="text-sm text-gray-500 group-hover:text-black">Drag & drop files here, or click to select files</p>
            )}
          </div>
        </div>
      )}

      {/* Cloud Source Buttons */}
      {(() => {
        const rowSources = uploadSources.filter((s) => s !== "local");
        if (rowSources.length === 0) return null;

        const hasFastUploadSource = rowSources.some((id) => ["drive", "dropbox"].includes(id));

        return (
          <div className="space-y-1">
            <div className={cn("grid gap-2", rowSources.length === 1 ? "grid-cols-1" : "grid-cols-2")}>
              {rowSources.map((id) => {
                const src = UPLOAD_SOURCE_OPTIONS.find((o) => o.id === id);
                if (!src) return null;

                let onClick;
                if (id === "drive") onClick = handleDriveClick;
                else if (id === "dropbox") onClick = handleDropboxClick;

                return (
                  <Button
                    key={id}
                    type="button"
                    onClick={onClick}
                    className="bg-black hover:bg-zinc-800 text-white rounded-2xl h-[48px] flex items-center justify-center gap-2 px-3 transition-all active:scale-95"
                  >
                    <img
                      src={typeof src.icon === "string" ? src.icon : undefined}
                      alt={src.name}
                      className="h-4 w-4 object-contain"
                      style={typeof src.icon !== "string" ? { display: "none" } : {}}
                    />
                    {typeof src.icon === "function" && <src.icon className="h-4 w-4" />}
                    <span className="truncate text-xs font-semibold">{src.fullLabel}</span>
                  </Button>
                );
              })}
            </div>
            {hasFastUploadSource && (
              <p className="px-1 text-[11px] leading-tight text-gray-500">Google Drive/Dropbox files upload 5X faster</p>
            )}
          </div>
        );
      })()}
    </div>
  );

  return (
    <>
      <form onSubmit={handleQueueJob} className="space-y-4">
        <TikTokJobQueue
          hasStartedAnyJob={hasStartedAnyJob}
          isJobTrackerExpanded={isJobTrackerExpanded}
          setIsJobTrackerExpanded={setIsJobTrackerExpanded}
          jobQueue={jobQueue}
          setJobQueue={setJobQueue}
          currentJob={currentJob}
          completedJobs={completedJobs}
          setCompletedJobs={setCompletedJobs}
          progress={progress}
          trackedProgress={trackedProgress}
          videoUploading={videoUploading}
          videoUploadProgress={videoUploadProgress}
          isCancelling={isCancelling}
          setIsCancelling={setIsCancelling}
          currentAbortController={currentAbortController}
          jobId={jobId}
          progressMessage={progressMessage}
          trackedMessage={trackedMessage}
          liveProgress={liveProgress}
          refreshPage={refreshPage}
          handleRetryJob={handleRetryJob}
          formatQueuedJobLabel={formatQueuedJobLabel}
          API_BASE_URL={API_BASE_URL}
        />

        {/* Card 1: Ads Account and Configuration */}
        <Card className="!bg-white border border-gray-300 shadow-[0_2px_4px_rgba(0,0,0,0.08)] rounded-3xl overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CogIcon className="w-5 h-5" />
                Ad Account Configuration
              </div>
            </CardTitle>
            <CardDescription>Select your ad account, campaign and ad group</CardDescription>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-4">
            {/* 1. Advertiser Account Combobox */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  <AdAccountIcon className="w-4 h-4" />
                  Ad Account
                </Label>
                <RefreshCcw
                  className={cn(
                    "h-4 w-4 cursor-pointer transition-all duration-200",
                    isAdvertiserLocked
                      ? "text-gray-300 cursor-not-allowed"
                      : refreshingAdvertisers
                        ? "h-3.5 w-3.5 text-gray-300 animate-[spin_3s_linear_infinite]"
                        : "text-gray-500 hover:text-gray-700",
                  )}
                  onClick={isAdvertiserLocked ? undefined : handleRefreshAdvertisers}
                />
              </div>
              <Popover
                open={openAdvertiser}
                onOpenChange={(open) => {
                  if (!isAdvertiserLocked) setOpenAdvertiser(open);
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    disabled={isAdvertiserLocked}
                    className="w-full justify-between border border-gray-300 rounded-2xl py-4.5 bg-white shadow group-data-[state=open]:border-blue-500 transition-colors duration-150 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="truncate text-sm font-medium">
                      {selectedAdvertiser
                        ? (() => {
                          const found = advertisers.find((a) => String(a.advertiser_id || a.id) === String(selectedAdvertiser));
                          return found ? found.advertiser_name || found.name || selectedAdvertiser : selectedAdvertiser;
                        })()
                        : "Select an Ad Account"}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="p-0 bg-white shadow-lg rounded-2xl"
                  align="start"
                  side="bottom"
                  avoidCollisions={false}
                  style={{ width: "var(--radix-popover-trigger-width)" }}
                >
                  <Command
                    filter={(value, search) => {
                      return 1;
                    }}
                    loop={false}
                    defaultValue={selectedAdvertiser}
                  >
                    <CommandInput
                      placeholder="Search ad accounts..."
                      value={advertiserSearch}
                      onValueChange={setAdvertiserSearch}
                      className="bg-transparent border-none focus:ring-0"
                    />
                    {/* <CommandEmpty>No advertiser found.</CommandEmpty> */}
                    <CommandList className="max-h-[300px] overflow-y-auto rounded-2xl custom-scrollbar">
                      <CommandGroup>
                        {(() => {
                          const filtered =
                            advertisers?.filter(
                              (adv) =>
                                (adv.advertiser_name || adv.name || "").toLowerCase().includes(advertiserSearch.toLowerCase()) ||
                                (adv.advertiser_id || adv.id || "").toLowerCase().includes(advertiserSearch.toLowerCase()),
                            ) || [];

                          if (filtered.length > 0) {
                            return filtered.map((a) => {
                              const id = a.advertiser_id || a.id;
                              return (
                                <CommandItem
                                  key={id}
                                  value={id}
                                  onSelect={() => {
                                    handleAdvertiserChange(id);
                                    setOpenAdvertiser(false);
                                  }}
                                  className={cn(
                                    "px-4 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150",
                                    selectedAdvertiser === id ? "bg-gray-100 font-semibold" : "hover:bg-gray-50",
                                  )}
                                >
                                  <span className="text-sm font-medium">{a.advertiser_name || a.name || id}</span>
                                </CommandItem>
                              );
                            });
                          } else {
                            return (
                              <CommandItem disabled className="opacity-50 cursor-not-allowed text-left px-4 py-2 text-sm font-medium">
                                No ad account found.
                              </CommandItem>
                            );
                          }
                        })()}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {isAdvertiserLocked && <p className="text-xs text-gray-500">Ad account can only be changed from the Default variant.</p>}
              {/* {!selectedAdvertiser && (
                <p className="text-xs text-red-500 font-medium mt-1">Please select an advertiser account</p>
              )} */}

              {/* {selectedAdvertiser && loadingPrefs && (
                <div className="flex items-center gap-2 text-xs text-gray-500 mt-2">
                  <Loader className="h-3 w-3 animate-spin" />
                  Loading Ad Account Preferences...
                </div>
              )} */}

              {selectedAdvertiser && !loadingPrefs && !documentExists && (
                <div className="flex items-center gap-1 p-1 pl-2 bg-orange-50 border border-orange-200 rounded-2xl">
                  <CogIcon className="w-4 h-4 text-orange-700" />
                  <Label className="text-xs text-orange-700 flex-1">Add default settings for this account to speed up your workflow</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(`/tiktok-settings?tab=tiktok&advertiser=${selectedAdvertiser}`)}
                    className="text-xs px-3 py-0.25 border-orange-300 text-orange-700 bg-orange-300 rounded-xl hover:text-orange-800 hover:bg-orange-400"
                  >
                    Add Settings
                  </Button>
                </div>
              )}
            </div>

            {/* 2. Campaign Combobox with Duplication Form */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  {renderDiffMark("selectedCampaign")}
                  <CampaignIcon className="w-4 h-4" />
                  Select a Campaign to launch Ads in
                </Label>
                <RefreshCcw
                  className={cn(
                    "h-4 w-4 cursor-pointer transition-all duration-200",
                    loadingCampaigns ? "h-3.5 w-3.5 text-gray-300 animate-[spin_3s_linear_infinite]" : "text-gray-500 hover:text-gray-700",
                  )}
                  onClick={forceRefreshCampaigns}
                />
              </div>
              <Popover open={openCampaign} onOpenChange={setOpenCampaign}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    disabled={loadingCampaigns || !selectedAdvertiser}
                    className="w-full justify-between border border-gray-300 rounded-2xl py-4.5 bg-white shadow group-data-[state=open]:border-blue-500 transition-colors duration-150 hover:bg-white disabled:opacity-60 disabled:bg-gray-50 disabled:cursor-not-allowed"
                  >
                    <div className="w-full overflow-hidden flex items-center gap-2">
                      {loadingCampaigns ? (
                        <>
                          <Loader className="h-4 w-4 animate-spin shrink-0" />
                          <span className="block truncate flex-1 text-left text-gray-500">Fetching campaigns...</span>
                        </>
                      ) : (
                        <span className="block truncate flex-1 text-left text-sm font-medium">
                          {selectedAdvertiser && campaigns.length === 0
                            ? "No campaigns exist in this ad account. Try selecting a different account."
                            : selectedCampaign.length === 0
                              ? "Select campaigns"
                              : (() => {
                                const validSelected = selectedCampaign.filter((id) => campaigns.some((c) => c.campaign_id === id));
                                if (validSelected.length === 1) {
                                  return campaigns.find((c) => c.campaign_id === validSelected[0])?.campaign_name || validSelected[0];
                                }
                                return `${validSelected.length} campaigns selected`;
                              })()}
                        </span>
                      )}
                    </div>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="p-0 bg-white shadow-lg rounded-2xl"
                  align="start"
                  side="bottom"
                  avoidCollisions={false}
                  style={{ width: "var(--radix-popover-trigger-width)" }}
                >
                  <Command>
                    <CommandInput
                      placeholder="Search campaigns..."
                      value={campaignSearch}
                      onValueChange={setCampaignSearch}
                      className="bg-transparent border-none focus:ring-0"
                    />
                    <CommandEmpty>No campaigns exist in this ad account. Try selecting a different account.</CommandEmpty>
                    <CommandList className="max-h-[220px] overflow-y-auto rounded-2xl custom-scrollbar">
                      <CommandGroup>
                        {filteredCampaigns.map((c) => {
                          const isSelected = selectedCampaign.includes(c.campaign_id);
                          return (
                            <CommandItem
                              key={c.campaign_id}
                              value={c.campaign_id}
                              onSelect={() => {
                                if (isSelected) {
                                  setSelectedCampaign((prev) => prev.filter((id) => id !== c.campaign_id));
                                } else {
                                  setSelectedCampaign((prev) => [...prev, c.campaign_id]);
                                }
                                setShowDuplicateAdGroupBlock(false);
                                setDuplicateAdGroup("");
                                setNewAdGroupName("");
                                setExcludedAdGroupPlacements([]);
                                setShowDuplicateCampaignBlock(false);
                                setDuplicateCampaign("");
                                setNewCampaignName("");
                              }}
                              className={cn(
                                "px-4 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150",
                                isSelected ? "bg-gray-100 font-semibold" : "hover:bg-gray-50",
                              )}
                            >
                              <div className="flex items-center gap-2 w-full">
                                <Checkbox
                                  id={`campaign-${c.campaign_id}`}
                                  checked={isSelected}
                                  className="w-4 h-4 bg-white border border-gray-300 rounded-[6px] data-[state=checked]:bg-zinc-800 data-[state=checked]:text-white pointer-events-none"
                                />
                                <div className="flex-1 min-w-0 flex items-center justify-between">
                                  <span
                                    className={cn(
                                      "text-sm font-medium truncate flex-1",
                                      (c.operation_status === "DISABLE" ||
                                        c.operation_status === "disable" ||
                                        String(c.operation_status).toUpperCase() === "DISABLE" ||
                                        String(c.secondary_status).includes("DISABLE") ||
                                        c.operation_status === false ||
                                        c.operation_status === "false") &&
                                      "text-gray-400",
                                    )}
                                  >
                                    {c.campaign_name}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    {Boolean(
                                      c?.is_smart_performance_campaign === true ||
                                      c?.is_smart_performance_campaign === "true" ||
                                      c?.is_smart_performance_campaign === 1 ||
                                      c?.campaign_automation_type === "UPGRADED_SMART_PLUS" ||
                                      c?.campaign_automation_type === "SMART_PLUS" ||
                                      c?.campaign_automation_type === "SMART_PERFORMANCE_CAMPAIGN" ||
                                      c?.is_smart === true ||
                                      c?.is_smart === "true",
                                    ) && (
                                        <TooltipProvider delayDuration={100}>
                                          <Tooltip>
                                            <TooltipTrigger asChild>
                                              <span className="inline-flex items-center" title="Smart+ Campaign" onClick={(e) => e.stopPropagation()}>
                                                <PlusCircle
                                                  className={cn(
                                                    "w-4 h-4 shrink-0 cursor-help",
                                                    c.operation_status === "DISABLE" ||
                                                      c.operation_status === "disable" ||
                                                      String(c.operation_status).toUpperCase() === "DISABLE" ||
                                                      String(c.secondary_status).includes("DISABLE") ||
                                                      c.operation_status === false ||
                                                      c.operation_status === "false"
                                                      ? "text-gray-400"
                                                      : "text-gray-800",
                                                  )}
                                                />
                                              </span>
                                            </TooltipTrigger>
                                            <TooltipContent side="top" className="bg-black text-white text-xs px-2.5 py-1 rounded-lg shadow-md z-50">
                                              Smart+ Campaign
                                            </TooltipContent>
                                          </Tooltip>
                                        </TooltipProvider>
                                      )}
                                    {(c.operation_status === "ENABLE" ||
                                      c.operation_status === "enable" ||
                                      String(c.operation_status).toUpperCase() === "ENABLE" ||
                                      String(c.secondary_status).includes("ENABLE") ||
                                      c.operation_status === true ||
                                      c.operation_status === "true") && <span className="w-2 h-2 rounded-full bg-green-500 shrink-0" />}
                                  </div>
                                </div>
                              </div>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>

                    <div className="p-2 border-t border-gray-100">
                      <Button
                        type="button"
                        disabled={
                          campaigns.length === 0 ||
                          (selectedCampaign.length === 1 &&
                            (() => {
                              const camp = campaigns.find((c) => c.campaign_id === selectedCampaign[0]);
                              return camp?.is_smart_performance_campaign || (camp?.adgroup_count !== undefined && camp.adgroup_count >= 20);
                            })())
                        }
                        onClick={() => {
                          if (selectedCampaign.length === 1) {
                            const campId = selectedCampaign[0];
                            setDuplicateCampaign(campId);
                            const camp = campaigns.find((c) => c.campaign_id === campId);
                            if (camp) {
                              let generatedName = (camp.campaign_name || "") + "_Copy";
                              while (campaigns.some((c) => c.campaign_name === generatedName)) {
                                generatedName += "_Copy";
                              }
                              setNewCampaignName(generatedName);
                            }
                          } else {
                            setDuplicateCampaign("");
                            setNewCampaignName("");
                          }
                          setShowDuplicateCampaignBlock(true);
                          setOpenCampaign(false);
                        }}
                        className="h-10 w-full px-4 py-3 m-1 rounded-2xl !bg-zinc-700 !text-white shadow-md flex items-center justify-center text-sm font-semibold cursor-pointer transition-all duration-150 hover:!bg-black"
                      >
                        <CampaignIcon className="mr-2 h-4 w-4 text-white" />
                        Launch in a New Campaign
                      </Button>
                    </div>
                  </Command>
                </PopoverContent>
              </Popover>

              {showDuplicateCampaignBlock && (
                <div className="flex flex-col gap-2 p-3 bg-gray-50 rounded-2xl border border-gray-200 relative mt-2 shadow-sm animate-in fade-in slide-in-from-top-1 duration-200">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDuplicateCampaignBlock(false);
                      setDuplicateCampaign("");
                      setNewCampaignName("");
                    }}
                    className="absolute top-2 right-2 p-0.5 rounded-full !bg-white border border-gray-200 hover:bg-gray-50 text-gray-700"
                    aria-label="Close duplicate campaign selection"
                  >
                    <X className="h-3 w-3 text-gray-700" />
                  </button>
                  <div className="flex-1 space-y-2">
                    <Label htmlFor="duplicateCampaign" className="flex items-center gap-2">
                      {renderDiffMark("duplicateCampaign")}
                      <CopyIcon className="w-4 h-4" />
                      Select a campaign to duplicate
                    </Label>
                    <Label className="text-gray-500 text-[12px] font-regular">We'll copy the campaign and all its ad groups</Label>

                    {/* Dropdown/Popover to select campaign to duplicate */}
                    <Popover open={openDuplicateCampaign} onOpenChange={setOpenDuplicateCampaign}>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={openDuplicateCampaign}
                          disabled={campaigns.length === 0}
                          className="w-full justify-between border border-gray-400 rounded-2xl bg-white shadow-sm overflow-hidden whitespace-nowrap hover:!bg-white text-sm h-11 px-5 font-normal text-gray-900 transition-all duration-150"
                        >
                          <span className="block truncate text-left">
                            {duplicateCampaign
                              ? campaigns.find((c) => c.campaign_id === duplicateCampaign)?.campaign_name || duplicateCampaign
                              : "Select campaign to duplicate"}
                          </span>
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50 text-gray-500" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        className="p-0 bg-white shadow-lg rounded-2xl"
                        align="start"
                        sideOffset={4}
                        side="bottom"
                        avoidCollisions={false}
                        style={{
                          width: "var(--radix-popover-trigger-width)",
                        }}
                      >
                        <Command>
                          <CommandInput
                            placeholder="Search campaign..."
                            value={duplicateCampaignSearchValue}
                            onValueChange={setDuplicateCampaignSearchValue}
                            className="bg-transparent border-none focus:ring-0"
                          />
                          <CommandEmpty>No campaigns exist in this ad account. Try selecting a different account.</CommandEmpty>
                          <CommandList className="max-h-[220px] overflow-y-auto rounded-2xl custom-scrollbar">
                            <CommandGroup>
                              {campaigns
                                .filter(
                                  (c) =>
                                    !c.is_smart_performance_campaign &&
                                    (c.adgroup_count === undefined || c.adgroup_count < 20) &&
                                    (c.campaign_name || c.campaign_id || "").toLowerCase().includes(duplicateCampaignSearchValue.toLowerCase()),
                                )
                                .map((c) => (
                                  <CommandItem
                                    key={c.campaign_id}
                                    value={c.campaign_id}
                                    onSelect={() => {
                                      setDuplicateCampaign(c.campaign_id);
                                      let generatedName = (c.campaign_name || "") + "_Copy";
                                      while (campaigns.some((camp) => camp.campaign_name === generatedName)) {
                                        generatedName += "_Copy";
                                      }
                                      setNewCampaignName(generatedName);
                                      setOpenDuplicateCampaign(false);
                                    }}
                                    className={cn(
                                      "px-4 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150 hover:bg-gray-50",
                                      duplicateCampaign === c.campaign_id && "bg-gray-100 font-semibold",
                                    )}
                                  >
                                    <div className="flex items-center justify-between w-full">
                                      <span
                                        className={cn(
                                          "text-sm font-medium",
                                          (c.operation_status === "DISABLE" ||
                                            c.operation_status === "disable" ||
                                            String(c.operation_status).toUpperCase() === "DISABLE" ||
                                            String(c.secondary_status).includes("DISABLE") ||
                                            c.operation_status === false ||
                                            c.operation_status === "false") &&
                                          "text-gray-400",
                                        )}
                                      >
                                        {c.campaign_name}
                                      </span>
                                      <div className="flex items-center gap-2">
                                        {(c.operation_status === "ENABLE" ||
                                          c.operation_status === "enable" ||
                                          String(c.operation_status).toUpperCase() === "ENABLE" ||
                                          String(c.secondary_status).includes("ENABLE") ||
                                          c.operation_status === true ||
                                          c.operation_status === "true") && <span className="w-2 h-2 rounded-full bg-green-500 shrink-0" />}
                                        {duplicateCampaign === c.campaign_id && <Check className="h-4 w-4 text-black shrink-0" />}
                                      </div>
                                    </div>
                                  </CommandItem>
                                ))}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>

                    {/* New Campaign Name Input */}
                    {duplicateCampaign && (
                      <div className="space-y-4 pt-2 border-t border-gray-100 animate-in fade-in duration-200">
                        <div className="space-y-1.5">
                          <Label htmlFor="newCampaignName" className="inline-flex items-center gap-1">
                            {renderDiffMark("newCampaignName")}
                            <span>New campaign name</span>
                          </Label>
                          <Input
                            id="newCampaignName"
                            value={newCampaignName}
                            onChange={(e) => setNewCampaignName(e.target.value)}
                            placeholder="Enter new campaign name..."
                            className="border border-gray-300 rounded-2xl bg-white shadow-sm py-2 px-4 text-sm h-11 focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:outline-none"
                          />
                        </div>

                        <Button
                          type="button"
                          onClick={() => handleDuplicateCampaign(duplicateCampaign)}
                          disabled={isDuplicating || !newCampaignName.trim()}
                          className="w-full h-11 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2 px-4 shadow transition-all active:scale-[0.98]"
                        >
                          {isDuplicating ? (
                            <>
                              <Loader className="w-4 h-4 animate-spin" />
                              Duplicating...
                            </>
                          ) : (
                            "Create Campaign"
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 3. Ad Group Combobox */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  {renderDiffMark("selectedAdGroup")}
                  <AdSetIcon className="w-4 h-4" />
                  Launch in a new or existing ad group
                </Label>
                <RefreshCcw
                  className={cn(
                    "h-4 w-4 cursor-pointer transition-all duration-200",
                    loadingAdGroups ? "h-3.5 w-3.5 text-gray-300 animate-[spin_3s_linear_infinite]" : "text-gray-500 hover:text-gray-700",
                  )}
                  onClick={forceRefreshAdGroups}
                />
              </div>
              <Popover
                open={openAdGroup}
                onOpenChange={(v) => {
                  if (!v || (!loadingAdGroups && selectedCampaign.length > 0)) setOpenAdGroup(v);
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    disabled={selectedCampaign.length === 0 || loadingAdGroups || duplicateCampaign}
                    className="w-full justify-between border border-gray-300 rounded-2xl py-4.5 bg-white shadow group-data-[state=open]:border-blue-500 transition-colors duration-150 hover:bg-white disabled:opacity-60 disabled:bg-gray-50 disabled:cursor-not-allowed"
                  >
                    <div className="w-full overflow-hidden flex items-center gap-2">
                      {loadingAdGroups ? (
                        <>
                          <Loader className="h-4 w-4 animate-spin shrink-0" />
                          <span className="block truncate flex-1 text-left text-gray-500">Fetching ad groups...</span>
                        </>
                      ) : (
                        <span className="block truncate flex-1 text-left text-sm font-medium">
                          {duplicateCampaign
                            ? "Finish Creating Campaign to select an ad set"
                            : showDuplicateAdGroupBlock
                              ? "New Ad Group"
                              : selectedCampaign.length > 0 && adGroups.length === 0
                                ? "No ad groups exist in this campaign. Select a different campaign"
                                : selectedAdGroup.length > 0
                                  ? `${selectedAdGroup.length} ad group${selectedAdGroup.length > 1 ? "s" : ""} selected`
                                  : "Select Ad Groups"}
                        </span>
                      )}
                    </div>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="p-0 bg-white shadow-lg rounded-2xl"
                  align="start"
                  side="bottom"
                  avoidCollisions={false}
                  style={{ width: "var(--radix-popover-trigger-width)" }}
                >
                  <Command>
                    <CommandInput
                      placeholder="Search ad groups..."
                      value={adGroupSearch}
                      onValueChange={setAdGroupSearch}
                      className="bg-transparent border-none focus:ring-0"
                    />
                    <CommandEmpty>No ad groups exist in this campaign. Select a different campaign</CommandEmpty>
                    <CommandList className="max-h-[300px] overflow-y-auto rounded-2xl custom-scrollbar px-2" selectOnFocus={false}>
                      <CommandGroup>
                        <CommandItem
                          key="create-new-adgroup"
                          value="create-new-adgroup"
                          disabled={selectedCampaign.length !== 1}
                          onSelect={() => {
                            if (selectedCampaign.length === 1) {
                              setShowDuplicateAdGroupBlock(true);
                              setSelectedAdGroup([]);
                              setOpenAdGroup(false);
                            }
                          }}
                          className={`
                            h-10 w-full px-4 py-3 m-1 rounded-2xl
                            ${selectedCampaign.length !== 1 ? "!bg-zinc-800 !text-zinc-500" : "!bg-zinc-700 !text-white"}
                            shadow-md
                            flex items-center justify-center
                            text-sm font-semibold
                            ${selectedCampaign.length !== 1 ? "cursor-not-allowed" : "cursor-pointer"}
                            transition-all duration-150
                            ${selectedCampaign.length === 1 ? "hover:!bg-black" : ""}
                          `}
                        >
                          🚀 Launch in a New Ad Group
                          {selectedCampaign.length !== 1 && <span className="ml-2 text-xs text-zinc-400">(Please select 1 campaign)</span>}
                        </CommandItem>
                      </CommandGroup>
                      {filteredAdGroups.length > 0 && (
                        <CommandGroup heading="Launch in an existing ad group">
                          {(() => {
                            const groupedByCampaign = filteredAdGroups.reduce((acc, adgroup) => {
                              const campaignId = adgroup.campaignId || "unknown";
                              if (!acc[campaignId]) {
                                acc[campaignId] = [];
                              }
                              acc[campaignId].push(adgroup);
                              return acc;
                            }, {});

                            return Object.entries(groupedByCampaign).map(([campaignId, campaignAdGroups]) => {
                              const campaignName = campaignAdGroups[0]?.campaignName || campaignId;
                              return (
                                <div key={campaignId}>
                                  {selectedCampaign.length >= 2 && (
                                    <div className="px-4 py-2 mx-1 mb-1 bg-gray-100 text-gray-700 font-semibold text-xs rounded-lg pointer-events-none">
                                      {campaignName} Ad Groups
                                    </div>
                                  )}
                                  {campaignAdGroups.map((ag) => {
                                    const isSelected = selectedAdGroup.includes(ag.adgroup_id);
                                    return (
                                      <CommandItem
                                        key={`${ag.campaignId || "camp"}-${ag.adgroup_id}`}
                                        value={ag.adgroup_id}
                                        onSelect={() => {
                                          if (isSelected) {
                                            setSelectedAdGroup((prev) => prev.filter((id) => id !== ag.adgroup_id));
                                          } else {
                                            setSelectedAdGroup((prev) => [...prev, ag.adgroup_id]);
                                            if (showDuplicateAdGroupBlock) {
                                              setShowDuplicateAdGroupBlock(false);
                                              setDuplicateAdGroup("");
                                              setNewAdGroupName("");
                                              setExcludedAdGroupPlacements([]);
                                            }
                                          }
                                        }}
                                        className={cn(
                                          "px-4 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150",
                                          isSelected ? "bg-gray-100 font-semibold" : "hover:bg-gray-50",
                                        )}
                                      >
                                        <div className="flex items-center gap-2 w-full">
                                          <Checkbox
                                            id={`adgroup-${ag.adgroup_id}`}
                                            checked={isSelected}
                                            className="w-4 h-4 bg-white border border-gray-300 rounded-[6px] data-[state=checked]:bg-zinc-800 data-[state=checked]:text-white pointer-events-none"
                                          />
                                          <div className="flex-1 min-w-0 flex items-center justify-between">
                                            <span
                                              className={cn(
                                                "text-sm font-medium truncate flex-1",
                                                (ag.operation_status === "DISABLE" ||
                                                  ag.operation_status === "disable" ||
                                                  String(ag.operation_status).toUpperCase() === "DISABLE" ||
                                                  String(ag.secondary_status).includes("DISABLE") ||
                                                  ag.operation_status === false ||
                                                  ag.operation_status === "false") &&
                                                "text-gray-400",
                                              )}
                                            >
                                              {ag.adgroup_name}
                                            </span>
                                            <span className="flex items-center">
                                              {ag.ad_count !== undefined && (
                                                <span className="text-xs text-gray-400 mr-1.5">
                                                  ({ag.ad_count} {ag.ad_count === 1 ? "Ad" : "Ads"})
                                                </span>
                                              )}
                                              {(ag.operation_status === "ENABLE" ||
                                                ag.operation_status === "enable" ||
                                                String(ag.operation_status).toUpperCase() === "ENABLE" ||
                                                String(ag.secondary_status).includes("ENABLE") ||
                                                ag.operation_status === true ||
                                                ag.operation_status === "true") && (
                                                  <span className="ml-0 w-2 h-2 rounded-full bg-green-500 shrink-0" />
                                                )}
                                            </span>
                                          </div>
                                        </div>
                                      </CommandItem>
                                    );
                                  })}
                                </div>
                              );
                            });
                          })()}
                        </CommandGroup>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              {selectedAdGroup.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {selectedAdGroup.map((id) => {
                    const adgroup = adGroups.find((a) => a.adgroup_id === id);
                    return (
                      <label
                        key={id}
                        className="inline-flex items-center gap-2 bg-white rounded-2xl border border-gray-300 px-4 py-2 cursor-pointer hover:bg-gray-50"
                      >
                        <button
                          type="button"
                          aria-label={`Remove ${adgroup ? adgroup.adgroup_name : id}`}
                          onClick={() => setSelectedAdGroup((prev) => prev.filter((item) => item !== id))}
                          className="flex h-4 w-4 items-center justify-center"
                        >
                          <CheckBlackIcon className="w-4.5 h-4.5" />
                        </button>
                        <span className="text-gray-800 text-xs break-all">{adgroup ? adgroup.adgroup_name : id}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              {showDuplicateAdGroupBlock && (
                <div className="flex flex-col gap-2 p-3 bg-gray-50 rounded-2xl border border-gray-200 relative mt-2 shadow-sm animate-in fade-in slide-in-from-top-1 duration-200">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDuplicateAdGroupBlock(false);
                      setDuplicateAdGroup("");
                      setNewAdGroupName("");
                      setExcludedAdGroupPlacements([]);
                    }}
                    className="absolute top-2 right-2 p-0.5 rounded-full !bg-white border border-gray-200 hover:bg-gray-50 text-gray-700"
                    aria-label="Close duplicate ad group selection"
                  >
                    <X className="h-3 w-3 text-gray-700" />
                  </button>
                  <div className="flex-1 space-y-2">
                    <div className="flex-1 space-y-2">
                      <Label className="flex items-center gap-2">
                        {renderDiffMark("duplicateAdGroup")}
                        <Copy className="w-4 h-4 text-gray-700 shrink-0" />
                        Select an ad group shell to duplicate
                      </Label>
                      <Label className="text-gray-500 text-[12px] font-regular">We’ll retain all targeting settings and replace the creative</Label>
                    </div>

                    <Popover open={openDuplicateAdGroup} onOpenChange={setOpenDuplicateAdGroup}>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          role="combobox"
                          aria-expanded={openDuplicateAdGroup}
                          disabled={adGroups.length === 0}
                          className="w-full justify-between border border-gray-400 rounded-2xl bg-white shadow-sm overflow-hidden whitespace-nowrap hover:!bg-white text-sm h-11 px-5 font-normal text-gray-900 transition-all duration-150"
                        >
                          <span className="block truncate text-left">
                            {duplicateAdGroup
                              ? adGroups.find((ag) => ag.adgroup_id === duplicateAdGroup)?.adgroup_name || duplicateAdGroup
                              : "Select existing ad group"}
                          </span>
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50 text-gray-500" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        className="p-0 bg-white shadow-lg rounded-2xl"
                        align="start"
                        sideOffset={4}
                        side="bottom"
                        avoidCollisions={false}
                        style={{
                          width: "var(--radix-popover-trigger-width)",
                        }}
                      >
                        <Command>
                          <CommandInput
                            placeholder="Search ad group..."
                            value={duplicateAdGroupSearchValue}
                            onValueChange={setDuplicateAdGroupSearchValue}
                            className="bg-transparent border-none focus:ring-0"
                          />
                          <CommandEmpty>No ad groups exist in this campaign. Select a different campaign</CommandEmpty>
                          <CommandList className="max-h-[220px] overflow-y-auto rounded-2xl custom-scrollbar">
                            <CommandGroup>
                              {(() => {
                                const filtered = adGroups.filter((ag) =>
                                  (ag.adgroup_name || ag.adgroup_id || "").toLowerCase().includes(duplicateAdGroupSearchValue.toLowerCase()),
                                );
                                if (filtered.length === 0) {
                                  return (
                                    <CommandItem disabled className="opacity-50 cursor-not-allowed">
                                      No ad groups found.
                                    </CommandItem>
                                  );
                                }
                                return filtered.map((ag) => (
                                  <CommandItem
                                    key={ag.adgroup_id}
                                    value={ag.adgroup_id}
                                    onSelect={() => {
                                      if (ag.adgroup_id !== duplicateAdGroup) setExcludedAdGroupPlacements([]);
                                      setDuplicateAdGroup(ag.adgroup_id);
                                      setOpenDuplicateAdGroup(false);
                                    }}
                                    className={cn(
                                      "px-4 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150 hover:bg-gray-50",
                                      duplicateAdGroup === ag.adgroup_id && "bg-gray-100 font-semibold",
                                    )}
                                  >
                                    <div className="flex items-center justify-between w-full">
                                      <span
                                        className={cn(
                                          "text-sm font-medium",
                                          (ag.operation_status === "DISABLE" ||
                                            ag.operation_status === "disable" ||
                                            String(ag.operation_status).toUpperCase() === "DISABLE" ||
                                            String(ag.secondary_status).includes("DISABLE") ||
                                            ag.operation_status === false ||
                                            ag.operation_status === "false") &&
                                          "text-gray-400",
                                        )}
                                      >
                                        {ag.adgroup_name}
                                      </span>
                                      <div className="flex items-center gap-2">
                                        {(ag.operation_status === "ENABLE" ||
                                          ag.operation_status === "enable" ||
                                          String(ag.operation_status).toUpperCase() === "ENABLE" ||
                                          String(ag.secondary_status).includes("ENABLE") ||
                                          ag.operation_status === true ||
                                          ag.operation_status === "true") && <span className="w-2 h-2 rounded-full bg-green-500 shrink-0" />}
                                        {duplicateAdGroup === ag.adgroup_id && <Check className="h-4 w-4 text-black shrink-0" />}
                                      </div>
                                    </div>
                                  </CommandItem>
                                ));
                              })()}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>

                    {/* New Ad Group Name Input */}
                    {duplicateAdGroup && (
                      <div className="space-y-4 pt-4 border-t border-gray-100 animate-in fade-in duration-200">
                        <div className="space-y-1.5">
                          <Label htmlFor="newAdGroupName" className="text-xs font-semibold text-gray-700">
                            {renderDiffMark("newAdGroupName")}
                            <span>New ad group name</span>
                          </Label>
                          <Input
                            id="newAdGroupName"
                            value={newAdGroupName}
                            onChange={(e) => setNewAdGroupName(e.target.value)}
                            placeholder="Enter new ad group name..."
                            className="border border-gray-300 rounded-2xl bg-white shadow-sm py-2 px-4 text-sm h-11 focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:outline-none"
                          />
                          {!newAdGroupName.trim() && (
                            <p className="text-xs text-red-500 font-medium mt-1">Please enter a name for the duplicated ad group</p>
                          )}
                        </div>

                        {(() => {
                          const sourcePlacements = getAdGroupPlacements(adGroups.find((ag) => ag.adgroup_id === duplicateAdGroup));
                          const hasSinglePlacement = sourcePlacements.length === 1;
                          const keptPlacements = sourcePlacements.filter((id) => !excludedAdGroupPlacements.includes(id));
                          const togglePlacement = (id) =>
                            setExcludedAdGroupPlacements((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));

                          // Mirrors Meta's "Edit setup" panel for new ad sets (ad-account-settings.jsx)
                          return (
                            <div className="mt-2 min-w-0">
                              <div className="flex items-center justify-between gap-3">
                                <button
                                  type="button"
                                  aria-expanded={showAdGroupPlacements}
                                  onClick={() => setShowAdGroupPlacements(true)}
                                  title="Edit placements"
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 hover:text-black"
                                >
                                  <CogIcon className="h-3.5 w-3.5" /> Edit placements
                                  {keptPlacements.length < sourcePlacements.length && (
                                    <span className="font-normal text-gray-400">
                                      · {keptPlacements.length} of {sourcePlacements.length} selected
                                    </span>
                                  )}
                                </button>
                                {showAdGroupPlacements && (
                                  <div className="flex items-center gap-3">
                                    <button
                                      type="button"
                                      className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-red-600"
                                      onClick={() => {
                                        setExcludedAdGroupPlacements([]);
                                        setShowAdGroupPlacements(false);
                                      }}
                                    >
                                      <CircleX className="h-3.5 w-3.5" aria-hidden="true" />
                                      Discard
                                    </button>
                                    <button
                                      type="button"
                                      className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-black"
                                      onClick={() => setExcludedAdGroupPlacements([])}
                                    >
                                      <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                      Reset
                                    </button>
                                  </div>
                                )}
                              </div>
                              <AnimatePresence initial={false}>
                                {showAdGroupPlacements && (
                                  <motion.div
                                    key="adgroup-placements"
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: "auto", opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: reduceMotion ? 0 : 0.18, ease: "easeInOut" }}
                                    className="overflow-hidden"
                                  >
                                    <div className="mt-3 rounded-2xl border border-gray-200 bg-white p-4">
                                      <section className="space-y-3">
                                        <h4 className="flex items-center gap-2 text-sm font-semibold">
                                          <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
                                          Placements
                                        </h4>
                                        <p className="text-xs text-gray-500">
                                          {hasSinglePlacement
                                            ? `This ad group only runs on ${getPlacementLabel(sourcePlacements[0])}, so there's nothing to remove.`
                                            : "Uncheck a placement to remove it from the new ad group. Everything else is copied as is."}
                                        </p>
                                        <div className="space-y-2">
                                          {sourcePlacements.map((id) => {
                                            const checked = !excludedAdGroupPlacements.includes(id);
                                            const isLastKept = checked && keptPlacements.length === 1;
                                            return (
                                              <label
                                                key={id}
                                                className={cn("flex items-center gap-2 text-sm", isLastKept ? "cursor-not-allowed opacity-60" : "cursor-pointer")}
                                                title={isLastKept ? "At least one placement must stay selected" : undefined}
                                              >
                                                <Checkbox
                                                  checked={checked}
                                                  disabled={isLastKept}
                                                  onCheckedChange={() => togglePlacement(id)}
                                                  className="w-4 h-4 bg-white border border-gray-300 rounded-[6px] data-[state=checked]:bg-zinc-800 data-[state=checked]:text-white"
                                                />
                                                {getPlacementLabel(id)}
                                              </label>
                                            );
                                          })}
                                        </div>
                                      </section>
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 4. Update existing ads toggle (Smart+ campaigns only) */}
            {showUpdateExistingAdsToggle && (
            <div>
              <div className="flex items-center space-x-2">
                <label htmlFor="update-existing-ads" className="text-sm text-gray-700">
                  Update existing ads
                </label>
                <Switch
                  id="update-existing-ads"
                  checked={updateExistingAds}
                  onCheckedChange={setUpdateExistingAds}
                  disabled={!canUpdateExistingAds}
                />
              </div>
              {!canUpdateExistingAds && (
                <p className="text-xs text-gray-500 mt-1">Available only when launching into an existing campaign and ad group</p>
              )}
              {updateExistingAds && !selectedAdvertiser && (
                <p className="text-xs text-amber-600 mt-1">Select an advertiser to fetch ads</p>
              )}
            </div>
            )}
          </CardContent>
        </Card>

        {/* Card 2: Select Ad Preferences */}
        <Card className="!bg-white border border-gray-300 shadow-[0_2px_4px_rgba(0,0,0,0.08)] rounded-3xl overflow-hidden">
          <CardHeader>
            <CardTitle className="flex flex-col md:flex-row items-start md:items-center justify-between w-full gap-4 md:gap-2">
              <div className="flex items-center gap-2">
                <ConfigIcon className="w-5 h-5" />
                Select ad preferences
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Label htmlFor="ad-type" className="text-sm whitespace-nowrap flex items-center gap-2">
                  Ad Type:
                </Label>
                <TooltipProvider delayDuration={0}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className={activeVariantId !== "default" ? "cursor-not-allowed" : ""}>
                        <Select
                          value={adType}
                          onValueChange={(value) => {
                            if (activeVariantId !== "default") return;
                            setAdType(value);
                            const currentExists = identities.some((i) => i.identity_id === selectedIdentity);
                            if (!currentExists && selectedIdentity && selectedIdentity !== "CUSTOMIZED_USER") {
                              setSelectedIdentity("");
                            }
                          }}
                          disabled={activeVariantId !== "default"}
                        >
                          <SelectTrigger className={cn("w-[180px] h-10 py-2 font-medium", formFieldChrome)}>
                            <SelectValue placeholder="Select ad type" />
                          </SelectTrigger>
                          <SelectContent className="bg-white rounded-xl gap-4">
                            <SelectItem
                              value="NORMAL"
                              className="rounded-xl data-[highlighted]:bg-gray-100 data-[state=checked]:bg-gray-100 transition-all my-0.5"
                            >
                              Image / Video
                            </SelectItem>
                            <SelectItem
                              value="SPARK"
                              className="rounded-xl data-[highlighted]:bg-gray-100 data-[state=checked]:bg-gray-100 transition-all my-0.5"
                            >
                              Spark Ad
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </span>
                    </TooltipTrigger>
                    {activeVariantId !== "default" && (
                      <TooltipContent side="bottom" className="max-w-xs text-xs">
                        Ad type is only changeable in the Default variant. Changing it there will apply to all variants.
                      </TooltipContent>
                    )}
                  </Tooltip>
                </TooltipProvider>
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-4">
            {updateExistingAds ? (
              <div className="space-y-6">
                <TikTokExistingAdsSelector
                  advertiserId={selectedAdvertiser}
                  campaignIds={selectedCampaign}
                  adGroupIds={smartPlusSelectedAdGroupIds}
                  adGroups={adGroups}
                  selectedAds={selectedExistingAds}
                  onSelectionChange={setSelectedExistingAds}
                  refreshKey={existingAdsRefreshKey}
                />

                {/* New creatives to add to the selected ads */}
                {uploadMediaSection}

                {/* Same Publish Ads button as the create form; submitting queues an update job
                    that runs through the normal job tracker (see handleQueueJob) */}
                <div className="space-y-1">
                  <Button
                    type="submit"
                    disabled={isQueueingJobs || publishDisabled}
                    className="w-full h-12 bg-neutral-950 hover:bg-blue-700 text-white rounded-2xl font-semibold transition-all duration-150"
                  >
                    {isQueueingJobs ? (
                      <div className="flex items-center justify-center gap-2">
                        <Loader className="w-5 h-5 animate-spin" />
                        Publishing Ads...
                      </div>
                    ) : (
                      "Publish Ads"
                    )}
                  </Button>

                  {/* Missing media still disables Publish, but isn't spelled out here (same as normal creation) */}
                  {updateExistingAdsErrors.filter((message) => message !== "At least one media item is required").map((message) => (
                    <div key={message} className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      {message}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
            <>
            {/* 2. Identity / Promote From (Linked Account) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  {renderDiffMark("selectedIdentity")}
                  <Users className="w-4 h-4" />
                  {adType === "NORMAL" ? "Identity" : "Promote From"}
                </Label>
                <RefreshCcw
                  className={cn(
                    "h-4 w-4 cursor-pointer transition-all duration-200",
                    loadingIdentities ? "h-3.5 w-3.5 text-gray-300 animate-[spin_3s_linear_infinite]" : "text-gray-500 hover:text-gray-700",
                    (!selectedAdvertiser || loadingIdentities) && "opacity-50 cursor-not-allowed pointer-events-none",
                  )}
                  onClick={forceRefreshIdentities}
                />
              </div>
              <Popover open={openIdentity} onOpenChange={setOpenIdentity}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    disabled={!selectedAdvertiser || loadingIdentities || loadingPrefs}
                    className="w-full justify-between border border-gray-300 rounded-2xl py-4.5 bg-white shadow transition-colors duration-150 hover:bg-white disabled:opacity-60 disabled:bg-gray-50 disabled:cursor-not-allowed"
                  >
                    <span className="truncate text-sm font-medium flex items-center gap-1.5">
                      {loadingPrefs ? (
                        <span className="text-gray-400 font-normal">Loading preferences...</span>
                      ) : selectedIdentity && selectedIdentity !== "CUSTOMIZED_USER" ? (
                        (() => {
                          const found = identities.find((i) => i.identity_id === selectedIdentity);
                          return found ? (
                            <span className="flex items-center gap-2">
                              <img
                                src={found.avatar_url || found.profile_image || TikTokIconUrl}
                                alt={found.display_name}
                                className="w-6 h-6 rounded-full object-cover shrink-0 bg-gray-50 border border-gray-100 p-0.5"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  e.currentTarget.src = TikTokIconUrl;
                                }}
                              />
                              <span className="font-semibold text-gray-900">{found.display_name}</span>
                            </span>
                          ) : (
                            <span className="text-gray-400 font-normal">Select Identity</span>
                          );
                        })()
                      ) : (
                        <span>{adType === "NORMAL" ? "Select Identity" : "Select account to Promote From"}</span>
                      )}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="p-0 bg-white shadow-lg rounded-2xl"
                  align="start"
                  side="bottom"
                  avoidCollisions={false}
                  style={{ width: "var(--radix-popover-trigger-width)" }}
                >
                  <Command>
                    <CommandInput
                      placeholder={adType === "NORMAL" ? "Search identities..." : "Search accounts to promote from..."}
                      className="bg-transparent border-none focus:ring-0"
                    />
                    <CommandEmpty className="px-4 py-5 text-center">
                      <p className="mb-2 text-sm text-gray-500">{adType === "NORMAL" ? "No identities found." : "No accounts found."}</p>
                      <Button
                        type="button"
                        variant="link"
                        onClick={() => {
                          setOpenIdentity(false);
                          setIsIdentityReauthOpen(true);
                        }}
                        className="h-auto p-0 text-xs font-medium text-black underline underline-offset-2 hover:text-gray-700"
                      >
                        Confirm Blip has access to identities to make ads
                      </Button>
                    </CommandEmpty>
                    <CommandList className="max-h-[300px] overflow-y-auto rounded-2xl custom-scrollbar">
                      <CommandGroup>
                        {identities.map((i) => (
                          <CommandItem
                            key={i.identity_id}
                            value={i.identity_id}
                            onSelect={() => {
                              setSelectedIdentity(i.identity_id);
                              setOpenIdentity(false);
                            }}
                            className={cn(
                              "px-4 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150 flex items-center justify-between",
                              selectedIdentity === i.identity_id ? "bg-gray-100 font-semibold" : "hover:bg-gray-50",
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <img
                                src={i.avatar_url || i.profile_image || TikTokIconUrl}
                                alt={i.display_name}
                                className="w-6 h-6 rounded-full object-cover shrink-0 bg-gray-50 border border-gray-100 p-0.5"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  e.currentTarget.src = TikTokIconUrl;
                                }}
                              />
                              <div className="flex flex-col min-w-0">
                                <span className="text-sm font-semibold text-gray-900 truncate">{i.display_name}</span>
                                <span className="text-[10px] text-gray-400 font-normal shrink-0 truncate">{i.username}</span>
                              </div>
                            </div>
                            {selectedIdentity === i.identity_id && <Check className="ml-auto h-4 w-4 text-black shrink-0" />}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              <TikTokReauthDialog
                open={isIdentityReauthOpen}
                onOpenChange={setIsIdentityReauthOpen}
                returnTo="/tiktok-ads"
                title="Link TikTok Identities"
              />
              {/* {(!selectedIdentity || selectedIdentity === 'CUSTOMIZED_USER') && (
                <p className="text-xs text-red-500 font-medium mt-1">
                  {adType === 'NORMAL' ? "Please select an identity" : "Please select an account to Promote From"}
                </p>
              )} */}
            </div>

            {/* Organic Post to Boost for Spark Ads */}
            {adType === "SPARK" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <Label className="flex items-center gap-2 font-semibold">
                    <Zap className="w-4 h-4" />
                    Spark Ads Video Sourcing
                  </Label>

                  <div className="flex bg-gray-100 p-1 rounded-2xl border border-gray-200">
                    <button
                      type="button"
                      onClick={() => setSparkSourceTab("video_list")}
                      className={`px-4 py-2 text-xs font-semibold rounded-xl transition-all ${sparkSourceTab === "video_list" ? "bg-white text-black shadow-sm" : "text-gray-500 hover:text-black"
                        }`}
                    >
                      Choose from Video List
                    </button>
                    <button
                      type="button"
                      onClick={() => setSparkSourceTab("auth_codes")}
                      className={`px-4 py-2 text-xs font-semibold rounded-xl transition-all ${sparkSourceTab === "auth_codes" ? "bg-white text-black shadow-sm" : "text-gray-500 hover:text-black"
                        }`}
                    >
                      Paste Auth Codes
                    </button>
                  </div>
                </div>

                {sparkSourceTab === "auth_codes" ? (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label className="text-xs font-medium text-gray-400">Authorization Codes</Label>
                      <div className="space-y-3">
                        {sparkAuthCodes.map((value, index) => (
                          <div key={index} className="flex items-center gap-2">
                            <div className="flex flex-col w-full">
                              <Input
                                value={value}
                                onChange={(e) => updateField(setSparkAuthCodes, sparkAuthCodes, index, e.target.value)}
                                onBlur={() => {
                                  if (sparkAuthCodes.some((c) => c.trim())) {
                                    handleResolveAuthCodes();
                                  }
                                }}
                                placeholder="Enter spark code (e.g. abcd12345)"
                                className={formInputChrome}
                              />
                            </div>
                            {sparkAuthCodes.length > 1 && (
                              <Button
                                type="button"
                                variant="ghost"
                                className="border border-gray-400 rounded-xl bg-white shadow-xs"
                                size="icon"
                                onClick={() => removeField(setSparkAuthCodes, sparkAuthCodes, index)}
                              >
                                <Trash2 className="w-4 h-4 text-gray-600 cursor-pointer hover:text-red-500" />
                                <span className="sr-only">Remove</span>
                              </Button>
                            )}
                          </div>
                        ))}
                        <Button
                          type="button"
                          size="sm"
                          className="w-full rounded-xl shadow bg-zinc-600 hover:bg-black text-white"
                          onClick={() => addField(setSparkAuthCodes, sparkAuthCodes)}
                        >
                          <Plus className="mr-2 h-4 w-4 text-white" />
                          Add spark code option
                        </Button>
                      </div>
                      <p className="text-[10px] text-gray-400 leading-normal pl-1 mt-1">
                        Enter the organic post video codes generated from the creator's TikTok app. For stitch or duet videos, enter both codes
                        separated by a comma.
                      </p>
                    </div>

                    {isResolvingCodes && (
                      <div className="flex items-center gap-2 text-xs text-gray-500 py-1">
                        <Loader className="h-3.5 w-3.5 animate-spin text-gray-400" />
                        Resolving codes...
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    className="relative border border-gray-200 rounded-2xl p-4 bg-white overflow-hidden flex flex-col shadow-xs"
                    style={{ height: "clamp(400px, calc(100vh - 400px), 600px)", contain: "strict" }}
                  >
                    {!selectedIdentity || selectedIdentity === "CUSTOMIZED_USER" ? (
                      <div className="flex flex-col items-center justify-center text-center p-8 flex-1 text-gray-500">
                        <AlertTriangle className="h-8 w-8 text-amber-500 mb-2" />
                        <p className="text-sm font-semibold">Promote From Account Required</p>
                        <p className="text-xs text-gray-400 mt-1">Please select an account in the field above to browse its video list.</p>
                      </div>
                    ) : (
                      <TikTokPostSelectorInline
                        advertiserId={selectedAdvertiser}
                        identityId={selectedIdentity}
                        identityObj={identities.find((i) => i.identity_id === selectedIdentity) || null}
                        onImport={setImportedPosts}
                        importedPosts={importedPosts}
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Creative Fields - Visible for both Normal and Spark Ad types */}
            <div className="space-y-10">
              {/* 3. Ad Name */}
              <div id="adName" className="space-y-1">
                <Label htmlFor="adName" className="flex items-center justify-between w-full">
                  <div className={cn("flex items-center gap-2", adType === "SPARK" && "opacity-50")}>
                    {renderDiffMark("adNameFormulaV2")}
                    <LabelIcon className="w-4 h-4" />
                    <span className="font-semibold text-sm">Ad Name</span>
                  </div>
                  {selectedAdvertiser && !advertiserPrefs?.adNameFormulaV2?.rawInput && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={adType === "SPARK"}
                      onClick={() => navigate(`/tiktok-settings?tab=tiktok&advertiser=${selectedAdvertiser}`)}
                      className={cn(
                        "text-xs px-3 pl-2 py-0.5 border-gray-300 text-white bg-zinc-800 rounded-xl hover:text-white hover:bg-zinc-900 ml-auto",
                        adType === "SPARK" && "opacity-50 cursor-not-allowed bg-zinc-700 hover:bg-zinc-700 hover:text-white",
                      )}
                      title="Configure ad name formula in settings"
                    >
                      <CogIcon className="w-3 h-3 text-white mr-1" />
                      Set Up Ad Name Formula
                    </Button>
                  )}
                </Label>

                <TikTokReorderAdNameParts
                  formulaInput={adNameFormulaV2?.rawInput || ""}
                  onFormulaChange={(newRawInput) => {
                    setAdNameFormulaV2({ rawInput: newRawInput });
                  }}
                  variant="home"
                  customVariables={advertiserPrefs?.customVariables || []}
                  disabled={adType === "SPARK"}
                />
                <div className="mt-1">
                  <Label className={cn("text-xs text-gray-500", adType === "SPARK" && "opacity-50")}>
                    Ad Name Preview:{" "}
                    {adType === "SPARK"
                      ? "Not applicable for Spark Ads"
                      : files?.length > 0 || videoFile || driveFiles?.length > 0 || dropboxFiles?.length > 0
                        ? computeAdNameFromFormula(files[0] || videoFile || driveFiles[0] || dropboxFiles[0], 0, landingUrl, null, adType)
                        : "Upload a file to see example"}
                  </Label>
                </div>
              </div>

              {/* 4. Ad Copy / Caption with template picker */}
              {adType !== "SPARK" && (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Label className="flex items-center gap-2 mb-0">
                          <TemplateIcon className="w-4 h-4" />
                          Select a Copy Template
                        </Label>

                        {/* No templates + no content → Setup button */}
                        {Object.keys(copyTemplates).length === 0 && !hasAnyContent && selectedAdvertiser && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/tiktok-settings?tab=tiktok&advertiser=${selectedAdvertiser}`)}
                            className="text-xs px-3 pl-2 py-0.5 border-gray-300 text-white bg-zinc-800 rounded-xl hover:text-white hover:bg-zinc-900 ml-auto"
                          >
                            <CogIcon className="w-3 h-3 text-white mr-1" />
                            Set Up Templates
                          </Button>
                        )}

                        {/* No templates + content typed → Save as New only */}
                        {Object.keys(copyTemplates).length === 0 && hasAnyContent && (
                          <div className="ml-auto animate-in fade-in slide-in-from-bottom-1 duration-500 ease-out fill-mode-both">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isSavingNew || isUpdatingTemplate || !!existingDuplicateTemplate}
                              onClick={() => setShowSaveNewDialog(true)}
                              className="text-xs px-3 py-0.5 border-gray-300 text-white bg-zinc-800 rounded-xl hover:text-white hover:bg-zinc-900"
                            >
                              {isSavingNew ? (
                                <Loader className="w-3 h-3 animate-spin" />
                              ) : existingDuplicateTemplate ? (
                                `Already exists as "${existingDuplicateTemplate}"`
                              ) : (
                                "Save as New Template"
                              )}
                            </Button>
                          </div>
                        )}

                        {/* Has templates + changes detected → both buttons */}
                        {Object.keys(copyTemplates).length > 0 && hasUnsavedTemplateChanges && (
                          <div className="flex items-center gap-2 ml-auto animate-in fade-in slide-in-from-bottom-1 duration-500 ease-out fill-mode-both">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isSavingNew || isUpdatingTemplate || !!existingDuplicateTemplate}
                              onClick={() => setShowSaveNewDialog(true)}
                              className="text-xs px-3 py-0.5 border-gray-300 text-white bg-zinc-800 rounded-xl hover:text-white hover:bg-zinc-900"
                            >
                              {isSavingNew ? (
                                <Loader className="w-3 h-3 animate-spin" />
                              ) : existingDuplicateTemplate ? (
                                `Already exists as "${existingDuplicateTemplate}"`
                              ) : (
                                "Save as New Template"
                              )}
                            </Button>
                            {selectedTemplate && copyTemplates[selectedTemplate] && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isUpdatingTemplate || isSavingNew || !!existingDuplicateTemplate}
                                onClick={handleUpdateSelectedTemplate}
                                className="text-xs px-3 py-0.5 border-gray-300 text-white bg-blue-600 rounded-xl hover:text-white hover:bg-blue-700 animate-in fade-in slide-in-from-bottom-1 duration-500 ease-out fill-mode-both delay-200"
                              >
                                {isUpdatingTemplate ? (
                                  <>
                                    <Loader className="w-3 h-3 animate-spin mr-1" />
                                    Updating Template...
                                  </>
                                ) : (
                                  "Update Selected Template"
                                )}
                              </Button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Popover Template Dropdown - Meta styled */}
                      <Popover
                        open={templateDropdownOpen}
                        onOpenChange={(open) => {
                          setTemplateDropdownOpen(open);
                          if (!open) {
                            setTemplateSearch("");
                            setShowSortMenu(false);
                            if (bulkDeleteMode && selectedForDelete.size === 0) {
                              setBulkDeleteMode(false);
                            }
                          }
                        }}
                      >
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            className={`w-full justify-between ${formFieldChrome} hover:bg-white text-sm px-3 text-zinc-700`}
                            disabled={Object.keys(copyTemplates).length === 0}
                          >
                            <span className="truncate">
                              {Object.keys(copyTemplates).length === 0
                                ? "No templates available for selected ad account"
                                : selectedTemplate || "Choose a Template"}
                            </span>
                            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent
                          className="min-w-[--radix-popover-trigger-width] w-auto !max-w-none p-0 rounded-xl bg-white border border-gray-100 shadow-xl"
                          align="start"
                          side="bottom"
                          avoidCollisions={false}
                          style={{
                            minWidth: "var(--radix-popover-trigger-width)",
                            width: "auto",
                          }}
                        >
                          <Command filter={() => 1} loop={false} className="overflow-visible">
                            <div className="flex items-center gap-1.5 mx-2 mt-2 mb-1">
                              <CommandInput
                                placeholder="Search templates..."
                                value={templateSearch}
                                onValueChange={setTemplateSearch}
                                wrapperClassName="flex-1 border-gray-200 bg-gray-50 mx-0 mt-0 mb-0"
                              />
                              <div className="flex items-center gap-1">
                                {/* Sort Menu */}
                                <div className="relative">
                                  <button
                                    type="button"
                                    className={`p-1.5 rounded-lg transition-colors ${showSortMenu ? "bg-gray-100" : "hover:bg-gray-100"}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setShowSortMenu(!showSortMenu);
                                    }}
                                    title="Sort templates"
                                  >
                                    <ArrowUpDown className="h-3.5 w-3.5 text-gray-500" />
                                  </button>
                                  {showSortMenu && (
                                    <>
                                      <div className="fixed inset-0 z-[99]" onClick={() => setShowSortMenu(false)} />
                                      <div className="absolute right-0 top-full mt-1 z-[100] bg-white rounded-xl border border-gray-200 shadow-lg py-1 min-w-[150px]">
                                        {[
                                          { value: "default", label: "Recently Made" },
                                          { value: "oldest", label: "Oldest First" },
                                        ].map((option) => (
                                          <button
                                            key={option.value}
                                            type="button"
                                            className="w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 flex items-center justify-between"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setSortMode(option.value);
                                              localStorage.setItem("tiktokHomeTemplateSortMode", option.value);
                                              setShowSortMenu(false);
                                            }}
                                          >
                                            <span className="flex items-center gap-1.5">{option.label}</span>
                                            {sortMode === option.value && <Check className="h-3.5 w-3.5 text-blue-500" />}
                                          </button>
                                        ))}
                                      </div>
                                    </>
                                  )}
                                </div>
                                {/* Bulk Delete Button */}
                                {bulkDeleteMode && selectedForDelete.size > 0 ? (
                                  <button
                                    type="button"
                                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-red-500 text-white text-xs font-medium hover:bg-red-600 transition-colors disabled:opacity-70 animate-in zoom-in-95 duration-150"
                                    disabled={isDeletingTemplates}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleBulkDeleteTemplates();
                                    }}
                                  >
                                    {isDeletingTemplates ? <Loader className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                                    {isDeletingTemplates ? "Deleting..." : `Delete (${selectedForDelete.size})`}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className={`p-1.5 rounded-lg transition-colors ${bulkDeleteMode ? "bg-red-50 text-red-500" : "hover:bg-gray-100"}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (bulkDeleteMode) {
                                        setBulkDeleteMode(false);
                                        setSelectedForDelete(new Set());
                                      } else {
                                        setBulkDeleteMode(true);
                                      }
                                    }}
                                    title={bulkDeleteMode ? "Cancel delete" : "Delete templates"}
                                  >
                                    {bulkDeleteMode ? <X className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5 text-gray-500" />}
                                  </button>
                                )}
                              </div>
                            </div>
                            <CommandList className="max-h-[300px] overflow-y-auto rounded-xl">
                              {sortedFilteredTemplates.map(([name, data]) => (
                                <CommandItem
                                  key={name}
                                  value={name}
                                  onSelect={() => {
                                    if (bulkDeleteMode) {
                                      toggleDeleteSelection(name);
                                    } else {
                                      setSelectedTemplate(name);
                                      // Restore all texts from template (multi-text support)
                                      const loadedTexts = data.texts && data.texts.length > 0 ? data.texts : [data.text || ""];
                                      setAdTexts(loadedTexts);
                                      setTemplateDropdownOpen(false);
                                      setTemplateSearch("");
                                    }
                                  }}
                                  className="px-3 py-2 cursor-pointer m-1 rounded-xl transition-colors duration-150 hover:bg-gray-100"
                                >
                                  <div className="flex items-center gap-2 w-full">
                                    {bulkDeleteMode && (
                                      <Checkbox
                                        checked={selectedForDelete.has(name)}
                                        className="border-gray-300 w-4 h-4 rounded-md pointer-events-none"
                                      />
                                    )}
                                    <span className="text-sm truncate flex-1">{name}</span>
                                    {name === defaultTemplateName && (
                                      <span className="ml-2 text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-lg shrink-0">Default</span>
                                    )}
                                    {!bulkDeleteMode && name === selectedTemplate && <Check className="h-4 w-4 text-blue-500 shrink-0" />}
                                  </div>
                                </CommandItem>
                              ))}
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>

                  {/* Multi-Text Option Textareas */}
                  <div className="space-y-3">
                    <Label className="flex items-center gap-1.5">
                      {renderDiffMark("adTexts")}
                      <span className="font-semibold text-sm">Ad Text</span>
                      {adType === "SPARK" && <span className="text-gray-400 font-normal text-xs">(Optional)</span>}
                    </Label>

                    <div className="space-y-2 mb-0">
                      {(allowMultipleAdTexts ? adTexts : adTexts.slice(0, 1)).map((text, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <div className="flex flex-col w-full">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10px] text-zinc-400 font-medium">{(text || "").length}/100</span>
                            </div>
                            <TextareaAutosize
                              value={text || ""}
                              onChange={(e) => {
                                lastEditedTextIndexRef.current = i;
                                setAdTexts((prev) => prev.map((t, idx) => (idx === i ? e.target.value : t)));
                              }}
                              placeholder={i === 0 ? "Add text option" : `Text option ${i + 1}`}
                              minRows={2}
                              maxRows={8}
                              className={`${formTextareaChrome} ${(text || "").length > 100 || duplicateTextIndices.has(i) ? "!border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.3)]" : ""}`}
                              style={{ scrollbarWidth: "thin", scrollbarColor: "#e5e7eb transparent" }}
                            />
                            {(text || "").length > 100 && <p className="text-xs text-red-500 font-medium mt-1">Text cannot exceed 100 characters</p>}
                            {duplicateTextIndices.has(i) && (
                              <p className="text-xs text-red-500 mt-1">Duplicate values can cause errors when making ads</p>
                            )}
                          </div>
                          {allowMultipleAdTexts && adTexts.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              className="border border-gray-400 rounded-xl bg-white shadow-xs shrink-0 mt-[18px]"
                              size="icon"
                              onClick={() => setAdTexts((prev) => prev.filter((_, idx) => idx !== i))}
                            >
                              <Trash2 className="w-4 h-4 text-gray-600 cursor-pointer hover:text-red-500" />
                            </Button>
                          )}
                        </div>
                      ))}

                      {allowMultipleAdTexts && adTexts.length < 5 && (
                        <Button
                          type="button"
                          size="sm"
                          className="w-full rounded-xl shadow bg-zinc-600 hover:bg-black text-white mt-2"
                          onClick={() => setAdTexts((prev) => [...prev, ""])}
                        >
                          <Plus className="mr-2 h-4 w-4 text-white" />
                          Add text option
                        </Button>
                      )}

                      {isSmartCampaign &&
                        selectedCampaign &&
                        selectedCampaign.some((campId) => {
                          const c = campaigns.find((x) => x.campaign_id === campId);
                          if (!c) return false;
                          return !(
                            c.is_smart_performance_campaign === true ||
                            c.is_smart_performance_campaign === "true" ||
                            c.is_smart_performance_campaign === 1 ||
                            c.campaign_automation_type === "UPGRADED_SMART_PLUS" ||
                            c.campaign_automation_type === "SMART_PLUS" ||
                            c.campaign_automation_type === "SMART_PERFORMANCE_CAMPAIGN" ||
                            c.is_smart === true ||
                            c.is_smart === "true"
                          );
                        }) && <p className="text-[10px] text-zinc-400 mt-1">For manual ads the first text will be applied</p>}
                    </div>
                  </div>
                </div>
              )}

              {/* 5. Call to Action & Landing Page URL Stacked */}
              <div className="space-y-4">
                {/* Landing URL Selector */}
                {!areAllSelectedAdGroupsShopping && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between m-0">
                      <Label className="flex items-center gap-1.5">
                        {renderDiffMark("landingUrl")}
                        <LinkIcon className="w-4 h-4" />
                        Link (URL)
                      </Label>

                      <div className="flex items-center gap-1 bg-gray-50 p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => {
                            if (urlMode !== "WEBSITE") {
                              setUrlMode("WEBSITE");
                            }
                          }}
                          className={cn(
                            "px-2 py-1 text-[10px] font-bold rounded-lg transition-all",
                            urlMode === "WEBSITE" ? "bg-white shadow-sm text-zinc-900" : "text-gray-400",
                          )}
                        >
                          Website
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (urlMode !== "INSTANT_PAGE") {
                              setUrlMode("INSTANT_PAGE");
                            }
                          }}
                          className={cn(
                            "px-2 py-1 text-[10px] font-bold rounded-lg transition-all",
                            urlMode === "INSTANT_PAGE" ? "bg-white shadow-sm text-zinc-900" : "text-gray-400",
                          )}
                        >
                          Instant Page
                        </button>
                      </div>
                    </div>
                    <p className="text-gray-500 text-[12px] font-regular mt-0.5 mb-0">Your UTMs will be auto applied from Preferences</p>

                    {urlMode === "WEBSITE" ? (
                      <div className="space-y-3">
                        {!showCustomLink && advertiserPrefs?.links?.length > 0 && (
                          <Select
                            value={landingUrl || ""}
                            onValueChange={(value) => setLandingUrl(value)}
                            disabled={!advertiserId || advertiserPrefs?.links?.length === 0}
                          >
                            <SelectTrigger className={cn("w-full", formFieldChrome)}>
                              <SelectValue placeholder="Select a link" />
                            </SelectTrigger>

                            <SelectContent className="bg-white shadow-lg rounded-xl w-auto">
                              {advertiserPrefs.links.map((linkObj, index) => (
                                <SelectItem
                                  key={index}
                                  value={linkObj.url}
                                  className="cursor-pointer px-3 py-2 hover:bg-gray-100 rounded-xl mx-2 my-1 ml-4"
                                >
                                  <div className="flex items-center justify-between w-full">
                                    <span className="truncate max-w-[650px]">{linkObj.url}</span>

                                    {linkObj.isDefault && (
                                      <span className="ml-2 text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded-lg flex-shrink-0">Default</span>
                                    )}
                                  </div>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}

                        <div className="flex items-center space-x-2">
                          <div className="space-y-2 w-full">
                            {/* Custom link input — shown when user checks the checkbox or there are no saved links */}
                            {(showCustomLink || !advertiserPrefs?.links || advertiserPrefs.links.length === 0) && (
                              <div className="w-full">
                                <Input
                                  type="text"
                                  value={customLink || "https://"}
                                  onChange={(e) => {
                                    let val = e.target.value;
                                    if (!val || val.trim() === "" || val === "https://") {
                                      val = "https://";
                                    } else {
                                      val = val.replace(/^https:\/\/(https?:\/\/)+/i, "https://");
                                      val = val.replace(/^http:\/\//i, "https://");
                                      if (!val.startsWith("https://")) {
                                        val = "https://" + val.replace(/^https?:\/\//i, "");
                                      }
                                    }
                                    setCustomLink(val);
                                    setLandingUrl(val);
                                  }}
                                  onPaste={(e) => {
                                    e.preventDefault();
                                    const pastedText = e.clipboardData.getData("text") || "";
                                    let cleanUrl = pastedText.trim();
                                    if (cleanUrl) {
                                      cleanUrl = cleanUrl.replace(/^https?:\/\//i, "");
                                      cleanUrl = "https://" + cleanUrl;
                                    } else {
                                      cleanUrl = "https://";
                                    }
                                    setCustomLink(cleanUrl);
                                    setLandingUrl(cleanUrl);
                                  }}
                                  className={cn("w-full", formInputChrome)}
                                  placeholder="https://example.com"
                                  disabled={!advertiserId}
                                  required
                                />
                              </div>
                            )}

                            {/* Checkbox toggle — only shown when there are saved links in preferences */}
                            {advertiserPrefs?.links?.length > 0 && (
                              <div className="flex items-center space-x-2">
                                <Checkbox
                                  id="tiktok-custom-link-toggle"
                                  checked={showCustomLink}
                                  onCheckedChange={(checked) => {
                                    setShowCustomLink(checked);
                                    if (!checked) {
                                      // Going back to dropdown — clear custom input and restore the dropdown selection
                                      setCustomLink("");
                                      const defaultLink = advertiserPrefs.links.find((l) => l.isDefault) || advertiserPrefs.links[0];
                                      setLandingUrl(defaultLink?.url || "");
                                    } else {
                                      // Entering custom mode — set https:// so user starts with https://
                                      setCustomLink("https://");
                                      setLandingUrl("https://");
                                    }
                                  }}
                                  className="border-gray-300 w-4 h-4 rounded-md"
                                />
                                <label htmlFor="tiktok-custom-link-toggle" className="text-xs font-medium text-gray-600">
                                  Enter custom link
                                </label>
                              </div>
                            )}
                          </div>
                        </div>

                        {!areAllSelectedAdGroupsShopping &&
                          landingUrl &&
                          landingUrl.trim() &&
                          landingUrl.trim() !== "https://" &&
                          (() => {
                            let urlError = "Link (URL) must start with https://";
                            const urlString = landingUrl.trim();
                            if (/^https:\/\//i.test(urlString)) {
                              try {
                                const urlObj = new URL(urlString);
                                if (urlObj.hostname.includes(".")) {
                                  return null;
                                } else {
                                  urlError = "Invalid Link (URL)";
                                }
                              } catch (_) {
                                urlError = "Link (URL) must be a complete and valid URL";
                              }
                            }
                            return <p className="text-xs text-red-500 font-medium mt-1">{urlError}</p>;
                          })()}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <Select value={landingUrl || ""} onValueChange={(value) => setLandingUrl(value)} disabled={!advertiserId || loadingPages}>
                          <SelectTrigger className={cn("w-full", formFieldChrome)}>
                            <SelectValue placeholder={loadingPages ? "Loading Instant Pages..." : "Select an Instant Page"} />
                          </SelectTrigger>

                          <SelectContent className="bg-white shadow-lg rounded-xl w-auto">
                            {instantPages.map((pageObj) => (
                              <SelectItem
                                key={pageObj.page_id}
                                value={pageObj.page_id}
                                className="cursor-pointer px-3 py-2 hover:bg-gray-100 rounded-xl mx-2 my-1 ml-4"
                              >
                                <span className="text-xs font-bold truncate">{pageObj.title}</span>
                              </SelectItem>
                            ))}
                            {instantPages.length === 0 && !loadingPages && (
                              <div className="p-4 text-center">
                                <p className="text-xs text-gray-400 italic">No instant pages found</p>
                              </div>
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                )}

                {/* Call to Action Multi Selector */}
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    {renderDiffMark("cta")}
                    <CTAIcon className="w-4 h-4" />
                    Call-to-Action (CTA)
                  </Label>
                  <Popover open={openCta} onOpenChange={setOpenCta}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full justify-between border border-gray-300 rounded-2xl bg-white shadow hover:bg-white px-3 py-4.5"
                      >
                        <span className="text-sm truncate">
                          {Array.isArray(cta) && cta.length > 0
                            ? cta.map((v) => CTA_OPTIONS.find((o) => o.value === v)?.label || v).join(", ")
                            : "Select a CTA"}
                        </span>
                        <ChevronsUpDown className="w-4 h-4 opacity-50 shrink-0" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      className="p-0 bg-white rounded-2xl shadow-xl border border-gray-100"
                      align="start"
                      side="bottom"
                      avoidCollisions={false}
                      style={{ width: "var(--radix-popover-trigger-width)" }}
                    >
                      <Command>
                        <CommandList className="max-h-[220px] overflow-y-auto rounded-2xl custom-scrollbar">
                          <CommandGroup>
                            {CTA_OPTIONS.map((opt) => {
                              const isSelected = Array.isArray(cta) && cta.includes(opt.value);
                              return (
                                <CommandItem
                                  key={opt.value}
                                  value={opt.value}
                                  onSelect={() => {
                                    const prev = Array.isArray(cta) ? cta : [];
                                    const next = prev.includes(opt.value) ? prev.filter((v) => v !== opt.value) : [...prev, opt.value];
                                    setCta(next);
                                  }}
                                  className="flex items-center gap-2 p-2 rounded-xl hover:bg-gray-50 cursor-pointer"
                                >
                                  <div
                                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${isSelected ? "bg-black border-black text-white" : "border-gray-200"}`}
                                  >
                                    {isSelected && <Check className="w-3 h-3" />}
                                  </div>
                                  <span className="text-sm font-medium">{opt.label}</span>
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              {/* Optional Section: Add Product Information — only shown when ad group has a catalog */}
              {(isShoppingAdGroup || isSmartCatalogCampaign) && showProductCatalog && formCatalogId && campaignSourcesFromCatalog && (
                <div className="space-y-4">
                  <div className="flex flex-col m-0 pt-1">
                    <Label className="flex items-center gap-2 font-semibold text-sm">
                      {renderDiffMark(["formCatalogId", "formProductId"])}
                      <BookOpen className="w-4 h-4" />
                      Product Information
                    </Label>
                    <span className="text-xs text-gray-500 leading-relaxed">Select a product to promote from the auto-selected catalog.</span>
                  </div>

                  {/* Catalog Selection (Locked/Read-Only) */}
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-gray-700">Catalog</Label>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={true}
                      className="w-full justify-between border border-gray-300 rounded-2xl bg-gray-50 shadow flex items-center px-3 py-4.5 cursor-not-allowed opacity-90 text-left"
                    >
                      <span className="text-sm font-medium text-gray-700 truncate">{formCatalogName || `Catalog ${formCatalogId}`}</span>
                    </Button>
                  </div>

                  {/* Product / Product Set Selection — one dropdown, same structure as Meta's:
                      Product Sets are listed together first, then Products, subdivided by the
                      set each one belongs to with a small subheader per set. */}
                  {formCatalogId && (
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-gray-700 flex items-center gap-2">
                        {renderDiffMark(["formCatalogId", "formProductId", "formProductSetId"])}
                        Product / Product Set
                      </Label>
                      <span className="text-xs text-gray-500 leading-relaxed block">
                        Pick individual products, or target a whole product set from this catalog instead.
                      </span>
                      <Popover
                        open={openFormProduct}
                        onOpenChange={(open) => {
                          setOpenFormProduct(open);
                          if (!open) setFormProductSearch("");
                        }}
                      >
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            disabled={loadingFormProducts || loadingFormProductSets}
                            className="w-full justify-between border border-gray-300 rounded-2xl bg-white shadow flex items-center hover:bg-white px-3 py-4.5"
                          >
                            {loadingFormProducts || loadingFormProductSets ? (
                              <div className="flex items-center gap-2">
                                <Loader className="h-4 w-4 animate-spin text-gray-400" />
                                <span className="text-sm text-gray-400">Loading products...</span>
                              </div>
                            ) : formProductSetId ? (
                              <span className="text-sm font-medium text-gray-900 truncate">
                                Product Set: {formProductSetName || formProductSetId}
                              </span>
                            ) : (
                              <div className="flex items-center gap-2 min-w-0 font-normal">
                                {activeFormProductImage && (
                                  <img
                                    src={activeFormProductImage}
                                    alt=""
                                    className="w-6 h-6 rounded-full object-cover shrink-0 border border-gray-100 font-normal"
                                  />
                                )}
                                <span className="text-sm font-medium text-gray-900 truncate">{selectedProductsLabel}</span>
                              </div>
                            )}
                            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent
                          className="min-w-[--radix-popover-trigger-width] w-auto !max-w-none p-0 rounded-xl bg-white border-gray-200 shadow-2xl animate-none"
                          align="start"
                          sideOffset={4}
                          side="bottom"
                          avoidCollisions={false}
                          style={{ minWidth: "var(--radix-popover-trigger-width)", width: "auto" }}
                        >
                          <div className="flex flex-col overflow-hidden rounded-xl bg-white text-gray-900">
                            <div className="mx-2 mt-2 mb-1 flex items-center rounded-2xl border border-gray-300 bg-white px-3 shadow">
                              <Search className="mr-2 h-4 w-4 shrink-0 opacity-50 text-gray-500" />
                              <input
                                type="text"
                                placeholder="Search products or product sets..."
                                value={formProductSearch}
                                onChange={(e) => setFormProductSearch(e.target.value)}
                                className="flex h-11 w-full bg-transparent py-3 text-sm outline-none placeholder:text-gray-400 text-gray-900 border-none focus:ring-0"
                              />
                            </div>
                            <div className="max-h-[420px] overflow-y-auto rounded-xl p-1">
                              {(() => {
                                const q = formProductSearch.trim().toLowerCase();
                                const matchesQuery = (name, id) => !q || (name || "").toLowerCase().includes(q) || String(id || "").toLowerCase().includes(q);

                                const filteredSets = formCatalogProductSets.filter((set) => matchesQuery(set.product_set_name, set.product_set_id));
                                const filteredGroups = formProductGroups
                                  .map((group) => ({
                                    ...group,
                                    products: group.products.filter((prod) => matchesQuery(prod.product_name, prod.product_id)),
                                  }))
                                  .filter((group) => group.products.length > 0);

                                if (filteredSets.length === 0 && filteredGroups.length === 0) {
                                  return (
                                    <div className="py-6 text-center text-xs text-gray-500">
                                      {formCatalogProductSets.length === 0 && formCatalogProducts.length === 0
                                        ? "No products or product sets in this catalog."
                                        : "No results."}
                                    </div>
                                  );
                                }

                                return (
                                  <div className="space-y-2">
                                    {filteredSets.length > 0 && (
                                      <div>
                                        <div className="sticky top-0 z-10 flex items-center justify-between rounded-lg bg-gray-200 px-2 py-1.5 text-xs font-semibold text-gray-600">
                                          <span>Product Sets</span>
                                          <span className="font-normal text-gray-500">{filteredSets.length}</span>
                                        </div>
                                        <div className="space-y-0.5 mt-1">
                                          {filteredSets.map((set) => {
                                            const isSelected = formProductSetId === set.product_set_id;
                                            return (
                                              <button
                                                type="button"
                                                key={set.product_set_id}
                                                onClick={() => {
                                                  if (isSelected) {
                                                    setFormProductSetId(null);
                                                    setFormProductSetName(null);
                                                  } else {
                                                    setFormProductSetId(set.product_set_id);
                                                    setFormProductSetName(set.product_set_name || `Product Set ${set.product_set_id}`);
                                                    setFormProductId([]);
                                                    setOpenFormProduct(false);
                                                  }
                                                }}
                                                className={cn(
                                                  "w-full text-left px-3 py-2 cursor-pointer rounded-xl transition-colors duration-150 hover:bg-gray-100 flex items-center gap-3",
                                                  isSelected ? "bg-gray-50 font-medium" : "",
                                                )}
                                              >
                                                <div className="flex-1 min-w-0">
                                                  <p className="text-sm font-semibold text-gray-900 truncate">{set.product_set_name}</p>
                                                  {typeof set.product_count === "number" && (
                                                    <p className="text-xs text-gray-400">{set.product_count} products</p>
                                                  )}
                                                </div>
                                                {isSelected && <Check className="w-4 h-4 shrink-0 text-black" />}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}

                                    {filteredGroups.length > 0 && (
                                      <div>
                                        <div className="sticky top-0 z-10 flex items-center justify-between rounded-lg bg-gray-200 px-2 py-1.5 text-xs font-semibold text-gray-600">
                                          <span>Products</span>
                                        </div>
                                        {filteredGroups.map((group) => (
                                          <div key={group.key} className="mt-1">
                                            {/* Small dividing row identifying which product set these products belong to */}
                                            <div className="flex items-center gap-2 px-2 py-1 mt-1">
                                              <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 truncate">
                                                {group.title}
                                              </span>
                                              <div className="flex-1 h-px bg-gray-100" />
                                            </div>
                                            <div className="space-y-0.5">
                                              {group.products.map((prod) => {
                                                const isSelected = Array.isArray(formProductId)
                                                  ? formProductId.includes(prod.product_id)
                                                  : formProductId === prod.product_id;
                                                return (
                                                  <button
                                                    type="button"
                                                    key={`${group.key}:${prod.product_id}`}
                                                    onClick={() => {
                                                      if (formProductSetId) {
                                                        setFormProductSetId(null);
                                                        setFormProductSetName(null);
                                                      }
                                                      setFormProductId((prev) => {
                                                        const current = Array.isArray(prev) ? prev : prev ? [prev] : [];
                                                        return current.includes(prod.product_id)
                                                          ? current.filter((id) => id !== prod.product_id)
                                                          : [...current, prod.product_id];
                                                      });
                                                    }}
                                                    className={cn(
                                                      "w-full text-left px-3 py-2 cursor-pointer rounded-xl transition-colors duration-150 hover:bg-gray-100 flex items-center gap-3",
                                                      isSelected ? "bg-gray-50 font-medium" : "",
                                                    )}
                                                  >
                                                    <div
                                                      className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${isSelected ? "bg-black border-black text-white" : "border-gray-200"}`}
                                                    >
                                                      {isSelected && <Check className="w-3 h-3 text-white" />}
                                                    </div>
                                                    {prod.image_url && (
                                                      <img
                                                        src={prod.image_url}
                                                        alt=""
                                                        className="w-6 h-6 rounded-full object-cover shrink-0 border border-gray-100"
                                                      />
                                                    )}
                                                    <div className="flex-1 min-w-0">
                                                      <p className="text-sm font-semibold text-gray-900 truncate">{prod.product_name}</p>
                                                      {prod.price && (
                                                        <p className="text-xs text-gray-400">
                                                          {prod.price} {prod.currency}
                                                        </p>
                                                      )}
                                                    </div>
                                                  </button>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>
                  )}
                </div>
              )}

              {/* Optional Section: Add Store & Product Information (Showcase) */}
              {isShoppingAdGroup && showStoreProductSelection && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex flex-col m-0 pt-1">
                      <Label className="flex items-center gap-2 font-semibold text-sm">
                        {renderDiffMark(["formStoreId", "formStoreProductId"])}
                        <Store className="w-4 h-4" />
                        Showcase Product Information
                      </Label>
                      <span className="text-xs text-gray-500 leading-relaxed">Select a showcase product to promote.</span>
                    </div>
                    <button
                      type="button"
                      onClick={forceRefreshStoreProducts}
                      disabled={loadingFormStoreProducts}
                      title="Refresh products"
                      className="p-1 text-gray-400 hover:text-gray-900 transition-colors disabled:opacity-50"
                    >
                      <RefreshCcw className={cn("w-3 h-3", loadingFormStoreProducts && "animate-spin")} />
                    </button>
                  </div>

                  {/* Showcase Product Selection */}
                  <div className="space-y-1">
                    <Popover
                      open={openFormStoreProduct}
                      onOpenChange={(open) => {
                        setOpenFormStoreProduct(open);
                        if (!open) setFormStoreProductSearch("");
                      }}
                    >
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          disabled={loadingFormStoreProducts}
                          className="w-full justify-between border border-gray-300 rounded-2xl bg-white shadow flex items-center hover:bg-white px-3 py-4.5"
                        >
                          {loadingFormStoreProducts ? (
                            <div className="flex items-center gap-2">
                              <Loader className="h-4 w-4 animate-spin text-gray-400" />
                              <span className="text-sm text-gray-400">Loading showcase products...</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 min-w-0 font-normal">
                              {activeFormStoreProductImage && (
                                <img
                                  src={activeFormStoreProductImage}
                                  alt=""
                                  className="w-6 h-6 rounded-full object-cover shrink-0 border border-gray-100 font-normal"
                                />
                              )}
                              <span className="text-sm font-medium text-gray-900 truncate">{selectedStoreProductsLabel}</span>
                            </div>
                          )}
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        className="min-w-[--radix-popover-trigger-width] w-auto !max-w-none p-0 rounded-xl bg-white border-gray-200 shadow-2xl animate-none"
                        align="start"
                        sideOffset={4}
                        side="bottom"
                        avoidCollisions={false}
                        style={{ minWidth: "var(--radix-popover-trigger-width)", width: "auto" }}
                      >
                        <div className="flex flex-col overflow-hidden rounded-xl bg-white text-gray-900">
                          <div className="mx-2 mt-2 mb-1 flex items-center rounded-2xl border border-gray-300 bg-white px-3 shadow">
                            <Search className="mr-2 h-4 w-4 shrink-0 opacity-50 text-gray-500" />
                            <input
                              type="text"
                              placeholder="Search showcase products..."
                              value={formStoreProductSearch}
                              onChange={(e) => setFormStoreProductSearch(e.target.value)}
                              className="flex h-11 w-full bg-transparent py-3 text-sm outline-none placeholder:text-gray-400 text-gray-900 border-none focus:ring-0"
                            />
                          </div>
                          <div className="max-h-[360px] overflow-y-auto rounded-xl p-1">
                            {(() => {
                              const filtered = formStoreProducts.filter((prod) => {
                                const name = (prod.title || "").toLowerCase();
                                const id = String(prod.item_group_id || "").toLowerCase();
                                const q = formStoreProductSearch.toLowerCase();
                                return name.includes(q) || id.includes(q);
                              });
                              if (filtered.length === 0) {
                                return (
                                  <div className="py-6 text-center text-xs text-gray-500">
                                    {formStoreProducts.length === 0 ? "No showcase products found." : "No results."}
                                  </div>
                                );
                              }
                              return (
                                <div className="space-y-0.5">
                                  {filtered.map((prod) => (
                                    <button
                                      type="button"
                                      key={prod.item_group_id}
                                      onClick={() => {
                                        setFormStoreProductId((prev) => {
                                          const current = Array.isArray(prev) ? prev : prev ? [prev] : [];
                                          const isSelected = current.includes(prod.item_group_id);
                                          if (isSelected) {
                                            if (current.length <= 1) {
                                              setFormStoreProductName(null);
                                            }
                                          } else {
                                            setFormStoreProductName(prod.title || null);
                                          }
                                          return isSelected ? current.filter((id) => id !== prod.item_group_id) : [...current, prod.item_group_id];
                                        });
                                        if (prod.store_id) {
                                          setFormStoreId(prod.store_id);
                                        }
                                      }}
                                      className={cn(
                                        "w-full text-left px-3 py-2 cursor-pointer rounded-xl transition-colors duration-150 hover:bg-gray-100 flex items-center gap-3",
                                        (
                                          Array.isArray(formStoreProductId)
                                            ? formStoreProductId.includes(prod.item_group_id)
                                            : formStoreProductId === prod.item_group_id
                                        )
                                          ? "bg-gray-50 font-medium"
                                          : "",
                                      )}
                                    >
                                      <div
                                        className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${(Array.isArray(formStoreProductId) ? formStoreProductId.includes(prod.item_group_id) : formStoreProductId === prod.item_group_id) ? "bg-black border-black text-white" : "border-gray-200"}`}
                                      >
                                        {(Array.isArray(formStoreProductId)
                                          ? formStoreProductId.includes(prod.item_group_id)
                                          : formStoreProductId === prod.item_group_id) && <Check className="w-3 h-3 text-white" />}
                                      </div>
                                      {prod.product_image_url && (
                                        <img
                                          src={prod.product_image_url}
                                          alt=""
                                          className="w-6 h-6 rounded-full object-cover shrink-0 border border-gray-100"
                                        />
                                      )}
                                      <div className="flex-1 min-w-0">
                                        <p className="text-sm font-semibold text-gray-900 truncate">{prod.title}</p>
                                        {prod.min_price && (
                                          <p className="text-xs text-gray-400">
                                            {prod.min_price} {prod.currency}
                                          </p>
                                        )}
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>
              )}

              {/* 6. Image ads */}
              {showImageMusicPicker && (
                <TikTokMusicPicker advertiserId={selectedAdvertiser} value={imageAdMusic} onChange={setImageAdMusic} />
              )}

              {/* 7. Media Section or Spark Info Card */}
              {adType !== "SPARK" && <div>{uploadMediaSection}</div>}

              {/* Submit Button */}
              <div className="space-y-4">
                <div className="space-y-1">
                  <Button
                    type="submit"
                    disabled={isQueueingJobs || publishDisabled}
                    className="w-full h-12 bg-neutral-950 hover:bg-blue-700 text-white rounded-2xl font-semibold transition-all duration-150"
                  >
                    {isQueueingJobs ? (
                      <div className="flex items-center justify-center gap-2">
                        <Loader className="w-5 h-5 animate-spin" />
                        Publishing Ads...
                      </div>
                    ) : (
                      "Publish Ads"
                    )}
                  </Button>

                  {isImageAdsNowhere && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      {imageAdsNowhereMessage}
                    </div>
                  )}

                  {showImageAdTargets && !isImageAdsNowhere && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Image ads are not supported in {imageAdTargets.filter((t) => !t.supported).map((t) => t.name).join(", ")}
                    </div>
                  )}

                  {isImageMusicMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please select a music track for your image ads
                    </div>
                  )}

                  {hasDuplicateTexts && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Duplicate values found in your text fields — this can lead to errors when making ads. Please remove duplicates before publishing.
                    </div>
                  )}

                  {hasTextTooLong && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Ad text cannot exceed 100 characters
                    </div>
                  )}

                  {hasSelectedFilesUngrouped && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      You have selected files. Group or unselect them before publishing
                    </div>
                  )}

                  {isCtaMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please select at least one CTA
                    </div>
                  )}

                  {isWebsiteUrlMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please provide a link URL
                    </div>
                  )}

                  {isWebsiteUrlInvalidScheme && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Link (URL) must start with https://
                    </div>
                  )}

                  {isWebsiteUrlInvalidDomain && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please provide a valid Link (URL)
                    </div>
                  )}

                  {isInstantPageMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please enter an Instant Page ID
                    </div>
                  )}

                  {isInstantPageInvalid && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Instant Page ID must be a valid integer
                    </div>
                  )}

                  {isStoreMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please select a store
                    </div>
                  )}

                  {isShowcaseProductMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please select a showcase product
                    </div>
                  )}

                  {isCatalogProductMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please select a product or product set from the catalog
                    </div>
                  )}

                  {!hasPublishBlockingIssueBeforeIdentity && isIdentityMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      {adType === "NORMAL"
                        ? "Please select a TikTok Identity to publish ads"
                        : "Please select an account to Promote From to publish ads"}
                    </div>
                  )}

                  {!hasPublishBlockingIssueBeforeIdentity && !isIdentityMissing && isDuplicatedAdGroupNameMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please enter a name for the duplicated ad group
                    </div>
                  )}

                  {!hasPublishBlockingIssueBeforeIdentity && !isIdentityMissing && !isDuplicatedAdGroupNameMissing && isAdGroupMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please select an ad group to post to
                    </div>
                  )}

                  {!hasPublishBlockingIssueBeforeIdentity && !isIdentityMissing && !isDuplicatedAdGroupNameMissing && !isAdGroupMissing && isAdvertiserMissing && (
                    <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                      Please select an advertiser account to publish ads
                    </div>
                  )}

                  {!publishDisabled &&
                    adType !== "SPARK" &&
                    !hasAdNameFormulaConfigured &&
                    adName === "Ad Generated Through Blip" && (
                      <div className="text-xs text-orange-700 text-left p-2 bg-orange-50 border border-orange-200 rounded-xl">
                        Your ads will be named "Ad Generated Through Blip" since no ad name formula is set.{" "}
                        <button
                          type="button"
                          className="underline decoration-gray-400 text-orange-900 font-medium"
                          onClick={() => document.getElementById("adName")?.scrollIntoView({ behavior: "smooth", block: "center" })}
                        >
                          Set ad name
                        </button>
                      </div>
                    )}
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <Label className="text-sm font-medium inline-flex items-center gap-1">
                        {renderDiffMark("launchPaused")}
                        <span>Ad Status:</span>
                      </Label>

                      <RadioGroup
                        value={launchPaused ? "paused" : "active"}
                        onValueChange={(value) => setLaunchPaused(value === "paused")}
                        disabled={isQueueingJobs}
                        className="flex items-center space-x-2"
                      >
                        <div
                          className={cn(
                            "flex items-center space-x-2 p-2 rounded-xl transition-colors duration-150",
                            !launchPaused ? "bg-green-50 border border-green-300" : "border border-transparent",
                          )}
                        >
                          <RadioGroupItem
                            value="active"
                            id="statusActive"
                            className="focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=checked]:border-green-500 data-[state=checked]:text-green-500 [&[data-state=checked]_svg_circle]:fill-green-500"
                          />
                          <Label
                            htmlFor="statusActive"
                            className={cn("text-sm font-medium leading-none cursor-pointer", !launchPaused ? "text-green-600" : "text-gray-600")}
                          >
                            Active
                          </Label>
                        </div>

                        <div
                          className={cn(
                            "flex items-center space-x-2 p-2 rounded-xl transition-colors duration-150",
                            launchPaused ? "bg-red-50 border border-red-300" : "border border-transparent",
                          )}
                        >
                          <RadioGroupItem
                            value="paused"
                            id="statusPaused"
                            className="focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=checked]:border-red-500 data-[state=checked]:text-red-500 [&[data-state=checked]_svg_circle]:fill-red-500"
                          />
                          <Label
                            htmlFor="statusPaused"
                            className={cn("text-sm font-medium leading-none cursor-pointer", launchPaused ? "text-red-600" : "text-gray-600")}
                          >
                            Paused
                          </Label>
                        </div>
                      </RadioGroup>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div
                    className={cn(
                      "flex items-center space-x-2 rounded-xl transition-colors duration-150",
                      (adType === "SPARK" || areAllSelectedAdGroupsShopping) && "opacity-50",
                    )}
                  >
                    <Checkbox
                      id="discloseAiMedia"
                      checked={discloseAiMedia}
                      onCheckedChange={(checked) => setDiscloseAiMedia(Boolean(checked))}
                      disabled={adType === "SPARK" || areAllSelectedAdGroupsShopping}
                      className="rounded-md focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                    <Label
                      htmlFor="discloseAiMedia"
                      className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                    >
                      Disclose AI Media
                    </Label>
                  </div>

                  <div className="flex items-center space-x-2 rounded-xl transition-colors duration-150">
                    <Checkbox
                      id="preserveMedia"
                      checked={preserveMedia}
                      onCheckedChange={setPreserveMedia}
                      className="rounded-md focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                    <Label
                      htmlFor="preserveMedia"
                      className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                    >
                      Don't clear media after publishing ads
                    </Label>
                  </div>
                </div>

                <div
                  className={cn(
                    "flex items-center space-x-2 rounded-xl transition-colors duration-150",
                    creativeAuthorizedDisabled && "opacity-50",
                  )}
                >
                  <Checkbox
                    id="creativeAuthorized"
                    checked={creativeAuthorized}
                    onCheckedChange={(checked) => setCreativeAuthorized(Boolean(checked))}
                    disabled={creativeAuthorizedDisabled}
                    className="rounded-md focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0"
                  />
                  <Label
                    htmlFor="creativeAuthorized"
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                  >
                    Authorize ad & performance data for TikTok Top Ads
                  </Label>
                </div>
              </div>
            </div>
            </>
            )}
          </CardContent>
        </Card>

        <FolderPickerOverlay
          show={showFolderInput}
          linkValue={folderLinkValue}
          setLinkValue={setFolderLinkValue}
          onImport={handleImportFromFolder}
          onCancel={() => setShowFolderInput(false)}
          isImporting={isImportingFolder}
        />

        {/* FLOATING VARIANT PICKER BAR AT BOTTOM */}
        {variants.length > 1 && (
          <TooltipProvider delayDuration={0}>
            <div className="fixed bottom-6 left-1/2 z-40 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-2 rounded-full border border-black bg-black px-2 py-2 text-white shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300">
              <ScrollArea type="always" className={cn("rounded-full", shouldScrollVariantPicker && "w-[34rem] max-w-[calc(100vw-9rem)] pb-2")}>
                <div className="flex w-max items-center gap-1 pr-1">
                  {variants.map((variant) => {
                    const isActive = variant.id === activeVariantId;
                    const assignedCount = countFilesForVariant(variant.id);

                    return (
                      <div key={variant.id} className="group flex shrink-0 items-center">
                        <button
                          type="button"
                          onClick={() => switchVariant(variant.id)}
                          className={cn(
                            "flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2.5 text-sm transition",
                            isActive ? "bg-zinc-700 text-white" : "text-white/75 hover:bg-white/10 hover:text-white",
                          )}
                        >
                          <VariantDot variantId={variant.id} variants={variants} />
                          <span className="whitespace-nowrap">{variant.name}</span>
                          <span className={cn("text-xs whitespace-nowrap", isActive ? "text-white/70" : "text-white/55")}>
                            · {assignedCount} ad{assignedCount !== 1 ? "s" : ""}
                          </span>
                        </button>
                        {variant.id !== "default" && (
                          <button
                            type="button"
                            onClick={() => handleDeleteVariant(variant.id)}
                            className="ml-0.5 rounded-full p-1 text-white/60 opacity-0 transition group-hover:opacity-100 hover:bg-white/10 hover:text-white"
                            title="Delete variant"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </ScrollArea>
              <div className="flex shrink-0 items-center gap-1 border-l border-white/50 pl-2">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={handleAddVariant}
                      className="rounded-full p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Add variant</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => setShowDeleteAllVariantsDialog(true)}
                      className="rounded-full p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
                    >
                      <Trash className="h-4 w-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Delete all variants</TooltipContent>
                </Tooltip>
              </div>
            </div>
          </TooltipProvider>
        )}
      </form>

      {showDeleteAllVariantsDialog && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/30" onClick={() => setShowDeleteAllVariantsDialog(false)} />
          <div
            className="relative w-[min(26rem,calc(100vw-2rem))] rounded-[32px] border border-gray-200 bg-white p-6 shadow-xl"
            style={{ animation: "templateBtnIn 0.2s ease-out forwards" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-2">
              <h3 className="text-lg font-semibold">Delete all variants?</h3>
              <p className="text-sm text-gray-500">This will remove every variant and move all assignments back to Default.</p>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Button type="button" variant="outline" className="w-full rounded-xl" onClick={() => setShowDeleteAllVariantsDialog(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="w-full rounded-xl"
                onClick={() => {
                  setShowDeleteAllVariantsDialog(false);
                  handleDeleteAllVariants();
                }}
              >
                Delete All Variants
              </Button>
            </div>
          </div>
        </div>
      )}

      {showSaveNewDialog && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/30"
            onClick={() => {
              setShowSaveNewDialog(false);
              setNewTemplateNameInput("");
            }}
          />
          <div
            className="relative bg-white rounded-2xl shadow-xl border border-gray-200 w-[400px] p-6 space-y-4"
            style={{ animation: "templateBtnIn 0.2s ease-out forwards" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-2">
              <h3 className="text-lg font-semibold">Save Ad Text Template</h3>
              <p className="text-sm text-gray-500 mt-1">Give your new copy template a name.</p>
              <Input
                type="text"
                placeholder="Template name (e.g. Summer Text)..."
                value={newTemplateNameInput}
                onChange={(e) => setNewTemplateNameInput(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 mt-2"
                autoFocus
              />
              {newTemplateNameInput.trim() && copyTemplates && copyTemplates[newTemplateNameInput.trim()] && (
                <p className="text-xs text-red-500 mt-1">This template name already exists</p>
              )}
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Button
                variant="outline"
                className="rounded-xl"
                onClick={() => {
                  setShowSaveNewDialog(false);
                  setNewTemplateNameInput("");
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!newTemplateNameInput.trim() || isSavingNew || !!(copyTemplates && copyTemplates[newTemplateNameInput.trim()])}
                className="bg-blue-600 text-white rounded-xl hover:bg-blue-700 min-w-[80px] disabled:opacity-50"
                onClick={handleSaveAsNewTemplate}
              >
                {isSavingNew ? <Loader className="h-4 w-4 animate-spin mr-1" /> : null}
                Save Template
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function FolderPickerOverlay({ show, linkValue, setLinkValue, onImport, onCancel, isImporting }) {
  if (!show) return null;
  return (
    <div
      className="fixed left-1/2 transform -translate-x-1/2 z-[2147483647] bg-white rounded-lg shadow-lg border border-gray-200 p-4 w-[500px]"
      style={{
        top: "max(20px, calc(50vh - 380px))", // Positions it above center where picker usually appears, capped at 20px from top
      }}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm text-gray-900">Quick Navigate to Folder</h3>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} className="h-6 w-6 p-0 rounded-full hover:bg-gray-100">
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="flex gap-2">
          <Input
            type="text"
            placeholder="Paste Google Drive folder or file link here"
            value={linkValue}
            onChange={(e) => setLinkValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onImport();
              }
            }}
            className="flex-1 border border-gray-200 focus:ring-black focus:border-black rounded-lg text-sm px-3 py-2 h-9"
          />
          <Button
            type="button"
            onClick={onImport}
            disabled={!linkValue || isImporting}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-4 text-sm h-9 flex items-center justify-center min-w-[70px] disabled:opacity-50"
          >
            {isImporting ? (
              <>
                <Loader className="h-4 w-4 mr-2 animate-spin" />
                Opening...
              </>
            ) : (
              "Open"
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
