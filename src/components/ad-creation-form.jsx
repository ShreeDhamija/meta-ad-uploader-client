"use client";

import { SavedLinkSelector, useSortPreference } from "./settings/LinkParameters";
import { UtmTemplateSelector } from "./UtmTemplatePicker";
import { validTemplateLinkPairs, templateForLink, sortTemplates } from "./settings/TemplateLinkSync";
import { getAdSetAdvancedSettingsError } from "@/components/ad-account-settings";
import DesktopIcon from "@/assets/Desktop.webp";
import DropboxIcon from "@/assets/Dropbox.png";
import CsvFileIcon from "@/assets/csv-file.png";
import DraftFolderIcon from "@/assets/icons/BlueFolder.svg";
import FrameIcon from "@/assets/icons/Frame.webp";
import IGColorIcon from "@/assets/icons/IGColor.webp";
import MetaIcon from "@/assets/icons/MetaTag.svg";
import CheckIcon from "@/assets/icons/check.svg?react";
import CogIcon from "@/assets/icons/cog.svg?react";
import CTAIcon from "@/assets/icons/cta.svg?react";
import FacebookIcon from "@/assets/icons/fb.svg?react";
import TemplateIcon from "@/assets/icons/file.svg?react";
import InstagramIcon from "@/assets/icons/ig.svg?react";
import LabelIcon from "@/assets/icons/label.svg?react";
import LinkIcon from "@/assets/icons/link.svg?react";
import PartialSuccess from "@/assets/icons/partialsuccess.svg?react";
import ConfigIcon from "@/assets/icons/plus.svg?react";
import QueueIcon from "@/assets/icons/queue.svg?react";
import RocketIcon2 from "@/assets/icons/rocket.svg?react";
import UploadIcon from "@/assets/icons/upload.svg?react";
import DraftsModal from "@/components/DraftsModal";
import FacebookReauthDialog from "@/components/FacebookReauthDialog";
import PageBackedInstagramDialog, { attachInstagramToPage, pageHasNoInstagram } from "@/components/PageBackedInstagramDialog";
import FlexAdsImportModal from "@/components/FlexAdsImportModal";
import FrameioPickerModal from "@/components/FrameioPickerModal";
import MetaMediaLibraryModal from "@/components/MetaMediaLibraryModal";
import PostSelectorInline from "@/components/PostIDSelector";
import PixelTracking from "@/components/settings/PixelTracking";
import ShopDestinationSelector from "@/components/shop-destination-selector";
import VariantOverview from "@/components/variant-overview";
import ReorderAdNameParts from "@/components/ui/ReorderAdNameParts";
import ScheduleDateTimePicker from "@/components/ui/ScheduleDateTimePicker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/lib/AuthContext";
import { CTA_OPTIONS } from "@/lib/ctaOptions";
import usePartnershipAdPartners from "@/lib/usePartnershipAdPartners";
import { deleteCopyTemplates } from "@/lib/deleteCopyTemplate";
import { cleanupPublishedDraftMedia, createDraftShareUrl, listDrafts, refreshDraftMediaUrl } from "@/lib/draftApi";
import { resizeOversizedImages } from "@/lib/resizeOversizedImage";
import { saveCopyTemplate } from "@/lib/saveCopyTemplate";
import { saveSettings } from "@/lib/saveSettings";
import useGlobalSettings from "@/lib/useGlobalSettings";
import { useIntercom } from "@/lib/useIntercom";
import { cn } from "@/lib/utils";
import axios from "axios";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Ban,
  BicepsFlexed,
  Check,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleX,
  Clock,
  CloudUpload,
  Eye,
  FileText,
  Info,
  Link2,
  Loader,
  Phone,
  Plus,
  RefreshCcw,
  RotateCcw,
  Save,
  Trash2,
  Type,
  Upload,
  Users,
  X,
} from "lucide-react";
import pLimit from "p-limit";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDropzone } from "react-dropzone";
import { useNavigate } from "react-router-dom";
import TextareaAutosize from "react-textarea-autosize";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";
const API_BASE_URL = import.meta.env.VITE_API_URL || "https://api.withblip.com";
const NOOP = () => { };
const META_AD_CREATION_ACTION_REQUIRED = "META_AD_CREATION_ACTION_REQUIRED";
// Previous copy: "Meta requires you to take certain steps to continue ad creation"
const META_ACTION_REQUIRED_MESSAGE = "Meta requires you to verify your identity to confirm ad creation";
const LEGACY_TEMPLATE_AD_NAME_USER_ID = "929470643071391";
const PIXEL_TRACKING_FORM_ALLOWED_USER_IDS = ["10236978990363167", "10234447959963619", "10162737276661695", "10165258246808665", "10163704737102804", "28883613861256118", "10235270203720983"];
const INSTANT_EXPERIENCE_USER_IDS = ["10236978990363167", "2901368380250453"];
const PROMO_CODE_USER_IDS = ["10236978990363167", "10237991305022107", "25691565587159361", "28974252478935316"];
const LOWERCASE_FILE_NAME_FORMULA_USER_IDS = ["27431350269900471"];
const AD_SET_NAME_VARIABLE_TEAM_IDS = ["team_1777190523537_hmh1srk8j", "team_1787061148847_j1tmrxprb"];
const PER_AD_SET_NAME_PLACEHOLDER = "__BLIP_PER_AD_SET_NAME__";
const EMPTY_PIXEL_TRACKING_OVERRIDE = {
  websitePixelId: null,
  offlineDatasetId: null,
};

// Staging gate — used to hide work-in-progress UI (currently: the
// "View Top Creatives for Flexible Ads" trigger). Mirrors the pattern in
// pages/Login.jsx: prefer the env var, but fall back to a URL substring
// check so the gate still works on staging deploys with missing env vars
const IS_STAGING =
  import.meta.env.VITE_ENV === "staging" ||
  import.meta.env.VITE_ENV === "dev" ||
  API_BASE_URL.includes("staging") ||
  API_BASE_URL.includes("dev") ||
  (typeof window !== "undefined" &&
    (window.location.hostname.includes("staging.withblip.com") || window.location.hostname.includes("dev.withblip.com")));
const SHOW_DRAFT_UPDATE = false;
const PRE_JOB_RESIZE_TIMEOUT_MS = 2 * 60 * 1000;
const DUPLICATE_AD_SET_TIMEOUT_MS = 90 * 1000;
const META_UNSUPPORTED_TEXT_SEPARATOR_PATTERN = /[\u2028\u2029]/;
const META_UNSUPPORTED_TEXT_SEPARATOR_GLOBAL_PATTERN = /[\u2028\u2029]/g;
const DOMAIN_LINK_PATTERN = /^(?:https?:\/\/)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::\d{1,5})?(?:[/?#]\S*)?$/i;

const isValidDomainLink = (value) => DOMAIN_LINK_PATTERN.test(value.trim());

function sanitizeMetaAdTextOptions(values) {
  const hasUnsupportedSeparator = values.some((value) => typeof value === "string" && META_UNSUPPORTED_TEXT_SEPARATOR_PATTERN.test(value));

  if (!hasUnsupportedSeparator) return values;

  return values.map((value) => (typeof value === "string" ? value.replace(META_UNSUPPORTED_TEXT_SEPARATOR_GLOBAL_PATTERN, " ") : value));
}

function createTimeoutError(message) {
  const error = new Error(message);
  error.name = "TimeoutError";
  return error;
}

function withTimeout(promise, timeoutMs, timeoutMessage, signal) {
  let timeoutId;
  let abortHandler;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(createTimeoutError(timeoutMessage));
    }, timeoutMs);
  });

  const abortPromise = signal
    ? new Promise((_, reject) => {
      if (signal.aborted) {
        reject(new DOMException("Job cancelled. Some Ads might still have been made.", "AbortError"));
        return;
      }

      abortHandler = () => {
        reject(new DOMException("Job cancelled. Some Ads might still have been made.", "AbortError"));
      };
      signal.addEventListener("abort", abortHandler, { once: true });
    })
    : null;

  return Promise.race(abortPromise ? [promise, timeoutPromise, abortPromise] : [promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId);
    if (signal && abortHandler) {
      signal.removeEventListener("abort", abortHandler);
    }
  });
}

async function duplicateAdSetRequest(adSetId, campaignId, adAccountId, adSetName, signal = null, settings = null) {
  const response = await axios.post(
    `${API_BASE_URL}/auth/duplicate-adset`,
    { adSetId, campaignId, adAccountId, newAdSetName: adSetName, ...(settings ? { settings } : {}) },
    { withCredentials: true, signal, timeout: DUPLICATE_AD_SET_TIMEOUT_MS },
  );
  return response.data.copied_adset_id;
}

async function prepareSharedAdSetJobs({ jobs, defaultSnapshot, enabled, duplicate, signal }) {
  const newAdSetJobs = jobs.filter((job) => job.formData.duplicateAdSet);
  if (!enabled || newAdSetJobs.length === 0) return { jobs, createdAdSet: null };

  // Take a private copy before the first await. Default need not have an ad job.
  const defaults = structuredClone(defaultSnapshot || {});
  const setupIssue = getAdSetSetupIssue(defaults);
  if (setupIssue) throw new Error(setupIssue.message);
  const campaignId = defaults.selectedCampaign?.[0];
  if (!defaults.duplicateAdSet || !campaignId || !defaults.selectedAdAccount) {
    throw new Error("Configure the new ad set in Default, or choose ‘Create new ad set in each variant’ in Default.");
  }
  if ((defaults.newAdSetName || "").length > 400) throw new Error("The new ad set name in Default must be 400 characters or fewer.");
  const name = (defaults.newAdSetName || "").trim();
  if (!name) throw new Error("Enter the new ad set name in Default.");
  const settings = defaults.newAdSetSettings;
  if (settings && (settings.sourceAdSetId !== defaults.duplicateAdSet ||
    settings.campaignId !== campaignId || settings.adAccountId !== defaults.selectedAdAccount)) {
    throw new Error("Default’s edited ad set settings belong to another selection. Reopen Edit setup.");
  }
  for (const job of newAdSetJobs) {
    const form = job.formData;
    if (form.selectedAdAccount !== defaults.selectedAdAccount ||
      form.selectedCampaign?.length !== 1 || form.selectedCampaign[0] !== campaignId ||
      form.duplicateAdSet !== defaults.duplicateAdSet) {
      throw new Error(`${job.variantName}: select the same campaign and source ad set as Default, or choose ‘Create new ad set in each variant’ in Default.`);
    }
  }
  const source = defaults.adSets?.find((adSet) => adSet.id === defaults.duplicateAdSet);
  if (!source) throw new Error("Refresh Default’s ad sets and select the source ad set again.");

  const changes = settings?.changes;
  const overrides = changes && (Object.keys(changes).length || (settings.defaults?.minimumSpendAvailability && settings.defaults?.spendLimits?.min?.value)) ? {
    ...changes,
    ...(changes.budgetAmount !== undefined ? { budgetMode: settings.defaults?.budget?.mode } : {}),
  } : null;
  const endTime = changes?.endTime ?? settings?.defaults?.endTime ?? source.end_time;
  const startTime = changes?.startTime ?? settings?.defaults?.startTime ?? source.start_time;
  if (signal?.aborted) throw new DOMException("Shared ad set creation cancelled.", "AbortError");
  const newAdSetId = await duplicate(defaults.duplicateAdSet, campaignId, defaults.selectedAdAccount, name, signal, overrides);
  if (signal?.aborted) throw new DOMException("Shared ad set creation cancelled.", "AbortError");
  if (typeof newAdSetId !== "string" || !newAdSetId.trim()) {
    throw new Error("No new ad set ID was returned. Check Ads Manager before trying again.");
  }
  const createdAdSet = {
    ...source,
    id: newAdSetId,
    name,
    campaignId,
    ...(endTime !== undefined ? { end_time: endTime || null } : {}),
    ...(startTime !== undefined ? { start_time: startTime || null } : {}),
    totalAds: 0,
    spend: 0,
  };
  return {
    createdAdSet,
    sourceAdSetId: defaults.duplicateAdSet,
    jobs: jobs.map((job) => {
      if (!job.formData.duplicateAdSet) return job;
      const form = job.formData;
      return {
        ...job,
        formData: {
          ...form,
          selectedAdSets: [newAdSetId],
          duplicateAdSet: "",
          newAdSetName: "",
          newAdSetSettings: null,
          adSetDisplayName: name,
          adSets: [...(form.adSets || []).filter((adSet) => adSet.id !== newAdSetId), structuredClone(createdAdSet)],
          adNameFormulaV2: form.adNameFormulaV2 ? { ...form.adNameFormulaV2, adSetNameContext: name } : null,
        },
      };
    }),
  };
}

function formatAdSetEndTime(endTime) {
  const date = new Date(endTime);
  if (Number.isNaN(date.getTime())) return endTime;

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getAdSetSetupIssue({ duplicateAdSet, newAdSetSettings } = {}) {
  if (!duplicateAdSet || newAdSetSettings?.sourceAdSetId !== duplicateAdSet) return null;
  const advancedError = getAdSetAdvancedSettingsError(newAdSetSettings);
  if (advancedError) return { type: "setup", message: advancedError };
  const targeting = newAdSetSettings.defaults?.targeting;
  if (Number(targeting?.targeting_automation?.advantage_audience) !== 1) return null;
  const changes = newAdSetSettings.changes || {};
  const minAge = Number(changes.ageMin ?? targeting.age_min ?? targeting.age_range?.[0] ?? 18);
  const maxAge = Number(changes.ageMax ?? targeting.age_max ?? targeting.age_range?.[1] ?? 65);
  if (minAge > 25) return { type: "age", message: "This ad set uses Advantage+ audience. Lower the minimum age to 25 or below in Edit setup to publish." };
  if (!Number.isInteger(minAge) || minAge < 18) return { type: "age", message: "Set the minimum age to a whole number from 18 to 25 in Edit setup to publish." };
  if (maxAge !== 65) return { type: "age", message: "This ad set uses Advantage+ audience. Set the maximum age to 65 in Edit setup to publish." };
  return null;
}

function getAdSetTimingIssue({ selectedAdSets = [], duplicateAdSet, adSets = [], adScheduleStartTime, adScheduleEndTime, newAdSetSettings }) {
  const setupIssue = getAdSetSetupIssue({ duplicateAdSet, newAdSetSettings });
  if (setupIssue) return setupIssue;
  const selectedIds = duplicateAdSet ? [duplicateAdSet] : selectedAdSets;

  // Meta rejects ads whose schedule starts before the ad set starts (subcode 3858350).
  const scheduledStartTime = adScheduleStartTime ? new Date(adScheduleStartTime).getTime() : NaN;
  if (Number.isFinite(scheduledStartTime)) {
    const adSetStartingAfterAds = selectedIds
      .map((id) => adSets.find((adSet) => adSet.id === id))
      .map((adSet) => duplicateAdSet && newAdSetSettings?.sourceAdSetId === duplicateAdSet
        ? { ...adSet, start_time: newAdSetSettings.changes?.startTime ?? newAdSetSettings.defaults?.startTime ?? adSet?.start_time }
        : adSet)
      .map((adSet) => ({ adSet, startTime: adSet?.start_time ? new Date(adSet.start_time).getTime() : NaN }))
      .filter(({ startTime }) => Number.isFinite(startTime))
      .sort((a, b) => b.startTime - a.startTime)
      .find(({ startTime }) => scheduledStartTime < startTime);
    if (adSetStartingAfterAds) {
      return {
        type: "schedule-before-ad-set",
        message: `The ads start date is before the ad sets start date (${formatAdSetEndTime(adSetStartingAfterAds.adSet.start_time)}). Change the ad schedule to publish ads`,
      };
    }
  }
  const selectedAdSetsWithEndTime = selectedIds
    .map((id) => adSets.find((adSet) => adSet.id === id))
    .map((adSet) => duplicateAdSet && newAdSetSettings?.sourceAdSetId === duplicateAdSet
      ? { ...adSet, end_time: newAdSetSettings.changes?.endTime ?? newAdSetSettings.defaults?.endTime ?? adSet?.end_time }
      : adSet)
    .filter((adSet) => adSet?.end_time)
    .map((adSet) => ({
      adSet,
      endTime: new Date(adSet.end_time).getTime(),
    }))
    .filter(({ endTime }) => Number.isFinite(endTime))
    .sort((a, b) => a.endTime - b.endTime);

  const endedAdSet = selectedAdSetsWithEndTime.find(({ endTime }) => endTime <= Date.now());
  if (endedAdSet) {
    return {
      type: "ended",
      message: `Ad set end date is ${formatAdSetEndTime(endedAdSet.adSet.end_time)}, it has already ended. ${duplicateAdSet ? "Choose a new end date in Edit setup" : "Select a different ad set"}`,
    };
  }

  const scheduledEndTime = adScheduleEndTime ? new Date(adScheduleEndTime).getTime() : NaN;
  const adSetEndingBeforeAds = Number.isFinite(scheduledEndTime) ? selectedAdSetsWithEndTime.find(({ endTime }) => scheduledEndTime > endTime) : null;

  if (adSetEndingBeforeAds) {
    return {
      type: "schedule-after-ad-set",
      message: "The ads end date is after the ad sets end date. Change the ad schedule to publish ads",
    };
  }

  return null;
}

const OneDriveIcon = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#0364B8" d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z"/></svg>',
)}`;

const ONEDRIVE_PICKER_WINDOW_NAME = "blip-onedrive-picker";
const ONEDRIVE_PICKER_EXTENSIONS = [".jpg", ".jpeg", ".png", ".gif", ".mp4", ".mov", ".webm"];
const ONEDRIVE_PICKER_IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".gif"];

// The picker page is hosted by Microsoft: SharePoint for work/school accounts,
// onedrive.live.com for personal accounts.
const isTrustedOneDriveOrigin = (origin) => {
  try {
    const { protocol, hostname } = new URL(origin);
    const host = hostname.toLowerCase();
    return (
      protocol === "https:" &&
      (host.endsWith(".sharepoint.com") || host === "onedrive.live.com" || host.endsWith(".live.com") || host === "onedrive.com" || host.endsWith(".onedrive.com"))
    );
  } catch {
    return false;
  }
};

const createOneDriveClientError = (message, code) => Object.assign(new Error(message), { code });

async function fetchOneDriveJson(path, options = {}) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    credentials: "include",
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `OneDrive request failed (${res.status})`), { code: data.code, status: res.status });
  return data;
}

// Runs Blip's server-side Microsoft sign-in inside the already-open picker window,
// so no second popup (which the browser would block) is needed.
function runOneDriveAuthInWindow(win, intent) {
  return new Promise((resolve, reject) => {
    const attemptId = uuidv4();
    const apiOrigin = new URL(API_BASE_URL).origin;
    let settled = false;
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("message", onMessage);
      clearInterval(closedPoll);
      clearTimeout(timeoutId);
      settle(value);
    };
    const onMessage = (event) => {
      if (event.origin !== apiOrigin || event.source !== win) return;
      const data = event.data || {};
      if (data.type !== "onedrive-auth-result" || data.attemptId !== attemptId) return;
      if (data.success) finish(resolve, data);
      else finish(reject, createOneDriveClientError(data.error || "OneDrive sign-in failed", data.code));
    };
    const closedPoll = setInterval(() => {
      if (win.closed) finish(reject, createOneDriveClientError("OneDrive sign-in was cancelled", "onedrive_cancelled"));
    }, 500);
    const timeoutId = setTimeout(
      () => finish(reject, createOneDriveClientError("OneDrive sign-in timed out. Please try again.", "onedrive_timeout")),
      5 * 60 * 1000,
    );
    window.addEventListener("message", onMessage);

    const params = new URLSearchParams({ popup: "true", keepOpen: "true", attempt: attemptId });
    if (intent === "picker") params.set("intent", "picker");
    win.location.href = `${API_BASE_URL}/auth/onedrive?${params.toString()}`;
  });
}

// Console trace of where a OneDrive video's dimensions came from during placement analysis.
function logOneDriveVideoDimensions(file, source, width, height, ratio = width && height ? width / height : null) {
  console.log(`[OneDrive] Video dimensions for "${file.name}":`, {
    source,
    width,
    height,
    aspectRatio: ratio ? Number(ratio.toFixed(4)) : null,
  });
}

// Reads a video's real dimensions with the browser's own decoder. Resolves null
// (never a guessed ratio) when the browser cannot load the metadata.
function readVideoAspectRatioFromUrl(url, timeoutMs = 20000) {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    let settled = false;
    const finish = (aspectRatio) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      video.removeAttribute("src");
      video.load();
      resolve(aspectRatio);
    };
    const timeoutId = setTimeout(() => finish(null), timeoutMs);
    video.preload = "metadata";
    video.muted = true;
    video.addEventListener(
      "loadedmetadata",
      () => finish(video.videoWidth > 0 && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : null),
      { once: true },
    );
    video.addEventListener("error", () => finish(null), { once: true });
    video.src = url;
  });
}

// The create-ad payload for a OneDrive image: IDs only, never a Microsoft download URL.
const toOneDriveImageReference = (file) => ({
  oneDriveId: file.oneDriveId,
  oneDriveDriveId: file.oneDriveDriveId,
  oneDriveItemId: file.oneDriveItemId,
  name: file.name,
  mimeType: file.mimeType || getMimeFromName(file.name),
});

const UPLOAD_SOURCE_OPTIONS = [
  {
    id: "local",
    name: "Local PC",
    icon: DesktopIcon,
    fullLabel: "Local PC",
    compactLabel: "Local PC",
  },
  {
    id: "csv",
    name: "CSV Sheet",
    icon: CsvFileIcon,
    fullLabel: "Import CSV Sheet",
    compactLabel: "CSV Sheet",
  },
  {
    id: "drive",
    name: "Google Drive",
    icon: "https://api.withblip.com/googledrive.png",
    fullLabel: "Choose Files from Google Drive",
    compactLabel: "Google Drive",
  },
  {
    id: "dropbox",
    name: "Dropbox",
    icon: DropboxIcon,
    fullLabel: "Choose Files from Dropbox",
    compactLabel: "Dropbox",
  },
  {
    id: "frameio",
    name: "Frame.io",
    icon: FrameIcon,
    iconClass: "h-6 w-6 rounded-sm object-cover",
    dropdownIconClass: "-ml-0.5 h-6 w-6 rounded-sm object-cover",
    fullLabel: "Choose Files from Frame.io",
    compactLabel: "Frame.io",
  },
  {
    id: "onedrive",
    name: "OneDrive",
    icon: OneDriveIcon,
    fullLabel: "Choose Files from OneDrive",
    compactLabel: "OneDrive",
  },
  {
    id: "instagram",
    name: "Instagram Posts",
    icon: IGColorIcon,
    fullLabel: "Import from Instagram",
    compactLabel: "Instagram",
  },
  {
    id: "meta_library",
    name: "Ads Manager Media Library",
    icon: MetaIcon,
    fullLabel: "Import from Meta",
    compactLabel: "Meta Library",
  },
  {
    id: "drafts",
    name: "Drafts",
    icon: DraftFolderIcon,
    fullLabel: "Open Drafts",
    compactLabel: "Drafts",
  },
];

const useAdCreationProgress = (jobId, isCreatingAds) => {
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("idle");
  const [metaData, setMetadata] = useState({});

  const resetProgress = useCallback(() => {
    setProgress(0);
    setMessage("");
    setStatus("idle");
  }, []);

  useEffect(() => {
    if (!jobId) {
      setProgress(0);
      setMessage("");
      setStatus("idle");
      return;
    }

    // Reset state for new job
    setProgress(0);
    setMessage("");
    setStatus("idle");

    // Track all cleanup items
    let eventSource = null;
    let retryTimeoutId = null;
    let connectionTimeoutId = null;
    let isSubscribed = true;
    let retryCount = 0;
    let jobNotFoundCount = 0;

    const baseRetryDelay = 500;
    const maxRetryDelay = 5000;
    const maxConnectionRetries = 10; // For connection errors
    const maxJobNotFoundRetries = 50; // More patient for job not found (15 seconds total)
    const connectionTimeout = 10000;

    // Complete cleanup function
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

    // Separate retry logic for different scenarios
    const scheduleConnectionRetry = (reason) => {
      if (!isSubscribed || retryCount >= maxConnectionRetries) {
        if (retryCount >= maxConnectionRetries) {
          // console.error('Max connection retry attempts reached');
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
          // console.error('Job not found after maximum attempts - job may not exist');
          setStatus("job-not-found"); // NEW: Specific status instead of 'error'
          setMessage("Job not found. The task may have expired or been cancelled.");
        }
        return;
      }

      jobNotFoundCount++;
      // Shorter delay for job not found since server is responding
      const delay = Math.min(baseRetryDelay, 1000);

      retryTimeoutId = setTimeout(() => {
        if (isSubscribed) connectSSE();
      }, delay);
    };

    const connectSSE = () => {
      if (!isSubscribed) return;

      try {
        // Close any existing connection
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }

        eventSource = new EventSource(`${API_BASE_URL}/api/progress/${jobId}`);

        // Set connection timeout
        connectionTimeoutId = setTimeout(() => {
          if (eventSource && eventSource.readyState === EventSource.CONNECTING) {
            // console.warn('SSE connection timeout');
            eventSource.close();
            scheduleConnectionRetry("Connection timeout");
          }
        }, connectionTimeout);

        eventSource.onopen = () => {
          retryCount = 0; // Reset connection retry counter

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

            // Handle job not found with patience
            if (data.message === "Job not found") {
              // Close current connection cleanly but don't cleanup everything
              if (eventSource) {
                eventSource.close();
                eventSource = null;
              }

              // Reset connection retry counter since server responded
              retryCount = 0;

              // Schedule patient retry for job availability
              scheduleJobRetry();
              return;
            }

            // Job found! Reset all counters and update state
            if (isSubscribed) {
              retryCount = 0;
              jobNotFoundCount = 0;

              setProgress(data.progress);
              setMessage(data.message);
              setStatus(data.status);
              // ADD: Store metadata
              setMetadata({
                successCount: data.successCount,
                failureCount: data.failureCount,
                totalCount: data.totalCount,
                errorMessages: data.errorMessages, // NEW
                successfulAdNames: data.successfulAdNames,
              });

              // Auto-cleanup on job completion
              if (data.status === "complete" || data.status === "error" || data.status === "partial-success" || data.status === "cancelled") {
                cleanup();
              }
            }
          } catch (err) {
            console.error("Failed to parse SSE message:", err);
            // Don't retry on parse errors, just log them
          }
        };

        eventSource.onerror = (error) => {
          // console.error('❌ SSE Error:', error);

          if (!isSubscribed) {
            cleanup();
            return;
          }

          // Close the failed connection
          if (eventSource) {
            eventSource.close();
            eventSource = null;
          }

          // Clear connection timeout if it exists
          if (connectionTimeoutId) {
            clearTimeout(connectionTimeoutId);
            connectionTimeoutId = null;
          }

          // Retry connection errors with exponential backoff
          scheduleConnectionRetry("Connection error");
        };
      } catch (error) {
        // console.error('Failed to create EventSource:', error);
        if (isSubscribed) {
          setStatus("error");
          setMessage("Failed to initialize progress tracking.");
        }
        cleanup();
      }
    };

    // Start the connection
    connectSSE();

    // Cleanup on unmount or jobId change
    return cleanup;
  }, [jobId]);

  return { progress, message, status, metaData, resetProgress };
};

function withUniqueId(file) {
  if (file.isDrive || file.isDropbox) return file; // Drive/Dropbox already have unique id
  if (file.uniqueId) return file; // already tagged
  file.uniqueId = `${file.name}-${file.lastModified || Date.now()}-${uuidv4()}`;
  return file;
}

// ADD THIS NEW FUNCTION:
// Batch fields copied from a queued job onto its job tracker entry, used by "Restore to form".
const getJobBatchFields = (job) => ({
  batchId: job?.batchId,
  batchJobCount: job?.batchJobCount,
  batchSnapshot: job?.batchSnapshot,
  variantId: job?.variantId,
});

// Every identifier a media item can be matched by, so a partially successful job
// can restore only the media whose ads failed. ALL_MEDIA marks an ad that used all
// of the job's media (carousel without groups, flexible, dynamic creative).
const ALL_MEDIA = "*";
const getMediaRestoreKeys = (item) => {
  if (!item) return [];
  const ids = [item.uniqueId, item.id, item.dropboxId, item.frameioId, item.oneDriveId, item.hash].filter(Boolean).map(String);
  return ids.length > 0 ? ids : item.name ? [`name:${item.name}`] : [];
};

// Narrows a partially successful job's form data to the ads that failed: only the
// media and ad sets of failed ads come back. mayDuplicate is true when a failed
// media item also succeeded in one of those ad sets (e.g. one of several landing
// pages), so resubmitting would recreate that ad.
const scopeFormDataToFailedAds = (formData, scope, partnershipAdCodes = []) => {
  const failed = scope?.failed || [];
  const failedKeys = new Set(failed.flatMap((entry) => entry.mediaKeys || []));
  const restoreAllMedia = failedKeys.has(ALL_MEDIA) || failed.some((entry) => !entry.mediaKeys?.length);
  const failedAdSetIds = [...new Set(failed.map((entry) => entry.adSetId).filter(Boolean))];
  const isFailed = (keys) => restoreAllMedia || keys.some((key) => failedKeys.has(key));
  const keepMedia = (items = []) => items.filter((item) => isFailed(getMediaRestoreKeys(item)));

  const scoped = {
    ...formData,
    files: keepMedia(formData.files),
    driveFiles: keepMedia(formData.driveFiles),
    dropboxFiles: keepMedia(formData.dropboxFiles),
    frameioFiles: keepMedia(formData.frameioFiles),
    oneDriveFiles: keepMedia(formData.oneDriveFiles),
    importedFiles: keepMedia(formData.importedFiles),
    importedPosts: (formData.importedPosts || []).filter((post) => isFailed([`post:${post.id}`])),
    selectedIgOrganicPosts: (formData.selectedIgOrganicPosts || []).filter((post) => isFailed([`igpost:${post.source_instagram_media_id}`])),
    fileGroups: (formData.fileGroups || []).filter((group) => isFailed(getGroupFileIds(group).map(String))),
  };

  if (failedAdSetIds.length > 0) {
    if (formData.duplicateAdSet) {
      // The new ad set already exists and holds the ads that worked: target it
      // instead of creating another one.
      const sourceAdSet = (formData.adSets || []).find((adSet) => adSet.id === formData.duplicateAdSet);
      const knownIds = new Set((formData.adSets || []).map((adSet) => String(adSet.id)));
      scoped.adSets = [
        ...(formData.adSets || []),
        ...failedAdSetIds.filter((id) => !knownIds.has(id)).map((id) => ({ ...(sourceAdSet || {}), id, name: formData.newAdSetName || "New Ad Set" })),
      ];
      scoped.selectedAdSets = failedAdSetIds;
      scoped.duplicateAdSet = "";
      scoped.newAdSetName = "";
      scoped.newAdSetSettings = null;
    } else {
      const failedSet = new Set(failedAdSetIds);
      scoped.selectedAdSets = (formData.selectedAdSets || []).filter((id) => failedSet.has(String(id)));
    }
  }

  const scopedPartnershipAdCodes = partnershipAdCodes.filter((code) => !String(code).trim() || isFailed([`code:${String(code).trim()}`]));
  const failedAdSetSet = new Set(failedAdSetIds);
  const mayDuplicate = (scope?.succeeded || []).some(
    (entry) =>
      failedAdSetSet.has(entry.adSetId) &&
      (restoreAllMedia || (entry.mediaKeys || []).some((key) => key === ALL_MEDIA || failedKeys.has(key))),
  );

  return { formData: scoped, partnershipAdCodes: scopedPartnershipAdCodes, mayDuplicate };
};

const getFileId = (file) => {
  if (file.isDrive) return file.id;
  if (file.isDropbox) return file.dropboxId;
  if (file.isFrameio) return file.frameioId;
  if (file.isOneDrive) return file.oneDriveId;
  if (file.isMetaLibrary) return file.type === "image" ? file.hash : file.id;
  return file.uniqueId || file.name;
};

const getDraftCreativeKey = (file) => {
  if (file?.draftKey) return file.draftKey;
  return getFileId(file);
};

const isVideoFile = (file) => {
  if (!file) return false;
  const type = file.type || file.mimeType || "";
  if (type === "video") return true;
  if (type.startsWith("video/") || type === "video/quicktime") return true;

  const name = file.name || file.originalname || "";
  return /\.(mov|mp4|avi|webm|mkv|m4v)$/i.test(name);
};

const isGifFile = (file) => {
  if (!file) return false;
  const type = file.type || file.mimeType || "";
  if (type === "image/gif") return true;

  const name = file.name || file.originalname || "";
  return /\.gif$/i.test(name);
};

const isImageFile = (file) => {
  if (!file) return false;
  const type = file.type || file.mimeType || "";
  if (type === "image") return true;
  if (type.startsWith("image/")) return true;

  const name = file.name || file.originalname || "";
  return /\.(jpg|jpeg|png|gif)$/i.test(name);
};

const CATALOGUE_TEMPLATE_VARIABLES = [
  { name: "brand", description: "Brand" },
  { name: "current_price", description: "Current price" },
  { name: "description", description: "Description" },
  { name: "name", description: "Name" },
  { name: "price", description: "Price" },
  { name: "retailer_id", description: "Retailer ID" },
  { name: "url", description: "URL" },
  { name: "custom_label_0", description: "Custom label 0" },
  { name: "custom_label_1", description: "Custom label 1" },
  { name: "custom_label_2", description: "Custom label 2" },
  { name: "custom_label_3", description: "Custom label 3" },
  { name: "custom_label_4", description: "Custom label 4" },
];

function CatalogueVariableField({
  value,
  onValueChange,
  placeholder,
  disabled,
  className,
  multiline = false,
  minRows = 1,
  maxRows = 10,
  style,
  type = "text",
}) {
  const [showVariables, setShowVariables] = useState(false);
  const [activeVariableIndex, setActiveVariableIndex] = useState(0);
  const inputRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        showVariables &&
        inputRef.current &&
        !inputRef.current.contains(event.target) &&
        menuRef.current &&
        !menuRef.current.contains(event.target)
      ) {
        setShowVariables(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showVariables]);

  const handleChange = (event) => {
    const nextValue = event.target.value;
    const cursorPosition = event.target.selectionStart || nextValue.length;
    onValueChange(nextValue);

    const textBeforeCursor = nextValue.substring(0, cursorPosition);
    const lastOpen = textBeforeCursor.lastIndexOf("{{");
    const lastClose = textBeforeCursor.lastIndexOf("}}");
    const insideTemplateToken = lastOpen > lastClose;

    const shouldShowVariables = nextValue[cursorPosition - 1] === "/" && !insideTemplateToken;
    setShowVariables(shouldShowVariables);
    if (shouldShowVariables) {
      setActiveVariableIndex(0);
    }
  };

  const handleKeyDown = (event) => {
    if (!showVariables) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setActiveVariableIndex(
        (currentIndex) => (currentIndex + direction + CATALOGUE_TEMPLATE_VARIABLES.length) % CATALOGUE_TEMPLATE_VARIABLES.length,
      );
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      insertVariable(CATALOGUE_TEMPLATE_VARIABLES[activeVariableIndex].name);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setShowVariables(false);
    }
  };

  const insertVariable = (variableName) => {
    const input = inputRef.current;
    const cursorPosition = input?.selectionStart ?? (value || "").length;
    const textBeforeCursor = (value || "").substring(0, cursorPosition);
    const lastSlashIndex = textBeforeCursor.lastIndexOf("/");
    const insertAt = lastSlashIndex >= 0 ? lastSlashIndex : cursorPosition;
    const token = `{{product.${variableName}}}`;
    const nextValue = `${(value || "").substring(0, insertAt)}${token}${(value || "").substring(cursorPosition)}`;

    onValueChange(nextValue);
    setShowVariables(false);

    setTimeout(() => {
      const nextCursorPosition = insertAt + token.length;
      input?.setSelectionRange(nextCursorPosition, nextCursorPosition);
      input?.focus();
    }, 0);
  };

  const commonProps = {
    ref: inputRef,
    value,
    onChange: handleChange,
    onKeyDown: handleKeyDown,
    placeholder,
    disabled,
    className,
    style,
  };

  return (
    <div className="relative w-full space-y-1.5">
      <p className="text-gray-500 text-[12px] leading-5">
        Type <span className="inline-block mx-1 px-1.5 py-0.5 bg-white border border-gray-300 rounded-md shadow-xs text-black">/</span>
        to see catalog variables.
      </p>
      {multiline ? <TextareaAutosize {...commonProps} minRows={minRows} maxRows={maxRows} /> : <Input {...commonProps} type={type} />}
      {showVariables && (
        <div ref={menuRef} className="absolute left-0 top-full z-50 mt-1 w-full max-w-sm rounded-xl border border-gray-200 bg-white p-1 shadow-lg">
          <Command
            value={CATALOGUE_TEMPLATE_VARIABLES[activeVariableIndex].name}
            onValueChange={(variableName) => {
              const nextIndex = CATALOGUE_TEMPLATE_VARIABLES.findIndex((variable) => variable.name === variableName);
              if (nextIndex >= 0) {
                setActiveVariableIndex(nextIndex);
              }
            }}
          >
            <CommandList className="max-h-64 outline-none">
              <CommandGroup heading="Product variables">
                {CATALOGUE_TEMPLATE_VARIABLES.map((variable) => (
                  <CommandItem
                    key={variable.name}
                    value={variable.name}
                    onSelect={() => insertVariable(variable.name)}
                    className="cursor-pointer rounded-lg px-2 py-2"
                  >
                    <span className="flex w-full items-center justify-between gap-3">
                      <span className="text-sm text-gray-800">{variable.description}</span>
                      <span className="shrink-0 font-mono text-xs text-gray-500">{`{{product.${variable.name}}}`}</span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </div>
      )}
    </div>
  );
}

const getMimeFromName = (name) => {
  const ext = (name || "").split(".").pop().toLowerCase();
  const mimeMap = {
    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
    avi: "video/x-msvideo",
    mkv: "video/x-matroska",
    m4v: "video/x-m4v",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
  };
  return mimeMap[ext] || "application/octet-stream";
};

const VARIANT_COLORS = ["#6b7280", "#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899"];

const getGroupFileIds = (group) => (Array.isArray(group) ? group : group?.fileIds || []);

const normalizeFileGroups = (groups = []) =>
  groups.map((group) =>
    Array.isArray(group) ? { id: uuidv4(), fileIds: [...group] } : { ...group, id: group.id || uuidv4(), fileIds: [...(group.fileIds || [])] },
  );

// Meta's duplicate-asset error (subcode 1815629) usually means two files in the ad share a name.
const explainAdError = (message) =>
  typeof message === "string" && /all ad asset values should be unique|duplicates of ad asset values/i.test(message)
    ? "Meta treated two files in this ad as duplicates. If two files share the same name, rename one of them and try again."
    : message;

const getDisplayFileName = (file) => file?.name || file?.originalName || file?.originalname || file?.title || "Unnamed file";

const buildMediaFileEntries = ({ files = [], driveFiles = [], dropboxFiles = [], frameioFiles = [], oneDriveFiles = [], importedFiles = [] }) =>
  [
    ...files.map((file) => ({
      id: file.uniqueId || file.name,
      name: getDisplayFileName(file),
    })),
    ...driveFiles.map((file) => ({
      id: file.id,
      name: getDisplayFileName(file),
    })),
    ...(dropboxFiles || []).map((file) => ({
      id: file.dropboxId,
      name: getDisplayFileName(file),
    })),
    ...(frameioFiles || []).map((file) => ({
      id: file.frameioId,
      name: getDisplayFileName(file),
    })),
    ...(oneDriveFiles || []).map((file) => ({
      id: file.oneDriveId,
      name: getDisplayFileName(file),
    })),
    ...(importedFiles || []).map((file) => ({
      id: file.type === "image" ? file.hash : file.id,
      name: getDisplayFileName(file),
    })),
  ].filter((file) => file.id && file.name);

const findDuplicateFileNameWarnings = (groups, fileEntriesById) => {
  const warnings = [];

  groups.forEach((groupFileIds, groupIndex) => {
    const filesByName = new Map();

    groupFileIds.forEach((fileId) => {
      const file = fileEntriesById.get(String(fileId));
      if (!file) return;

      const normalizedName = file.name.trim().toLowerCase();
      if (!normalizedName) return;

      const existing = filesByName.get(normalizedName);
      if (existing) {
        existing.count += 1;
      } else {
        filesByName.set(normalizedName, {
          count: 1,
          fileName: file.name,
        });
      }
    });

    filesByName.forEach(({ count, fileName }, normalizedName) => {
      if (count < 2) return;

      warnings.push({
        key: `${groupIndex + 1}-${normalizedName}`,
        groupNumber: groupIndex + 1,
        fileName,
      });
    });
  });

  return warnings;
};

function VariantDot({ variantId, variants }) {
  const idx = variants.findIndex((variant) => variant.id === variantId);
  const color = VARIANT_COLORS[Math.max(0, idx) % VARIANT_COLORS.length];

  return <span className="inline-block h-2 w-2 rounded-full shrink-0" style={{ background: color }} />;
}

const extractFolderId = (url) => {
  const idMatch = url.match(/[-\w]{25,}/);
  return idMatch ? idMatch[0] : null;
};

const PROFILE_DESTINATION_TYPES = new Set(["FACEBOOK_PAGE", "INSTAGRAM_PROFILE", "INSTAGRAM_PROFILE_AND_FACEBOOK_PAGE"]);
// Meta supports profile visit ads under both objectives; the creative payload is identical.
const PROFILE_DESTINATION_OBJECTIVES = new Set(["OUTCOME_ENGAGEMENT", "OUTCOME_TRAFFIC"]);

// Click-to-WhatsApp ad sets (destination_type WHATSAPP) are supported under these objectives.
const WHATSAPP_DESTINATION_OBJECTIVES = new Set(["OUTCOME_ENGAGEMENT", "OUTCOME_TRAFFIC", "OUTCOME_SALES", "OUTCOME_LEADS"]);

// Ad sets that send people to a profile or a WhatsApp chat have a fixed CTA and no website link.
const getProfileDestinationType = ({ campaignObjective, duplicateAdSet, selectedAdSets = [], adSets = [] }) => {
  const targetAdSetIds = duplicateAdSet ? [duplicateAdSet] : selectedAdSets;
  if (!campaignObjective?.length || targetAdSetIds.length === 0) return null;

  const destinations = targetAdSetIds
    .map((adSetId) => adSets.find((adSet) => String(adSet.id) === String(adSetId))?.destination_type)
    .filter(Boolean);
  const uniqueDestinations = [...new Set(destinations)];
  if (destinations.length !== targetAdSetIds.length || uniqueDestinations.length !== 1) return null;

  const [destination] = uniqueDestinations;
  const objectives = destination === "WHATSAPP"
    ? WHATSAPP_DESTINATION_OBJECTIVES
    : PROFILE_DESTINATION_TYPES.has(destination) ? PROFILE_DESTINATION_OBJECTIVES : null;
  return objectives && campaignObjective.every((objective) => objectives.has(objective)) ? destination : null;
};

const getFixedProfileCtaLabel = (profileDestinationType) =>
  profileDestinationType === "WHATSAPP"
    ? "Send WhatsApp Message"
    : profileDestinationType === "INSTAGRAM_PROFILE_AND_FACEBOOK_PAGE"
      ? "Visit Page"
      : profileDestinationType === "FACEBOOK_PAGE"
        ? "Visit Facebook Page"
        : "View Instagram Profile";

const ErrorFileName = ({ adName, fileName }) => {
  const [expanded, setExpanded] = useState(false);
  const LIMIT = 50;
  // Older completed jobs only stored the ad name in `fileName`. Keep those
  // readable while showing both values for newly completed jobs.
  const displayName = adName || fileName || "Unknown ad";
  const fullDetails = adName && fileName ? `${displayName} (File Name: ${fileName})` : displayName;
  const needsTruncation = fullDetails.length > LIMIT;
  const display = !needsTruncation || expanded ? fullDetails : fullDetails.slice(0, LIMIT) + "…";
  return (
    <li className="break-words text-[#FF0000] leading-snug">
      {display}
      {needsTruncation && !expanded && (
        <button type="button" onClick={() => setExpanded(true)} className="ml-1 text-[#FF8080] hover:text-[#FF0000] underline underline-offset-2">
          View Full Details
        </button>
      )}
    </li>
  );
};

const CreatedAdName = ({ name }) => {
  const [expanded, setExpanded] = useState(false);
  const LIMIT = 50;
  const needsTruncation = name.length > LIMIT;
  const display = !needsTruncation || expanded ? name : `${name.slice(0, LIMIT)}...`;

  return (
    <li className="break-words text-gray-700 leading-snug">
      {display}
      {needsTruncation && !expanded && (
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setExpanded(true);
          }}
          className="ml-1 text-blue-500 hover:text-blue-700 underline underline-offset-2"
        >
          View Full Ad Name
        </button>
      )}
    </li>
  );
};

// --- S3 region detection ---
// Probes each regional bucket once per session via the S3 Transfer Acceleration
// endpoint and caches the fastest. `no-cors` HEAD requests measure round-trip
// without needing CORS config; opaque responses are fine — we only need timing.
const S3_REGION_BUCKETS = {
  "us-east-1": "withblip",
  "eu-west-1": "withblip-eu",
  "ap-southeast-1": "withblip-as",
  "ap-southeast-2": "withblip-au",
};
let _fastestRegionPromise = null;
function detectFastestS3Region() {
  // DEBUG: ?s3region=eu-west-1 (or ap-southeast-1 / ap-southeast-2 / us-east-1) forces a region.
  // Useful for verifying regional buckets work without VPN. Remove or ignore for production traffic.
  if (typeof window !== "undefined") {
    const forced = new URLSearchParams(window.location.search).get("s3region");
    if (forced && S3_REGION_BUCKETS[forced]) {
      return Promise.resolve(forced);
    }
  }
  if (_fastestRegionPromise) return _fastestRegionPromise;
  _fastestRegionPromise = (async () => {
    const results = await Promise.all(
      Object.entries(S3_REGION_BUCKETS).map(async ([region, bucket]) => {
        const url = `https://${bucket}.s3-accelerate.amazonaws.com/?probe=${Date.now()}`;
        const start = performance.now();
        try {
          await fetch(url, { method: "HEAD", mode: "no-cors", cache: "no-store" });
          return { region, latency: performance.now() - start };
        } catch {
          return { region, latency: Infinity };
        }
      }),
    );
    results.sort((a, b) => a.latency - b.latency);
    return results[0].latency === Infinity ? "us-east-1" : results[0].region;
  })();
  return _fastestRegionPromise;
}

// The Website / Instant Experience tabs above the link field are hidden for now. Flip this to
// bring them back — all the destinationType handling is still in place.
const SHOW_DESTINATION_TYPE_SWITCHER = false;

// Partnership ad codes entered in "Enter Partnership Code" mode. Each code becomes its own ad
// (the creator's post) in every selected ad set.
const getPartnershipAdCodes = (formData) =>
  formData?.isPartnershipAd && formData?.partnershipSource === "code"
    ? (formData.partnershipAdCodes || []).map((code) => String(code || "").trim()).filter(Boolean)
    : [];

export default function AdCreationForm({
  isLoading,
  setIsLoading,
  adAccounts,
  setAdAccounts,
  pages,
  setPages,
  pagesLoading,
  pageId,
  setPageId,
  instagramAccountId,
  setInstagramAccountId,
  adName,
  setAdName,
  adOrder,
  setAdOrder,
  selectedItems,
  setSelectedItems,
  onItemToggle,
  adValues,
  setAdValues,
  messages,
  setMessages,
  headlines,
  setHeadlines,
  descriptions,
  setDescriptions,
  link,
  setLink,
  displayLink,
  setDisplayLink,
  utmTemplate,
  setUtmTemplate,
  customLink,
  setCustomLink,
  destinationType,
  setDestinationType,
  instantExperienceId,
  setInstantExperienceId,
  phoneNumber,
  setPhoneNumber,
  showCustomLink,
  setShowCustomLink,
  cta,
  setCta,
  thumbnail,
  setThumbnail,
  files,
  setFiles,
  importedPosts,
  setImportedPosts,
  importedFiles,
  setImportedFiles,
  selectedIgOrganicPosts,
  setSelectedIgOrganicPosts,
  videoThumbs,
  setVideoThumbs,
  selectedAdSets,
  setSelectedAdSets,
  duplicateAdSet,
  setDuplicateAdSet,
  showDuplicateBlock,
  campaigns,
  selectedCampaign,
  setSelectedCampaign,
  selectedAdAccount,
  setSelectedAdAccount,
  adSets,
  copyTemplates,
  defaultTemplateName,
  selectedTemplate,
  setSelectedTemplate,
  driveFiles,
  setDriveFiles,
  dropboxFiles,
  setDropboxFiles,
  frameioFiles,
  setFrameioFiles,
  oneDriveFiles = [],
  setOneDriveFiles,
  selectedShopDestination,
  setSelectedShopDestination,
  selectedShopDestinationType,
  setSelectedShopDestinationType,
  selectedShopProductCatalogId,
  setSelectedShopProductCatalogId,
  productExtensionProductSetId,
  setProductExtensionProductSetId,
  productExtensionProductCatalogId,
  setProductExtensionProductCatalogId,
  selectedForm,
  setSelectedForm,
  newAdSetName,
  shareNewAdSet = true,
  newAdSetSettings,
  setNewAdSetName,
  setNewAdSetSettings,
  launchPaused,
  setLaunchPaused,
  discloseAiMedia,
  setDiscloseAiMedia,
  isPoliticalAd,
  setIsPoliticalAd,
  pixelTrackingOverride,
  setPixelTrackingOverride,
  isCarouselAd,
  setIsCarouselAd,
  adType,
  setAdType,
  enablePlacementCustomization,
  setEnablePlacementCustomization,
  fileGroups,
  setFileGroups,
  adAccountSettings,
  setAdAccountSettings,
  adNameFormulaV2,
  setAdNameFormulaV2,
  teamId: teamIdProp,
  campaignObjective,
  selectedFiles,
  setSelectedFiles,
  useExistingPosts,
  editAdCreativeMode,
  usePostID,
  setUsePostID,
  refetchCopyTemplates,
  preferredTemplateRef,
  onAdSetCountsCreated,
  onAdSetCreated,
  isPartnershipAd,
  setIsPartnershipAd,
  partnerIgAccountId,
  setPartnerIgAccountId,
  partnerFbPageId,
  setPartnerFbPageId,
  partnerName,
  setPartnerName,
  partnershipIdentityMode,
  setPartnershipIdentityMode,
  partnershipPrimaryIdentity,
  setPartnershipPrimaryIdentity,
  partnershipSource = "creator",
  setPartnershipSource,
  partnershipAdCodes = [""],
  setPartnershipAdCodes,
  partnershipCodeLookups = {},
  setPartnershipCodeLookups,
  partnershipCodeCaptions = {},
  setPartnershipCodeCaptions,
  adScheduleStartTime,
  setAdScheduleStartTime,
  adScheduleEndTime,
  setAdScheduleEndTime,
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
  onImportCsv,
  onBeforeMediaClear,
  onAdLaunchInProgressChange,
  onSaveDraft,
  onRestoreDraft,
  captureBatchSnapshot,
  restoreBatchSnapshot,
  showVariantOverview = false,
  onToggleVariantOverview,
  variantOverviewHost,
  updateVariantFields,
}) {
  const hasPoliticalCampaign = selectedCampaign.some((campaignId) =>
    campaigns.find((campaign) => campaign.id === campaignId)?.special_ad_categories?.includes("ISSUES_ELECTIONS_POLITICS"),
  );

  useEffect(() => {
    if (!hasPoliticalCampaign) setIsPoliticalAd(false);
  }, [hasPoliticalCampaign, setIsPoliticalAd]);

  const formFieldChrome = "border-gray-300 rounded-2xl py-4.5 bg-white shadow";
  const formInputChrome = `${formFieldChrome} focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0`;
  const formDropdownTriggerChrome = `${formFieldChrome} hover:bg-white`;
  const formTextareaChrome =
    "w-full border border-gray-300 rounded-2xl bg-white px-3 pt-2.5 pb-2.5 text-sm leading-5 resize-none shadow focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0";
  const [ctaOpen, setCtaOpen] = useState(false);
  const [ctaSearch, setCtaSearch] = useState("");
  const profileCtaAutoAppliedRef = useRef(false);
  const isFlexLikeAdType = adType === "flexible" || adType === "multi_media";
  const isCatalogueAd = adType === "catalogue";
  const isPlacementCustomizedSingleDescription = enablePlacementCustomization && !isCarouselAd;
  const hasPlacementCustomizationExtraDescriptions = isPlacementCustomizedSingleDescription && descriptions.length > 1;
  const renderDiffMark = (fieldKeys) => (isFormFieldModified?.(fieldKeys) ? <span className="text-red-500 font-semibold">*</span> : null);

  const availableDisplayLinks = adAccountSettings?.displayLinks || [];
  const availableUtmTemplates = adAccountSettings?.utmTemplates || [];

  // Local state
  const [showPostSelector, setShowPostSelector] = useState(false);
  const navigate = useNavigate();
  const [openPage, setOpenPage] = useState(false);
  const [googleAuthStatus, setGoogleAuthStatus] = useState({
    checking: true,
    authenticated: false,
    accessToken: null,
  });

  const [showFolderInput, setShowFolderInput] = useState(false);
  const [folderLinkValue, setFolderLinkValue] = useState("");
  const [isImportingFolder, setIsImportingFolder] = useState(false);
  const [pendingCsvDriveImport, setPendingCsvDriveImport] = useState(null);
  const pendingCsvDriveImportRef = useRef(null);
  const [showFrameioConnectDialog, setShowFrameioConnectDialog] = useState(false);
  const [showFrameioConnectHelp, setShowFrameioConnectHelp] = useState(false);
  const pickerInstanceRef = useRef(null);
  const [pickerDialogHeight, setPickerDialogHeight] = useState(650);

  const disposeDrivePicker = useCallback((picker = pickerInstanceRef.current, hideFirst = true) => {
    if (!picker) return;

    if (pickerInstanceRef.current === picker) {
      pickerInstanceRef.current = null;
    }

    if (hideFirst) {
      try {
        picker.setVisible(false);
      } catch {
        // The Picker may already have removed its dialog after pick/cancel.
      }
    }

    try {
      picker.dispose?.();
    } catch {
      // Disposal is best-effort for older Picker API implementations.
    }
  }, []);

  useEffect(
    () => () => {
      disposeDrivePicker();
    },
    [disposeDrivePicker],
  );

  //gogle drive pickers
  const [accessToken, setAccessToken] = useState(null);
  //S3 States
  const [uploadingToS3, setUploadingToS3] = useState(false);

  const [pageSearchValue, setPageSearchValue] = useState("");
  const { isLoggedIn, userId, teamId: authTeamId } = useAuth();
  const teamId = teamIdProp || authTeamId || "";
  const showAdSetNameVariable = AD_SET_NAME_VARIABLE_TEAM_IDS.includes(String(teamId));
  const showPixelTrackingOverride = PIXEL_TRACKING_FORM_ALLOWED_USER_IDS.includes(String(userId));
  const { showMessenger } = useIntercom();
  const [showMetaActionHelp, setShowMetaActionHelp] = useState(false);
  // Ad account of the job whose "How to continue" popup is open, for the 2FA verify link.
  const [metaActionAdAccountId, setMetaActionAdAccountId] = useState(null);
  const [openInstagram, setOpenInstagram] = useState(false);
  const [instagramSearchValue, setInstagramSearchValue] = useState("");
  const [isLinkPagesOpen, setIsLinkPagesOpen] = useState(false);
  const [isPageBackedIgOpen, setIsPageBackedIgOpen] = useState(false);
  const [publishPending, setPublishPending] = useState(false);
  const [isQueueingJobs, setIsQueueingJobs] = useState(false);
  const queueingJobsRef = useRef(false);
  const [draftMenuOpen, setDraftMenuOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftSaveMode, setDraftSaveMode] = useState("save");
  const [draftSaveProgress, setDraftSaveProgress] = useState({ value: 0, message: "" });
  const [failedPreviewUrl, setFailedPreviewUrl] = useState("");
  const [draftUpdateMenuOpen, setDraftUpdateMenuOpen] = useState(false);
  const [draftUpdateOptions, setDraftUpdateOptions] = useState([]);
  const [loadingDraftUpdateOptions, setLoadingDraftUpdateOptions] = useState(false);
  const draftSaveAbortControllerRef = useRef(null);
  const [draftsModalOpen, setDraftsModalOpen] = useState(false);
  const [isPagesLoading, setIsPagesLoading] = useState(false);
  const [delayedInvalidLink, setDelayedInvalidLink] = useState("");
  // const [isPostSelectorOpen, setIsPostSelectorOpen] = useState(false)
  const [linkCustomStates, setLinkCustomStates] = useState({}); // Track which carousel links are custom
  const [promoCodeAutoDetect, setPromoCodeAutoDetect] = useState(false);
  const [whatsAppWelcomeMessage, setWhatsAppWelcomeMessage] = useState("");
  // Staging only: extra landing pages. Every ad is also launched once per extra landing page.
  const [testMultipleLps, setTestMultipleLps] = useState(false);
  const [extraLandingPages, setExtraLandingPages] = useState([]); // [{ url, custom }]
  const [instantExperiences, setInstantExperiences] = useState([]);
  const [instantExperiencesLoading, setInstantExperiencesLoading] = useState(false);
  const [instantExperiencesError, setInstantExperiencesError] = useState("");
  const instantExperiencesCacheRef = useRef(new Map());

  //Porgress Trackers
  const [isCreatingAds, setIsCreatingAds] = useState(false);
  const [jobId, setJobId] = useState(null);
  const [progress, setProgress] = useState(0);
  const [progressMessage, setProgressMessage] = useState("");
  const { progress: trackedProgress, message: trackedMessage, resetProgress } = useAdCreationProgress(jobId, isCreatingAds);
  const [settledJob, setSettledJob] = useState(null);
  const [showCompletedView, setShowCompletedView] = useState(false);
  // Add these new states at the top of AdCreationForm
  const [jobQueue, setJobQueue] = useState([]);
  const [currentJob, setCurrentJob] = useState(null);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const [isJobTrackerExpanded, setIsJobTrackerExpanded] = useState(true);
  const [completedJobs, setCompletedJobs] = useState([]);
  const [hasStartedAnyJob, setHasStartedAnyJob] = useState(false);
  const jobListRef = useRef(null);

  useEffect(() => {
    const list = jobListRef.current?.querySelector("[data-radix-scroll-area-viewport]");
    if (list) list.scrollTop = list.scrollHeight;
  }, [jobQueue.length, completedJobs.length, currentJob?.id, isJobTrackerExpanded, hasStartedAnyJob]);

  const [currentAbortController, setCurrentAbortController] = useState(null);
  const currentJobIdRef = useRef(null); // ADD THIS
  const [isCancelling, setIsCancelling] = useState(false);
  const pendingDraftMediaCleanupRef = useRef(new Map());
  const draftMediaCleanupInProgressRef = useRef(false);

  const [preserveMedia, setPreserveMedia] = useState(false);

  useEffect(
    () => () => {
      draftSaveAbortControllerRef.current?.abort();
    },
    [],
  );

  const adLaunchInProgress = uploadingToS3 || isQueueingJobs || isProcessingQueue || Boolean(currentJob) || jobQueue.length > 0;
  useEffect(() => {
    onAdLaunchInProgressChange?.(adLaunchInProgress);
  }, [adLaunchInProgress, onAdLaunchInProgressChange]);

  useEffect(() => {
    return () => onAdLaunchInProgressChange?.(false);
  }, [onAdLaunchInProgressChange]);

  useEffect(() => {
    if (
      isProcessingQueue ||
      currentJob ||
      jobQueue.length > 0 ||
      draftMediaCleanupInProgressRef.current ||
      pendingDraftMediaCleanupRef.current.size === 0
    ) {
      return;
    }

    const pending = [...pendingDraftMediaCleanupRef.current.values()];
    pendingDraftMediaCleanupRef.current.clear();
    draftMediaCleanupInProgressRef.current = true;

    const grouped = new Map();
    pending.forEach((media) => {
      const key = JSON.stringify([media.draftAdAccountId, media.draftId]);
      if (!grouped.has(key)) {
        grouped.set(key, {
          adAccountId: media.draftAdAccountId,
          draftId: media.draftId,
          mediaIds: new Set(),
        });
      }
      grouped.get(key).mediaIds.add(media.draftMediaId);
    });

    Promise.all(
      [...grouped.values()].map(async ({ adAccountId, draftId, mediaIds }) => {
        const result = await cleanupPublishedDraftMedia({
          adAccountId,
          draftId,
          mediaIds: [...mediaIds],
        });
        if (result.failedMediaIds?.length) {
          throw new Error(`Could not remove ${result.failedMediaIds.length} published draft file(s)`);
        }
      }),
    )
      .catch((error) => {
        console.warn("Published ads were created, but draft media cleanup failed:", error);
        toast.warning("Ads were created, but some draft media could not be removed");
      })
      .finally(() => {
        draftMediaCleanupInProgressRef.current = false;
      });
  }, [currentJob, isProcessingQueue, jobQueue.length]);

  const handleLinkMorePages = useCallback(() => {
    setOpenPage(false);
    setOpenInstagram(false);
    setIsLinkPagesOpen(true);
  }, []);
  const handleOpenPageBackedIg = useCallback(() => {
    setOpenInstagram(false);
    setIsPageBackedIgOpen(true);
  }, []);
  const handleAddDescriptionsToggle = useCallback(
    (checked) => {
      setAddDescriptions(Boolean(checked));
      if (checked) {
        if (!descriptions.length) setDescriptions([""]);
        return;
      }
      setDescriptions([""]);
    },
    [descriptions.length, setDescriptions],
  );

  const getCatalogueMediaCount = useCallback(
    () => files.length + driveFiles.length + dropboxFiles.length + (frameioFiles?.length || 0) + oneDriveFiles.length + importedFiles.length,
    [files.length, driveFiles.length, dropboxFiles.length, frameioFiles?.length, oneDriveFiles.length, importedFiles.length],
  );

  const filterCatalogueImageFiles = useCallback(
    (incomingFiles) => {
      if (!isCatalogueAd) return incomingFiles;

      const incoming = Array.from(incomingFiles || []);
      const rejectedVideos = incoming.filter((file) => isVideoFile(file) || isGifFile(file));
      const rejectedNonImages = incoming.filter((file) => !isVideoFile(file) && !isGifFile(file) && !isImageFile(file));
      const imageFiles = incoming.filter((file) => isImageFile(file) && !isVideoFile(file) && !isGifFile(file));
      if (rejectedVideos.length > 0) {
        toast.error("Catalogue ads support image files only. Videos and GIFs are not supported.");
      }
      if (rejectedNonImages.length > 0) {
        toast.error("Catalogue ads support image files only.");
      }

      return imageFiles;
    },
    [isCatalogueAd],
  );
  const renderErrorSupportLink = () => (
    <p className="mt-2 text-xs font-medium text-red-800">
      Confused by the error?{" "}
      <button type="button" onClick={showMessenger} className="cursor-pointer underline underline-offset-2 hover:text-red-900">
        Chat with us
      </button>{" "}
      for support
    </p>
  );

  // Upload sources config — which upload options to display
  const {
    uploadSources: globalUploadSources,
    setUploadSources: setGlobalUploadSources,
    hasImportedCsv,
    setHasImportedCsv,
    hasSeenCsvImportGuide,
    setHasSeenCsvImportGuide,
    hasSeenVariantsGuide,
    setHasSeenVariantsGuide,
    loading: globalSettingsLoading,
  } = useGlobalSettings();
  // One-time guide shown over the variant pill the first time a user splits ad data into variants.
  const [variantsGuideDismissed, setVariantsGuideDismissed] = useState(false);
  const showVariantsGuide = variants.length > 1 && !globalSettingsLoading && !hasSeenVariantsGuide && !variantsGuideDismissed;
  const dismissVariantsGuide = useCallback(() => {
    setVariantsGuideDismissed(true);
    setHasSeenVariantsGuide(true);
    void saveSettings({ globalSettings: { hasSeenVariantsGuide: true } }).catch((err) => {
      console.error("Failed to save variants guide flag:", err);
    });
  }, [setHasSeenVariantsGuide]);
  useEffect(() => {
    if (!showVariantsGuide) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") dismissVariantsGuide();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showVariantsGuide, dismissVariantsGuide]);
  const [uploadSources, setUploadSourcesLocal] = useState(globalUploadSources);
  const [uploadSourcesDirty, setUploadSourcesDirty] = useState(false);
  const [uploadSourcesOpen, setUploadSourcesOpen] = useState(false);
  const [showCsvImportGuide, setShowCsvImportGuide] = useState(false);
  const [isImportingCsv, setIsImportingCsv] = useState(false);
  const [selectedCsvFile, setSelectedCsvFile] = useState(null);
  const [isCsvDragActive, setIsCsvDragActive] = useState(false);
  const csvFileInputRef = useRef(null);
  const downloadCsvTemplate = useCallback(async () => {
    const templateUrl = "https://api.withblip.com/csv-variant-import-template.csv";
    try {
      const response = await fetch(templateUrl);
      if (!response.ok) throw new Error(`Template download failed (${response.status})`);
      const blobUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = "csv-variant-import-template.csv";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error("Failed to download CSV template:", error);
      window.open(templateUrl, "_blank", "noopener,noreferrer");
    }
  }, []);
  // Modal for "Get Top Ads For Flex" — only opened when adType === 'flexible'.
  // Imports selected ads' image hashes / video IDs into importedFiles, which
  // the existing flexible-ad launch path then bundles into asset_feed_spec.
  const [flexAdsImportOpen, setFlexAdsImportOpen] = useState(false);

  useEffect(() => {
    if (!uploadSourcesDirty) {
      setUploadSourcesLocal(globalUploadSources);
    }
  }, [globalUploadSources, uploadSourcesDirty]);

  const toggleUploadSource = useCallback(
    (id) => {
      const isBeingEnabled = !uploadSources.includes(id);
      const nextSources = isBeingEnabled ? [...uploadSources, id] : uploadSources.filter((source) => source !== id);
      setUploadSourcesLocal(nextSources);

      if (id === "csv" && isBeingEnabled && !hasSeenCsvImportGuide) {
        // Save this setup choice immediately because the guide replaces/closes
        // the source popover. Future clicks should go straight to the picker.
        setUploadSourcesDirty(false);
        setUploadSourcesOpen(false);
        setGlobalUploadSources(nextSources);
        setHasSeenCsvImportGuide(true);
        setShowCsvImportGuide(true);
        void saveSettings({
          globalSettings: {
            uploadSources: nextSources,
            hasSeenCsvImportGuide: true,
          },
        })
          .then(() => {
            window.dispatchEvent(new Event("globalSettingsUpdated"));
          })
          .catch((err) => {
            console.error("Failed to save CSV upload source:", err);
            toast.error("Failed to save CSV upload source");
          });
        return;
      }

      setUploadSourcesDirty(true);
    },
    [hasSeenCsvImportGuide, setGlobalUploadSources, setHasSeenCsvImportGuide, uploadSources],
  );

  const handleUploadSourcesOpenChange = useCallback(
    async (open) => {
      setUploadSourcesOpen(open);
      if (!open && uploadSourcesDirty) {
        const next = uploadSources;
        setUploadSourcesDirty(false);
        setGlobalUploadSources(next);
        try {
          await saveSettings({ globalSettings: { uploadSources: next } });
          window.dispatchEvent(new Event("globalSettingsUpdated"));
        } catch (err) {
          console.error("Failed to save upload sources:", err);
          toast.error("Failed to save upload sources");
        }
      }
    },
    [uploadSources, uploadSourcesDirty, setGlobalUploadSources],
  );

  const [liveProgress, setLiveProgress] = useState({
    completed: 0,
    succeeded: 0,
    failed: 0,
    total: 0,
    errors: [], // ← ADD
  });

  // const [isCarouselAd, setIsCarouselAd] = useState(false);
  const [applyTextToAllCards, setApplyTextToAllCards] = useState(false);
  const [applyHeadlinesToAllCards, setApplyHeadlinesToAllCards] = useState(false);
  const [addDescriptions, setAddDescriptions] = useState(() => (descriptions || []).some((description) => description !== ""));
  useEffect(() => {
    if ((descriptions || []).some((description) => description !== "")) {
      setAddDescriptions(true);
    }
  }, [descriptions]);
  const showDescriptions = isCarouselAd || addDescriptions;
  const S3_UPLOAD_THRESHOLD = 1 * 1024 * 1024; // 40 MB
  const [leadgenForms, setLeadgenForms] = useState([]);
  const [loadingForms, setLoadingForms] = useState(false);
  const [leadFormOpen, setLeadFormOpen] = useState(false);
  const [leadFormSearch, setLeadFormSearch] = useState("");

  // Partnership Ads State
  const [openPartnerSelector, setOpenPartnerSelector] = useState(false);
  const [partnerSearchValue, setPartnerSearchValue] = useState("");
  const [showSchedule, setShowSchedule] = useState(false);

  const [isSavingNew, setIsSavingNew] = useState(false);
  const [isUpdatingTemplate, setIsUpdatingTemplate] = useState(false);
  const [newTemplateNameInput, setNewTemplateNameInput] = useState("");
  const [showSaveNewDialog, setShowSaveNewDialog] = useState(false);
  const [templateDropdownOpen, setTemplateDropdownOpen] = useState(false);
  const [templateSearch, setTemplateSearch] = useState("");
  const [sortMode, setSortMode] = useSortPreference("templateSortMode", "default");
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [bulkDeleteMode, setBulkDeleteMode] = useState(false);
  const [selectedForDelete, setSelectedForDelete] = useState(new Set());
  const [isDeletingTemplates, setIsDeletingTemplates] = useState(false);
  const [showDeleteAllVariantsDialog, setShowDeleteAllVariantsDialog] = useState(false);
  const wasPhoneCallCtaAutoAppliedRef = useRef(false);

  const [activeIgCaptionIndex, setActiveIgCaptionIndex] = useState(0);

  const [activeImportedPostIndex, setActiveImportedPostIndex] = useState(0);
  const [importedPostAdNames, setImportedPostAdNames] = useState({});

  // True while we are showing the PostIDSelector duplication UI (as opposed to
  // the regular creative form fields reached via "Edit Ad Creative"). The
  // editAdCreativeMode flag and its enter/exit handlers live in Home.jsx so the
  // toggle button can sit next to the "Duplicate Existing ads" switch.
  const isDuplicationMode = useExistingPosts && !editAdCreativeMode;

  const getImportedPostKey = (post) => post?.ad_id || post?.post_id || post?.id || "";

  useEffect(() => {
    if (importedPosts.length === 0) {
      if (Object.keys(importedPostAdNames).length > 0) setImportedPostAdNames({});
      if (activeImportedPostIndex !== 0) setActiveImportedPostIndex(0);
    } else if (activeImportedPostIndex >= importedPosts.length) {
      setActiveImportedPostIndex(0);
    }
  }, [importedPosts.length]);

  const formatScheduleLabel = () => {
    if (!adScheduleStartTime && !adScheduleEndTime) return null;
    const fmt = (iso) => {
      if (!iso) return null;
      const d = new Date(iso);
      return (
        d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) +
        " " +
        d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
      );
    };
    const parts = [];
    if (adScheduleStartTime) parts.push(`Start: ${fmt(adScheduleStartTime)}`);
    if (adScheduleEndTime) parts.push(`End: ${fmt(adScheduleEndTime)}`);
    return parts.join(" · ");
  };

  const isStartScheduleNotFuture = adScheduleStartTime ? new Date(adScheduleStartTime) <= new Date() : false;

  const isEndScheduleBeforeStart = adScheduleStartTime && adScheduleEndTime ? new Date(adScheduleEndTime) <= new Date(adScheduleStartTime) : false;

  const canShowAdSchedule =
    campaignObjective.length > 0 && campaignObjective.every((obj) => ["OUTCOME_SALES", "OUTCOME_APP_PROMOTION"].includes(obj));

  const scheduleStartMinTime = useMemo(() => {
    if (!showSchedule) {
      return new Date(Date.now() + 5 * 60 * 1000);
    }

    return new Date(Date.now() + 5 * 60 * 1000);
  }, [showSchedule]);
  const userTimeZone = useMemo(() => {
    const offsetMinutes = -new Date().getTimezoneOffset();
    const sign = offsetMinutes >= 0 ? "+" : "-";
    const hours = Math.floor(Math.abs(offsetMinutes) / 60);
    const minutes = String(Math.abs(offsetMinutes) % 60).padStart(2, "0");
    return `${Intl.DateTimeFormat().resolvedOptions().timeZone} ${sign}${hours}:${minutes}`;
  }, []);

  useEffect(() => {
    if (!canShowAdSchedule) {
      setShowSchedule(false);
    }
  }, [canShowAdSchedule]);

  // Fetch partners only when toggle is ON (lazy loading)
  const {
    partners: availablePartners,
    isLoading: isLoadingPartners,
    error: partnersError,
    lastUpdated: partnersLastUpdated,
    refetch: refetchPartners,
  } = usePartnershipAdPartners(isPartnershipAd ? instagramAccountId : null, isPartnershipAd ? pageId : null);

  // Filter partners based on search
  const filteredPartners = useMemo(() => {
    if (!partnerSearchValue) return availablePartners;
    const searchLower = partnerSearchValue.toLowerCase();
    return availablePartners.filter(
      (partner) => (partner.creatorUsername ?? "").toLowerCase().includes(searchLower) || partner.creatorIgId?.includes(partnerSearchValue),
    );
  }, [availablePartners, partnerSearchValue]);

  // Get selected partner for display
  const selectedPartner = useMemo(() => {
    return availablePartners.find((p) => p.creatorIgId === partnerIgAccountId);
  }, [availablePartners, partnerIgAccountId]);

  // Handle partner selection - sets both IG and FB IDs
  const handlePartnerSelect = (partner) => {
    setPartnerIgAccountId(partner.creatorIgId);
    setPartnerFbPageId(partner.creatorFbPageId);
    setPartnerName?.(partner.creatorUsername || partner.creatorName || "");
    setOpenPartnerSelector(false);
  };

  // "creator" = pick an approved partner from the dropdown; "code" = paste partnership ad codes.
  // Codes, their looked-up posts and edited captions live in Home so the media preview can show them.
  const activePartnershipCodes = useMemo(
    () => getPartnershipAdCodes({ isPartnershipAd, partnershipSource, partnershipAdCodes }),
    [isPartnershipAd, partnershipSource, partnershipAdCodes],
  );

  // Looked-up results belong to one brand account (ad account, Page and Instagram); start over when it changes.
  useEffect(() => {
    setPartnershipCodeLookups({});
  }, [selectedAdAccount, pageId, instagramAccountId, setPartnershipCodeLookups]);

  // Auto-verify codes shortly after they're pasted or typed (Meta documents no fixed code length).
  useEffect(() => {
    if (!selectedAdAccount || !instagramAccountId) return;
    const pending = [...new Set(activePartnershipCodes)].filter((code) => !partnershipCodeLookups[code]);
    if (pending.length === 0) return;

    const timer = setTimeout(async () => {
      setPartnershipCodeLookups((prev) => ({ ...prev, ...Object.fromEntries(pending.map((code) => [code, { status: "loading" }])) }));
      try {
        const response = await fetch(`${API_BASE_URL}/auth/partnership-ads/resolve-codes`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ adAccountId: selectedAdAccount, pageId, instagramAccountId, codes: pending }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Failed to look up partnership codes");
        setPartnershipCodeLookups((prev) => ({ ...prev, ...(data.results || {}) }));
      } catch (error) {
        setPartnershipCodeLookups((prev) => ({
          ...prev,
          ...Object.fromEntries(pending.map((code) => [code, { status: "error", error: error.message || "Couldn't verify this code" }])),
        }));
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [activePartnershipCodes, partnershipCodeLookups, selectedAdAccount, instagramAccountId, pageId, setPartnershipCodeLookups]);

  const resolvedPartnershipCodePosts = useMemo(
    () =>
      [...new Set(activePartnershipCodes)]
        .filter((code) => partnershipCodeLookups[code]?.status === "ok")
        .map((code) => ({ code, ...partnershipCodeLookups[code].post })),
    [activePartnershipCodes, partnershipCodeLookups],
  );
  // Code posts bring their own captions, so swap the copy section for a caption switcher —
  // only when they're the only media (uploaded files still need the normal copy fields).
  const showPartnershipCodeCopy =
    resolvedPartnershipCodePosts.length > 0 &&
    files.length === 0 && driveFiles.length === 0 && dropboxFiles.length === 0 && (frameioFiles?.length || 0) === 0 &&
    (oneDriveFiles?.length || 0) === 0 && importedFiles.length === 0 && importedPosts.length === 0 && selectedIgOrganicPosts.length === 0;
  const [activeCodeCaptionIndex, setActiveCodeCaptionIndex] = useState(0);
  const safeCodeCaptionIndex = Math.min(activeCodeCaptionIndex, Math.max(resolvedPartnershipCodePosts.length - 1, 0));
  const activeCodePost = resolvedPartnershipCodePosts[safeCodeCaptionIndex] || null;
  const updatePartnershipAdCode = (index, value) =>
    setPartnershipAdCodes((prev) => prev.map((code, i) => (i === index ? value : code)));
  const removePartnershipAdCode = (index) =>
    setPartnershipAdCodes((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : [""]));

  // Handle partnership toggle
  const handlePartnershipToggle = (checked) => {
    setIsPartnershipAd(checked);
    if (!checked) {
      setPartnerIgAccountId("");
      setPartnerFbPageId("");
      setPartnerName?.("");
      setPartnershipAdCodes([""]);
    }
  };

  // The partner can only be the primary identity when they have an approved FB
  // page (it goes in object_story_spec.page_id). Without one, lock the primary
  // back to the brand — the partner still rides along as the secondary identity.
  useEffect(() => {
    if (!partnerFbPageId && partnershipPrimaryIdentity === "partner") {
      setPartnershipPrimaryIdentity("brand");
    }
  }, [partnerFbPageId, partnershipPrimaryIdentity, setPartnershipPrimaryIdentity]);

  const refreshPage = useCallback(() => {
    window.location.reload();
  }, []);
  const fileGroupsAsArrays = useMemo(() => fileGroups.map((group) => getGroupFileIds(group)), [fileGroups]);

  const groupedFileIds = useMemo(() => new Set(fileGroups.flatMap((group) => getGroupFileIds(group))), [fileGroups]);

  // One complete group is one creative, just like the existing single-file split.
  // Extra ungrouped media or posts must keep their explicit variant assignments.
  const isSingleGroupSplit = useMemo(() => {
    if (!(isCarouselAd || enablePlacementCustomization || isFlexLikeAdType) || fileGroups.length !== 1 ||
      importedPosts.length > 0 || selectedIgOrganicPosts.length > 0) return false;
    const mediaIds = [
      ...files.map(getFileId),
      ...driveFiles.map((file) => file.id),
      ...dropboxFiles.map((file) => file.dropboxId),
      ...(frameioFiles || []).map((file) => file.frameioId),
      ...oneDriveFiles.map((file) => file.oneDriveId),
      ...importedFiles.map((file) => file.type === "image" ? file.hash : file.id),
    ];
    return mediaIds.length > 1 && groupedFileIds.size === mediaIds.length && mediaIds.every((id) => groupedFileIds.has(id));
  }, [isCarouselAd, enablePlacementCustomization, isFlexLikeAdType, fileGroups, importedPosts, selectedIgOrganicPosts,
    files, driveFiles, dropboxFiles, frameioFiles, oneDriveFiles, importedFiles, groupedFileIds]);

  const liveVariantSnapshot = useMemo(
    () => ({
      adName,
      headlines,
      descriptions,
      messages,
      link,
      displayLink,
      utmTemplate,
      customLink,
      showCustomLink,
      destinationType,
      instantExperienceId,
      cta,
      phoneNumber,
      selectedAdAccount,
      selectedCampaign,
      selectedAdSets,
      adSets,
      duplicateAdSet,
      showDuplicateBlock,
      newAdSetName,
      newAdSetSettings,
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
      partnerName,
      partnershipIdentityMode,
      partnershipPrimaryIdentity,
      partnershipSource,
      partnershipAdCodes,
      partnershipCodeCaptions,
      adNameFormulaV2,
      adValues,
      adScheduleStartTime,
      adScheduleEndTime,
      launchPaused,
      discloseAiMedia,
      isPoliticalAd,
      pixelTrackingOverride,
    }),
    [
      adName,
      headlines,
      descriptions,
      messages,
      link,
      displayLink,
      utmTemplate,
      customLink,
      showCustomLink,
      destinationType,
      instantExperienceId,
      cta,
      phoneNumber,
      selectedAdAccount,
      selectedCampaign,
      selectedAdSets,
      adSets,
      duplicateAdSet,
      showDuplicateBlock,
      newAdSetName,
      newAdSetSettings,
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
      partnerName,
      partnershipIdentityMode,
      partnershipPrimaryIdentity,
      partnershipSource,
      partnershipAdCodes,
      partnershipCodeCaptions,
      adNameFormulaV2,
      adValues,
      adScheduleStartTime,
      adScheduleEndTime,
      launchPaused,
      discloseAiMedia,
      isPoliticalAd,
      pixelTrackingOverride,
    ],
  );

  const getVariantState = useCallback(
    (variantId) => {
      const snapshot = variantId === activeVariantId ? liveVariantSnapshot : variants.find((variant) => variant.id === variantId)?.snapshot || null;
      const defaultSnapshot = activeVariantId === "default" ? liveVariantSnapshot : variants.find((variant) => variant.id === "default")?.snapshot;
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
    },
    [activeVariantId, liveVariantSnapshot, variants, shareNewAdSet],
  );

  const hasMediaInFormData = useCallback(
    (formData) =>
      formData.adType === "catalogue" ||
      (formData.files?.length || 0) > 0 ||
      (formData.driveFiles?.length || 0) > 0 ||
      (formData.dropboxFiles?.length || 0) > 0 ||
      (formData.frameioFiles?.length || 0) > 0 ||
      (formData.oneDriveFiles?.length || 0) > 0 ||
      (formData.importedPosts?.length || 0) > 0 ||
      (formData.importedFiles?.length || 0) > 0 ||
      (formData.selectedIgOrganicPosts?.length || 0) > 0,
    [],
  );

  const computeMediaAdCount = useCallback(
    (formData) => {
      if (!hasMediaInFormData(formData)) return 0;

      if (formData.adType === "catalogue") {
        const adSetCount = formData.selectedAdSets?.length || 0 || (formData.duplicateAdSet ? 1 : 0);
        const mediaCount =
          (formData.files?.length || 0) +
          (formData.driveFiles?.length || 0) +
          (formData.dropboxFiles?.length || 0) +
          (formData.frameioFiles?.length || 0) +
          (formData.oneDriveFiles?.length || 0) +
          (formData.importedFiles?.filter((file) => file.type === "image").length || 0);
        return adSetCount * Math.max(mediaCount, 1);
      }

      const isDynamicAdSet = () => {
        if (formData.duplicateAdSet) {
          const originalAdset = formData.adSets.find((adset) => adset.id === formData.duplicateAdSet);
          return originalAdset?.is_dynamic_creative || false;
        }

        return (formData.selectedAdSets || []).some((adsetId) => {
          const adset = formData.adSets.find((entry) => entry.id === adsetId);
          return adset?.is_dynamic_creative || false;
        });
      };

      if ((formData.importedPosts?.length || 0) > 0) {
        return formData.importedPosts.length * (formData.selectedAdSets.length || 1);
      }

      if (formData.isCarouselAd) {
        const carouselGroupCount = formData.fileGroups.length > 0 ? formData.fileGroups.length : 1;
        return carouselGroupCount * (formData.selectedAdSets.length || 1);
      }

      if (isDynamicAdSet()) {
        return formData.selectedAdSets.length || 1;
      }

      if (formData.enablePlacementCustomization && formData.fileGroups.length > 0) {
        const groupedIds = new Set(formData.fileGroups.flat());
        const ungroupedCount = [
          ...formData.files,
          ...formData.driveFiles.map((file) => ({ ...file, isDrive: true })),
          ...formData.dropboxFiles.map((file) => ({ ...file, isDropbox: true })),
          ...(formData.frameioFiles || []).map((file) => ({ ...file, isFrameio: true })),
          ...(formData.oneDriveFiles || []).map((file) => ({ ...file, isOneDrive: true })),
          ...formData.importedFiles.map((file) => ({ ...file, isMetaLibrary: true })),
        ].filter((file) => !groupedIds.has(getFileId(file))).length;

        return formData.fileGroups.length + ungroupedCount;
      }

      if (formData.adType === "flexible" || formData.adType === "multi_media") {
        return formData.fileGroups.length > 0
          ? formData.fileGroups.length * (formData.selectedAdSets.length || 1)
          : formData.selectedAdSets.length || 1;
      }

      if ((formData.selectedIgOrganicPosts?.length || 0) > 0) {
        return formData.selectedIgOrganicPosts.length * (formData.selectedAdSets.length || 1);
      }

      return (
        formData.files.length +
        formData.driveFiles.length +
        formData.importedFiles.length +
        formData.dropboxFiles.length +
        (formData.frameioFiles?.length || 0) +
        (formData.oneDriveFiles?.length || 0)
      );
    },
    [hasMediaInFormData],
  );

  // Partnership ad codes add one ad per code per ad set on top of any uploaded media.
  const computeAdCount = useCallback(
    (formData) => computeMediaAdCount(formData) + getPartnershipAdCodes(formData).length * (formData.selectedAdSets?.length || 1),
    [computeMediaAdCount],
  );

  const countFilesForVariant = useCallback(
    (variantId) => {
      const totalMediaCount =
        files.length +
        driveFiles.length +
        dropboxFiles.length +
        (frameioFiles?.length || 0) +
        (oneDriveFiles?.length || 0) +
        importedFiles.length +
        importedPosts.length +
        selectedIgOrganicPosts.length;
      if (totalMediaCount === 1 || isSingleGroupSplit) return 1;

      const variantGroups = fileGroups.filter((group) => isSingleGroupSplit || (groupVariantMap[group.id] || "default") === variantId);
      const allFiles = [
        ...files,
        ...driveFiles.map((file) => ({ ...file, isDrive: true })),
        ...dropboxFiles.map((file) => ({ ...file, isDropbox: true })),
        ...(frameioFiles || []).map((file) => ({ ...file, isFrameio: true })),
        ...(oneDriveFiles || []).map((file) => ({ ...file, isOneDrive: true })),
        ...importedFiles.map((file) => ({ ...file, isMetaLibrary: true })),
      ];

      const ungroupedCount = allFiles.filter((file) => {
        const fileId = getFileId(file);
        if (groupedFileIds.has(fileId)) return false;
        return (fileVariantMap[fileId] || "default") === variantId;
      }).length;

      const importedPostsForVariant = importedPosts.filter((post) => (postVariantMap[`post:${post.id}`] || "default") === variantId).length;
      const igOrganicPostsForVariant = selectedIgOrganicPosts.filter(
        (post) => (postVariantMap[`igpost:${post.source_instagram_media_id}`] || "default") === variantId,
      ).length;
      const postsForVariant = importedPostsForVariant + igOrganicPostsForVariant;

      if (enablePlacementCustomization && !isCarouselAd && !isFlexLikeAdType) {
        return variantGroups.length + ungroupedCount + postsForVariant;
      }

      if (isCarouselAd || enablePlacementCustomization || isFlexLikeAdType) {
        const defaultOnly =
          variantId === "default"
            ? [
              ...files,
              ...driveFiles.map((file) => ({ ...file, isDrive: true })),
              ...dropboxFiles.map((file) => ({ ...file, isDropbox: true })),
              ...(frameioFiles || []).map((file) => ({ ...file, isFrameio: true })),
              ...(oneDriveFiles || []).map((file) => ({ ...file, isOneDrive: true })),
              ...importedFiles.map((file) => ({ ...file, isMetaLibrary: true })),
            ].filter((file) => !groupedFileIds.has(getFileId(file))).length
            : 0;

        return variantGroups.length + (isFlexLikeAdType && fileGroups.length === 0 ? ungroupedCount : defaultOnly) + postsForVariant;
      }

      return ungroupedCount + postsForVariant;
    },
    [
      adType,
      driveFiles,
      dropboxFiles,
      frameioFiles,
      oneDriveFiles,
      enablePlacementCustomization,
      fileGroups,
      fileVariantMap,
      files,
      groupedFileIds,
      groupVariantMap,
      importedFiles,
      importedPosts,
      isSingleGroupSplit,
      isCarouselAd,
      postVariantMap,
      selectedIgOrganicPosts,
    ],
  );

  const variantOverviewRows = useMemo(() => {
    if (!showVariantOverview) return [];

    const overviewFiles = [
      ...files,
      ...driveFiles.map((file) => ({ ...file, isDrive: true })),
      ...dropboxFiles.map((file) => ({ ...file, isDropbox: true })),
      ...(frameioFiles || []).map((file) => ({ ...file, isFrameio: true })),
      ...(oneDriveFiles || []).map((file) => ({ ...file, isOneDrive: true })),
      ...importedFiles.map((file) => ({ ...file, isMetaLibrary: true })),
    ];
    const fileById = new Map(overviewFiles.map((file) => [String(getFileId(file)), file]));
    const overviewGroups = fileGroups.map((group, index) => ({
      id: Array.isArray(group) ? `group-${index}` : String(group.id),
      index,
      fileIds: getGroupFileIds(group).map(String),
    }));
    const groupedIds = new Set(overviewGroups.flatMap((group) => group.fileIds));
    const totalOverviewMedia = overviewFiles.length + importedPosts.length + selectedIgOrganicPosts.length;
    const toOverviewMedia = (file) => {
      const fileId = getFileId(file);
      return {
        key: fileId,
        file,
        name: getDisplayFileName(file),
        isVideo: isVideoFile(file) || file?.media_type === "VIDEO" || Boolean(file?.video_id),
        src:
          videoThumbs?.[fileId] ||
          file?.pickerThumbnail ||
          file?.thumbnail_url ||
          file?.thumbnailUrl ||
          file?.image_url ||
          file?.previewUrl ||
          file?.preview ||
          file?.media_url ||
          (file?.isMetaLibrary ? file?.url : "") ||
          (file?.isDrive ? `https://drive.google.com/thumbnail?id=${file.id}&sz=w160-h120` : "") ||
          file?.directLink ||
          file?.icon ||
          "",
      };
    };

    return variants.map((variant, variantIndex) => {
      const snapshot = getVariantState(variant.id) || {};
      const mediaItems = [];

      if (totalOverviewMedia === 1) {
        const onlyFile = overviewFiles[0] || importedPosts[0] || selectedIgOrganicPosts[0];
        if (onlyFile) mediaItems.push({ label: "Ad 1", files: [onlyFile], isGroup: false });
      } else {
        overviewGroups
          .filter((group) => isSingleGroupSplit || (groupVariantMap[group.id] || "default") === variant.id)
          .forEach((group) => {
            mediaItems.push({
              label: `Group ${group.index + 1}`,
              files: group.fileIds.map((fileId) => fileById.get(fileId)).filter(Boolean),
              isGroup: true,
            });
          });

        const assignedUngrouped = overviewFiles.filter((file) => {
          const fileId = String(getFileId(file));
          return !groupedIds.has(fileId) && (fileVariantMap[fileId] || "default") === variant.id;
        });
        if ((isCarouselAd || isFlexLikeAdType) && assignedUngrouped.length > 0) {
          mediaItems.push({ label: "Ad", files: assignedUngrouped, isGroup: false });
        } else {
          assignedUngrouped.forEach((file) => mediaItems.push({ label: `Ad ${mediaItems.length + 1}`, files: [file], isGroup: false }));
        }

        importedPosts
          .filter((post) => (postVariantMap[`post:${post.id}`] || "default") === variant.id)
          .forEach((post) => mediaItems.push({ label: `Ad ${mediaItems.length + 1}`, files: [post], isGroup: false }));
        selectedIgOrganicPosts
          .filter((post) => (postVariantMap[`igpost:${post.source_instagram_media_id}`] || "default") === variant.id)
          .forEach((post) => mediaItems.push({ label: `Ad ${mediaItems.length + 1}`, files: [post], isGroup: false }));
      }

      const campaignIds = Array.isArray(snapshot.selectedCampaign)
        ? snapshot.selectedCampaign
        : snapshot.selectedCampaign
          ? [snapshot.selectedCampaign]
          : [];
      const isNewAdSet = Boolean(snapshot.showDuplicateBlock);
      const adSetOptions = Array.isArray(snapshot.adSets) ? snapshot.adSets : adSets;
      const profileDestination = getProfileDestinationType({
        campaignObjective: snapshot.campaignObjective,
        duplicateAdSet: snapshot.duplicateAdSet,
        selectedAdSets: snapshot.selectedAdSets,
        adSets: adSetOptions,
      });

      return {
        id: variant.id,
        name: variant.name,
        color: VARIANT_COLORS[variantIndex % VARIANT_COLORS.length],
        adCount: countFilesForVariant(variant.id),
        campaignIds,
        adSetIds: snapshot.selectedAdSets || [],
        adSetOptions,
        isNewAdSet,
        newAdSetShared: shareNewAdSet && variants.length > 1,
        duplicateAdSet: snapshot.duplicateAdSet || "",
        newAdSetName: snapshot.newAdSetName || "",
        pageId: snapshot.pageId || "",
        instagramAccountId: snapshot.instagramAccountId || "",
        isPartnershipAd: Boolean(snapshot.isPartnershipAd),
        partnerIgAccountId: snapshot.partnerIgAccountId || "",
        partnerFbPageId: snapshot.partnerFbPageId || "",
        partnerName: snapshot.partnerName || "",
        partnershipIdentityMode: snapshot.partnershipIdentityMode || "dynamic",
        partnershipPrimaryIdentity: snapshot.partnershipPrimaryIdentity || "brand",
        adNameFormula: snapshot.adNameFormulaV2?.rawInput || "",
        selectedTemplate: snapshot.selectedTemplate || "",
        messages: snapshot.messages || [],
        headlines: snapshot.headlines || [],
        descriptions: snapshot.descriptions || [],
        links: snapshot.link || [],
        customLink: snapshot.customLink || "",
        showCustomLink: Boolean(snapshot.showCustomLink),
        destinationType: snapshot.destinationType,
        cta: snapshot.cta || "LEARN_MORE",
        fixedCtaLabel: profileDestination ? getFixedProfileCtaLabel(profileDestination) : "",
        mediaItems: mediaItems.map((item) => ({ ...item, files: item.files.map(toOverviewMedia) })),
      };
    });
  }, [
    adSets,
    countFilesForVariant,
    driveFiles,
    dropboxFiles,
    fileGroups,
    fileVariantMap,
    files,
    frameioFiles,
    oneDriveFiles,
    getVariantState,
    groupVariantMap,
    importedFiles,
    importedPosts,
    isSingleGroupSplit,
    isCarouselAd,
    isFlexLikeAdType,
    pages,
    postVariantMap,
    selectedIgOrganicPosts,
    shareNewAdSet,
    showVariantOverview,
    variants,
    videoThumbs,
  ]);

  const captureFormDataAsJob = useCallback(
    (variantId = "default") => {
      const variantState = getVariantState(variantId);
      if (!variantState) return null;

      const variantAdSets = Array.isArray(variantState.adSets) ? variantState.adSets : adSets;
      const variantAdSetName = variantState.duplicateAdSet
        ? (variantState.newAdSetName || "").trim()
        : variantAdSets.find((entry) => String(entry.id) === String((variantState.selectedAdSets || [])[0]))?.name || "";

      const totalMediaCount =
        files.length +
        driveFiles.length +
        dropboxFiles.length +
        (frameioFiles?.length || 0) +
        (oneDriveFiles?.length || 0) +
        importedFiles.length +
        importedPosts.length +
        selectedIgOrganicPosts.length;
      const isSingleMediaSplit = totalMediaCount === 1;

      const filterFiles = (items, mapper = (item) => item) =>
        items.filter((item) => {
          if (isSingleMediaSplit || isSingleGroupSplit) return true;
          const file = mapper(item);
          const fileId = getFileId(file);
          const owningGroup = fileGroups.find((group) => getGroupFileIds(group).includes(fileId));

          if (owningGroup) {
            return (groupVariantMap[owningGroup.id] || "default") === variantId;
          }

          if (isFlexLikeAdType && fileGroups.length > 0) {
            return false;
          }

          if (isCarouselAd) {
            return variantId === "default";
          }

          // Ungrouped placement-customization media launches as standalone ads.
          return (fileVariantMap[fileId] || "default") === variantId;
        });

      const variantFiles = filterFiles(files);
      const variantDriveFiles = filterFiles(driveFiles, (file) => ({ ...file, isDrive: true }));
      const variantDropboxFiles = filterFiles(dropboxFiles, (file) => ({ ...file, isDropbox: true }));
      const variantFrameioFiles = filterFiles(frameioFiles || [], (file) => ({ ...file, isFrameio: true }));
      const variantOneDriveFiles = filterFiles(oneDriveFiles || [], (file) => ({ ...file, isOneDrive: true }));
      const variantImportedFiles = filterFiles(importedFiles, (file) => ({ ...file, isMetaLibrary: true }));
      const variantFileGroups = fileGroups.filter((group) => isSingleGroupSplit || (groupVariantMap[group.id] || "default") === variantId);
      const variantImportedPosts = importedPosts.filter(
        (post) => isSingleMediaSplit || (postVariantMap[`post:${post.id}`] || "default") === variantId,
      );
      const variantIgOrganicPosts = selectedIgOrganicPosts.filter(
        (post) => isSingleMediaSplit || (postVariantMap[`igpost:${post.source_instagram_media_id}`] || "default") === variantId,
      );

      const formDescriptions = enablePlacementCustomization
        ? [(variantState.descriptions || [""])[0] || ""]
        : [...(variantState.descriptions || [""])];

      const formData = {
        headlines: [...(variantState.headlines || [""])],
        descriptions: formDescriptions,
        messages: [...(variantState.messages || [""])],
        link: [...(variantState.link || [""])],
        displayLink: availableDisplayLinks.length > 1
          ? (availableDisplayLinks.includes(variantState.displayLink) ? variantState.displayLink : availableDisplayLinks[0])
          : undefined,
        // Only a non-default saved template is sent; otherwise the server uses the default UTMs as before
        utmTemplate: availableUtmTemplates.some((template) => !template.isDefault && template.name === variantState.utmTemplate)
          ? variantState.utmTemplate
          : undefined,
        destinationType: variantState.destinationType === "instant_experience" ? "instant_experience" : "website",
        instantExperienceId: variantState.instantExperienceId || "",
        phoneNumber: variantState.phoneNumber || "",
        cta: variantState.cta || "LEARN_MORE",
        files: [...variantFiles],
        driveFiles: [...variantDriveFiles],
        dropboxFiles: [...variantDropboxFiles],
        frameioFiles: [...variantFrameioFiles],
        oneDriveFiles: [...variantOneDriveFiles],
        videoThumbs: { ...videoThumbs },
        thumbnail,
        importedPosts: [...variantImportedPosts],
        importedPostAdNames: { ...importedPostAdNames },
        importedFiles: [...variantImportedFiles],
        selectedIgOrganicPosts: [...variantIgOrganicPosts],
        selectedAdSets: [...(variantState.selectedAdSets || [])],
        duplicateAdSet: variantState.duplicateAdSet || "",
        newAdSetName: variantState.newAdSetName || "",
        newAdSetSettings: variantState.newAdSetSettings ? JSON.parse(JSON.stringify(variantState.newAdSetSettings)) : null,
        pageId: variantState.pageId || "",
        instagramAccountId: variantState.instagramAccountId || "",
        selectedAdAccount: variantState.selectedAdAccount || "",
        selectedCampaign: Array.isArray(variantState.selectedCampaign) ? [...variantState.selectedCampaign] : variantState.selectedCampaign,
        launchPaused: Boolean(variantState.launchPaused),
        discloseAiMedia: Boolean(variantState.discloseAiMedia),
        isPoliticalAd: Boolean(variantState.isPoliticalAd),
        pixelTrackingOverride: showPixelTrackingOverride
          ? { ...(variantState.pixelTrackingOverride || EMPTY_PIXEL_TRACKING_OVERRIDE) }
          : { ...EMPTY_PIXEL_TRACKING_OVERRIDE },
        adType,
        isCarouselAd,
        enablePlacementCustomization,
        fileGroups: variantFileGroups.map((group) => [...getGroupFileIds(group)]),
        selectedShopDestination: variantState.selectedShopDestination || "",
        selectedShopDestinationType: variantState.selectedShopDestinationType || "",
        selectedShopProductCatalogId: variantState.selectedShopProductCatalogId || "",
        productExtensionProductSetId: variantState.productExtensionProductSetId || "",
        productExtensionProductCatalogId: variantState.productExtensionProductCatalogId || "",
        selectedForm: variantState.selectedForm || null,
        selectedTemplate: variantState.selectedTemplate || "",
        isPartnershipAd: Boolean(variantState.isPartnershipAd),
        partnerIgAccountId: variantState.partnerIgAccountId || "",
        partnerFbPageId: variantState.partnerFbPageId || "",
        partnershipIdentityMode: variantState.partnershipIdentityMode || "dynamic",
        partnershipPrimaryIdentity: variantState.partnershipPrimaryIdentity || "brand",
        partnershipSource: variantState.partnershipSource || "creator",
        partnershipAdCodes: [...(variantState.partnershipAdCodes || [])],
        partnershipCodeCaptions: { ...(variantState.partnershipCodeCaptions || {}) },
        adNameFormulaV2: variantState.adNameFormulaV2
          ? {
            ...variantState.adNameFormulaV2,
            selectedTemplate: variantState.selectedTemplate || "",
            adSetNameContext:
              !variantState.duplicateAdSet && (variantState.selectedAdSets || []).length > 1
                ? PER_AD_SET_NAME_PLACEHOLDER
                : variantAdSetName,
          }
          : null,
        adValues: variantState.adValues ? JSON.parse(JSON.stringify(variantState.adValues)) : {},
        adScheduleStartTime: variantState.adScheduleStartTime || null,
        adScheduleEndTime: variantState.adScheduleEndTime || null,
        adSets: [...variantAdSets],
        adSetDisplayName: variantState.duplicateAdSet
          ? variantState.newAdSetName || "New Ad Set"
          : (variantState.selectedAdSets || []).length === 1
            ? variantAdSetName || "selected ad set"
            : `${(variantState.selectedAdSets || []).length} adsets`,
      };

      return {
        id: uuidv4(),
        createdAt: Date.now(),
        status: "queued",
        adCount: computeAdCount(formData),
        variantId,
        variantName: variants.find((variant) => variant.id === variantId)?.name || "Default",
        showVariantLabel: false,
        formData,
      };
    },
    [
      adSets,
      adType,
      computeAdCount,
      driveFiles,
      dropboxFiles,
      frameioFiles,
      oneDriveFiles,
      enablePlacementCustomization,
      fileGroups,
      fileVariantMap,
      files,
      getVariantState,
      availableDisplayLinks,
      groupVariantMap,
      importedFiles,
      importedPosts,
      importedPostAdNames,
      isSingleGroupSplit,
      isCarouselAd,
      postVariantMap,
      selectedIgOrganicPosts,
      showPixelTrackingOverride,
      thumbnail,
      variants,
      videoThumbs,
    ],
  );

  const addCompletedJob = useCallback((completedJob) => {
    setCompletedJobs((prev) => {
      // Failed jobs keep their form data so every one of them can be restored this session.
      return [...prev, completedJob];
    });
  }, []);

  // Variant jobs of a batch where every job failed outright (nothing created).
  // Returns null when some job succeeded, is still queued, or was removed.
  const getFullyFailedBatchJobs = useCallback(
    (job) => {
      if (!job?.batchId || !job.batchJobCount || job.kind === "shared-ad-set") return null;
      const failedJobs = completedJobs.filter(
        (entry) => entry.batchId === job.batchId && entry.kind !== "shared-ad-set" && entry.status === "error" && !(entry.successCount > 0),
      );
      return failedJobs.length === job.batchJobCount ? failedJobs : null;
    },
    [completedJobs],
  );

  const handleRetryJob = useCallback(
    (job) => {
      const batch = job?.batchSnapshot;
      if (!batch || !restoreBatchSnapshot) return;

      // A variant snapshot plus the ad set targeting its job actually launched with.
      // After a shared ad set was created, jobs target it directly, so a restore
      // must point at that ad set instead of creating another one.
      const withLaunchTargeting = (snapshot, launched) => {
        if (!snapshot || !launched) return snapshot;
        const campaigns = Array.isArray(launched.selectedCampaign)
          ? [...launched.selectedCampaign]
          : launched.selectedCampaign
            ? [launched.selectedCampaign]
            : snapshot.selectedCampaign;
        return {
          ...snapshot,
          selectedCampaign: campaigns,
          selectedAdSets: [...(launched.selectedAdSets || [])],
          adSets: launched.adSets ? [...launched.adSets] : snapshot.adSets,
          duplicateAdSet: launched.duplicateAdSet || "",
          showDuplicateBlock: Boolean(launched.duplicateAdSet),
          newAdSetName: launched.duplicateAdSet ? launched.newAdSetName || "" : "",
          newAdSetSettings: launched.duplicateAdSet ? launched.newAdSetSettings || null : null,
        };
      };

      const restoreFormExtras = (extras = {}) => {
        setImportedPostAdNames({ ...(extras.importedPostAdNames || {}) });
        setPromoCodeAutoDetect(Boolean(extras.promoCodeAutoDetect));
        setWhatsAppWelcomeMessage(extras.whatsAppWelcomeMessage || "");
        setTestMultipleLps(Boolean(extras.testMultipleLps));
        setExtraLandingPages((extras.extraLandingPages || []).map((entry) => ({ ...entry })));
      };

      // Whole batch: the shared ad set could not be created (no variant job ran),
      // or every variant job failed. Restore every variant with its own media.
      const sharedAdSetFailed = job.kind === "shared-ad-set";
      const failedBatchJobs = sharedAdSetFailed ? [] : getFullyFailedBatchJobs(job);
      if (failedBatchJobs) {
        const launchedByVariant = new Map(failedBatchJobs.map((entry) => [entry.variantId, entry.formData]));
        restoreBatchSnapshot({
          ...batch,
          variants: batch.variants.map((variant) => ({
            ...variant,
            snapshot: withLaunchTargeting(variant.snapshot, launchedByVariant.get(variant.id)),
          })),
        });
        restoreFormExtras(batch.formExtras);

        const restoredIds = new Set([job.id, ...failedBatchJobs.map((entry) => entry.id)]);
        setCompletedJobs((prev) => prev.filter((entry) => !restoredIds.has(entry.id)));
        toast.success(
          batch.variants.length > 1
            ? `All ${batch.variants.length} variants restored — review and resubmit when ready.`
            : "Form restored — review and resubmit when ready.",
        );
        return;
      }

      // Single job: restore only this variant's copy, targeting and media as the form.
      // After a partial success, only the media and ad sets of the failed ads.
      if (!job.formData) return;
      const scoped = job.status === "partial-success" && job.restoreScope
        ? scopeFormDataToFailedAds(job.formData, job.restoreScope, batch.configuration?.partnershipAdCodes || [])
        : null;
      const d = scoped ? scoped.formData : job.formData;
      // A variant left untouched after an ad account switch has no snapshot of its own.
      const variantSnapshot =
        batch.variants.find((entry) => entry.id === job.variantId)?.snapshot ||
        batch.variants.find((entry) => entry.id === batch.activeVariantId)?.snapshot;
      restoreBatchSnapshot({
        activeVariantId: "default",
        variants: [{ id: "default", name: "Default", snapshot: withLaunchTargeting(variantSnapshot, d) }],
        configuration: scoped
          ? { ...batch.configuration, partnershipAdCodes: scoped.partnershipAdCodes }
          : batch.configuration,
        media: {
          files: d.files || [],
          driveFiles: d.driveFiles || [],
          dropboxFiles: d.dropboxFiles || [],
          frameioFiles: d.frameioFiles || [],
          oneDriveFiles: d.oneDriveFiles || [],
          importedFiles: d.importedFiles || [],
          importedPosts: d.importedPosts || [],
          selectedIgOrganicPosts: d.selectedIgOrganicPosts || [],
          videoThumbs: d.videoThumbs || {},
          thumbnail: d.thumbnail || null,
          fileGroups: d.fileGroups || [],
          fileVariantMap: {},
          groupVariantMap: {},
          postVariantMap: {},
        },
      });
      restoreFormExtras(batch.formExtras);

      setCompletedJobs((prev) => prev.filter((entry) => entry.id !== job.id));
      if (scoped?.mayDuplicate) {
        toast.warning("Failed ads restored. Some of them were already created in the same ad set (for example on another landing page) — check Ads Manager before resubmitting to avoid duplicates.");
      } else {
        toast.success(scoped ? "Failed ads restored — review and resubmit when ready." : "Form restored — review and resubmit when ready.");
      }
    },
    [
      getFullyFailedBatchJobs,
      restoreBatchSnapshot,
      setExtraLandingPages,
      setImportedPostAdNames,
      setPromoCodeAutoDetect,
      setTestMultipleLps,
      setWhatsAppWelcomeMessage,
    ],
  );

  const adLimitWarnings = useMemo(() => {
    if (selectedAdSets.length === 0 && !duplicateAdSet) return [];

    // Calculate how many ads this job will create per ad set
    let newAdsPerAdSet = 0;

    if (importedPosts.length > 0) {
      newAdsPerAdSet = importedPosts.length;
    } else if (isCarouselAd) {
      newAdsPerAdSet = fileGroups.length > 0 ? fileGroups.length : 1;
    } else if (enablePlacementCustomization) {
      const groupedFileIds = new Set(fileGroupsAsArrays.flat());
      const ungroupedCount = [
        ...files,
        ...driveFiles.map((f) => ({ ...f, isDrive: true })),
        ...(dropboxFiles || []).map((f) => ({ ...f, isDropbox: true })),
        ...(frameioFiles || []).map((f) => ({ ...f, isFrameio: true })),
        ...(oneDriveFiles || []).map((f) => ({ ...f, isOneDrive: true })),
        ...importedFiles.map((f) => ({ ...f, isMetaLibrary: true })),
      ].filter((f) => !groupedFileIds.has(getFileId(f))).length;
      // ungrouped files pair up as placement groups of 2
      newAdsPerAdSet = fileGroups.length + Math.ceil(ungroupedCount / 2);
    } else if (isFlexLikeAdType) {
      newAdsPerAdSet = fileGroups.length > 0 ? fileGroups.length : 1;
    } else if (selectedIgOrganicPosts.length > 0) {
      newAdsPerAdSet = selectedIgOrganicPosts.length;
    } else {
      newAdsPerAdSet =
        files.length + driveFiles.length + importedFiles.length + (dropboxFiles?.length || 0) + (frameioFiles?.length || 0) + oneDriveFiles.length;
    }

    const warnings = [];
    const campaignIdFor = (adSet) => adSet.campaignId ?? adSet.campaign_id ?? (selectedCampaign.length === 1 ? selectedCampaign[0] : null);

    for (const campaignId of selectedCampaign) {
      const campaign = campaigns.find((entry) => entry.id === campaignId);
      const campaignAdSets = adSets.filter((adSet) => campaignIdFor(adSet) === campaignId);
      const targetAdSets = campaignAdSets.filter((adSet) => selectedAdSets.includes(adSet.id));
      // A newly created ad set receives this job's ads in the first selected campaign.
      const targetCount = duplicateAdSet ? Number(campaignId === selectedCampaign[0]) : targetAdSets.length;
      if (targetCount === 0) continue;

      const state = campaign?.advantage_state_info;
      if (state?.advantage_state === "ADVANTAGE_PLUS_SALES" && state?.advantage_audience_state === "ENABLED") {
        const totalAds = campaignAdSets.reduce((total, adSet) => total + (Number(adSet.totalAds) || 0), 0);
        if (totalAds + newAdsPerAdSet * targetCount > 150) {
          warnings.push({
            key: campaignId,
            message: `${selectedCampaign.length > 1 ? `${campaign.name || campaignId}: ` : ""}Sales campaigns using Advantage+ Audience can contain a maximum of 150 ads and your campaign has ${totalAds} ads. Publishing ads can lead to errors.`,
          });
        }
      } else if (duplicateAdSet ? newAdsPerAdSet > 50 : targetAdSets.some((adSet) => (Number(adSet.totalAds) || 0) + newAdsPerAdSet > 50)) {
        warnings.push({ key: campaignId, message: "This might push your ad set past the 50 ads limit!" });
      }
    }
    return warnings;
  }, [
    campaigns,
    selectedCampaign,
    duplicateAdSet,
    selectedAdSets,
    adSets,
    importedPosts,
    isCarouselAd,
    fileGroups,
    fileGroupsAsArrays,
    enablePlacementCustomization,
    files,
    driveFiles,
    dropboxFiles,
    frameioFiles,
    oneDriveFiles,
    importedFiles,
    adType,
    isFlexLikeAdType,
    selectedIgOrganicPosts,
  ]);

  function waitForUploadRetry(delay, signal) {
    return new Promise((resolve, reject) => {
      const cancel = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
        reject(new DOMException("Cancelled", "AbortError"));
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", cancel);
        resolve();
      }, delay);
      signal?.addEventListener("abort", cancel, { once: true });
      if (signal?.aborted) cancel();
    });
  }

  async function uploadChunkWithRetry(getUrl, chunk, contentType, partNumber, maxRetries = 6, signal = null) {
    let rejectedUrl = null;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      let url;
      try {
        url = await getUrl(partNumber, rejectedUrl);
        rejectedUrl = null;
        return await axios.put(url, chunk, {
          headers: { "Content-Type": contentType },
          signal, // This makes axios reject immediately on abort
        });
      } catch (error) {
        if (axios.isCancel(error) || error.name === "AbortError" || signal?.aborted) {
          throw new DOMException("Cancelled", "AbortError");
        }
        const status = error.response?.status;
        // Renew rejected S3 credentials, keeping the same upload ID and part.
        if (status === 403 && url) rejectedUrl = url;
        const retryable = !status || [403, 408, 429].includes(status) || status >= 500;
        if (!retryable || attempt === maxRetries) throw error;
        const delay = Math.min(1000 * 2 ** (attempt - 1), 30000) + Math.random() * 1000;
        await waitForUploadRetry(delay, signal);
      }
    }
  }

  const uploadToS3 = async (file, onChunkUploaded, uniqueId, maxUploadRetries = 2, signal = null, retryUploadLimit = null) => {
    // Validate inputs
    if (!file) {
      console.error("❌ FATAL: No file provided to uploadToS3");
      throw new Error("No file provided for upload");
    }

    if (!file.name) {
      console.error("❌ FATAL: File has no name property:", file);
      throw new Error("File missing name property");
    }

    if (!file.type) {
      console.error("❌ FATAL: File has no type property:", file);
      throw new Error("File missing type property");
    }

    if (typeof file.size !== "number") {
      console.error("❌ FATAL: File has invalid size:", {
        size: file.size,
        sizeType: typeof file.size,
      });
      throw new Error("File missing or invalid size property");
    }

    const CHUNK_SIZE = 10 * 1024 * 1024; // 10 MB
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

    let lastError = null;

    // Detect fastest region once per session; cached after first call.
    const region = await detectFastestS3Region();

    const runUploadAttempt = async (uploadAttempt) => {
      let uploadId = null;
      let s3Key = null;

      try {
        const startPayload = {
          fileName: file.name,
          fileType: file.type,
          region,
        };

        const startResponse = await axios.post(`${API_BASE_URL}/auth/s3/start-upload`, startPayload, { withCredentials: true, signal });

        uploadId = startResponse.data.uploadId;
        s3Key = startResponse.data.key;

        if (!uploadId || !s3Key) {
          console.error("❌ Invalid start-upload response:", startResponse.data);
          throw new Error("Invalid response from start-upload endpoint");
        }

        const urlsPayload = {
          key: s3Key,
          uploadId: uploadId,
          parts: totalChunks,
          region,
        };

        const chunkController = new AbortController();
        const cancelChunks = () => chunkController.abort();
        signal?.addEventListener("abort", cancelChunks, { once: true });
        if (signal?.aborted) cancelChunks();
        let completedParts;
        try {
          let partUrls = new Map();
          let urlsFetchedAt = 0;
          let refreshPromise = null;
          const getPartUrl = async (partNumber, rejectedUrl) => {
            // The server signs URLs for 10 minutes. Refresh before queued parts
            // reach that deadline; concurrent workers share one refresh request.
            if (!partUrls.size || Date.now() - urlsFetchedAt >= 8 * 60 * 1000 ||
              (rejectedUrl && partUrls.get(partNumber) === rejectedUrl)) {
              if (!refreshPromise) {
                refreshPromise = (async () => {
                  const requestedAt = Date.now();
                  const response = await axios.post(`${API_BASE_URL}/auth/s3/get-upload-urls`, urlsPayload, {
                    withCredentials: true,
                    signal: chunkController.signal,
                  });
                  const parts = response.data.parts;
                  if (!Array.isArray(parts) || parts.length !== totalChunks ||
                    parts.some((part, index) => part.partNumber !== index + 1 || !part.url)) {
                    throw new Error("Invalid presigned URLs response");
                  }
                  partUrls = new Map(parts.map((part) => [part.partNumber, part.url]));
                  urlsFetchedAt = requestedAt;
                })().finally(() => { refreshPromise = null; });
              }
              await refreshPromise;
            }
            return partUrls.get(partNumber);
          };

          const chunkConcurrency = uploadAttempt > 1 ? 1 : 5;
          const limit = pLimit(chunkConcurrency);

          const uploadPromises = Array.from({ length: totalChunks }, (_, index) => {
            const partNumber = index + 1;
            const start = (partNumber - 1) * CHUNK_SIZE;
            const end = start + CHUNK_SIZE;
            const chunk = file.slice(start, end);

            return limit(async () => {
              try {
                const uploadResponse = await uploadChunkWithRetry(getPartUrl, chunk, file.type, partNumber, 6, chunkController.signal);

                const etag = uploadResponse.headers.etag;
                if (!etag) {
                  console.error(`❌ No ETag received for chunk ${partNumber}`);
                  throw new Error(`No ETag received for part ${partNumber}`);
                }

                const cleanEtag = etag.replace(/"/g, "");
                // Only count a successfully uploaded part once on the first attempt.
                if (onChunkUploaded && uploadAttempt === 1) onChunkUploaded();
                return { PartNumber: partNumber, ETag: cleanEtag };
              } catch (chunkError) {
                console.error(`❌ Error uploading chunk ${partNumber}:`, {
                  error: chunkError.message,
                  status: chunkError.response?.status,
                  statusText: chunkError.response?.statusText,
                  responseData: chunkError.response?.data,
                });
                throw chunkError;
              }
            });
          });

          try {
            completedParts = await Promise.all(uploadPromises);
          } catch (error) {
            // Stop active PUTs and drain queued work before aborting the S3 upload.
            chunkController.abort();
            await Promise.allSettled(uploadPromises);
            throw error;
          }
        } finally {
          signal?.removeEventListener("abort", cancelChunks);
        }

        const completePayload = {
          key: s3Key,
          uploadId: uploadId,
          parts: completedParts,
          region,
        };

        let completeResponse;
        for (let attempt = 1; attempt <= 5; attempt++) {
          try {
            completeResponse = await axios.post(`${API_BASE_URL}/auth/s3/complete-upload`, completePayload, { withCredentials: true, signal });
            break;
          } catch (error) {
            if (axios.isCancel(error) || error.name === "AbortError" || signal?.aborted) throw error;
            if (attempt === 5) {
              throw error;
            }
            const delay = 2000 * Math.pow(2, attempt - 1);

            await waitForUploadRetry(delay, signal);
          }
        }

        const result = {
          name: file.name,
          type: file.type,
          size: file.size,
          s3Url: completeResponse.data.publicUrl,
          isS3Upload: true,
          uniqueId: uniqueId,
        };

        return result;
      } catch (error) {
        lastError = error;

        if (axios.isCancel(error) || error.name === "AbortError" || signal?.aborted) {
          if (uploadId && s3Key) {
            try {
              await axios.post(`${API_BASE_URL}/auth/s3/abort-upload`, { key: s3Key, uploadId: uploadId, region }, { withCredentials: true });
            } catch (abortError) {
              console.error("Failed to abort S3 upload:", abortError.message);
            }
          }

          const cancelError = new DOMException(`Upload cancelled for ${file.name}`, "AbortError");
          throw cancelError;
        }

        // Abort the current upload before retrying
        if (uploadId && s3Key) {
          try {
            await axios.post(`${API_BASE_URL}/auth/s3/abort-upload`, { key: s3Key, uploadId: uploadId, region }, { withCredentials: true });
          } catch (abortError) {
            console.error("❌ Failed to abort upload:", abortError.message);
          }
        }

        // If not the last attempt, wait before retrying
        if (uploadAttempt < maxUploadRetries) {
          const delay = 3000 * uploadAttempt;

          await waitForUploadRetry(delay, signal);
        }
      }
    };

    // Retry loop for the entire upload process
    for (let uploadAttempt = 1; uploadAttempt <= maxUploadRetries; uploadAttempt++) {
      const uploadResult =
        uploadAttempt > 1 && retryUploadLimit ? await retryUploadLimit(() => runUploadAttempt(uploadAttempt)) : await runUploadAttempt(uploadAttempt);

      if (uploadResult) {
        return uploadResult;
      }
    }

    // All retries exhausted
    console.error("❌ === S3 UPLOAD FAILED AFTER ALL RETRIES ===");
    console.error("❌ Final error details:", {
      fileName: file.name,
      error: lastError?.message,
      status: lastError?.response?.status,
      statusText: lastError?.response?.statusText,
      responseData: lastError?.response?.data,
      stack: lastError?.stack,
    });

    throw new Error(`Failed to upload ${file.name} to S3 after ${maxUploadRetries} attempts: ${lastError?.message}`);
  };

  async function uploadDriveFileToS3(file, maxRetries = 3, signal = null) {
    // supportsAllDrives=true so files living in a Shared Drive can be downloaded too.
    const driveDownloadUrl = `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media&supportsAllDrives=true`;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const res = await fetch(`${API_BASE_URL}/api/upload-from-drive`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify({
            driveFileUrl: driveDownloadUrl,
            fileName: file.name,
            mimeType: file.mimeType,
            size: file.size,
          }),
          signal,
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "S3 upload failed");

        // Success! Return the result
        return {
          ...file,
          s3Url: data.s3Url,
          isS3Upload: true,
        };
      } catch (error) {
        if (axios.isCancel(error) || error.name === "AbortError" || signal?.aborted) {
          throw new DOMException(`Upload cancelled for ${file.name}`, "AbortError");
        }
        if (attempt === maxRetries) {
          throw new Error(`S3 upload failed after ${maxRetries} attempts: ${error.message}`);
        }

        // Wait before retrying (exponential backoff: 1s, 2s, 4s)
        const delayMs = Math.pow(2, attempt - 1) * 1000;
        // console.log(`Upload attempt ${attempt} failed, retrying in ${delayMs}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  async function uploadDropboxFileToS3(file, maxRetries = 3, signal = null) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const res = await fetch(`${API_BASE_URL}/api/upload-from-dropbox`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            fileId: file.dropboxId,
            fileName: file.name,
            mimeType: file.mimeType || getMimeFromName(file.name),
          }),
          signal,
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "S3 upload failed");

        return {
          ...file,
          s3Url: data.s3Url,
          isS3Upload: true,
        };
      } catch (error) {
        if (axios.isCancel(error) || error.name === "AbortError" || signal?.aborted) {
          throw new DOMException(`Upload cancelled for ${file.name}`, "AbortError");
        }

        if (attempt === maxRetries) {
          throw new Error(`Dropbox S3 upload failed after ${maxRetries} attempts: ${error.message}`);
        }
        const delayMs = Math.pow(2, attempt - 1) * 1000;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  async function uploadFrameioFileToS3(file, maxRetries = 3, signal = null) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const res = await fetch(`${API_BASE_URL}/api/upload-from-frameio`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            accountId: file.frameioAccountId,
            fileId: file.frameioId,
            fileName: file.name,
            mimeType: file.mimeType || getMimeFromName(file.name),
          }),
          signal,
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "S3 upload failed");

        return {
          ...file,
          s3Url: data.s3Url,
          isS3Upload: true,
        };
      } catch (error) {
        if (axios.isCancel(error) || error.name === "AbortError" || signal?.aborted) {
          throw new DOMException(`Upload cancelled for ${file.name}`, "AbortError");
        }
        if (attempt === maxRetries) {
          throw new Error(`Frame.io S3 upload failed after ${maxRetries} attempts: ${error.message}`);
        }
        const delayMs = Math.pow(2, attempt - 1) * 1000;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  // Every OneDrive video is streamed server-side from OneDrive into S3.
  async function uploadOneDriveFileToS3(file, maxRetries = 3, signal = null) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const res = await fetch(`${API_BASE_URL}/api/upload-from-onedrive`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            driveId: file.oneDriveDriveId,
            itemId: file.oneDriveItemId,
            fileName: file.name,
          }),
          signal,
        });

        const data = await res.json();
        if (!res.ok) {
          const error = new Error(data.error || "S3 upload failed");
          // Reconnect/permission problems will not succeed on retry.
          error.noRetry = res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404;
          throw error;
        }

        return {
          ...file,
          s3Url: data.s3Url,
          isS3Upload: true,
          width: file.width || data.width || null,
          height: file.height || data.height || null,
        };
      } catch (error) {
        if (axios.isCancel(error) || error.name === "AbortError" || signal?.aborted) {
          throw new DOMException(`Upload cancelled for ${file.name}`, "AbortError");
        }
        if (attempt === maxRetries || error.noRetry) {
          throw new Error(`OneDrive S3 upload failed for ${file.name}: ${error.message}`);
        }
        const delayMs = Math.pow(2, attempt - 1) * 1000;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  const ctaOptions = CTA_OPTIONS;

  const selectedCtaLabel = ctaOptions.find((option) => option.value === cta)?.label;
  const lowerCtaSearch = ctaSearch.toLowerCase();
  const filteredCtaOptions = ctaSearch ? ctaOptions.filter((option) => option.label.toLowerCase().includes(lowerCtaSearch)) : ctaOptions;

  const handleCtaSelect = (value) => {
    setCta(value);
    setCtaOpen(false);
    setCtaSearch("");
  };

  const availableLinks = useMemo(() => adAccountSettings?.links || [], [adAccountSettings?.links]);
  const defaultLink = availableLinks.find((l) => l.isDefault) || availableLinks[0];
  const usesLegacyTemplateAdName = String(userId || "") === LEGACY_TEMPLATE_AD_NAME_USER_ID;

  const templateLinkPairs = useMemo(() => adAccountSettings?.templateLinkSync?.enabled
    ? validTemplateLinkPairs(adAccountSettings.templateLinkSync, copyTemplates, availableLinks)
    : [], [adAccountSettings?.templateLinkSync, copyTemplates, availableLinks]);

  const filteredPages = useMemo(
    () => pages.filter((page) => page.name.toLowerCase().includes(pageSearchValue.toLowerCase())),
    [pages, pageSearchValue],
  );

  const filteredInstagramAccounts = useMemo(() => {
    // Flatten each page's primary IG account plus any hardcoded extras
    // (additionalInstagramAccounts). Wrap each as { instagramAccount } so the
    // render loop below can keep reading `item.instagramAccount` unchanged.
    const seen = new Set();
    return pages
      .flatMap((page) => [...(page.instagramAccount ? [page.instagramAccount] : []), ...(page.additionalInstagramAccounts || [])])
      .filter((acct) => {
        if (!acct?.id || seen.has(acct.id)) return false;
        seen.add(acct.id);
        return true;
      })
      .filter((acct) => acct.username?.toLowerCase().includes(instagramSearchValue.toLowerCase()))
      .map((instagramAccount) => ({ instagramAccount }));
  }, [pages, instagramSearchValue]);
  const hasPages = pages.length > 0;
  const hasInstagramAccounts = pages.some((page) => page.instagramAccount || page.additionalInstagramAccounts?.length);
  // Selected IG account's details. Primary accounts are checked first so
  // regular users resolve exactly as before; hardcoded extras are the fallback.
  const selectedInstagramDetails =
    pages.find((p) => p.instagramAccount?.id === instagramAccountId)?.instagramAccount ||
    pages.flatMap((p) => p.additionalInstagramAccounts || []).find((acct) => acct.id === instagramAccountId);
  // Selected Page has no Instagram: offer to create a Page-backed Instagram account for it.
  const selectedFormPage = pages.find((p) => p.id === pageId);
  const selectedPageNeedsInstagram = pageHasNoInstagram(selectedFormPage);
  // Stores a new Page-backed IG account on its Page and selects it on the variant it was
  // created from, plus every other variant on that Page that has no Instagram yet, so no
  // one is offered to create it again.
  const applyPageBackedIgToVariants = (sourceVariantId, pageIdForIg, instagramAccount) => {
    setPages((prev) => attachInstagramToPage(prev, pageIdForIg, instagramAccount));
    const patch = { instagramAccountId: instagramAccount.id };
    const variantIds = variants?.length ? variants.map((variant) => variant.id) : [sourceVariantId];
    if (!variantIds.includes(sourceVariantId)) variantIds.push(sourceVariantId);
    variantIds.forEach((variantId) => {
      if (variantId === sourceVariantId) return updateVariantFields(variantId, patch);
      const state = getVariantState(variantId);
      if (state && String(state.pageId) === String(pageIdForIg) && !state.instagramAccountId) updateVariantFields(variantId, patch);
    });
  };
  const handlePageBackedIgCreated = (instagramAccount) => {
    applyPageBackedIgToVariants(activeVariantId, selectedFormPage.id, instagramAccount);
  };

  const refreshPages = async () => {
    setIsLoading(true);
    setIsPagesLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/fetch-pages`, {
        credentials: "include",
      });

      const data = await res.json();

      if (data.pages) {
        toast.success("Pages refreshed successfully!");
        setPages(data.pages);

        // ✅ Retain selected page and IG account if still valid
        const updatedPage = data.pages.find((p) => p.id === pageId);
        const updatedInstagram = data.pages
          .flatMap((p) => [...(p.instagramAccount ? [p.instagramAccount] : []), ...(p.additionalInstagramAccounts || [])])
          .find((acct) => acct.id === instagramAccountId);

        if (!updatedPage) setPageId("");
        if (!updatedInstagram) setInstagramAccountId("");
      } else {
        toast.error("No pages returned.");
      }
    } catch (err) {
      toast.error(`Failed to fetch pages: ${err.message || "Unknown error"}`);
      console.error("Failed to fetch pages:", err);
    } finally {
      setIsLoading(false);
      setIsPagesLoading(false);
    }
  };

  // This useEffect now only handles the UI updates for the progress bar.
  useEffect(() => {
    if (currentJob && currentJob.kind !== "shared-ad-set") {
      setProgress(trackedProgress);
      setProgressMessage(trackedMessage);
    }
  }, [trackedProgress, trackedMessage, currentJob]);

  // This hook STARTS a new job from the queue when ready.
  useEffect(() => {
    // Do nothing if the queue is empty or a job is already processing.
    if (jobQueue.length === 0 || isProcessingQueue) {
      return;
    }

    // ✅ Call the reset function to clear the previous job's state.
    resetProgress();
    setSettledJob(null);
    setLiveProgress({ completed: 0, succeeded: 0, failed: 0, total: 0, errors: [] });

    const jobToProcess = jobQueue[0];

    setIsProcessingQueue(true);
    setCurrentJob(jobToProcess);
    setHasStartedAnyJob(true);

    setProgress(0);
    // setMessage('Initializing...');
    setShowCompletedView(false);
    setJobId(null);
    setIsCancelling(false); // Reset for new job

    if (jobToProcess.kind === "shared-ad-set") {
      const controller = new AbortController();
      setCurrentAbortController(controller);
      currentJobIdRef.current = null;
      setIsCreatingAds(false);
      setProgressMessage(`Creating the shared ad set. ${jobToProcess.jobs.length} variant jobs will follow.`);
      prepareSharedAdSetJobs({
        jobs: jobToProcess.jobs,
        defaultSnapshot: jobToProcess.defaultSnapshot,
        enabled: true,
        duplicate: duplicateAdSetRequest,
        signal: controller.signal,
      }).then((prepared) => {
        // Replace only this preparation job. Other publish batches keep their order.
        // Every inserted job has a concrete ID and duplicateAdSet="".
        setJobQueue((previous) => previous.flatMap((job) => job.id === jobToProcess.id ? prepared.jobs : [job]));
        addCompletedJob({
          id: jobToProcess.id,
          kind: "shared-ad-set",
          status: "success",
          completedAt: Date.now(),
          message: `Created ad set “${prepared.createdAdSet.name}”.`,
          selectedAdSets: [prepared.createdAdSet.id],
          selectedAdAccount: jobToProcess.defaultSnapshot.selectedAdAccount,
        });
        try {
          onAdSetCreated?.({
            newAdSetId: prepared.createdAdSet.id,
            sourceAdSetId: prepared.sourceAdSetId,
            name: prepared.createdAdSet.name,
            campaignId: prepared.createdAdSet.campaignId,
            endTime: prepared.createdAdSet.end_time,
          });
        } catch (error) {
          console.warn("Could not refresh the local ad set list:", error);
        }
      }).catch((error) => {
        const cancelled = controller.signal.aborted || error.name === "AbortError" || axios.isCancel(error);
        const apiError = error.response?.data?.error;
        const detail = typeof apiError === "string" ? apiError : apiError?.message || error.message || "Unknown error";
        addCompletedJob({
          id: jobToProcess.id,
          kind: "shared-ad-set",
          status: cancelled ? "cancelled" : "error",
          completedAt: Date.now(),
          message: cancelled
            ? "Shared ad set creation cancelled. No variant ads were launched. The ad set may already exist in Ads Manager."
            : `Could not create shared ad set: ${detail.replace(/\.+$/, "")}. No variant ads were launched.`,
          batchId: jobToProcess.batchId,
          batchSnapshot: jobToProcess.batchSnapshot,
          sharedAdSetJob: jobToProcess,
        });
        setJobQueue((previous) => previous.filter((job) => job.id !== jobToProcess.id));
      }).finally(() => {
        setShowCompletedView(true);
        setCurrentJob(null);
        setIsProcessingQueue(false);
        setCurrentAbortController(null);
        setIsCancelling(false);
      });
      return;
    }

    handleCreateAd(jobToProcess).finally(() => {
      // Finish cleanup before publishing a result that can start the next job.
      setCurrentAbortController(null);
      currentJobIdRef.current = null;
    }).then((result) => {
      setSettledJob({ ...result, id: jobToProcess.id });
    }).catch((err) => {
      // Don't treat cancellation as a critical error
      if (err.name === "AbortError" || axios.isCancel(err)) {
        const cancelledJob = {
          id: jobToProcess.id,
          message: "Job cancelled.",
          completedAt: Date.now(),
          status: "cancelled",
          formData: jobToProcess.formData,
          ...getJobBatchFields(jobToProcess),
        };
        addCompletedJob(cancelledJob);
        setJobQueue((prev) => prev.slice(1));
        setCurrentJob(null);
        setIsProcessingQueue(false);
        setIsCancelling(false); // <-- AND HERE

        return;
      }

      const failedJob = {
        id: jobToProcess.id,
        message: `Job Failed: ${err.message || "An initialization error occurred."}`,
        completedAt: Date.now(),
        status: "error",
        formData: jobToProcess.formData,
        ...getJobBatchFields(jobToProcess),
      };
      addCompletedJob(failedJob);
      setJobQueue((prev) => prev.slice(1));
      setCurrentJob(null);
      setIsProcessingQueue(false);
      setIsCancelling(false); // <-- HERE
    });
  }, [jobQueue, isProcessingQueue, resetProgress, addCompletedJob, onAdSetCreated]);

  useEffect(() => {
    if (!isProcessingQueue || !currentJob || currentJob.kind === "shared-ad-set") {
      return; // Do nothing if a job isn't active
    }

    // SSE is for progress. Advance only after this job's requests and cleanup
    // have settled, even if its final SSE event arrived early or never arrived.
    if (settledJob?.id !== currentJob.id) {
      return;
    }
    const { status, message: trackedMessage, metaData } = settledJob;

    if (status === "complete" || status === "partial-success" || status === "error" || status === "cancelled") {
      if (status === "complete") {
        // Fix: Handle multiple adsets properly
        const selectedAdSetIds = currentJob.formData.selectedAdSets;
        let adSetDisplayText;
        if (currentJob.formData.duplicateAdSet) {
          // New adset creation case
          adSetDisplayText = currentJob.formData.newAdSetName || "New Adset";
        } else {
          // Existing adsets case
          const selectedAdSetIds = currentJob.formData.selectedAdSets;
          if (selectedAdSetIds.length === 1) {
            const adSet = adSets.find((a) => a.id === selectedAdSetIds[0]);
            adSetDisplayText = adSet?.name || "selected adset";
          } else {
            adSetDisplayText = `${selectedAdSetIds.length} adsets`;
          }
        }

        const completedJob = {
          id: currentJob.id,
          message: `${currentJob.adCount || 1} Ad${currentJob.adCount !== 1 ? "s" : ""} successfully posted to ${currentJob.formData.adSetDisplayName}`,
          completedAt: Date.now(),
          status: "success",
          selectedAdSets: currentJob.formData.selectedAdSets, // ADD THIS
          selectedAdAccount: currentJob.formData.selectedAdAccount, // ADD THIS
          successfulAdNames: metaData.successfulAdNames || [],
        };
        // setCompletedJobs(prev => [...prev, completedJob]);
        addCompletedJob(completedJob);
      } else if (status === "partial-success") {
        const completedJob = {
          id: currentJob.id,
          message: trackedMessage,
          completedAt: Date.now(),
          status: "partial-success",
          restoreScope: metaData.restoreScope,
          successCount: metaData.successCount,
          failureCount: metaData.failureCount,
          totalCount: metaData.totalCount,
          errorMessages: metaData.errorMessages,
          successfulAdNames: metaData.successfulAdNames || [],
          selectedAdSets: currentJob.formData.selectedAdSets,
          selectedAdAccount: currentJob.formData.selectedAdAccount,
          formData: currentJob.formData,
          ...getJobBatchFields(currentJob),
        };
        addCompletedJob(completedJob);
        toast.warning(trackedMessage);
      } else if (status === "cancelled") {
        const cancelledJob = {
          id: currentJob.id,
          message: trackedMessage || "Job cancelled. Some Ads might still have been made.",
          completedAt: Date.now(),
          status: "cancelled",
          successCount: metaData.successCount,
          failureCount: metaData.failureCount,
          totalCount: metaData.totalCount,
          errorMessages: metaData.errorMessages,
          successfulAdNames: metaData.successfulAdNames || [],
          selectedAdSets: currentJob.formData.selectedAdSets,
          selectedAdAccount: currentJob.formData.selectedAdAccount,
          formData: currentJob.formData,
          ...getJobBatchFields(currentJob),
        };
        addCompletedJob(cancelledJob);
      } else {
        const requiresMetaAction = metaData.errorMessages?.some((item) => item.errorCode === META_AD_CREATION_ACTION_REQUIRED);
        const failedJob = {
          id: currentJob.id,
          message: requiresMetaAction ? META_ACTION_REQUIRED_MESSAGE : `Job Failed: ${trackedMessage || "An unknown error occurred."}`,
          completedAt: Date.now(),
          status: "error",
          successCount: metaData.successCount,
          failureCount: metaData.failureCount,
          totalCount: metaData.totalCount,
          errorMessages: metaData.errorMessages,
          successfulAdNames: metaData.successfulAdNames || [],
          selectedAdSets: currentJob.formData.selectedAdSets,
          selectedAdAccount: currentJob.formData.selectedAdAccount,
          formData: currentJob.formData,
          ...getJobBatchFields(currentJob),
        };
        addCompletedJob(failedJob);
        toast.error(`Job failed: ${trackedMessage || "An unknown error occurred."}`);
      }

      // The job is finished. Clean up and advance to the next one.
      setShowCompletedView(true);
      setJobQueue((prev) => prev.slice(1));
      setCurrentJob(null);
      setIsProcessingQueue(false);
      setIsCancelling(false);
    }
  }, [settledJob, isProcessingQueue, currentJob]);

  const handleTemplateSelect = useCallback(
    (templateName, { syncLink = true } = {}) => {
      const template = copyTemplates[templateName];
      if (!template) return;

      // Loading a template is an explicit user action. Do not derive the copy from
      // selectedTemplate in an effect: variant hydration restores both the selected
      // template and independently edited copy, and that effect would overwrite the
      // restored edits with the template's saved values.
      setSelectedTemplate(templateName);
      setMessages([...(template.primaryTexts || [""])]);
      setHeadlines([...(template.headlines || [""])]);
      setDescriptions([...(template.descriptions || [""])]);
      setAddDescriptions((template.descriptions || []).some((description) => description !== ""));
      const pairedUrl = syncLink && destinationType !== "instant_experience" && templateLinkPairs.find(pair => pair.templateName === templateName)?.url;
      if (pairedUrl) {
        setLink(previous => (previous.length > 1 ? previous.map(() => pairedUrl) : [pairedUrl]));
        setShowCustomLink(false);
        setCustomLink("");
        setLinkCustomStates({});
      }
    },
    [copyTemplates, setDescriptions, setHeadlines, setMessages, setSelectedTemplate, templateLinkPairs, destinationType, setLink, setShowCustomLink, setCustomLink],
  );

  const handleSavedLinkSelect = useCallback((url, cardIndex = null) => {
    setLink(previous => cardIndex === null ? [url] : previous.map((current, index) => index === cardIndex ? url : current));
    const matchingTemplate = templateForLink(templateLinkPairs, url, selectedTemplate);
    if (matchingTemplate && matchingTemplate !== selectedTemplate) {
      handleTemplateSelect(matchingTemplate, { syncLink: false });
    }
  }, [setLink, templateLinkPairs, selectedTemplate, handleTemplateSelect]);

  // Variant overview edits. The active variant goes through the native handlers where they carry
  // form-only side effects; every other change is a snapshot patch applied by updateVariantFields.
  const [loadingAdSetVariantIds, setLoadingAdSetVariantIds] = useState([]);
  const overviewAdSetRequestRef = useRef({});

  const buildTemplatePatch = useCallback(
    (state, templateName, { syncLink = true } = {}) => {
      const template = copyTemplates[templateName];
      if (!template) return null;

      const patch = {
        selectedTemplate: templateName,
        messages: [...(template.primaryTexts || [""])],
        headlines: [...(template.headlines || [""])],
        descriptions: [...(template.descriptions || [""])],
      };
      const pairedUrl =
        syncLink && state.destinationType !== "instant_experience" && templateLinkPairs.find((pair) => pair.templateName === templateName)?.url;
      if (pairedUrl) {
        const currentLinks = state.link || [];
        patch.link = currentLinks.length > 1 ? currentLinks.map(() => pairedUrl) : [pairedUrl];
        patch.showCustomLink = false;
        patch.customLink = "";
      }
      return patch;
    },
    [copyTemplates, templateLinkPairs],
  );

  const handleOverviewTemplateSelect = useCallback(
    (variantId, templateName) => {
      if (variantId === activeVariantId) {
        handleTemplateSelect(templateName);
        return;
      }
      const patch = buildTemplatePatch(getVariantState(variantId) || {}, templateName);
      if (patch) updateVariantFields(variantId, patch);
    },
    [activeVariantId, buildTemplatePatch, getVariantState, handleTemplateSelect, updateVariantFields],
  );

  const buildLinkPatch = useCallback(
    (state, url, cardIndex) => {
      const currentLinks = state.link || [];
      const patch = { link: cardIndex === null ? [url] : currentLinks.map((current, index) => (index === cardIndex ? url : current)) };
      const matchingTemplate = templateForLink(templateLinkPairs, url, state.selectedTemplate);
      if (matchingTemplate && matchingTemplate !== state.selectedTemplate) {
        Object.assign(patch, buildTemplatePatch(state, matchingTemplate, { syncLink: false }));
      }
      return patch;
    },
    [buildTemplatePatch, templateLinkPairs],
  );

  const handleOverviewLinkSelect = useCallback(
    (variantId, url, cardIndex) => {
      const state = getVariantState(variantId) || {};
      const exitCustomLink = cardIndex === null && state.showCustomLink;

      if (variantId === activeVariantId) {
        handleSavedLinkSelect(url, cardIndex);
        if (exitCustomLink) {
          setShowCustomLink(false);
          setCustomLink("");
        }
        return;
      }

      const patch = buildLinkPatch(state, url, cardIndex);
      if (exitCustomLink) Object.assign(patch, { showCustomLink: false, customLink: "" });
      updateVariantFields(variantId, patch);
    },
    [activeVariantId, buildLinkPatch, getVariantState, handleSavedLinkSelect, setCustomLink, setShowCustomLink, updateVariantFields],
  );

  const handleOverviewCustomLinkChange = useCallback(
    (variantId, value) => {
      if (variantId === activeVariantId) {
        setCustomLink(value);
        handleSavedLinkSelect(value);
        return;
      }
      updateVariantFields(variantId, { customLink: value, ...buildLinkPatch(getVariantState(variantId) || {}, value, null) });
    },
    [activeVariantId, buildLinkPatch, getVariantState, handleSavedLinkSelect, setCustomLink, updateVariantFields],
  );

  const handleOverviewCustomLinkToggle = useCallback(
    (variantId, checked) => {
      const defaultUrl = defaultLink?.url || "";
      if (variantId === activeVariantId) {
        setShowCustomLink(checked);
        if (!checked) {
          setCustomLink("");
          handleSavedLinkSelect(defaultUrl);
        }
        return;
      }
      updateVariantFields(
        variantId,
        checked
          ? { showCustomLink: true }
          : { showCustomLink: false, customLink: "", ...buildLinkPatch(getVariantState(variantId) || {}, defaultUrl, null) },
      );
    },
    [activeVariantId, buildLinkPatch, defaultLink, getVariantState, handleSavedLinkSelect, setCustomLink, setShowCustomLink, updateVariantFields],
  );

  const handleOverviewLinkInputChange = useCallback(
    (variantId, index, value) => {
      const state = getVariantState(variantId) || {};
      const currentLinks = state.link?.length ? state.link : [""];
      const nextLinks = currentLinks.map((current, linkIndex) => (linkIndex === index ? value : current));
      updateVariantFields(variantId, currentLinks.length === 1 ? { link: nextLinks, customLink: value } : { link: nextLinks });
    },
    [getVariantState, updateVariantFields],
  );

  const handleOverviewPageSelect = useCallback(
    (variantId, page) => {
      const state = getVariantState(variantId) || {};
      const pageChanged = page.id !== state.pageId;
      const patch = {
        pageId: page.id,
        instagramAccountId: page.instagramAccount?.id || "",
        partnerIgAccountId: "",
        partnerFbPageId: "",
      };
      if (pageChanged) {
        Object.assign(patch, {
          selectedShopDestination: "",
          selectedShopDestinationType: "",
          selectedShopProductCatalogId: "",
          productExtensionProductSetId: "",
          productExtensionProductCatalogId: "",
        });
      }
      if (pageChanged && state.destinationType === "instant_experience") {
        Object.assign(patch, { instantExperienceId: "", link: [""] });
      }
      updateVariantFields(variantId, patch);
    },
    [getVariantState, updateVariantFields],
  );

  // A Page-backed IG account was created from a variant row: store it on the Page and select it there.
  const handleOverviewPageInstagramCreated = (variantId, pageIdForIg, instagramAccount) =>
    applyPageBackedIgToVariants(variantId, pageIdForIg, instagramAccount);

  const handleOverviewCampaignToggle = useCallback(
    async (variantId, campaignId) => {
      const state = getVariantState(variantId) || {};
      const currentCampaigns = (Array.isArray(state.selectedCampaign) ? state.selectedCampaign : []).filter((id) =>
        campaigns.some((campaign) => campaign.id === id),
      );
      const nextCampaigns = currentCampaigns.includes(campaignId)
        ? currentCampaigns.filter((id) => id !== campaignId)
        : [...currentCampaigns, campaignId];
      const patch = {
        selectedCampaign: nextCampaigns,
        selectedAdSets: [],
        showDuplicateBlock: false,
        duplicateAdSet: "",
        newAdSetName: "",
        showDuplicateCampaignBlock: false,
        duplicateCampaign: "",
        newCampaignName: "",
        campaignObjective: nextCampaigns.map((id) => campaigns.find((campaign) => campaign.id === id)?.objective).filter(Boolean),
      };
      if (nextCampaigns.length === 0) patch.adSets = [];

      if (variantId === activeVariantId || nextCampaigns.length === 0) {
        updateVariantFields(variantId, patch);
        return;
      }

      const requestId = (overviewAdSetRequestRef.current[variantId] || 0) + 1;
      overviewAdSetRequestRef.current[variantId] = requestId;
      setLoadingAdSetVariantIds((ids) => (ids.includes(variantId) ? ids : [...ids, variantId]));
      try {
        await updateVariantFields(variantId, patch);
      } finally {
        if (overviewAdSetRequestRef.current[variantId] === requestId) {
          setLoadingAdSetVariantIds((ids) => ids.filter((id) => id !== variantId));
        }
      }
    },
    [activeVariantId, campaigns, getVariantState, updateVariantFields],
  );

  const handleOverviewStartNewAdSet = useCallback(
    (variantId) => updateVariantFields(variantId, { showDuplicateBlock: true, selectedAdSets: [] }),
    [updateVariantFields],
  );

  // With "Launch all in 1 new ad set", Default holds the shared source and name, so an edit from
  // any row is written to Default and to every variant launching in a new ad set.
  const handleOverviewNewAdSetChange = useCallback(
    (variantId, fields) => {
      const targetIds =
        shareNewAdSet && variants.length > 1
          ? variants
            .filter((variant) => variant.id === "default" || variant.id === variantId || getVariantState(variant.id)?.showDuplicateBlock)
            .map((variant) => variant.id)
          : [variantId];
      targetIds.forEach((id) => updateVariantFields(id, fields));
    },
    [getVariantState, shareNewAdSet, updateVariantFields, variants],
  );

  const handleOverviewAdSetsChange = useCallback(
    (variantId, adSetIds) => {
      const state = getVariantState(variantId) || {};
      const patch = { selectedAdSets: adSetIds };
      if (adSetIds.length > 0 && state.showDuplicateBlock) {
        Object.assign(patch, { showDuplicateBlock: false, duplicateAdSet: "", newAdSetName: "" });
      }
      updateVariantFields(variantId, patch);
    },
    [getVariantState, updateVariantFields],
  );

  const handleOverviewCopyChange = useCallback(
    (variantId, field, index, value) => {
      const nextValues = [...((getVariantState(variantId) || {})[field] || [])];
      while (nextValues.length <= index) nextValues.push("");
      nextValues[index] = value;
      updateVariantFields(variantId, { [field]: nextValues });
    },
    [getVariantState, updateVariantFields],
  );

  useEffect(() => {
    if (!isCarouselAd) return;
    // Carousel "Primary Text" is a single input, so keep one description value in state.
    if (descriptions.length !== 1) {
      setDescriptions([descriptions[0] || ""]);
    }
  }, [isCarouselAd, descriptions]);

  useEffect(() => {
    if (!isCatalogueAd) return;
    if (messages.length > 1) setMessages([messages[0] || ""]);
    if (headlines.length > 1) setHeadlines([headlines[0] || ""]);
    if (descriptions.length > 1) setDescriptions([descriptions[0] || ""]);
  }, [descriptions, headlines, isCatalogueAd, messages, setDescriptions, setHeadlines, setMessages]);

  // Drive Picker setup
  useEffect(() => {
    // Check Google auth status when component mounts
    const checkGoogleAuth = async () => {
      try {
        const response = await axios.get(`${API_BASE_URL}/auth/google/status`, { withCredentials: true });

        setGoogleAuthStatus({
          checking: false,
          authenticated: response.data.authenticated,
          accessToken: response.data.accessToken,
        });

        // ✅ If just logged in, open picker automatically
        if (response.data.authenticated && window.location.search.includes("googleAuth=success")) {
          openPicker(response.data.accessToken);
          // Clean up the URL so it doesn't stay ?googleAuth=success
          const url = new URL(window.location);
          url.searchParams.delete("googleAuth");
          window.history.replaceState({}, document.title, url.pathname);
        }
      } catch (error) {
        setGoogleAuthStatus({
          checking: false,
          authenticated: false,
          accessToken: null,
        });
      }
    };

    checkGoogleAuth();
  }, []);

  const finalizeCsvDriveGroups = useCallback(
    (fileVariantAssignments, importedFileIds) => {
      if (adType !== "regular") return;

      const importedIds = new Set(importedFileIds || []);
      const fileIdsByVariant = {};
      Object.entries(fileVariantAssignments || {}).forEach(([fileId, variantId]) => {
        if (!importedIds.has(fileId)) return;
        if (!fileIdsByVariant[variantId]) fileIdsByVariant[variantId] = [];
        fileIdsByVariant[variantId].push(fileId);
      });

      const autoGroups = [];
      const groupVariantAssignments = {};
      Object.entries(fileIdsByVariant).forEach(([variantId, fileIds]) => {
        if (fileIds.length < 2) return;
        const groupId = uuidv4();
        autoGroups.push({ id: groupId, fileIds: [...fileIds] });
        if (variantId !== "default") groupVariantAssignments[groupId] = variantId;
      });

      if (autoGroups.length === 0) return;
      setEnablePlacementCustomization(true);
      setFileGroups((prev) => [...prev, ...autoGroups]);
      if (Object.keys(groupVariantAssignments).length > 0) {
        setGroupVariantMap((prev) => ({ ...prev, ...groupVariantAssignments }));
      }
    },
    [adType, setEnablePlacementCustomization, setFileGroups, setGroupVariantMap],
  );

  // 4. Updated createPicker with folder navigation support
  const createPicker = useCallback(
    (token, initialFolderId = null, csvDriveImport = null) => {
      // Folder navigation requires a newly configured DocsView. Fully dispose the
      // previous Picker so it cannot leave a stale, absolutely positioned dialog
      // behind when the replacement is opened.
      disposeDrivePicker();

      const mimeTypes = [
        "application/vnd.google-apps.folder",
        "image/jpeg",
        "image/png",
        "image/gif",
        "video/mp4",
        "video/webm",
        "video/quicktime",
      ].join(",");

      // Create view with optional folder parent
      let mainView;
      if (initialFolderId) {
        mainView = new google.picker.DocsView()
          .setIncludeFolders(true)
          .setMimeTypes(mimeTypes)
          .setSelectFolderEnabled(false)
          .setParent(initialFolderId); // Navigate to specific folder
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

      const viewportWidth = window.visualViewport?.width ?? window.innerWidth;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const pickerWidth = Math.floor(Math.min(1051, Math.max(566, viewportWidth - 32)));
      // Reserve enough space above the dialog for the quick-navigation panel
      // (which is taller when stacked).
      const pickerVerticalReserve = viewportWidth < 640 ? 190 : 152;
      const pickerHeight = Math.floor(Math.min(620, Math.max(350, viewportHeight - pickerVerticalReserve * 2 - 24)));
      setPickerDialogHeight(pickerHeight);
      setShowFolderInput(true);

      const pickerBuilder = new google.picker.PickerBuilder()
        .setSize(pickerWidth, pickerHeight)
        .setOAuthToken(token)
        .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
        .enableFeature(google.picker.Feature.SUPPORT_DRIVES)
        .hideTitleBar()
        .setAppId('102886794705')
        .setDeveloperKey('AIzaSyDePb7a1CNxyaNMpLRJ3-R2T2GHtZKbv_g')
        .setOrigin(window.location.origin)
        .setCallback((data) => {
          if (data.action === "picked") {
            const selected = data.docs.map((doc) => {
              // Safely grab the Picker's thumbnail if it exists
              const thumb = doc.thumbnails && doc.thumbnails.length > 0 ? doc.thumbnails[doc.thumbnails.length - 1].url : null;

              return {
                id: doc.id,
                name: doc.name,
                mimeType: doc.mimeType,
                size: doc.sizeBytes,
                accessToken: token,
                pickerThumbnail: thumb, // Save it here
              };
            });

            if (csvDriveImport) {
              const expectedAssignments = csvDriveImport.fileVariantAssignments || {};
              const remainingIds = new Set(csvDriveImport.remainingFileIds || Object.keys(expectedAssignments));
              const matchedSelected = selected.filter((file) => remainingIds.has(file.id));
              const acceptedSelected = filterCatalogueImageFiles(matchedSelected);
              const acceptedById = new Map(acceptedSelected.map((file) => [file.id, file]));
              const acceptedIds = [...acceptedById.keys()];
              const unexpectedCount = selected.length - matchedSelected.length;

              if (acceptedIds.length > 0) {
                setDriveFiles((prev) => {
                  const existingIds = new Set(prev.map((file) => file.id));
                  return [...prev, ...acceptedIds.filter((fileId) => !existingIds.has(fileId)).map((fileId) => acceptedById.get(fileId))];
                });

                const acceptedAssignments = {};
                acceptedIds.forEach((fileId) => {
                  acceptedAssignments[fileId] = expectedAssignments[fileId];
                });
                setFileVariantMap((prev) => ({ ...prev, ...acceptedAssignments }));
              }

              const importedFileIds = [...new Set([...(csvDriveImport.importedFileIds || []), ...acceptedIds])];
              const nextRemainingFileIds = [...remainingIds].filter((fileId) => !acceptedById.has(fileId));

              if (unexpectedCount > 0) {
                toast.warning(
                  `${unexpectedCount} selected file${unexpectedCount !== 1 ? "s were" : " was"} not referenced by the CSV and ${unexpectedCount !== 1 ? "were" : "was"} ignored`,
                );
              }

              if (nextRemainingFileIds.length > 0) {
                const nextPendingImport = {
                  ...csvDriveImport,
                  remainingFileIds: nextRemainingFileIds,
                  importedFileIds,
                };
                pendingCsvDriveImportRef.current = nextPendingImport;
                setPendingCsvDriveImport(nextPendingImport);
                toast.warning(
                  `${nextRemainingFileIds.length} CSV-linked Drive file${nextRemainingFileIds.length !== 1 ? "s were" : " was"} not selected. Open Google Drive again to finish the import.`,
                );
              } else {
                finalizeCsvDriveGroups(expectedAssignments, importedFileIds);
                pendingCsvDriveImportRef.current = null;
                setPendingCsvDriveImport(null);
                toast.success(`Attached ${importedFileIds.length} Drive file${importedFileIds.length !== 1 ? "s" : ""} to the imported variants`);
              }
            } else {
              setDriveFiles((prev) => [...prev, ...filterCatalogueImageFiles(selected)]);
            }
          }

          if (data.action === "picked" || data.action === "cancel") {
            setShowFolderInput(false);
            setFolderLinkValue("");
            // Google has already completed its close action; dispose without
            // asking it to close again and risking a duplicate callback.
            disposeDrivePicker(picker, false);
            if (data.action === "cancel" && csvDriveImport) {
              pendingCsvDriveImportRef.current = csvDriveImport;
              setPendingCsvDriveImport(csvDriveImport);
            }
          }
        });

      // Add main view first if navigating to folder
      if (initialFolderId) {
        pickerBuilder.addView(mainView);
      }

      // Add other views
      pickerBuilder.addView(myFolders).addView(sharedDriveFolders).addView(onlySharedFolders);

      const picker = pickerBuilder.build();
      pickerInstanceRef.current = picker;
      picker.setVisible(true);
    },
    [disposeDrivePicker, filterCatalogueImageFiles, finalizeCsvDriveGroups, setDriveFiles, setFileVariantMap, setFolderLinkValue, setShowFolderInput],
  );

  const handleImportFromFolder = useCallback(async () => {
    if (!googleAuthStatus.accessToken) {
      toast.error("Not authenticated with Google Drive");
      return;
    }

    const link = folderLinkValue || "";

    // CSV imports reuse this same proven folder-navigation input, but keep the
    // pending Drive ID → variant assignments attached to the reopened Picker.
    if (pendingCsvDriveImport) {
      const csvFolderId = extractFolderId(link);
      if (!csvFolderId) {
        toast.error("Invalid Google Drive folder link");
        return;
      }
      createPicker(googleAuthStatus.accessToken, csvFolderId, pendingCsvDriveImport);
      return;
    }

    // 1. Check if the URL is a direct FILE link (matches /file/d/ID)
    const fileMatch = link.match(/\/file\/d\/([a-zA-Z0-9-_]+)/);
    const fileId = fileMatch ? fileMatch[1] : null;

    if (fileId) {
      // It's a file! Fetch it directly and bypass the Picker
      try {
        // Optional: If you use a toast library like react-hot-toast, you can show a loading state
        // const toastId = toast.loading("Importing file...");

        // supportsAllDrives=true → required for files that live in a Shared Drive,
        // otherwise the raw v3 API returns 404 even when you have access via the Picker.
        // shortcutDetails → so we can detect + resolve shortcuts (which have no downloadable media).
        const response = await fetch(
          `https://www.googleapis.com/drive/v3/files/${fileId}?supportsAllDrives=true&fields=id,name,mimeType,size,thumbnailLink,shortcutDetails`,
          { headers: { Authorization: `Bearer ${googleAuthStatus.accessToken}` } },
        );

        if (!response.ok) throw new Error(`Drive fetch failed (${response.status})`);

        let data = await response.json();

        // Resolve shortcuts: a shortcut has no media of its own; its real content lives
        // at shortcutDetails.targetId. The Picker resolves these automatically, the raw API does not.
        if (data.mimeType === "application/vnd.google-apps.shortcut" && data.shortcutDetails?.targetId) {
          const targetRes = await fetch(
            `https://www.googleapis.com/drive/v3/files/${data.shortcutDetails.targetId}?supportsAllDrives=true&fields=id,name,mimeType,size,thumbnailLink`,
            { headers: { Authorization: `Bearer ${googleAuthStatus.accessToken}` } },
          );
          if (!targetRes.ok) throw new Error(`Shortcut target fetch failed (${targetRes.status})`);
          data = await targetRes.json();
        }

        // Google-native files (Docs/Sheets/Slides/etc.) can't be downloaded with alt=media;
        // they'd fail later in uploadDriveFileToS3. Reject them up front with a clear message.
        if (data.mimeType?.startsWith("application/vnd.google-apps.")) {
          toast.error(`"${data.name}" is a Google-native file and can't be uploaded. Export it to a normal image/video first.`);
          return;
        }

        // Format the object EXACTLY how your Picker callback formats it
        const newFile = {
          id: data.id,
          name: data.name,
          mimeType: data.mimeType,
          size: parseInt(data.size || "0", 10), // API returns size as string
          accessToken: googleAuthStatus.accessToken,
          pickerThumbnail: data.thumbnailLink || null, // Automatically hooks into our new thumbnail logic!
        };

        const acceptedFiles = filterCatalogueImageFiles([newFile]);
        if (acceptedFiles.length === 0) return;

        setDriveFiles((prev) => [...prev, ...acceptedFiles]);
        setShowFolderInput(false);
        setFolderLinkValue("");
        toast.success(`Successfully imported: ${data.name}`);

        // toast.success("File imported successfully!", { id: toastId });
      } catch (error) {
        toast.error(`Failed to import file: ${error.message}`);
      }
      return; // Stop execution here so we don't open the folder picker
    }

    // 2. If it's NOT a file link, assume it's a FOLDER link
    const folderId = extractFolderId(link);

    if (!folderId) {
      toast.error("Invalid Google Drive link");
      return;
    }

    // Open the picker pointing to the folder
    createPicker(googleAuthStatus.accessToken, folderId);
  }, [
    folderLinkValue,
    googleAuthStatus.accessToken,
    createPicker,
    pendingCsvDriveImport,
    setDriveFiles,
    setShowFolderInput,
    setFolderLinkValue,
    filterCatalogueImageFiles,
  ]);

  const openPicker = useCallback(
    (token) => {
      const csvDriveImport = pendingCsvDriveImportRef.current;
      if (!window.google || !window.google.picker) {
        const script = document.createElement("script");
        script.src = "https://apis.google.com/js/api.js?onload=onApiLoad";
        document.body.appendChild(script);

        window.onApiLoad = () => {
          window.gapi.load("picker", () => {
            createPicker(token, null, csvDriveImport);
          });
        };
      } else {
        createPicker(token, null, csvDriveImport);
      }
    },
    [createPicker],
  ); // Note: createPicker needs to be memoized too

  const handleDriveClick = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/auth/google/status`, { withCredentials: true });

      if (res.data.authenticated && res.data.accessToken) {
        setGoogleAuthStatus({
          authenticated: true,
          checking: false,
          accessToken: res.data.accessToken,
        });
        openPicker(res.data.accessToken);
        return;
      }
    } catch (err) {
      console.warn("No valid Google session, proceeding to popup login.");
    }

    const authWindow = window.open(`${API_BASE_URL}/auth/google?popup=true`, "_blank", "width=1100,height=750");

    if (!authWindow) {
      toast.error("Popup blocked. Please allow popups and try again.");
      return;
    }

    const timeoutId = setTimeout(() => {
      window.removeEventListener("message", listener);
      if (!authWindow.closed) authWindow.close();
      // toast.error("Google login timed out.");
    }, 65000);

    const listener = async (event) => {
      if (event.origin !== `${API_BASE_URL}`) return;

      const { type } = event.data || {};
      if (type === "google-auth-success") {
        clearTimeout(timeoutId);
        window.removeEventListener("message", listener);
        authWindow.close();

        try {
          const res = await axios.get(`${API_BASE_URL}/auth/google/status`, { withCredentials: true });
          if (res.data.authenticated && res.data.accessToken) {
            setGoogleAuthStatus({
              authenticated: true,
              checking: false,
              accessToken: res.data.accessToken,
            });
            openPicker(res.data.accessToken);
          } else {
            toast.error("Google authentication failed");
          }
        } catch (err) {
          toast.error("Google authentication failed");
        }
      } else if (type === "google-auth-error") {
        clearTimeout(timeoutId);
        window.removeEventListener("message", listener);
        authWindow.close();
        toast.error("Google authentication failed");
      }
    };

    window.addEventListener("message", listener);
  }, [openPicker]); // Note: openPicker needs to be memoized too

  // Load Dropbox Chooser SDK
  useEffect(() => {
    if (document.getElementById("dropboxjs")) return; // Already loaded

    const script = document.createElement("script");
    script.src = "https://www.dropbox.com/static/api/2/dropins.js";
    script.id = "dropboxjs";
    script.setAttribute("data-app-key", import.meta.env.VITE_DROPBOX_APP_KEY || "YOUR_DROPBOX_APP_KEY");
    script.async = true;
    document.head.appendChild(script);

    return () => {
      const existingScript = document.getElementById("dropboxjs");
      if (existingScript) existingScript.remove();
    };
  }, []);

  // Backend uses session token for upload — no client-side accessToken needed.
  const openDropboxChooser = useCallback(() => {
    window.Dropbox.choose({
      success: async (selectedFiles) => {
        // Log for debugging
        selectedFiles.forEach((f) => console.log(`File: ${f.name} ID: ${f.id}`));

        const dropboxFilesData = selectedFiles.map((file) => ({
          dropboxId: file.id,
          name: file.name,
          link: file.link,
          directLink: file.link,
          size: file.bytes,
          isDropbox: true,
          mimeType: getMimeFromName(file.name),
        }));

        setDropboxFiles((prev) => [...prev, ...filterCatalogueImageFiles(dropboxFilesData)]);
      },
      cancel: () => {
        console.log("Dropbox picker cancelled");
      },
      linkType: "direct", // Changed to preview (safer default), though 'direct' is fine too
      multiselect: true,
      extensions: [".jpg", ".jpeg", ".png", ".gif", ".mp4", ".mov", ".webm"],
      folderselect: false,
      sizeLimit: 1024 * 1024 * 1024,
    });
  }, [setDropboxFiles, filterCatalogueImageFiles]);

  const handleDropboxClick = useCallback(async () => {
    // Check if Dropbox SDK is loaded
    if (!window.Dropbox) {
      toast.error("Dropbox is still loading. Please try again in a moment.");
      return;
    }

    try {
      const statusRes = await fetch(`${API_BASE_URL}/auth/dropbox/status`, {
        credentials: "include",
      });
      const statusData = await statusRes.json();

      if (statusData.authenticated) {
        openDropboxChooser();
        return;
      }

      // If not authenticated, open Popup
      const width = 600;
      const height = 700;
      const left = window.screenX + (window.outerWidth - width) / 2;
      const top = window.screenY + (window.outerHeight - height) / 2;

      const popup = window.open(`${API_BASE_URL}/auth/dropbox?popup=true`, "dropbox-auth", `width=${width},height=${height},left=${left},top=${top}`);

      const handleMessage = (event) => {
        if (event.origin !== API_BASE_URL) return;
        if (event.data?.type === "dropbox-auth-success") {
          window.removeEventListener("message", handleMessage);
          toast.success("Dropbox connected! Opening file picker...");
          openDropboxChooser();
        } else if (event.data?.type === "dropbox-auth-error") {
          window.removeEventListener("message", handleMessage);
          toast.error("Failed to connect Dropbox");
        }
      };

      window.addEventListener("message", handleMessage);
    } catch (error) {
      console.error("Error checking Dropbox auth:", error);
      toast.error("Failed to check Dropbox connection");
    }
  }, [openDropboxChooser]);

  const [frameioPickerOpen, setFrameioPickerOpen] = useState(false);

  const launchFrameioAuthPopup = useCallback(({ switchAccount = false } = {}) => {
    const width = 600;
    const height = 750;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;

    const authWindow = window.open(
      `${API_BASE_URL}/auth/frame?popup=true${switchAccount ? "&switchAccount=true" : ""}`,
      "frameio-auth",
      `width=${width},height=${height},left=${left},top=${top}`,
    );

    if (!authWindow) {
      toast.error("Popup blocked. Please allow popups and try again.");
      return;
    }

    const timeoutId = setTimeout(() => {
      window.removeEventListener("message", listener);
      if (!authWindow.closed) authWindow.close();
    }, 120000);

    const listener = (event) => {
      if (event.origin !== API_BASE_URL) return;
      const { type } = event.data || {};
      if (type === "frameio-auth-success") {
        clearTimeout(timeoutId);
        window.removeEventListener("message", listener);
        authWindow.close();
        setFrameioPickerOpen(true);
        toast.success("Frame.io connected!");
      } else if (type === "frameio-auth-error") {
        clearTimeout(timeoutId);
        window.removeEventListener("message", listener);
        authWindow.close();
        toast.error("Frame.io authentication failed");
      }
    };

    window.addEventListener("message", listener);
  }, []);

  const handleFrameioClick = useCallback(async () => {
    try {
      const statusRes = await fetch(`${API_BASE_URL}/auth/frame/status`, {
        credentials: "include",
      });
      const statusData = await statusRes.json();

      if (statusData.authenticated) {
        setFrameioPickerOpen(true);
        return;
      }
    } catch (err) {
      console.warn("No valid Frame.io session, checking whether to show connect guidance first.");
    }

    setShowFrameioConnectHelp(false);
    setShowFrameioConnectDialog(true);
  }, [launchFrameioAuthPopup]);

  const handleFrameioFilesSelected = useCallback(
    (selected) => {
      // Each item: { frameioId, frameioAccountId, name, mimeType, size, thumbnailUrl, width, height }
      const mapped = selected.map((f) => ({
        frameioId: f.frameioId,
        frameioAccountId: f.frameioAccountId,
        name: f.name,
        mimeType: f.mimeType || getMimeFromName(f.name),
        size: f.size,
        isFrameio: true,
        pickerThumbnail: f.thumbnailUrl || null,
        width: f.width,
        height: f.height,
      }));
      setFrameioFiles((prev) => [...prev, ...filterCatalogueImageFiles(mapped)]);
      setFrameioPickerOpen(false);
    },
    [setFrameioFiles, filterCatalogueImageFiles],
  );

  // OneDrive uses Microsoft's hosted File Picker v8 in a popup. Blip's server holds the
  // Microsoft refresh token and hands the picker short-lived, resource-specific tokens.
  const oneDrivePickerRef = useRef(null);

  const closeOneDrivePicker = useCallback(() => {
    const session = oneDrivePickerRef.current;
    if (!session) return;
    oneDrivePickerRef.current = null;
    session.cleanup();
  }, []);

  useEffect(() => closeOneDrivePicker, [closeOneDrivePicker]);

  const addOneDriveSelection = useCallback(
    async (pickedItems) => {
      const items = pickedItems
        .map((item) => ({ driveId: item?.parentReference?.driveId, itemId: item?.id, name: item?.name }))
        .filter((item) => item.driveId && item.itemId);
      if (items.length === 0) return;

      const { files: resolvedFiles = [], rejected = [] } = await fetchOneDriveJson("/api/onedrive/files/metadata", {
        method: "POST",
        body: JSON.stringify({ items }),
      });

      const mapped = resolvedFiles.map((file) => ({
        ...file,
        isOneDrive: true,
        pickerThumbnail: `${API_BASE_URL}/api/onedrive/thumbnail?driveId=${encodeURIComponent(file.oneDriveDriveId)}&itemId=${encodeURIComponent(file.oneDriveItemId)}`,
      }));
      console.log(`[OneDrive] Picked ${mapped.length} file(s) — metadata returned by Microsoft:`);
      console.table(
        mapped.map((file) => ({
          name: file.name,
          type: file.mimeType,
          width: file.width,
          height: file.height,
          aspectRatio: file.width && file.height ? Number((file.width / file.height).toFixed(4)) : null,
          durationMs: file.duration,
          sizeBytes: file.size,
          driveId: file.oneDriveDriveId,
          itemId: file.oneDriveItemId,
        })),
      );

      const allowed = filterCatalogueImageFiles(mapped);
      setOneDriveFiles((prev) => {
        const existingIds = new Set(prev.map((file) => file.oneDriveId));
        return [...prev, ...allowed.filter((file) => !existingIds.has(file.oneDriveId))];
      });

      if (rejected.length > 0) {
        const names = rejected.map((entry) => entry.name || "file").join(", ");
        toast.error(`${rejected.length} OneDrive item${rejected.length > 1 ? "s were" : " was"} skipped: ${names}`);
      }
    },
    [filterCatalogueImageFiles, setOneDriveFiles],
  );

  const handleOneDriveClick = useCallback(async () => {
    const existing = oneDrivePickerRef.current;
    if (existing?.win && !existing.win.closed) {
      existing.win.focus();
      return;
    }

    // Open the window synchronously from the click so the popup blocker allows it.
    const width = 1080;
    const height = 680;
    const left = window.screenX + Math.max(0, (window.outerWidth - width) / 2);
    const top = window.screenY + Math.max(0, (window.outerHeight - height) / 2);
    const win = window.open("", ONEDRIVE_PICKER_WINDOW_NAME, `width=${width},height=${height},left=${left},top=${top}`);
    if (!win) {
      toast.error("Popup blocked. Please allow popups and try again.");
      return;
    }
    try {
      win.document.title = "OneDrive";
      win.document.body.innerHTML =
        '<p style="font-family:system-ui,sans-serif;color:#374151;text-align:center;margin-top:40vh">Opening OneDrive…</p>';
    } catch {
      // The window may already be on a Microsoft page from an earlier attempt.
    }

    const listeners = { onWindowMessage: null, closedPoll: null, port: null };
    const session = {
      win,
      cleanup: () => {
        if (listeners.onWindowMessage) window.removeEventListener("message", listeners.onWindowMessage);
        clearInterval(listeners.closedPoll);
        listeners.port?.close();
        if (!win.closed) win.close();
      },
    };
    oneDrivePickerRef.current = session;

    try {
      const status = await fetchOneDriveJson("/auth/onedrive/status");
      if (status.configured === false) {
        throw createOneDriveClientError("OneDrive is not available yet. Please contact support.", "onedrive_not_configured");
      }
      if (!status.authenticated) {
        const result = await runOneDriveAuthInWindow(win, "connect");
        if (result.accountChanged) {
          setOneDriveFiles([]);
          toast.info("A different OneDrive account was connected, so earlier OneDrive selections were removed.");
        }
      }

      // Business accounts may need a second consent for the picker's SharePoint access.
      let config = null;
      let pickerConsentAttempted = false;
      for (let attempt = 0; attempt < 3 && !config; attempt++) {
        try {
          config = await fetchOneDriveJson("/api/onedrive/picker-config");
        } catch (error) {
          if (attempt === 2) throw error;
          if (error.code === "onedrive_consent_required") {
            if (pickerConsentAttempted) {
              throw createOneDriveClientError(
                "Microsoft did not grant Blip access to your OneDrive files. If you use a work or school account, your Microsoft 365 admin may need to approve Blip.",
                error.code,
              );
            }
            pickerConsentAttempted = true;
            await runOneDriveAuthInWindow(win, "picker");
          } else if (error.code === "onedrive_not_connected" || error.code === "onedrive_reauth_required") {
            await runOneDriveAuthInWindow(win, "connect");
          } else {
            throw error;
          }
        }
      }
      if (!isTrustedOneDriveOrigin(config.pickerUrl)) throw new Error("OneDrive returned an unexpected picker address.");
      if (oneDrivePickerRef.current !== session || win.closed) return;

      const channelId = uuidv4();
      const pickerOptions = {
        sdk: "8.0",
        entry: { oneDrive: {} },
        authentication: {},
        messaging: { origin: window.location.origin, channelId },
        typesAndSources: {
          mode: "files",
          filters: isCatalogueAd ? ONEDRIVE_PICKER_IMAGE_EXTENSIONS : ONEDRIVE_PICKER_EXTENSIONS,
          locations: { oneDrive: {} },
          pivots: { oneDrive: true, recent: true },
        },
        selection: { mode: "multiple", maximumCount: 100 },
        commands: {
          pick: { action: "select" },
          upload: { enabled: false },
          createFolder: { enabled: false },
        },
      };

      await new Promise((resolve, reject) => {
        const respond = (id, data) => listeners.port?.postMessage({ type: "result", id, data });

        const onPortMessage = async (event) => {
          const message = event.data || {};
          if (message.type !== "command") return;
          listeners.port?.postMessage({ type: "acknowledge", id: message.id });
          const command = message.data || {};

          if (command.command === "authenticate") {
            try {
              const { token } = await fetchOneDriveJson("/api/onedrive/picker-token", {
                method: "POST",
                body: JSON.stringify({ resource: command.resource, type: command.type }),
              });
              respond(message.id, { result: "token", token });
            } catch (error) {
              respond(message.id, { result: "error", error: { code: "unableToObtainToken", message: error.message } });
            }
          } else if (command.command === "pick") {
            try {
              await addOneDriveSelection(command.items || []);
              respond(message.id, { result: "success" });
              resolve();
            } catch (error) {
              respond(message.id, { result: "error", error: { code: "unusableItem", message: error.message } });
              reject(error);
            }
          } else if (command.command === "close") {
            resolve();
          } else {
            respond(message.id, { result: "error", error: { code: "unsupportedCommand", message: command.command } });
          }
        };

        // The picker announces itself (again after any reload) with an 'initialize'
        // message carrying our channel ID and a MessagePort for all further traffic.
        listeners.onWindowMessage = (event) => {
          if (event.source !== win || !isTrustedOneDriveOrigin(event.origin)) return;
          const message = event.data || {};
          if (message.type !== "initialize" || message.channelId !== channelId || !event.ports?.[0]) return;
          listeners.port?.close();
          listeners.port = event.ports[0];
          listeners.port.addEventListener("message", onPortMessage);
          listeners.port.start();
          listeners.port.postMessage({ type: "activate" });
        };
        window.addEventListener("message", listeners.onWindowMessage);
        listeners.closedPoll = setInterval(() => {
          if (win.closed) resolve();
        }, 500);

        // POST the picker configuration and initial token into the named popup.
        const form = document.createElement("form");
        form.method = "POST";
        form.action = `${config.pickerUrl}?${new URLSearchParams({ filePicker: JSON.stringify(pickerOptions), locale: "en-us" }).toString()}`;
        form.target = ONEDRIVE_PICKER_WINDOW_NAME;
        form.style.display = "none";
        const tokenInput = document.createElement("input");
        tokenInput.type = "hidden";
        tokenInput.name = "access_token";
        tokenInput.value = config.token;
        form.appendChild(tokenInput);
        document.body.appendChild(form);
        form.submit();
        form.remove();
      });
    } catch (error) {
      if (error.code !== "onedrive_cancelled") {
        console.error("OneDrive picker failed:", error);
        toast.error(error.message || "Failed to open OneDrive");
      }
    } finally {
      if (oneDrivePickerRef.current === session) closeOneDrivePicker();
    }
  }, [addOneDriveSelection, closeOneDrivePicker, isCatalogueAd, setOneDriveFiles]);

  // Dropzone logic
  const importCsvFile = useCallback(
    async (file) => {
      if (!file || !onImportCsv || isImportingCsv) return;

      setIsImportingCsv(true);
      try {
        const result = await onImportCsv(file);
        if (result?.driveImport?.fileCount > 0) {
          const fileVariantAssignments = result.driveImport.fileVariantAssignments || {};
          const fileIds = Object.keys(fileVariantAssignments);
          const nextPendingCsvDriveImport = {
            ...result.driveImport,
            fileVariantAssignments,
            remainingFileIds: fileIds,
            importedFileIds: [],
          };
          pendingCsvDriveImportRef.current = nextPendingCsvDriveImport;
          setPendingCsvDriveImport(nextPendingCsvDriveImport);
          setShowCsvImportGuide(false);
          await handleDriveClick();
        }
        if (result?.created > 0 && !hasImportedCsv) {
          setHasImportedCsv(true);
          try {
            await saveSettings({ globalSettings: { hasImportedCsv: true } });
            window.dispatchEvent(new Event("globalSettingsUpdated"));
          } catch (err) {
            console.error("Failed to save CSV import status:", err);
          }
        }
      } finally {
        setIsImportingCsv(false);
        setShowCsvImportGuide(false);
        setSelectedCsvFile(null);
        setIsCsvDragActive(false);
      }
    },
    [handleDriveClick, hasImportedCsv, isImportingCsv, onImportCsv, setHasImportedCsv],
  );

  const handleCsvSelection = useCallback(
    (file) => {
      if (!file) return;
      if (pendingCsvDriveImport) {
        toast.error("Finish selecting the Drive files for the current CSV first");
        void handleDriveClick();
        return;
      }
      if (!file.name?.toLowerCase().endsWith(".csv") && file.type !== "text/csv") {
        toast.error("Please choose a CSV file");
        return;
      }
      if (getCatalogueMediaCount() > 0 || importedPosts.length > 0) {
        toast.error("Remove existing media before importing a CSV");
        return;
      }
      if (!onImportCsv) {
        toast.error("CSV import is not available right now");
        return;
      }

      void importCsvFile(file);
    },
    [getCatalogueMediaCount, handleDriveClick, importCsvFile, importedPosts.length, onImportCsv, pendingCsvDriveImport],
  );

  const stageCsvFile = useCallback(
    (file) => {
      if (!file) return;
      if (pendingCsvDriveImport) {
        toast.error("Finish selecting the Drive files for the current CSV first");
        void handleDriveClick();
        return;
      }
      if (!file.name?.toLowerCase().endsWith(".csv") && file.type !== "text/csv") {
        toast.error("Please choose a CSV file");
        return;
      }
      setSelectedCsvFile(file);
    },
    [handleDriveClick, pendingCsvDriveImport],
  );

  const handleCsvSourceClick = useCallback(() => {
    if (isImportingCsv) return;
    setSelectedCsvFile(null);
    setIsCsvDragActive(false);
    setShowCsvImportGuide(true);
  }, [isImportingCsv]);

  const handleCsvFilePickerChange = useCallback(
    (event) => {
      const file = event.target.files?.[0];
      // Allow selecting the same file again after cancelling or completing an import.
      event.target.value = "";
      handleCsvSelection(file);
    },
    [handleCsvSelection],
  );

  const handleCsvGuideDrop = useCallback(
    (event) => {
      event.preventDefault();
      setIsCsvDragActive(false);
      const droppedFiles = Array.from(event.dataTransfer.files || []);
      if (droppedFiles.length !== 1) {
        toast.error("Choose one CSV file at a time");
        return;
      }
      stageCsvFile(droppedFiles[0]);
    },
    [stageCsvFile],
  );

  const onDrop = useCallback(
    (acceptedFiles) => {
      const csvFiles = acceptedFiles.filter((file) => file.name?.toLowerCase().endsWith(".csv") || file.type === "text/csv");
      const mediaFiles = acceptedFiles.filter((file) => !csvFiles.includes(file));

      if (csvFiles.length > 0) {
        if (csvFiles.length > 1 || mediaFiles.length > 0) {
          toast.error("Choose one CSV by itself, without media files");
          return;
        }
        stageCsvFile(csvFiles[0]);
        setShowCsvImportGuide(true);
        return;
      }

      // 🚫 Filter out .webp and .heic files
      const filteredFiles = mediaFiles.filter((file) => !file.name.toLowerCase().endsWith(".webp") && !file.name.toLowerCase().endsWith(".heic"));

      if (filteredFiles.length < mediaFiles.length) {
        toast.error("WebP and HEIC files are not supported by Facebook");
      }

      const catalogueImageFiles = filterCatalogueImageFiles(filteredFiles);

      setFiles((prev) => [...prev, ...catalogueImageFiles.map(withUniqueId)]);
    },
    [filterCatalogueImageFiles, stageCsvFile],
  );

  const {
    getRootProps,
    getInputProps,
    isDragActive,
    open: openFileDialog,
  } = useDropzone({
    onDrop,
    multiple: true,
    accept: isCatalogueAd
      ? {
        "image/jpeg": [".jpg", ".jpeg"],
        "image/png": [".png"],
        "text/csv": [".csv"],
      }
      : undefined,
  });

  // Variant overview uploads reuse the native sources; whatever media arrives next is
  // assigned to the variant whose row started the upload.
  const metaLibraryOpenersRef = useRef({});
  const overviewUploadVariantRef = useRef(null);
  const knownMediaKeysRef = useRef(null);
  const overviewUploadSources = useMemo(
    () =>
      uploadSources
        .filter((id) => !["csv", "drafts"].includes(id))
        .filter((id) => !(isCatalogueAd && (id === "instagram" || id === "meta_library")))
        .map((id) => UPLOAD_SOURCE_OPTIONS.find((option) => option.id === id))
        .filter(Boolean),
    [isCatalogueAd, uploadSources],
  );
  const mediaVariantKeys = useMemo(
    () => [
      ...[
        ...files,
        ...driveFiles.map((file) => ({ ...file, isDrive: true })),
        ...dropboxFiles.map((file) => ({ ...file, isDropbox: true })),
        ...(frameioFiles || []).map((file) => ({ ...file, isFrameio: true })),
        ...(oneDriveFiles || []).map((file) => ({ ...file, isOneDrive: true })),
        ...importedFiles.map((file) => ({ ...file, isMetaLibrary: true })),
      ].map((file) => ({ type: "file", key: String(getFileId(file)) })),
      ...importedPosts.map((post) => ({ type: "post", key: `post:${post.id}` })),
      ...selectedIgOrganicPosts.map((post) => ({ type: "post", key: `igpost:${post.source_instagram_media_id}` })),
    ],
    [driveFiles, dropboxFiles, files, frameioFiles, oneDriveFiles, importedFiles, importedPosts, selectedIgOrganicPosts],
  );

  useEffect(() => {
    if (!showVariantOverview) overviewUploadVariantRef.current = null;
  }, [showVariantOverview]);

  useEffect(() => {
    const knownKeys = knownMediaKeysRef.current;
    knownMediaKeysRef.current = new Set(mediaVariantKeys.map((entry) => entry.key));
    const targetVariantId = overviewUploadVariantRef.current;
    if (!knownKeys || !targetVariantId || !variants.some((variant) => variant.id === targetVariantId)) return;

    const addedEntries = mediaVariantKeys.filter((entry) => !knownKeys.has(entry.key));
    // Same convention as media preview: "default" is the absence of an assignment.
    const assign = (type, setter) => {
      const keys = addedEntries.filter((entry) => entry.type === type).map((entry) => entry.key);
      if (keys.length === 0) return;
      setter((current) => {
        const next = { ...current };
        keys.forEach((key) => {
          if (targetVariantId === "default") delete next[key];
          else next[key] = targetVariantId;
        });
        return next;
      });
    };
    assign("file", setFileVariantMap);
    assign("post", setPostVariantMap);
  }, [mediaVariantKeys, setFileVariantMap, setPostVariantMap, variants]);

  const handleOverviewUpload = (variantId, sourceId) => {
    overviewUploadVariantRef.current = variantId;
    if (sourceId === "local") openFileDialog();
    else if (sourceId === "drive") handleDriveClick();
    else if (sourceId === "dropbox") handleDropboxClick();
    else if (sourceId === "frameio") handleFrameioClick();
    else if (sourceId === "onedrive") handleOneDriveClick();
    else metaLibraryOpenersRef.current[sourceId]?.(sourceId);
  };

  const getVideoAspectRatio = async (file) => {
    if (!isVideoFile(file)) {
      return null; // Not a video file
    }

    if (file.width && file.height) {
      if (file.isOneDrive) logOneDriveVideoDimensions(file, "Microsoft (at pick)", file.width, file.height);
      return file.width / file.height;
    }

    if (file.isDraftAsset && file.s3Url) {
      return new Promise((resolve) => {
        const video = document.createElement("video");
        let settled = false;
        const finish = (aspectRatio) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          video.removeAttribute("src");
          video.load();
          resolve(aspectRatio);
        };
        const timeout = setTimeout(() => {
          finish(16 / 9);
        }, 10000);
        video.preload = "metadata";
        video.src = file.s3Url;
        video.addEventListener(
          "loadedmetadata",
          () => {
            finish(video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9);
          },
          { once: true },
        );
        video.addEventListener("error", () => finish(16 / 9), { once: true });
      });
    }

    if (file.isOneDrive) {
      // Microsoft's dimensions (file.width/height) were checked above. Ask again in case
      // Microsoft finished extracting them, then let the browser read the video itself.
      try {
        const data = await fetchOneDriveJson("/api/onedrive/video-metadata", {
          method: "POST",
          body: JSON.stringify({ driveId: file.oneDriveDriveId, itemId: file.oneDriveItemId }),
        });
        if (data.width && data.height) {
          logOneDriveVideoDimensions(file, "Microsoft (re-check)", data.width, data.height);
          return data.width / data.height;
        }
      } catch (error) {
        console.warn(`OneDrive video metadata unavailable for ${file.name}:`, error);
      }
      const mediaUrl = `${API_BASE_URL}/api/onedrive/media?driveId=${encodeURIComponent(file.oneDriveDriveId)}&itemId=${encodeURIComponent(file.oneDriveItemId)}`;
      const browserRatio = await readVideoAspectRatioFromUrl(mediaUrl);
      logOneDriveVideoDimensions(file, browserRatio ? "Browser (video element)" : "Unknown (could not be read)", null, null, browserRatio);
      return browserRatio;
    }

    if (file.isFrameio) {
      try {
        const response = await fetch(`${API_BASE_URL}/api/frameio/video-metadata`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            accountId: file.frameioAccountId,
            fileId: file.frameioId,
          }),
        });
        if (response.ok) {
          const data = await response.json();
          if (data.width && data.height) return data.width / data.height;
        }
        return 16 / 9;
      } catch (error) {
        console.error("Error getting Frame.io video metadata:", error);
        return 16 / 9;
      }
    }

    if (file.isDropbox) {
      try {
        // We need to call our backend to get the metadata
        const response = await fetch(`${API_BASE_URL}/api/dropbox/video-metadata`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            fileId: file.dropboxId,
            fileLink: file.link,
          }),
        });

        if (response.ok) {
          const data = await response.json();

          if (data.width && data.height) {
            return data.width / data.height;
          }
        }
        return 16 / 9; // Fallback
      } catch (error) {
        console.error("Error getting Dropbox video metadata:", error);
        return 16 / 9;
      }
    }

    if (file.mimeType) {
      // For Drive files - NEW, RELIABLE METHOD
      if (!file.accessToken) {
        console.warn(`No access token for Drive file ${file.name}, falling back.`);
        return 16 / 9;
      }
      try {
        const response = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}?fields=videoMediaMetadata&supportsAllDrives=true`, {
          headers: { Authorization: `Bearer ${file.accessToken}` },
        });
        if (!response.ok) {
          console.error(`Failed to get Drive video metadata for ${file.name}.`);
          return 16 / 9; // Default on API error
        }
        const data = await response.json();
        const metadata = data.videoMediaMetadata;
        if (metadata && metadata.width && metadata.height) {
          return metadata.width / metadata.height;
        }
        return 16 / 9; // Default if metadata is missing
      } catch (error) {
        console.error(`Error fetching Drive video metadata for ${file.name}:`, error);
        return 16 / 9; // Default on network error
      }
    } else if (file.type) {
      // For local files (This part is unchanged and correct)
      return new Promise((resolve) => {
        const url = URL.createObjectURL(file);
        const video = document.createElement("video");
        video.preload = "metadata";
        video.src = url;
        video.addEventListener("loadedmetadata", () => {
          const aspectRatio = video.videoWidth / video.videoHeight;
          URL.revokeObjectURL(url);
          resolve(aspectRatio);
        });
        video.addEventListener("error", () => {
          URL.revokeObjectURL(url);
          resolve(16 / 9); // Default to 16:9 on error
        });
      });
    }
    return null; // Not a video file
  };

  const generateThumbnail = useCallback((file) => {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement("video");

      const cleanup = () => {
        URL.revokeObjectURL(url);
        video.remove(); // Clean up video element
        clearTimeout(timeout);
      };

      const timeout = setTimeout(() => {
        cleanup();
        reject("Timeout");
      }, 8000);

      video.preload = "metadata";
      video.src = url;
      video.muted = true;
      video.playsInline = true;
      video.currentTime = 0.1;

      video.addEventListener("loadeddata", () => {
        clearTimeout(timeout);
        try {
          const canvas = document.createElement("canvas");
          // Limit thumbnail size to reduce memory usage
          const MAX_THUMB_SIZE = 320;
          const scale = Math.min(1, MAX_THUMB_SIZE / Math.max(video.videoWidth, video.videoHeight));

          canvas.width = video.videoWidth * scale;
          canvas.height = video.videoHeight * scale;

          const ctx = canvas.getContext("2d");
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataURL = canvas.toDataURL("image/jpeg", 0.7); // Use JPEG with compression

          cleanup();
          resolve(dataURL);
        } catch (err) {
          cleanup();
          reject(err);
        }
      });

      video.addEventListener("error", () => {
        cleanup();
        reject("Error generating thumbnail");
      });
    });
  }, []);

  const getDriveVideoThumbnail = useCallback(async (file, signal) => {
    // 1. FASTEST: If Picker already gave us the thumbnail, use it instantly!
    if (file.pickerThumbnail) {
      return file.pickerThumbnail.replace(/=s\d+$/, "=w400-h300");
    }

    // 2. SAFEST FALLBACK: If Picker didn't have it, fetch from the API
    try {
      const response = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}?fields=thumbnailLink`, {
        headers: { Authorization: `Bearer ${file.accessToken}` },
        signal: signal,
      });

      if (!response.ok) throw new Error("Failed to fetch Drive thumbnail");

      const data = await response.json();
      if (data.thumbnailLink) {
        return data.thumbnailLink.replace(/=s\d+$/, "=w400-h300");
      }

      return "https://api.withblip.com/thumbnail.jpg";
    } catch (err) {
      if (err.name === "AbortError") throw err;
      return "https://api.withblip.com/thumbnail.jpg";
    }
  }, []);

  // Track processing state, not processed files
  const processingRef = useRef(new Set());

  // Add this ref near your other refs (near processingRef)
  const videoThumbsRef = useRef(videoThumbs);

  // Add this small useEffect to keep the ref in sync
  useEffect(() => {
    videoThumbsRef.current = videoThumbs;
  }, [videoThumbs]);

  // Replace your entire thumbnail processing useEffect with this:
  useEffect(() => {
    const abortController = new AbortController();

    const processThumbnails = async () => {
      // --- 1. LOCAL FILES ---
      const videoFiles = files.filter((file) => {
        const fileId = getFileId(file);
        return isVideoFile(file) && !file.isDrive && !file.isDropbox && !videoThumbsRef.current[fileId] && !processingRef.current.has(fileId);
      });

      if (videoFiles.length > 0) {
        videoFiles.forEach((file) => processingRef.current.add(getFileId(file)));

        const MAX_CONCURRENT = 2;
        const queue = [...videoFiles];

        const processNext = async () => {
          if (queue.length === 0 || abortController.signal.aborted) return;
          const file = queue.shift();
          const fileId = getFileId(file);

          try {
            const thumb = await generateThumbnail(file);
            if (!abortController.signal.aborted) {
              setVideoThumbs((prev) => ({ ...prev, [fileId]: thumb }));
            }
          } catch (err) {
            console.error(`Thumbnail error for ${file.name}:`, err);
            if (!abortController.signal.aborted) {
              setVideoThumbs((prev) => ({
                ...prev,
                [fileId]: "https://api.withblip.com/thumbnail.jpg",
              }));
            }
          } finally {
            processingRef.current.delete(fileId);
            if (queue.length > 0 && !abortController.signal.aborted) {
              if ("requestIdleCallback" in window) requestIdleCallback(() => processNext(), { timeout: 100 });
              else setTimeout(processNext, 0);
            }
          }
        };

        const initialPromises = [];
        for (let i = 0; i < Math.min(MAX_CONCURRENT, videoFiles.length); i++) {
          initialPromises.push(processNext());
        }
        await Promise.all(initialPromises);
      }

      // --- 2. GOOGLE DRIVE ---
      const driveFilesNeedingThumbs = driveFiles.filter((file) => {
        const fileId = getFileId(file);
        return isVideoFile(file) && !videoThumbsRef.current[fileId] && !processingRef.current.has(fileId);
      });

      if (driveFilesNeedingThumbs.length > 0 && !abortController.signal.aborted) {
        // Track processing to prevent duplicate fetches
        driveFilesNeedingThumbs.forEach((file) => processingRef.current.add(getFileId(file)));

        const MAX_DRIVE_CONCURRENT = 3; // Fast, but avoids Google API rate limits
        const driveQueue = [...driveFilesNeedingThumbs];

        const processNextDrive = async () => {
          if (driveQueue.length === 0 || abortController.signal.aborted) return;

          const file = driveQueue.shift();
          const fileId = getFileId(file);

          try {
            const thumbUrl = await getDriveVideoThumbnail(file, abortController.signal);

            if (!abortController.signal.aborted) {
              setVideoThumbs((prev) => ({ ...prev, [fileId]: thumbUrl }));
            }
          } finally {
            processingRef.current.delete(fileId);
            if (driveQueue.length > 0 && !abortController.signal.aborted) {
              processNextDrive(); // Process next in queue
            }
          }
        };

        // Kick off the concurrent workers
        const drivePromises = [];
        for (let i = 0; i < Math.min(MAX_DRIVE_CONCURRENT, driveFilesNeedingThumbs.length); i++) {
          drivePromises.push(processNextDrive());
        }
      }

      // --- 3. DROPBOX ---
      // We filter by dropboxId directly to avoid 'isDropbox' flag dependency issues
      const dropboxFilesNeedingThumbs = dropboxFiles.filter((file) => {
        const fileId = file.dropboxId;

        return !videoThumbsRef.current[fileId] && !processingRef.current.has(fileId);
      });

      if (dropboxFilesNeedingThumbs.length > 0 && !abortController.signal.aborted) {
        // Track by dropboxId
        dropboxFilesNeedingThumbs.forEach((file) => processingRef.current.add(file.dropboxId));

        const BATCH_SIZE = 25;

        for (let i = 0; i < dropboxFilesNeedingThumbs.length; i += BATCH_SIZE) {
          if (abortController.signal.aborted) break;

          const batch = dropboxFilesNeedingThumbs.slice(i, i + BATCH_SIZE);

          const filesData = batch.map((f) => ({
            id: f.dropboxId,
            link: f.link, // or f.directLink, depending on your object structure
          }));

          try {
            const response = await fetch(`${API_BASE_URL}/api/dropbox/thumbnails/batch`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify({ files: filesData }),
              signal: abortController.signal,
            });

            if (response.ok) {
              const data = await response.json();

              const newThumbs = {};
              batch.forEach((file) => {
                const dId = file.dropboxId;

                // CRITICAL FIX: Save using the dropboxId as the key.
                // This matches what the UI component looks for.
                if (data.thumbnails && data.thumbnails[dId]) {
                  newThumbs[dId] = data.thumbnails[dId];
                } else {
                  newThumbs[dId] = file.icon || "https://api.withblip.com/thumbnail.jpg";
                }
              });

              setVideoThumbs((prev) => ({ ...prev, ...newThumbs }));
            }
          } catch (error) {
            if (error.name === "AbortError") return;
            console.error("Dropbox batch error:", error);

            // Error handling: Save fallback using dropboxId key
            const failedThumbs = {};
            batch.forEach((f) => {
              failedThumbs[f.dropboxId] = "https://api.withblip.com/thumbnail.jpg";
            });
            setVideoThumbs((prev) => ({ ...prev, ...failedThumbs }));
          } finally {
            // Cleanup using dropboxId key
            batch.forEach((f) => processingRef.current.delete(f.dropboxId));
          }
        }
      }

      // --- 4. FRAME.IO ---
      // Frame.io picker provides pickerThumbnail upfront; just stash it.
      const frameioFilesNeedingThumbs = (frameioFiles || []).filter((file) => {
        const fileId = file.frameioId;
        return !videoThumbsRef.current[fileId] && !processingRef.current.has(fileId);
      });

      if (frameioFilesNeedingThumbs.length > 0 && !abortController.signal.aborted) {
        const newThumbs = {};
        frameioFilesNeedingThumbs.forEach((file) => {
          newThumbs[file.frameioId] = file.pickerThumbnail || "https://api.withblip.com/thumbnail.jpg";
        });
        setVideoThumbs((prev) => ({ ...prev, ...newThumbs }));
      }

      // --- 5. ONEDRIVE ---
      // The Blip thumbnail endpoint proxies Microsoft's current preview, keyed by the composite ID.
      const oneDriveFilesNeedingThumbs = (oneDriveFiles || []).filter((file) => !videoThumbsRef.current[file.oneDriveId]);
      if (oneDriveFilesNeedingThumbs.length > 0 && !abortController.signal.aborted) {
        const newThumbs = {};
        oneDriveFilesNeedingThumbs.forEach((file) => {
          newThumbs[file.oneDriveId] = file.pickerThumbnail || "https://api.withblip.com/thumbnail.jpg";
        });
        setVideoThumbs((prev) => ({ ...prev, ...newThumbs }));
      }
    };

    processThumbnails();

    return () => {
      abortController.abort();
      processingRef.current.clear();
    };
  }, [files, driveFiles, dropboxFiles, frameioFiles, oneDriveFiles, generateThumbnail, getDriveVideoThumbnail, setVideoThumbs]);

  const addField = (setter, values) => {
    const maxFields = isCarouselAd ? 10 : 5;
    if (values.length < maxFields) {
      setter([...values, ""]);
    }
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

  // Keep isCarouselAd in sync with adType for backward compatibility
  useEffect(() => {
    setIsCarouselAd(adType === "carousel");
  }, [adType, setIsCarouselAd]);

  const campaignSupportsFlexibleAds =
    campaignObjective.length > 0 && campaignObjective.every((obj) => ["OUTCOME_SALES", "OUTCOME_APP_PROMOTION"].includes(obj));

  const getAdSetProductSetId = useCallback(
    (adSetId) => {
      const adset = adSets.find((entry) => entry.id === adSetId);
      return adset?.promoted_object?.product_set_id || null;
    },
    [adSets],
  );

  const hasCatalogueEligibleAdSets = useMemo(() => {
    if (!IS_STAGING) {
      return false;
    }

    if (duplicateAdSet) {
      return Boolean(getAdSetProductSetId(duplicateAdSet));
    }

    if (selectedAdSets.length === 0) {
      return false;
    }

    return selectedAdSets.every((adSetId) => Boolean(getAdSetProductSetId(adSetId)));
  }, [duplicateAdSet, getAdSetProductSetId, selectedAdSets]);

  // For OUTCOME_SALES / OUTCOME_LEADS campaigns, BOOK_NOW must be sent to the server as BOOK_TRAVEL.
  const resolveCtaForServer = (ctaValue) =>
    ctaValue === "BOOK_NOW" &&
      campaignObjective.length > 0 &&
      campaignObjective.every((obj) => obj === "OUTCOME_SALES" || obj === "OUTCOME_LEADS" || obj === "OUTCOME_AWARENESS" || obj === "LINK_CLICKS" || obj === "OUTCOME_TRAFFIC")
      ? "BOOK_TRAVEL"
      : ctaValue;

  // Reset adType to 'regular' if flexible is selected but the campaign doesn't support it
  useEffect(() => {
    if (adType === "flexible" && !campaignSupportsFlexibleAds) {
      setAdType("regular");
    }
  }, [campaignSupportsFlexibleAds, adType, setAdType]);

  useEffect(() => {
    if (adType === "catalogue" && !hasCatalogueEligibleAdSets) {
      setAdType("regular");
    }
  }, [adType, hasCatalogueEligibleAdSets, setAdType]);

  // Replace the existing function with this
  const computeAdName = useCallback(
    (file, dateTypeInput, iterationIndex) => {
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const now = new Date();
      const monthAbbrev = monthNames[now.getMonth()];
      const date = String(now.getDate()).padStart(2, "0");
      const year = now.getFullYear();
      const monthYear = `${monthAbbrev}${year}`;
      const monthDayYear = `${monthAbbrev}${date}${year}`;

      let fileName = "file_name";
      if (file && file.name) {
        fileName = file.name.replace(/\.[^/.]+$/, "");
      }

      const parts = adOrder
        .map((key) => {
          if (!selectedItems.includes(key)) return null;

          if (key === "adType") {
            if (!file) return "file_type";
            const fileType = file.type || file.mimeType || "";
            if (fileType.startsWith("image/")) return "Static";
            if (fileType.startsWith("video/")) return "Video";
            return "file_type";
          }
          if (key === "dateType") {
            return dateTypeInput === "MonthDDYYYY" ? monthDayYear : monthYear;
          }
          if (key === "fileName") return fileName;
          if (key === "iteration") {
            if (iterationIndex != null) {
              return String(iterationIndex + 1).padStart(2, "0");
            }
            return "01";
          }
          if (key.startsWith("customText_")) {
            const customText = adValues.customTexts?.[key]?.text;
            return customText || "custom_text";
          }

          return null;
        })
        .filter(Boolean);

      const adName = parts.join("_");
      return adName || "Ad Generated Through Blip";
    },
    [adOrder, selectedItems, adValues],
  );

  const formatDate = (formatStr) => {
    const now = new Date();
    const day = now.getDate();
    const month = now.getMonth(); // 0-indexed
    const year = now.getFullYear();
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    // Fallback if user never customized the placeholder
    const fmt = formatStr === "custom" ? "MMDDYYYY" : formatStr.toUpperCase();

    // Order matters — replace longer tokens first to avoid partial matches
    return fmt
      .replace(/YYYY/g, String(year))
      .replace(/YY/g, String(year).slice(-2))
      .replace(/MMM/g, monthNames[month])
      .replace(/MM/g, String(month + 1).padStart(2, "0"))
      .replace(/M/g, String(month + 1))
      .replace(/DD/g, String(day).padStart(2, "0"))
      .replace(/D/g, String(day));
  };

  const computeAdNameFromFormula = useCallback(
    (file, iterationIndex = 0, link = "", formula = null, adType = "") => {
      const formulaToUse = formula || adNameFormulaV2;
      if (!formulaToUse?.rawInput) {
        return computeAdName(file, adValues.dateType, iterationIndex);
      }

      let fileName = "";
      if (file && file.name) {
        fileName = file.name.replace(/\.[^/.]+$/, "");
        if (LOWERCASE_FILE_NAME_FORMULA_USER_IDS.includes(String(userId))) {
          fileName = fileName.toLowerCase();
        }
      }

      let fileType = "";
      if (file) {
        if (isVideoFile(file)) {
          fileType = "Video";
        } else {
          fileType = "Static";
        }
      }

      // Extract URL slug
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

      let adTypeLabel = "";
      if (adType) {
        try {
          if (adType === "flexible") adTypeLabel = "FLEX";
          else if (adType === "multi_media") adTypeLabel = "MULTI";
          else if (adType === "catalogue") adTypeLabel = "CAT";
          else if (adType === "carousel") adTypeLabel = "CAR";
          else adTypeLabel = fileType;
        } catch (e) {
          adTypeLabel = "";
        }
      }

      // Legacy formats (backward compat — no migration needed)
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const now = new Date();
      const monthAbbrev = monthNames[now.getMonth()];
      const date = String(now.getDate()).padStart(2, "0");
      const year = now.getFullYear();

      let adName = formulaToUse.rawInput
        .replace(/\{\{File Name\}\}/gi, fileName)
        .replace(/\{\{File Type\}\}/gi, fileType)
        .replace(/\{\{Date \(MonthYYYY\)\}\}/gi, `${monthAbbrev}${year}`)
        .replace(/\{\{Date \(MonthDDYYYY\)\}\}/gi, `${monthAbbrev}${date}${year}`)
        .replace(/\{\{Date\(([^)]+)\)\}\}/gi, (match, fmt) => formatDate(fmt))
        .replace(/\{\{Iteration\}\}/gi, String(iterationIndex + 1).padStart(2, "0"))
        .replace(/\{\{URL Slug\}\}/gi, urlSlug)
        .replace(/\{\{Ad Type\}\}/gi, adTypeLabel)
        .replace(/\{\{Ad Set Name\}\}/gi, () => {
          if (!showAdSetNameVariable) return "";
          if (Object.prototype.hasOwnProperty.call(formulaToUse, "adSetNameContext")) {
            return formulaToUse.adSetNameContext || "";
          }
          if (duplicateAdSet) return newAdSetName?.trim() || "";
          const selectedAdSet = adSets.find((entry) => String(entry.id) === String(selectedAdSets[0]));
          return selectedAdSet?.name || "";
        });
      const templateNameForFormula = formulaToUse.selectedTemplate || selectedTemplate;
      const templateHashReplacement =
        usesLegacyTemplateAdName && templateNameForFormula && defaultTemplateName
          ? templateNameForFormula === defaultTemplateName
            ? "33"
            : "21"
          : null;
      if (templateHashReplacement) {
        adName = adName.replace(/#/g, templateHashReplacement);
      }
      adName = adName.replace(/\{\{([^:}]+):([^}]+)\}\}/g, (match, category, value) => value);
      adName = adName.replace(/\{\{([^}]+)\}\}/g, (match, content) => {
        // Don't touch built-in variables that weren't already replaced
        // (shouldn't happen, but safety check)
        return "";
      });

      return adName.trim() || "Ad Generated Through Blip";
    },
    [
      adNameFormulaV2,
      adSets,
      adValues.dateType,
      computeAdName,
      defaultTemplateName,
      duplicateAdSet,
      usesLegacyTemplateAdName,
      newAdSetName,
      selectedAdSets,
      selectedTemplate,
      showAdSetNameVariable,
      userId,
    ],
  );

  const adNamePreviewFile = useMemo(() => {
    // With split ad data, preview the first media assigned to the variant being viewed
    // (same assignment rules as captureFormDataAsJob).
    const isSplit = variants.length > 1;
    const totalMediaCount =
      files.length + driveFiles.length + dropboxFiles.length + (frameioFiles?.length || 0) + (oneDriveFiles?.length || 0) +
      importedFiles.length + importedPosts.length + selectedIgOrganicPosts.length;
    const isSingleMediaSplit = totalMediaCount === 1;
    const isFileInActiveVariant = (file) => {
      if (!isSplit || isSingleMediaSplit || isSingleGroupSplit) return true;
      const fileId = getFileId(file);
      const owningGroup = fileGroups.find((group) => getGroupFileIds(group).includes(fileId));
      if (owningGroup) return (groupVariantMap[owningGroup.id] || "default") === activeVariantId;
      if (isFlexLikeAdType && fileGroups.length > 0) return false;
      if (isCarouselAd) return activeVariantId === "default";
      return (fileVariantMap[fileId] || "default") === activeVariantId;
    };
    const isPostInActiveVariant = (key) => !isSplit || isSingleMediaSplit || (postVariantMap[key] || "default") === activeVariantId;
    const firstInVariant = (items, mapper = (item) => item) => items.find((item) => isFileInActiveVariant(mapper(item)));

    const directFile =
      firstInVariant(files) ||
      firstInVariant(driveFiles, (file) => ({ ...file, isDrive: true })) ||
      firstInVariant(dropboxFiles, (file) => ({ ...file, isDropbox: true })) ||
      firstInVariant(frameioFiles || [], (file) => ({ ...file, isFrameio: true })) ||
      firstInVariant(oneDriveFiles || [], (file) => ({ ...file, isOneDrive: true })) ||
      firstInVariant(importedFiles, (file) => ({ ...file, isMetaLibrary: true }));
    if (directFile) return directFile;

    const existingPost = importedPosts.find((post) => isPostInActiveVariant(`post:${post.id}`));
    if (existingPost) {
      return {
        name: existingPost.ad_name || existingPost.name || "Existing ad",
        type: existingPost.video_id ? "video/mp4" : "image/jpeg",
      };
    }

    const instagramPost = selectedIgOrganicPosts.find((post) => isPostInActiveVariant(`igpost:${post.source_instagram_media_id}`));
    if (instagramPost) {
      return {
        name: instagramPost.caption || "Instagram post",
        type: instagramPost.media_type === "VIDEO" ? "video/mp4" : "image/jpeg",
      };
    }

    return null;
  }, [
    driveFiles, dropboxFiles, files, frameioFiles, oneDriveFiles, importedFiles, importedPosts, selectedIgOrganicPosts,
    variants.length, activeVariantId, isSingleGroupSplit, fileGroups, groupVariantMap, fileVariantMap, postVariantMap,
    isFlexLikeAdType, isCarouselAd,
  ]);

  useEffect(() => {
    const computedAdName = computeAdNameFromFormula(adNamePreviewFile, 0, link[0], null, adType);
    setAdName((current) => (current === computedAdName ? current : computedAdName));
  }, [adNamePreviewFile, adType, computeAdNameFromFormula, link, setAdName]);

  useEffect(() => {
    if (!isCarouselAd) return;
    const fileCount =
      files.length + driveFiles.length + dropboxFiles.length + (frameioFiles?.length || 0) + oneDriveFiles.length + importedFiles.length;
    const cardCount = enablePlacementCustomization ? Math.floor(fileCount / 2) : fileCount;

    if (applyTextToAllCards && cardCount > 0) {
      const firstMessage = messages[0] || "";
      if (messages.length !== cardCount || messages.some((message) => message !== firstMessage)) {
        setMessages(new Array(cardCount).fill(firstMessage));
      }
    }

    if (applyHeadlinesToAllCards && cardCount > 0) {
      const firstHeadline = headlines[0] || "";
      if (headlines.length !== cardCount || headlines.some((headline) => headline !== firstHeadline)) {
        setHeadlines(new Array(cardCount).fill(firstHeadline));
      }
    }
  }, [
    files.length,
    driveFiles.length,
    dropboxFiles.length,
    frameioFiles?.length,
    oneDriveFiles.length,
    importedFiles.length,
    isCarouselAd,
    enablePlacementCustomization,
    applyTextToAllCards,
    applyHeadlinesToAllCards,
    messages,
    headlines,
  ]);



  const hasShopAutomaticAdSets = useMemo(() => {
    if (duplicateAdSet) {
      const adset = adSets.find((a) => a.id === duplicateAdSet);
      return adset?.destination_type === "SHOP_AUTOMATIC";
    }

    return selectedAdSets.some((adsetId) => {
      const adset = adSets.find((a) => a.id === adsetId);
      return adset?.destination_type === "SHOP_AUTOMATIC";
    });
  }, [duplicateAdSet, selectedAdSets, adSets]);

  const areAllAdSetsPhoneCall = useCallback(() => {
    if (duplicateAdSet) {
      const adset = adSets.find((a) => a.id === duplicateAdSet);
      return adset?.destination_type === "PHONE_CALL";
    }

    if (selectedAdSets.length === 0) {
      return false;
    }

    return selectedAdSets.every((adsetId) => {
      const adset = adSets.find((a) => a.id === adsetId);
      return adset?.destination_type === "PHONE_CALL";
    });
  }, [duplicateAdSet, selectedAdSets, adSets]);

  const profileDestinationType = useMemo(
    () => getProfileDestinationType({ campaignObjective, duplicateAdSet, selectedAdSets, adSets }),
    [adSets, campaignObjective, duplicateAdSet, selectedAdSets],
  );

  const isProfileDestinationEngagement = Boolean(profileDestinationType);
  const isUnifiedProfileDestination = profileDestinationType === "INSTAGRAM_PROFILE_AND_FACEBOOK_PAGE";
  const selectedProfilePage = pages.find((page) => String(page.id) === String(pageId));
  const selectedProfileInstagram = [selectedProfilePage?.instagramAccount, ...(selectedProfilePage?.additionalInstagramAccounts || [])].find(
    (account) => String(account?.id) === String(instagramAccountId),
  );
  const profileSupportsHeadlines = true;
  const profileSupportsDescriptions = isProfileDestinationEngagement;
  const profileHeadlineLimit = 5;
  const profilePrimaryTextLimit = 5;
  const isWhatsAppDestination = profileDestinationType === "WHATSAPP";
  const fixedProfileCta = isWhatsAppDestination ? "WHATSAPP_MESSAGE" : profileDestinationType === "FACEBOOK_PAGE" ? "VISIT_PROFILE" : "VIEW_INSTAGRAM_PROFILE";
  const fixedProfileCtaLabel = getFixedProfileCtaLabel(profileDestinationType);
  // Prefer the number promoted on the ad set; otherwise Meta uses the Page's linked WhatsApp number.
  const whatsAppPhoneNumbers = isWhatsAppDestination
    ? [...new Set((duplicateAdSet ? [duplicateAdSet] : selectedAdSets)
      .map((adSetId) => adSets.find((adSet) => String(adSet.id) === String(adSetId))?.promoted_object?.whatsapp_phone_number)
      .filter(Boolean))]
    : [];

  useEffect(() => {
    if (isProfileDestinationEngagement) {
      profileCtaAutoAppliedRef.current = true;
      if (cta !== fixedProfileCta) setCta(fixedProfileCta);
      if (enablePlacementCustomization) setEnablePlacementCustomization(false);
      return;
    }

    if (profileCtaAutoAppliedRef.current && ["VIEW_INSTAGRAM_PROFILE", "VISIT_PROFILE", "WHATSAPP_MESSAGE"].includes(cta)) {
      profileCtaAutoAppliedRef.current = false;
      setCta(adAccountSettings?.defaultCTA || "LEARN_MORE");
    }
  }, [adAccountSettings?.defaultCTA, cta, enablePlacementCustomization, fixedProfileCta, isProfileDestinationEngagement, setCta, setEnablePlacementCustomization]);

  const showShopDestinationSelector = hasShopAutomaticAdSets && pageId && selectedAdAccount;
  const showProductExtensionSelector =
    Boolean(adAccountSettings?.creativeEnhancements?.catalogItems) &&
    pageId &&
    selectedAdAccount &&
    campaignObjective.length > 0 &&
    campaignObjective.every((objective) => ["OUTCOME_SALES", "OUTCOME_TRAFFIC"].includes(objective));
  const showPhoneNumberField = areAllAdSetsPhoneCall();
  const hasWebsiteAndPhoneCallAdSets = (duplicateAdSet ? [duplicateAdSet] : selectedAdSets).some(
    (adSetId) => adSets.find((adSet) => String(adSet.id) === String(adSetId))?.destination_type === "WEBSITE_AND_PHONE_CALL",
  );
  const areAllAdSetsOnAd = useMemo(() => {
    const targetAdSetIds = duplicateAdSet ? [duplicateAdSet] : selectedAdSets;
    if (targetAdSetIds.length === 0) return false;

    return targetAdSetIds.every((adSetId) => {
      const adSet = adSets.find((entry) => String(entry.id) === String(adSetId));
      return adSet?.destination_type === "ON_AD";
    });
  }, [adSets, duplicateAdSet, selectedAdSets]);
  const supportsPromoCode = PROMO_CODE_USER_IDS.includes(String(userId || ""));
  const supportsInstantExperience =
    INSTANT_EXPERIENCE_USER_IDS.includes(String(userId || "")) &&
    !isCatalogueAd &&
    !isProfileDestinationEngagement &&
    !showPhoneNumberField &&
    !hasWebsiteAndPhoneCallAdSets &&
    !areAllAdSetsOnAd &&
    !showShopDestinationSelector &&
    !isDuplicationMode &&
    importedPosts.length === 0 &&
    selectedIgOrganicPosts.length === 0;
  const hasCatalogueInvalidMedia =
    isCatalogueAd &&
    [...files, ...driveFiles, ...dropboxFiles, ...(frameioFiles || []), ...oneDriveFiles, ...importedFiles].some(
      (file) => isVideoFile(file) || isGifFile(file) || !isImageFile(file),
    );
  const hasCatalogueStaticCardVariableWarning =
    isCatalogueAd && getCatalogueMediaCount() > 0 && [...headlines, ...descriptions].some((value) => /\{\{[^}]+\}\}/.test(value || ""));
  const requiresDestinationValue =
    importedPosts.length === 0 && !isDuplicationMode && !isCatalogueAd && !isProfileDestinationEngagement && !areAllAdSetsOnAd;
  const destinationLinkValue = showCustomLink ? customLink : link[0] || "";
  const isDestinationLinkInvalid =
    (requiresDestinationValue || hasWebsiteAndPhoneCallAdSets) && !showPhoneNumberField && destinationType !== "instant_experience" &&
    destinationLinkValue.trim().length > 0 && !isValidDomainLink(destinationLinkValue);
  // Meta can't resolve Facebook's share redirect links and rejects the ad with "Failed to parse URL".
  const isFacebookShareLink = !isDestinationLinkInvalid && destinationType !== "instant_experience" && (() => {
    try {
      const raw = destinationLinkValue.trim();
      const { hostname, pathname } = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      const host = hostname.toLowerCase().replace(/^(www|m|web)\./, "");
      return host === "fb.me" || (["facebook.com", "fb.com"].includes(host) && /^\/share\//i.test(pathname));
    } catch {
      return false;
    }
  })();
  const isMissingDestinationValue =
    (hasWebsiteAndPhoneCallAdSets && (!phoneNumber.trim() || !destinationLinkValue.trim() || isDestinationLinkInvalid)) ||
    requiresDestinationValue &&
    (showPhoneNumberField
      ? !phoneNumber.trim()
      : destinationType === "instant_experience"
        ? !instantExperienceId || instantExperiencesLoading || !instantExperiences.some((experience) => experience.id === instantExperienceId)
        : !destinationLinkValue.trim() || isDestinationLinkInvalid);
  const hasAdNameFormulaConfigured = Boolean(adNameFormulaV2?.rawInput?.trim());

  useEffect(() => {
    setDelayedInvalidLink("");
    if (!isDestinationLinkInvalid) return;

    const timeoutId = setTimeout(() => setDelayedInvalidLink(destinationLinkValue), 500);
    return () => clearTimeout(timeoutId);
  }, [destinationLinkValue, isDestinationLinkInvalid]);

  useEffect(() => {
    if (supportsInstantExperience || destinationType !== "instant_experience") return;
    setDestinationType("website");
    setInstantExperienceId("");
    setInstantExperiences([]);
    setInstantExperiencesError("");
    setLink([""]);
    setCustomLink("");
    setShowCustomLink(false);
  }, [destinationType, setCustomLink, setDestinationType, setInstantExperienceId, setLink, setShowCustomLink, supportsInstantExperience]);

  useEffect(() => {
    if (destinationType !== "instant_experience" || !supportsInstantExperience) {
      setInstantExperiences([]);
      setInstantExperiencesLoading(false);
      setInstantExperiencesError("");
      return undefined;
    }

    if (!pageId) {
      setInstantExperiences([]);
      setInstantExperiencesLoading(false);
      setInstantExperiencesError("Select a Facebook Page first.");
      return undefined;
    }

    const applyExperiences = (experiences) => {
      setInstantExperiences(experiences);
      setInstantExperiencesError(experiences.length === 0 ? "This page has no published Instant Experiences." : "");

      if (!instantExperienceId) return;
      const selectedExperienceExists = experiences.some((experience) => experience.id === instantExperienceId);
      if (selectedExperienceExists) {
        setLink([`https://fb.com/canvas_doc/${instantExperienceId}`]);
      } else {
        setInstantExperienceId("");
        setLink([""]);
      }
    };

    const cachedExperiences = instantExperiencesCacheRef.current.get(pageId);
    if (cachedExperiences) {
      applyExperiences(cachedExperiences);
      setInstantExperiencesLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setInstantExperiences([]);
    setInstantExperiencesLoading(true);
    setInstantExperiencesError("");

    fetch(`${API_BASE_URL}/auth/fetch-instant-experiences?pageId=${encodeURIComponent(pageId)}`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Failed to fetch Instant Experiences");
        return Array.isArray(data.instantExperiences) ? data.instantExperiences : [];
      })
      .then((experiences) => {
        instantExperiencesCacheRef.current.set(pageId, experiences);
        applyExperiences(experiences);
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        setInstantExperiences([]);
        setInstantExperiencesError(error.message || "Failed to fetch Instant Experiences");
      })
      .finally(() => {
        if (!controller.signal.aborted) setInstantExperiencesLoading(false);
      });

    return () => controller.abort();
  }, [destinationType, instantExperienceId, pageId, setInstantExperienceId, setLink, supportsInstantExperience]);

  useEffect(() => {
    const defaultCta = adAccountSettings?.defaultCTA || "LEARN_MORE";

    if (showPhoneNumberField) {
      if (cta !== "CALL_NOW") {
        wasPhoneCallCtaAutoAppliedRef.current = true;
        setCta("CALL_NOW");
      }
      return;
    }

    if (wasPhoneCallCtaAutoAppliedRef.current && cta === "CALL_NOW") {
      wasPhoneCallCtaAutoAppliedRef.current = false;
      setCta(defaultCta);
    }
  }, [showPhoneNumberField, cta, setCta, adAccountSettings?.defaultCTA]);

  useEffect(() => {
    if (!showProductExtensionSelector) {
      if (productExtensionProductSetId) setProductExtensionProductSetId("");
      if (productExtensionProductCatalogId) setProductExtensionProductCatalogId("");
    }
  }, [
    productExtensionProductCatalogId,
    productExtensionProductSetId,
    setProductExtensionProductCatalogId,
    setProductExtensionProductSetId,
    showProductExtensionSelector,
  ]);

  const shouldShowLeadFormSelector = useMemo(() => {
    if (destinationType === "instant_experience") return false;

    // Must have selections
    if (selectedCampaign.length === 0 || selectedAdSets.length === 0) {
      return false;
    }

    // All selected campaigns must have LEADS objective
    const allCampaignsAreLeads = selectedCampaign.every((campId) => {
      const campaign = campaigns.find((c) => c.id === campId);
      return campaign?.objective === "OUTCOME_LEADS" || campaign?.objective === "LEADS";
    });

    if (!allCampaignsAreLeads) {
      return false;
    }

    // All selected ad sets must have valid destination types
    const validDestinations = ["WEBSITE_AND_LEAD_FORM", "ON_AD", "LEAD_FORM_MESSENGER"];
    const allAdSetsValid = selectedAdSets.every((adSetId) => {
      const adSet = adSets.find((a) => a.id === adSetId);
      return validDestinations.includes(adSet?.destination_type);
    });

    return allAdSetsValid;
  }, [destinationType, selectedCampaign, selectedAdSets, campaigns, adSets]);

  // Fetch leadgen forms when conditions are met
  useEffect(() => {
    const fetchLeadgenForms = async () => {
      if (!shouldShowLeadFormSelector || !pageId) {
        setLeadgenForms([]);
        setSelectedForm(null);
        return;
      }

      setLoadingForms(true);
      try {
        const response = await fetch(`${API_BASE_URL}/auth/fetch-leadgen-forms?pageId=${encodeURIComponent(pageId)}`, { credentials: "include" });
        const data = await response.json();

        if (data.success && data.forms) {
          setLeadgenForms(data.forms);
        } else {
          setLeadgenForms([]);
        }
      } catch (error) {
        console.error("Error fetching leadgen forms:", error);
        setLeadgenForms([]);
      } finally {
        setLoadingForms(false);
      }
    };

    fetchLeadgenForms();
  }, [shouldShowLeadFormSelector, pageId]);

  // Check if current copy combo already exists in another template
  // Has the user changed anything from the currently selected template's saved values?
  const hasUnsavedTemplateChangesRaw = useMemo(() => {
    if (!selectedTemplate || !copyTemplates[selectedTemplate]) return false;
    const tpl = copyTemplates[selectedTemplate];
    return (
      JSON.stringify(messages.filter((t) => t.trim())) !== JSON.stringify(tpl.primaryTexts || []) ||
      JSON.stringify(headlines.filter((t) => t.trim())) !== JSON.stringify(tpl.headlines || []) ||
      JSON.stringify((descriptions || []).filter((t) => t !== "")) !== JSON.stringify(tpl.descriptions || [])
    );
  }, [messages, headlines, descriptions, copyTemplates, selectedTemplate]);

  const [hasUnsavedTemplateChanges, setHasUnsavedTemplateChanges] = useState(false);

  useEffect(() => {
    if (!hasUnsavedTemplateChangesRaw) {
      setHasUnsavedTemplateChanges(false);
      return;
    }
    const timer = setTimeout(() => setHasUnsavedTemplateChanges(true), 300);
    return () => clearTimeout(timer);
  }, [hasUnsavedTemplateChangesRaw]);

  // Has the user typed anything at all (for no-template state)?
  const hasAnyContent = useMemo(() => messages.some((t) => t.trim()) || headlines.some((t) => t.trim()), [messages, headlines]);

  // Does this exact combo already exist in another template?
  const existingDuplicateTemplate = useMemo(() => {
    const currentPrimary = JSON.stringify(messages.filter((t) => t.trim()).sort());
    const currentHL = JSON.stringify(headlines.filter((t) => t.trim()).sort());
    const currentDescs = JSON.stringify((descriptions || []).filter((t) => t !== "").sort());
    for (const [name, tpl] of Object.entries(copyTemplates)) {
      if (name === selectedTemplate) continue;
      if (
        currentPrimary === JSON.stringify((tpl.primaryTexts || []).filter((t) => t.trim()).sort()) &&
        currentHL === JSON.stringify((tpl.headlines || []).filter((t) => t.trim()).sort()) &&
        currentDescs === JSON.stringify((tpl.descriptions || []).filter((t) => t.trim()).sort())
      )
        return name;
    }
    return null;
  }, [messages, headlines, descriptions, copyTemplates, selectedTemplate]);

  const handleSaveAsNewTemplate = async () => {
    const name = newTemplateNameInput.trim();
    if (!name || copyTemplates[name]) return;
    setIsSavingNew(true);
    try {
      const templateData = {
        name,
        primaryTexts: messages.filter((t) => t.trim()),
        headlines: headlines.filter((t) => t.trim()),
        descriptions: (descriptions || []).filter((t) => t !== ""),
      };
      await saveCopyTemplate(selectedAdAccount, name, templateData, false);
      preferredTemplateRef.current = name;
      await refetchCopyTemplates();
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
      const templateData = {
        name: selectedTemplate,
        primaryTexts: messages.filter((t) => t.trim()),
        headlines: headlines.filter((t) => t.trim()),
        descriptions: (descriptions || []).filter((t) => t !== ""),
      };
      await saveCopyTemplate(selectedAdAccount, selectedTemplate, templateData, false);
      preferredTemplateRef.current = selectedTemplate;
      await refetchCopyTemplates();
      toast.success("Template updated!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to update template");
    } finally {
      setIsUpdatingTemplate(false);
    }
  };

  // ── Save a typed custom link to the ad account's saved links (mirrors "Save as New Template") ──
  const [showSaveLinkDialog, setShowSaveLinkDialog] = useState(false);
  const [newLinkTitleInput, setNewLinkTitleInput] = useState("");
  const [isSavingLink, setIsSavingLink] = useState(false);
  const customLinkToSave = (customLink || "").trim();
  const isCustomLinkInputVisible =
    !isCatalogueAd &&
    !showPhoneNumberField &&
    destinationType !== "instant_experience" &&
    (!isCarouselAd || link.length === 1) &&
    (showCustomLink || availableLinks.length === 0);
  const existingSavedLink = useMemo(
    () => (customLinkToSave ? availableLinks.find((saved) => (saved.url || "").trim() === customLinkToSave) || null : null),
    [availableLinks, customLinkToSave],
  );
  const canOfferSaveLinkRaw = Boolean(selectedAdAccount && isCustomLinkInputVisible && customLinkToSave && isValidDomainLink(customLinkToSave));
  const [canOfferSaveLink, setCanOfferSaveLink] = useState(false);

  useEffect(() => {
    if (!canOfferSaveLinkRaw) {
      setCanOfferSaveLink(false);
      return;
    }
    const timer = setTimeout(() => setCanOfferSaveLink(true), 300);
    return () => clearTimeout(timer);
  }, [canOfferSaveLinkRaw, customLinkToSave]);

  const closeSaveLinkDialog = () => {
    setShowSaveLinkDialog(false);
    setNewLinkTitleInput("");
  };

  const handleSaveCustomLink = async () => {
    const url = customLinkToSave;
    if (!url || existingSavedLink || !selectedAdAccount) return;
    setIsSavingLink(true);
    try {
      const newLink = {
        url,
        title: newLinkTitleInput.trim(),
        createdAt: new Date().toISOString(),
        isDefault: availableLinks.length === 0,
      };
      const nextLinks = [...availableLinks, newLink];
      await saveSettings({ adAccountId: selectedAdAccount, adAccountSettings: { links: nextLinks } });
      setAdAccountSettings?.((previous) => ({ ...previous, links: nextLinks }));
      // Switch back to the saved-link dropdown with the new link selected.
      setShowCustomLink(false);
      setCustomLink("");
      handleSavedLinkSelect(url);
      toast.success("Link saved!");
      closeSaveLinkDialog();
    } catch (err) {
      console.error(err);
      toast.error("Failed to save link");
    } finally {
      setIsSavingLink(false);
    }
  };

  const sortedFilteredTemplates = useMemo(() => {
    const entries = sortTemplates(copyTemplates, sortMode, defaultTemplateName).filter(([name]) => name.toLowerCase().includes(templateSearch.toLowerCase().trim()));

    return entries;
  }, [copyTemplates, defaultTemplateName, templateSearch, sortMode]);

  const handleBulkDeleteTemplates = useCallback(async () => {
    if (selectedForDelete.size === 0) return;
    const namesToDelete = [...selectedForDelete];
    setIsDeletingTemplates(true);
    try {
      await deleteCopyTemplates(selectedAdAccount, namesToDelete);
      if (namesToDelete.includes(selectedTemplate)) {
        setSelectedTemplate("");
      }
      await refetchCopyTemplates();
      toast.success(`Deleted ${namesToDelete.length} template${namesToDelete.length > 1 ? "s" : ""}`);
      setSelectedForDelete(new Set());
      setBulkDeleteMode(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to delete templates");
    } finally {
      setIsDeletingTemplates(false);
    }
  }, [selectedAdAccount, selectedForDelete, selectedTemplate, setSelectedTemplate, refetchCopyTemplates]);

  const toggleDeleteSelection = useCallback((name) => {
    setSelectedForDelete((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  // Ads from existing posts (imported posts, IG organic posts, partnership codes) keep their own copy,
  // so the form's text fields aren't sent and shouldn't block publishing.
  const usesOnlyExistingPosts =
    !isCatalogueAd &&
    files.length === 0 && driveFiles.length === 0 && dropboxFiles.length === 0 && (frameioFiles?.length || 0) === 0 &&
    (oneDriveFiles?.length || 0) === 0 && importedFiles.length === 0 &&
    (importedPosts.length > 0 || selectedIgOrganicPosts.length > 0 || activePartnershipCodes.length > 0);

  const duplicateIndices = useMemo(() => {
    if (isCarouselAd || usesOnlyExistingPosts) return { messages: new Set(), headlines: new Set(), descriptions: new Set() };

    const findDupes = (arr) => {
      const dupes = new Set();
      const seen = {};
      arr.forEach((val, i) => {
        const trimmed = val.trim().toLowerCase();
        if (!trimmed) return;
        if (trimmed in seen) {
          dupes.add(i);
        } else {
          seen[trimmed] = i;
        }
      });
      return dupes;
    };

    const activeMessages = isProfileDestinationEngagement ? messages.slice(0, profilePrimaryTextLimit) : messages;
    const activeHeadlines = isProfileDestinationEngagement ? headlines.slice(0, profileHeadlineLimit) : headlines;
    const activeDescriptions = isProfileDestinationEngagement && !profileSupportsDescriptions
      ? []
      : enablePlacementCustomization
        ? descriptions.slice(0, 1)
        : descriptions;

    return {
      messages: findDupes(activeMessages),
      headlines: findDupes(activeHeadlines),
      descriptions: findDupes(activeDescriptions),
    };
  }, [descriptions, enablePlacementCustomization, headlines, isCarouselAd, isProfileDestinationEngagement, messages, profileHeadlineLimit, profilePrimaryTextLimit, profileSupportsDescriptions, usesOnlyExistingPosts]);

  const hasDuplicates = useMemo(
    () => duplicateIndices.messages.size > 0 || duplicateIndices.headlines.size > 0 || duplicateIndices.descriptions.size > 0,
    [duplicateIndices],
  );

  const hasOverlongHeadlines = !isCarouselAd && (isProfileDestinationEngagement
    ? headlines.slice(0, profileHeadlineLimit)
    : headlines
  ).some((value) => value.length > 255);

  // Placement-customized carousels send each card headline as asset_feed_spec.titles[].text,
  // which Meta caps at 255 characters (regular carousels don't hit this limit).
  const isPlacementCarousel = isCarouselAd && enablePlacementCustomization;
  const isOverlongCarouselHeadline = (value) => isPlacementCarousel && (value || "").length > 255;
  const hasOverlongCarouselHeadlines = isPlacementCarousel && messages.some((value) => isOverlongCarouselHeadline(value));

  const duplicateFileNameWarnings = useMemo(() => {
    const mediaFileEntries = buildMediaFileEntries({
      files,
      driveFiles,
      dropboxFiles,
      frameioFiles,
      importedFiles,
    });
    if (mediaFileEntries.length < 2) return [];

    const fileEntriesById = new Map(mediaFileEntries.map((file) => [String(file.id), file]));

    const groupsToCheck =
      (isCarouselAd || isFlexLikeAdType) && fileGroupsAsArrays.length === 0 ? [mediaFileEntries.map((file) => file.id)] : fileGroupsAsArrays;

    if (groupsToCheck.length === 0) return [];

    return findDuplicateFileNameWarnings(groupsToCheck, fileEntriesById);
  }, [adType, isFlexLikeAdType, driveFiles, dropboxFiles, fileGroupsAsArrays, files, frameioFiles, importedFiles, isCarouselAd]);

  const handleCreateAd = async (jobData) => {
    const setupIssue = getAdSetSetupIssue(jobData.formData);
    if (setupIssue) throw new Error(setupIssue.message);
    const abortController = new AbortController();
    const signal = abortController.signal;
    setCurrentAbortController(abortController);

    const throwIfCancelled = () => {
      if (signal.aborted) throw new DOMException("Job cancelled. Some Ads might still have been made.", "AbortError");
    };

    // eslint-disable-next-line prefer-const -- `files` is reassigned below after the resize step
    let {
      // Form content
      headlines,
      descriptions,
      messages,
      link,
      displayLink,
      utmTemplate,
      destinationType,
      instantExperienceId,
      cta,

      // Files
      files,
      driveFiles,
      dropboxFiles,
      frameioFiles = [],
      oneDriveFiles = [],
      videoThumbs,
      thumbnail,
      importedPosts,
      importedFiles,
      selectedIgOrganicPosts, // ADD THIS

      selectedAdSets,
      duplicateAdSet,
      newAdSetName,
      newAdSetSettings,
      pageId,
      instagramAccountId,
      selectedAdAccount,
      selectedCampaign,

      // Configuration
      launchPaused,
      discloseAiMedia,
      isPoliticalAd,
      pixelTrackingOverride,
      adType,
      isCarouselAd,
      enablePlacementCustomization,
      fileGroups,

      // Shop
      selectedShopDestination,
      selectedShopDestinationType,
      productExtensionProductSetId: jobProductExtensionProductSetId,
      selectedForm,
      //partnership ads
      isPartnershipAd: jobIsPartnershipAd,
      partnershipSource: jobPartnershipSource,
      partnerIgAccountId,
      partnerFbPageId,
      partnershipIdentityMode,
      partnershipPrimaryIdentity,

      // Other
      adValues,
      adScheduleStartTime,
      adScheduleEndTime,
      phoneNumber,
      adSets,
      promoCodeAutoDetect: jobPromoCodeAutoDetect = false,
      extraLandingPages: jobExtraLandingPages = [],
      whatsAppWelcomeMessage: jobWhatsAppWelcomeMessage = "",
    } = jobData.formData;

    // In "Enter Partnership Code" mode the codes make their own ads, so any uploaded media in the
    // same job goes out as regular (non-partnership) ads.
    const isPartnershipAd = jobIsPartnershipAd && jobPartnershipSource !== "code";
    const jobPartnershipAdCodes = getPartnershipAdCodes(jobData.formData);

    const isCatalogueJob = adType === "catalogue";
    const getJobAdSetProductSetId = (adSetId) => {
      const adset = (adSets || []).find((entry) => entry.id === adSetId);
      return adset?.promoted_object?.product_set_id || null;
    };
    const hasCatalogueProductSetForJob = duplicateAdSet
      ? Boolean(getJobAdSetProductSetId(duplicateAdSet))
      : selectedAdSets.length > 0 && selectedAdSets.every((adSetId) => Boolean(getJobAdSetProductSetId(adSetId)));

    setIsCreatingAds(true);
    setProgress(0);
    setProgressMessage("Starting ad creation...");

    if (uploadingToS3) {
      setPublishPending(true);
      toast.info("Waiting for video upload to finish...");
      throw new Error("A video upload was still in progress. Please try publishing this job again.");
    }

    if (selectedAdSets.length === 0 && !duplicateAdSet) {
      toast.error("Please select at least one ad set");
      throw new Error("Please select at least one ad set");
    }

    if (
      !isCatalogueJob &&
      files.length === 0 &&
      driveFiles.length === 0 &&
      dropboxFiles.length === 0 &&
      frameioFiles.length === 0 &&
      oneDriveFiles.length === 0 &&
      importedPosts.length === 0 &&
      importedFiles.length === 0 &&
      (!selectedIgOrganicPosts || selectedIgOrganicPosts.length === 0) &&
      jobPartnershipAdCodes.length === 0
    ) {
      toast.error("Please upload at least one file or import from Drive");
      throw new Error("Please upload at least one file or import from Drive");
    }

    if (isCatalogueJob && !hasCatalogueProductSetForJob) {
      toast.error("Catalogue ads require selected ad sets with a product set ID");
      throw new Error("Catalogue ads require selected ad sets with a product set ID");
    }

    if (isCatalogueJob) {
      const catalogueMedia = [...files, ...driveFiles, ...dropboxFiles, ...(frameioFiles || []), ...oneDriveFiles, ...(importedFiles || [])];
      if (catalogueMedia.some((file) => isVideoFile(file) || isGifFile(file) || !isImageFile(file))) {
        toast.error("Catalogue ads support image files only. Videos and GIFs are not supported.");
        throw new Error("Catalogue ads support image files only. Videos and GIFs are not supported.");
      }
    }

    if (files.some((file) => file.isDraftAsset && file.isMissingDraftAsset)) {
      throw new Error("This draft contains media that was removed after publishing. Remove or replace the unavailable file before publishing again.");
    }

    if (showShopDestinationSelector && !selectedShopDestination) {
      toast.error("Please select a shop destination for shop ads");
      throw new Error("Please select a shop destination for shop ads");
    }
    if (duplicateAdSet && (newAdSetName || "").length > 400) {
      throw new Error("New ad set names must be 400 characters or fewer.");
    }

    if (duplicateAdSet && (!newAdSetName || newAdSetName.trim() === "")) {
      toast.error("Please enter a name for the new ad set");
      throw new Error("Please enter a name for the new ad set");
    }

    if (duplicateAdSet && newAdSetSettings && (newAdSetSettings.sourceAdSetId !== duplicateAdSet ||
      newAdSetSettings.campaignId !== selectedCampaign[0] || newAdSetSettings.adAccountId !== selectedAdAccount)) {
      throw new Error("The edited ad set settings belong to another selection. Reopen Edit setup and try again.");
    }

    // Resize any local image whose width or height exceeds Meta's 9000px limit
    // down to half-dimension. Runs sequentially off the main thread (pica uses
    // its own internal worker pool) to keep peak memory low and the UI responsive.
    // Note: Drive/Dropbox/Frame.io files are fetched server-side and never enter
    // the browser, so they require a server-side resize (e.g. sharp) before being
    // forwarded to the Meta API.
    if (files.some((f) => f && typeof f.type === "string" && f.type.startsWith("image/"))) {
      try {
        files = await withTimeout(
          resizeOversizedImages(files, null, signal),
          PRE_JOB_RESIZE_TIMEOUT_MS,
          "Image resizing took too long. Please try again with fewer or smaller images.",
          signal,
        );
      } catch (err) {
        if (err?.name === "AbortError" || err?.name === "TimeoutError") throw err;
        console.error("Image resize failed, falling back to originals:", err);
      }
      throwIfCancelled();
    }

    let aspectRatioMap = {};
    // Replace your existing code with this:
    if (enablePlacementCustomization) {
      setProgressMessage("Analyzing files...");

      try {
        const allFiles = [...files, ...driveFiles, ...dropboxFiles, ...frameioFiles, ...oneDriveFiles.map((file) => ({ ...file, isOneDrive: true }))];
        const videoFiles = allFiles.filter(isVideoFile);

        if (videoFiles.length > 0) {
          const BATCH_SIZE = 3;

          for (let i = 0; i < videoFiles.length; i += BATCH_SIZE) {
            const batch = videoFiles.slice(i, i + BATCH_SIZE);

            // Update progress message
            setProgressMessage(`Analyzing videos: ${Math.min(i + BATCH_SIZE, videoFiles.length)}/${videoFiles.length}`);
            const batchPromises = batch.map(async (file) => {
              try {
                const aspectRatio = await withTimeout(
                  getVideoAspectRatio(file),
                  PRE_JOB_RESIZE_TIMEOUT_MS,
                  `Video analysis took too long for ${file.name}.`,
                  signal,
                );
                if (aspectRatio) {
                  // const key = file.id || file.name;
                  const key = getFileId(file);
                  return { key, aspectRatio };
                }
                return null;
              } catch (error) {
                throwIfCancelled();
                console.error(`Failed to get aspect ratio for ${file.name}:`, error);
                // OneDrive never guesses a ratio; unresolved files block placement launches below.
                if (file.isOneDrive) return null;
                const key = getFileId(file); // ← Use getFileId here too
                return { key, aspectRatio: 16 / 9 }; // Default fallback
              }
            });

            // Wait for batch to complete
            const results = await Promise.all(batchPromises);

            // Add results to map
            results.forEach((result) => {
              if (result) {
                aspectRatioMap[result.key] = result.aspectRatio;
              }
            });

            // Let UI breathe between batches (only if more batches remain)
            if (i + BATCH_SIZE < videoFiles.length) {
              await new Promise((resolve) => setTimeout(resolve, 50));
            }
          }
        }
      } catch (error) {
        throwIfCancelled();
        console.error("Error getting video aspect ratios:", error);
        // Continue anyway with defaults
      }

      if (importedFiles && importedFiles.length > 0) {
        importedFiles.forEach((file) => {
          if (file.width && file.height) {
            const aspectRatio = file.width / file.height;
            const key = file.type === "image" ? file.hash : file.id;
            aspectRatioMap[key] = aspectRatio;
          }
        });
      }

      const unresolvedOneDriveVideos = oneDriveFiles.filter((file) => isVideoFile(file) && !aspectRatioMap[file.oneDriveId]);
      if (unresolvedOneDriveVideos.length > 0) {
        const names = unresolvedOneDriveVideos.map((file) => file.name).join(", ");
        throw new Error(`Couldn't read the video dimensions for ${names} from OneDrive. Placement customization needs them, so remove the file or launch without placement customization.`);
      }
    }

    const largeFiles = files.filter((file) => !file.isDraftAsset && isVideoFile(file) && file.size > S3_UPLOAD_THRESHOLD);
    const largeDriveFiles = driveFiles.filter((file) => isVideoFile(file) && file.size > S3_UPLOAD_THRESHOLD);
    const largeDropboxFiles = dropboxFiles.filter((file) => isVideoFile(file) && file.size > S3_UPLOAD_THRESHOLD);
    // Frame.io videos always go to S3 (matches Drive/Dropbox large-video pattern).
    // Frame.io images skip S3 — backend streams them from Frame.io directly.
    const largeFrameioFiles = frameioFiles.filter((file) => isVideoFile(file));
    // OneDrive follows Frame.io: every video is staged in S3, images are fetched server-side.
    const largeOneDriveFiles = oneDriveFiles.filter((file) => isVideoFile(file));

    let restoredDraftAssets = files
      .filter((file) => file.isDraftAsset && file.draftId && file.draftMediaId)
      .map((file) => ({
        name: file.name,
        size: file.size,
        type: file.type || file.mimeType || "",
        s3Url: file.s3Url || null,
        draftId: file.draftId,
        draftMediaId: file.draftMediaId,
        draftAdAccountId: file.draftAdAccountId || selectedAdAccount,
        uniqueId: getFileId(file),
      }));
    const s3Results = [];
    const s3DriveResults = [];
    const s3DropboxResults = [];
    const s3FrameioResults = [];
    const s3OneDriveResults = [];

    const totalLargeFiles =
      largeFiles.length + largeDriveFiles.length + largeDropboxFiles.length + largeFrameioFiles.length + largeOneDriveFiles.length;
    if (totalLargeFiles > 0) {
      setUploadingToS3(true);
      setProgressMessage(`Uploading videos...`);

      try {
        // Set up concurrency limiter
        const limit = pLimit(3);
        const localS3RetryLimit = pLimit(1);

        const CHUNK_SIZE = 10 * 1024 * 1024;
        const allFiles = largeFiles; // Or largeFiles + largeDriveFiles if needed

        const totalChunksAllFiles = allFiles.reduce((sum, file) => sum + Math.ceil(file.size / CHUNK_SIZE), 0);
        let uploadedChunks = 0;

        const updateOverallProgress = () => {
          if (signal?.aborted) return; // Don't update progress after cancel
          uploadedChunks += 1;
          const percent = Math.round((uploadedChunks / totalChunksAllFiles) * 100);
          setProgress(percent);
          setProgressMessage("Uploading files for processing...");
        };

        const uploadPromises = largeFiles.map((file) =>
          limit(() => {
            throwIfCancelled();
            return uploadToS3(file, updateOverallProgress, getFileId(file), 2, signal, localS3RetryLimit);
          }),
        );

        const results = await Promise.allSettled(uploadPromises);

        // Process regular file results
        results.forEach((result, index) => {
          if (result.status === "fulfilled") {
            const uploadResult = result.value;
            if (enablePlacementCustomization && aspectRatioMap[getFileId(largeFiles[index])]) {
              uploadResult.aspectRatio = aspectRatioMap[getFileId(largeFiles[index])];
            }
            s3Results.push(uploadResult);
          } else {
            // Don't show error toast if this was a user cancellation
            const isCancellation = result.reason?.name === "AbortError" || axios.isCancel(result.reason) || signal?.aborted;

            if (!isCancellation) {
              toast.error(`Failed to upload ${largeFiles[index].name} due to weak network connection. Reload page to try again`);
            }
            console.error(`❌ Failed to upload ${largeFiles[index].name}:`, result.reason);
          }
        });

        // Upload Drive files with concurrency control
        const driveUploadPromises = largeDriveFiles.map((file) =>
          limit(() => {
            throwIfCancelled();
            return uploadDriveFileToS3(file, 3, signal);
          }),
        );

        const driveResults = await Promise.allSettled(driveUploadPromises);

        // Process Drive file results
        driveResults.forEach((result, index) => {
          if (result.status === "fulfilled") {
            const uploadResult = result.value; // The complete object is now the result

            // Include aspect ratio if we have it
            if (enablePlacementCustomization && aspectRatioMap[getFileId(largeDriveFiles[index])]) {
              uploadResult.aspectRatio = aspectRatioMap[getFileId(largeDriveFiles[index])];
            }

            s3DriveResults.push(uploadResult);
          } else {
            const isCancellation = result.reason?.name === "AbortError" || axios.isCancel(result.reason) || signal?.aborted;

            if (!isCancellation) {
              toast.error(`Failed to upload Drive video: ${largeDriveFiles[index].name}`);
            }
            console.error("❌ Google Drive to S3 upload failed", result.reason);
          }
        });

        // Upload Dropbox files with concurrency control
        const dropboxUploadPromises = largeDropboxFiles.map((file) =>
          limit(() => {
            throwIfCancelled();
            return uploadDropboxFileToS3(file, 3, signal);
          }),
        );

        const dropboxResults = await Promise.allSettled(dropboxUploadPromises);

        // Process Dropbox file results
        dropboxResults.forEach((result, index) => {
          if (result.status === "fulfilled") {
            const uploadResult = result.value;
            if (enablePlacementCustomization && aspectRatioMap[getFileId(largeDropboxFiles[index])]) {
              uploadResult.aspectRatio = aspectRatioMap[getFileId(largeDropboxFiles[index])];
            }
            uploadResult.dropboxId = largeDropboxFiles[index].dropboxId; // ✅ Add this if missing
            s3DropboxResults.push(uploadResult);
          } else {
            const isCancellation = result.reason?.name === "AbortError" || axios.isCancel(result.reason) || signal?.aborted;

            if (!isCancellation) {
              toast.error(`Failed to upload Dropbox video: ${largeDropboxFiles[index].name}`);
            }
            console.error("❌ Dropbox to S3 upload failed", result.reason);
          }
        });

        // Upload Frame.io files with concurrency control (always uploaded to S3)
        const frameioUploadPromises = largeFrameioFiles.map((file) =>
          limit(() => {
            throwIfCancelled();
            return uploadFrameioFileToS3(file, 3, signal);
          }),
        );

        const frameioResults = await Promise.allSettled(frameioUploadPromises);

        frameioResults.forEach((result, index) => {
          if (result.status === "fulfilled") {
            const uploadResult = result.value;
            if (enablePlacementCustomization && aspectRatioMap[getFileId(largeFrameioFiles[index])]) {
              uploadResult.aspectRatio = aspectRatioMap[getFileId(largeFrameioFiles[index])];
            }
            uploadResult.frameioId = largeFrameioFiles[index].frameioId;
            s3FrameioResults.push(uploadResult);
          } else {
            const isCancellation = result.reason?.name === "AbortError" || axios.isCancel(result.reason) || signal?.aborted;

            if (!isCancellation) {
              toast.error(`Failed to upload Frame.io file: ${largeFrameioFiles[index].name}`);
            }
            console.error("❌ Frame.io to S3 upload failed", result.reason);
          }
        });

        const oneDriveResults = await Promise.allSettled(
          largeOneDriveFiles.map((file) =>
            limit(() => {
              throwIfCancelled();
              return uploadOneDriveFileToS3(file, 3, signal);
            }),
          ),
        );
        const failedOneDriveFiles = [];
        oneDriveResults.forEach((result, index) => {
          const oneDriveFile = largeOneDriveFiles[index];
          if (result.status === "fulfilled") {
            const uploadResult = result.value;
            if (enablePlacementCustomization && aspectRatioMap[oneDriveFile.oneDriveId]) {
              uploadResult.aspectRatio = aspectRatioMap[oneDriveFile.oneDriveId];
            }
            uploadResult.oneDriveId = oneDriveFile.oneDriveId;
            s3OneDriveResults.push(uploadResult);
          } else {
            const isCancellation = result.reason?.name === "AbortError" || axios.isCancel(result.reason) || signal?.aborted;
            if (!isCancellation) failedOneDriveFiles.push(oneDriveFile.name);
            console.error("❌ OneDrive to S3 upload failed", result.reason);
          }
        });
        throwIfCancelled();
        // A missing OneDrive video would silently drop it from the ads, so stop instead.
        if (failedOneDriveFiles.length > 0) {
          throw new Error(`Failed to upload OneDrive video${failedOneDriveFiles.length > 1 ? "s" : ""}: ${failedOneDriveFiles.join(", ")}`);
        }

        throwIfCancelled();
        setProgress(100);
        setProgressMessage("File upload complete! Creating ads...");
        // toast.success("Video files uploaded!");
      } finally {
        setUploadingToS3(false);
      }
    }

    const restoredDraftVideos = files.filter((file) => file.isDraftAsset && isVideoFile(file) && file.draftId && file.draftMediaId);
    if (restoredDraftVideos.length > 0) {
      setProgressMessage("Refreshing secure draft media links...");
      const refreshLimit = pLimit(3);
      const refreshedVideos = await Promise.all(
        restoredDraftVideos.map((file) =>
          refreshLimit(async () => {
            throwIfCancelled();
            const freshUrl = await refreshDraftMediaUrl({
              draftId: file.draftId,
              adAccountId: file.draftAdAccountId || selectedAdAccount,
              mediaId: file.draftMediaId,
              signal,
            });
            return {
              name: file.name,
              type: file.type || file.mimeType,
              size: file.size,
              s3Url: freshUrl,
              isS3Upload: true,
              isDraftAsset: true,
              uniqueId: getFileId(file),
              draftId: file.draftId,
              draftMediaId: file.draftMediaId,
              draftAdAccountId: file.draftAdAccountId || selectedAdAccount,
              width: file.width || null,
              height: file.height || null,
              aspectRatio: aspectRatioMap[getFileId(file)] || (file.width && file.height ? file.width / file.height : null) || 16 / 9,
            };
          }),
        ),
      );
      s3Results.push(...refreshedVideos);
      const refreshedUrlByMediaId = new Map(refreshedVideos.map((video) => [video.draftMediaId, video.s3Url]));
      restoredDraftAssets = restoredDraftAssets.map((media) => ({
        ...media,
        s3Url: refreshedUrlByMediaId.get(media.draftMediaId) || media.s3Url,
      }));
    }

    throwIfCancelled(); // ADD THIS LINE
    // 🔧 NOW start the actual job (50-100% progress)
    const frontendJobId = uuidv4();
    currentJobIdRef.current = frontendJobId;
    const smallDriveFiles = driveFiles.filter((file) => !(isVideoFile(file) && file.size > S3_UPLOAD_THRESHOLD));

    const smallDropboxFiles = dropboxFiles.filter((file) => !(isVideoFile(file) && file.size > S3_UPLOAD_THRESHOLD));
    // Frame.io images stream as JSON blobs (backend fetches from Frame.io directly)
    const smallFrameioFiles = frameioFiles.filter((file) => !isVideoFile(file));
    // OneDrive images are sent as drive/item references (backend fetches them from Microsoft)
    const smallOneDriveFiles = oneDriveFiles.filter((file) => !isVideoFile(file));

    // Determine the ad set(s) to use: if "Create New AdSet" is chosen, duplicate it
    let finalAdSetIds = [...selectedAdSets];
    if (duplicateAdSet) {
      try {
        throwIfCancelled();
        const changes = newAdSetSettings?.changes;
        const settings = changes && (Object.keys(changes).length || (newAdSetSettings.defaults?.minimumSpendAvailability && newAdSetSettings.defaults?.spendLimits?.min?.value)) ? {
          ...changes,
          ...(changes.budgetAmount !== undefined ? { budgetMode: newAdSetSettings.defaults.budget.mode } : {}),
        } : null;
        const newAdSetId = await duplicateAdSetRequest(duplicateAdSet, selectedCampaign[0], selectedAdAccount, newAdSetName.trim(), signal, settings);
        finalAdSetIds = [newAdSetId];
        jobData.formData.selectedAdSets = [newAdSetId];
        onAdSetCreated?.({
          newAdSetId,
          sourceAdSetId: duplicateAdSet,
          name: newAdSetName.trim(),
          campaignId: selectedCampaign[0],
          endTime: newAdSetSettings ? (newAdSetSettings.changes?.endTime ?? newAdSetSettings.defaults?.endTime) : undefined,
        });
      } catch (error) {
        if (signal.aborted || error?.name === "AbortError" || axios.isCancel(error)) {
          throw new DOMException("Job cancelled. Some Ads might still have been made.", "AbortError");
        }
        const errorMessage = error.response?.data?.error || error.message || "Unknown error";
        setIsLoading(false);
        throw new Error("Error duplicating ad set: " + (errorMessage || "Unknown error"));
      }
    }

    // Separate the adsets into dynamic and non-dynamic arrays
    const dynamicAdSetIds = [];
    const nonDynamicAdSetIds = [];
    finalAdSetIds.forEach((adsetId) => {
      const adset = adSets.find((a) => a.id === adsetId);
      if (adset) {
        if (adset.is_dynamic_creative) {
          dynamicAdSetIds.push(adsetId);
        } else {
          nonDynamicAdSetIds.push(adsetId);
        }
      } else if (duplicateAdSet) {
        // For a duplicated adset not found locally, use the original adset's dynamic flag.
        const originalAdset = adSets.find((a) => a.id === duplicateAdSet);
        if (originalAdset && originalAdset.is_dynamic_creative) {
          dynamicAdSetIds.push(adsetId);
        } else {
          nonDynamicAdSetIds.push(adsetId);
        }
      }
    });

    // Add carousel validation
    if (isCarouselAd) {
      if (fileGroups && fileGroups.length > 0) {
        for (let i = 0; i < fileGroups.length; i++) {
          const group = getGroupFileIds(fileGroups[i]);
          if (enablePlacementCustomization && (group.length < 4 || group.length > 20 || group.length % 2 !== 0)) {
            toast.error(`Placement carousel group ${i + 1} needs 4–20 assets paired as 9:16 + square/4:5`);
            setIsLoading(false);
            throw new Error(`Placement carousel group ${i + 1} needs 4–20 assets paired as 9:16 + square/4:5`);
          }
          if (!enablePlacementCustomization && group.length < 2) {
            toast.error(`Carousel group ${i + 1} needs at least 2 cards`);
            setIsLoading(false);
            throw new Error(`Carousel group ${i + 1} needs at least 2 cards`);
          }
          if (!enablePlacementCustomization && group.length > 10) {
            toast.error(`Carousel group ${i + 1} can have maximum 10 cards`);
            setIsLoading(false);
            throw new Error(`Carousel group ${i + 1} can have maximum 10 cards`);
          }
        }
      } else {
        const totalFiles =
          files.length + driveFiles.length + dropboxFiles.length + frameioFiles.length + oneDriveFiles.length + (importedFiles?.length || 0);
        if (enablePlacementCustomization) {
          toast.error("Group files into paired carousel cards before publishing");
          setIsLoading(false);
          throw new Error("Placement customized carousel ads require grouped square/vertical asset pairs");
        }
        if (totalFiles < 2) {
          toast.error("Carousel ads require at least 2 files");
          setIsLoading(false);
          throw new Error("Carousel ads require at least 2 files");
        }
        if (totalFiles > 10) {
          toast.error("Carousel ads can have maximum 10 cards");
          setIsLoading(false);
          throw new Error("Carousel ads can have maximum 10 cards");
        }
      }
    }

    // Add flex-like ads validation
    if (isFlexLikeAdType) {
      const totalFiles =
        files.length + driveFiles.length + dropboxFiles.length + frameioFiles.length + oneDriveFiles.length + (importedFiles?.length || 0);

      // If no groups, validate single ad
      if (fileGroups.length === 0) {
        if (totalFiles > 10) {
          toast.error("This ad type can have maximum 10 files per ad. Use grouping to create multiple ads.");
          setIsLoading(false);
          throw new Error("This ad type can have maximum 10 files per ad. Use grouping to create multiple ads.");
        }
        if (totalFiles < 1) {
          toast.error("This ad type requires at least 1 file");
          setIsLoading(false);
          throw new Error("This ad type requires at least 1 file");
        }
      } else {
        // Validate groups
        const hasInvalidGroup = fileGroups.some((group) => group.length > 10);
        if (hasInvalidGroup) {
          toast.error("Each ad group can have maximum 10 files");
          setIsLoading(false);
          throw new Error("Each ad group can have maximum 10 files");
        }
      }
    }

    /**
     * Pre-compute common values that don't change per iteration
     */
    const preComputeCommonValues = (headlines, descriptions, messages, link) => {
      return {
        headlinesJSON: JSON.stringify(sanitizeMetaAdTextOptions(headlines)),
        descriptionsJSON: JSON.stringify(sanitizeMetaAdTextOptions(descriptions)),
        messagesJSON: JSON.stringify(sanitizeMetaAdTextOptions(messages)),
        linkJSON: JSON.stringify(link),
      };
    };

    /**
     * Append common formData fields shared across all ad types
     */
    const appendCommonFields = (
      formData,
      {
        adName,
        headlinesJSON,
        descriptionsJSON,
        messagesJSON,
        selectedAdAccount,
        adSetId,
        pageId,
        instagramAccountId,
        linkJSON,
        phoneNumber,
        usePhoneNumberField,
        cta,
        launchPaused,
        jobId,
        selectedForm,
        isPartnershipAd,
        partnerIgAccountId,
        partnerFbPageId,
        partnershipIdentityMode,
        partnershipPrimaryIdentity,
        adScheduleStartTime,
        adScheduleEndTime,
      },
    ) => {
      formData.append("adName", adName);
      formData.append("headlines", headlinesJSON);
      formData.append("descriptions", descriptionsJSON);
      formData.append("messages", messagesJSON);
      formData.append("adAccountId", selectedAdAccount);
      formData.append("adSetId", adSetId);
      formData.append("pageId", pageId);
      formData.append("instagramAccountId", instagramAccountId);
      if (utmTemplate) formData.append("utmTemplate", utmTemplate);
      const selectedPage = pages.find((page) => String(page.id) === String(pageId));
      const selectedInstagramAccount = [selectedPage?.instagramAccount, ...(selectedPage?.additionalInstagramAccounts || [])].find(
        (account) => String(account?.id) === String(instagramAccountId),
      );
      if (selectedInstagramAccount?.username) formData.append("instagramUsername", selectedInstagramAccount.username);
      if (selectedInstagramAccount?.igId) formData.append("instagramAppUserId", selectedInstagramAccount.igId);
      const requestAdSet = adSets.find((entry) => String(entry.id) === String(adSetId));
      const usesOnAdLeadFormDestination = requestAdSet?.destination_type === "ON_AD";
      const usesWebsiteAndPhoneCallDestination = requestAdSet?.destination_type === "WEBSITE_AND_PHONE_CALL";
      if (usePhoneNumberField || usesWebsiteAndPhoneCallDestination) {
        formData.append("phoneNumber", phoneNumber);
      }
      if ((!usePhoneNumberField || usesWebsiteAndPhoneCallDestination) && !usesOnAdLeadFormDestination) {
        formData.append("link", linkJSON);
        if (displayLink && destinationType !== "instant_experience" && !["FACEBOOK_PAGE", "INSTAGRAM_PROFILE", "INSTAGRAM_PROFILE_AND_FACEBOOK_PAGE"].includes(requestAdSet?.destination_type)) {
          formData.append("displayLink", displayLink);
        }
        formData.append("destinationType", destinationType === "instant_experience" ? "instant_experience" : "website");
        if (destinationType === "instant_experience" && instantExperienceId) {
          formData.append("instantExperienceId", instantExperienceId);
        }
      }
      formData.append("cta", resolveCtaForServer(cta));
      formData.append("launchPaused", launchPaused);
      formData.append("discloseAiMedia", String(Boolean(discloseAiMedia)));
      formData.append("jobId", jobId);
      if (selectedForm) {
        formData.append("leadgenFormId", selectedForm);
      }
      if (isPartnershipAd && (partnerIgAccountId || partnerFbPageId)) {
        formData.append("isPartnershipAd", "true");
        if (partnerIgAccountId) {
          formData.append("partnerIgAccountId", partnerIgAccountId);
        }
        if (partnerFbPageId) {
          formData.append("partnerFbPageId", partnerFbPageId);
        }
        if (partnershipIdentityMode === "first_identity_only") {
          formData.append("partnershipIdentityMode", "first_identity_only");
        } else if (partnershipIdentityMode === "both_identities") {
          formData.append("partnershipIdentityMode", "both_identities");
          formData.append("partnershipPrimaryIdentity", partnershipPrimaryIdentity);
        }
      }

      if (adScheduleStartTime) {
        formData.append("adScheduleStartTime", adScheduleStartTime);
      }
      if (adScheduleEndTime) {
        formData.append("adScheduleEndTime", adScheduleEndTime);
      }
      // At the end of appendCommonFields, after the if blocks that append
    };

    /**
     * Append shop destination fields if applicable
     */
    const appendShopDestination = (formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector) => {
      if (selectedShopDestination && showShopDestinationSelector) {
        formData.append("shopDestination", selectedShopDestination);
        formData.append("shopDestinationType", selectedShopDestinationType);
      }
    };

    /**
     * Append flexible ad specific fields
     */
    const appendFlexibleAdFields = (formData, { adType, totalGroups, currentGroupIndex, hasUngroupedFiles }) => {
      formData.append("isCarouselAd", false);
      formData.append("adType", adType);
      formData.append("enablePlacementCustomization", false);

      if (totalGroups !== undefined) {
        formData.append("totalGroups", totalGroups);
        formData.append("currentGroupIndex", currentGroupIndex);
      }

      if (hasUngroupedFiles !== undefined) {
        formData.append("hasUngroupedFiles", hasUngroupedFiles);
      }
    };

    /**
     * Append dynamic ad set specific fields
     */
    const appendDynamicAdSetFields = (formData, { isCarouselAd, thumbnail }) => {
      formData.append("isCarouselAd", isCarouselAd);
      formData.append("enablePlacementCustomization", false);

      if (thumbnail) {
        formData.append("thumbnail", thumbnail);
      }
    };

    /**
     * Append placement customization fields
     */
    const appendPlacementCustomizationFields = (formData, { enablePlacementCustomization, totalGroups, currentGroupIndex, videoMetadata }) => {
      formData.append("enablePlacementCustomization", enablePlacementCustomization);

      if (totalGroups !== undefined) {
        formData.append("totalGroups", totalGroups);
        formData.append("currentGroupIndex", currentGroupIndex);
      }

      if (videoMetadata && videoMetadata.length > 0) {
        formData.append("videoMetadata", JSON.stringify(videoMetadata));
      }
    };

    /**
     * Append media files for a specific group
     */
    const appendGroupMediaFiles = (
      formData,
      group,
      {
        files,
        smallDriveFiles,
        smallDropboxFiles,
        smallFrameioFiles = [],
        smallOneDriveFiles = [],
        s3Results,
        s3DriveResults,
        s3DropboxResults,
        s3FrameioResults = [],
        s3OneDriveResults = [],
        S3_UPLOAD_THRESHOLD,
        getFileId,
        isVideoFile,
        aspectRatioMap,
        importedFiles,
      },
    ) => {
      const groupVideoMetadata = [];

      // Add local files from this group
      group.forEach((fileId) => {
        const file = files.find((f) => getFileId(f) === fileId);
        if (
          file &&
          (!file.isDraftAsset || !isVideoFile(file)) &&
          !file.isDrive &&
          !file.isDropbox &&
          (!isVideoFile(file) || file.size <= S3_UPLOAD_THRESHOLD)
        ) {
          formData.append("mediaFiles", file);

          if (isVideoFile(file)) {
            groupVideoMetadata.push({
              fileName: file.name,
              uniqueId: getFileId(file),
              aspectRatio: aspectRatioMap[getFileId(file)] || 16 / 9,
            });
          }
        }
      });

      // Add drive files from this group
      group.forEach((fileId) => {
        const driveFile = smallDriveFiles.find((f) => f.id === fileId);
        if (driveFile) {
          formData.append(
            "driveFiles",
            JSON.stringify({
              id: driveFile.id,
              name: driveFile.name,
              mimeType: driveFile.mimeType,
            }),
          );

          if (isVideoFile(driveFile)) {
            groupVideoMetadata.push({
              driveId: driveFile.id,
              aspectRatio: aspectRatioMap[getFileId(driveFile)] || 16 / 9,
            });
          }
        }
      });

      // Add dropbox files from this group
      group.forEach((fileId) => {
        const dropboxFile = smallDropboxFiles.find((f) => f.dropboxId === fileId);
        if (dropboxFile) {
          formData.append(
            "dropboxFiles",
            JSON.stringify({
              dropboxId: dropboxFile.dropboxId,
              name: dropboxFile.name,
              directLink: dropboxFile.directLink,
              mimeType: dropboxFile.mimeType || getMimeFromName(dropboxFile.name),
            }),
          );

          if (isVideoFile(dropboxFile)) {
            groupVideoMetadata.push({
              dropboxId: dropboxFile.dropboxId,
              aspectRatio: aspectRatioMap[getFileId(dropboxFile)] || 16 / 9,
            });
          }
        }
      });

      // Add Frame.io image files from this group (videos go through s3 below)
      group.forEach((fileId) => {
        const frameioFile = smallFrameioFiles.find((f) => f.frameioId === fileId);
        if (frameioFile) {
          formData.append(
            "frameioFiles",
            JSON.stringify({
              frameioId: frameioFile.frameioId,
              frameioAccountId: frameioFile.frameioAccountId,
              name: frameioFile.name,
              mimeType: frameioFile.mimeType || getMimeFromName(frameioFile.name),
            }),
          );
        }
      });

      // Add OneDrive image files from this group (videos go through s3 below)
      group.forEach((fileId) => {
        const oneDriveFile = smallOneDriveFiles.find((f) => f.oneDriveId === fileId);
        if (oneDriveFile) {
          formData.append("oneDriveFiles", JSON.stringify(toOneDriveImageReference(oneDriveFile)));
        }
      });

      // Add ALL S3 files from this group (local, drive, dropbox, frameio, onedrive videos)
      group.forEach((fileId) => {
        const allS3Results = [...s3Results, ...s3DriveResults, ...s3DropboxResults, ...s3FrameioResults, ...s3OneDriveResults];

        const s3File = allS3Results.find((f) => f.uniqueId === fileId || f.id === fileId || f.dropboxId === fileId || f.frameioId === fileId || f.oneDriveId === fileId);

        if (s3File) {
          formData.append("s3VideoUrls", s3File.s3Url);
          formData.append("s3VideoNames", s3File.name);
          groupVideoMetadata.push({
            s3Url: s3File.s3Url,
            aspectRatio: s3File.aspectRatio || 16 / 9,
          });
        }
      });

      // Add meta library files from this group
      group.forEach((fileId) => {
        const metaFile = (importedFiles || []).find((f) => (f.type === "image" && f.hash === fileId) || (f.type === "video" && f.id === fileId));
        if (metaFile) {
          if (metaFile.type === "image") {
            formData.append("metaImageHashes", metaFile.hash);
            formData.append("metaImageNames", metaFile.name);
            formData.append("metaImageWidths", String(metaFile.width || 0));
            formData.append("metaImageHeights", String(metaFile.height || 0));
          } else if (metaFile.type === "video") {
            formData.append("metaVideoIds", metaFile.id);
            formData.append("metaVideoNames", metaFile.name);
            formData.append("metaVideoWidths", String(metaFile.width || 0));
            formData.append("metaVideoHeights", String(metaFile.height || 0));

            groupVideoMetadata.push({
              metaVideoId: metaFile.id,
              aspectRatio: metaFile.width && metaFile.height ? metaFile.width / metaFile.height : 16 / 9,
            });
          }
        }
      });

      return groupVideoMetadata;
    };

    /**
     * Append all media files (for ungrouped scenarios)
     */
    const appendAllMediaFiles = (
      formData,
      {
        files,
        smallDriveFiles,
        smallDropboxFiles,
        smallFrameioFiles = [],
        smallOneDriveFiles = [],
        s3Results,
        s3DriveResults,
        s3DropboxResults,
        s3FrameioResults = [],
        s3OneDriveResults = [],
        S3_UPLOAD_THRESHOLD,
        importedFiles,
      },
    ) => {
      // Add all small local files
      files.forEach((file) => {
        if ((!file.isDraftAsset || !isVideoFile(file)) && (!isVideoFile(file) || file.size <= S3_UPLOAD_THRESHOLD)) {
          formData.append("mediaFiles", file);
        }
      });

      // Add all small drive files
      smallDriveFiles.forEach((driveFile) => {
        formData.append(
          "driveFiles",
          JSON.stringify({
            id: driveFile.id,
            name: driveFile.name,
            mimeType: driveFile.mimeType,
          }),
        );
      });

      smallDropboxFiles.forEach((dropboxFile) => {
        formData.append(
          "dropboxFiles",
          JSON.stringify({
            dropboxId: dropboxFile.dropboxId,
            name: dropboxFile.name,
            directLink: dropboxFile.directLink,
            mimeType: dropboxFile.mimeType || getMimeFromName(dropboxFile.name),
          }),
        );
      });

      // Frame.io image files (videos go through s3FrameioResults below)
      smallFrameioFiles.forEach((frameioFile) => {
        formData.append(
          "frameioFiles",
          JSON.stringify({
            frameioId: frameioFile.frameioId,
            frameioAccountId: frameioFile.frameioAccountId,
            name: frameioFile.name,
            mimeType: frameioFile.mimeType || getMimeFromName(frameioFile.name),
          }),
        );
      });

      // OneDrive image files (videos go through s3OneDriveResults below)
      smallOneDriveFiles.forEach((oneDriveFile) => {
        formData.append("oneDriveFiles", JSON.stringify(toOneDriveImageReference(oneDriveFile)));
      });

      // Add all large file URLs (S3) — includes Frame.io and OneDrive videos
      [...s3Results, ...s3DriveResults, ...s3DropboxResults, ...s3FrameioResults, ...s3OneDriveResults].forEach((s3File) => {
        formData.append("s3VideoUrls", s3File.s3Url);
        formData.append("s3VideoNames", s3File.name);
      });

      if (importedFiles && importedFiles.length > 0) {
        const metaImages = importedFiles.filter((f) => f.type === "image");
        const metaVideos = importedFiles.filter((f) => f.type === "video");

        metaImages.forEach((metaFile) => {
          formData.append("metaImageHashes", metaFile.hash);
          formData.append("metaImageNames", metaFile.name);
        });

        metaVideos.forEach((metaFile) => {
          formData.append("metaVideoIds", metaFile.id);
          formData.append("metaVideoNames", metaFile.name);
        });
      }
    };

    /**
     * Append single image file fields
     */
    const appendSingleImageFile = (formData, { file, thumbnail }) => {
      formData.append("imageFile", file);
      formData.append("enablePlacementCustomization", false);

      if (thumbnail) {
        formData.append("thumbnail", thumbnail);
      }
    };

    /**
     * Append single drive file fields
     */
    const appendSingleDriveFile = (formData, driveFile) => {
      formData.append("enablePlacementCustomization", false);
      formData.append("driveFile", "true");
      formData.append("driveId", driveFile.id);
      formData.append("driveMimeType", driveFile.mimeType);
      formData.append("driveName", driveFile.name);
    };

    /**
     * Append single dropbox file fields
     */
    const appendSingleDropboxFile = (formData, dropboxFile) => {
      formData.append("enablePlacementCustomization", false);
      formData.append("dropboxFile", "true");
      formData.append("dropboxId", dropboxFile.dropboxId);
      formData.append("dropboxLink", dropboxFile.directLink);
      formData.append("dropboxName", dropboxFile.name);
      formData.append("dropboxMimeType", dropboxFile.mimeType || getMimeFromName(dropboxFile.name));
    };

    const appendSingleFrameioFile = (formData, frameioFile) => {
      formData.append("enablePlacementCustomization", false);
      formData.append("frameioFile", "true");
      formData.append("frameioId", frameioFile.frameioId);
      formData.append("frameioAccountId", frameioFile.frameioAccountId);
      formData.append("frameioName", frameioFile.name);
      formData.append("frameioMimeType", frameioFile.mimeType || getMimeFromName(frameioFile.name));
    };

    const appendSingleOneDriveFile = (formData, oneDriveFile) => {
      formData.append("enablePlacementCustomization", false);
      formData.append("oneDriveFile", "true");
      formData.append("oneDriveDriveId", oneDriveFile.oneDriveDriveId);
      formData.append("oneDriveItemId", oneDriveFile.oneDriveItemId);
      formData.append("oneDriveId", oneDriveFile.oneDriveId);
      formData.append("oneDriveName", oneDriveFile.name);
      formData.append("oneDriveMimeType", oneDriveFile.mimeType || getMimeFromName(oneDriveFile.name));
    };

    /**
     * Append single S3 file fields
     */
    const appendSingleS3File = (formData, s3File) => {
      formData.append("s3VideoUrl", s3File.s3Url);
      formData.append("s3VideoName", s3File.name);
      formData.append("enablePlacementCustomization", false);
    };

    /**
     * Append single Meta library image file fields
     */
    const appendMetaImageFile = (formData, metaFile) => {
      if (metaFile.sourcePlacementCreativeId) {
        formData.append("sourcePlacementCreativeId", metaFile.sourcePlacementCreativeId);
        formData.append("enablePlacementCustomization", false);
        return;
      }
      formData.append("metaImageHash", metaFile.hash);
      formData.append("metaImageName", metaFile.name);
      formData.append("enablePlacementCustomization", false);
    };

    /**
     * Append single Meta library video file fields
     */
    const appendMetaVideoFile = (formData, metaFile) => {
      if (metaFile.sourcePlacementCreativeId) {
        formData.append("sourcePlacementCreativeId", metaFile.sourcePlacementCreativeId);
        formData.append("enablePlacementCustomization", false);
        return;
      }
      formData.append("metaVideoId", metaFile.id);
      formData.append("metaVideoName", metaFile.name);
      formData.append("enablePlacementCustomization", false);
    };

    /**
     * Build file order metadata for carousel ads
     */
    const buildCarouselFileOrder = (
      files,
      driveFiles,
      dropboxFiles, // ADD THIS
      frameioFiles,
      s3Results,
      s3DriveResults,
      s3DropboxResults, // ADD THIS
      s3FrameioResults,
      s3OneDriveResults,
      S3_UPLOAD_THRESHOLD,
      importedFiles, // ADD THIS PARAMETER
      oneDriveFiles = [],
    ) => {
      const fileOrder = [];
      let fileIndex = 0;

      // Process files in the order they appear in the UI
      files.forEach((file) => {
        const usesS3Url = isVideoFile(file) && (file.isDraftAsset || file.size > S3_UPLOAD_THRESHOLD);
        if (!usesS3Url) {
          fileOrder.push({
            index: fileIndex++,
            type: "local",
            name: file.name,
          });
        } else {
          const fileId = getFileId(file);
          const s3File = s3Results.find((s3f) => s3f.uniqueId === fileId || s3f.name === file.name);
          if (s3File) {
            fileOrder.push({
              index: fileIndex++,
              type: "s3",
              url: s3File.s3Url,
              name: file.name,
            });
          }
        }
      });

      // Process drive files
      driveFiles.forEach((driveFile) => {
        if (!isVideoFile(driveFile) || driveFile.size <= S3_UPLOAD_THRESHOLD) {
          fileOrder.push({
            index: fileIndex++,
            type: "drive",
            id: driveFile.id,
            name: driveFile.name,
          });
        } else {
          const s3DriveFile = s3DriveResults.find((s3f) => s3f.id === driveFile.id);
          if (s3DriveFile) {
            fileOrder.push({
              index: fileIndex++,
              type: "s3",
              url: s3DriveFile.s3Url,
              name: driveFile.name,
              driveId: driveFile.id,
            });
          }
        }
      });

      // Process dropbox files
      dropboxFiles.forEach((dropboxFile) => {
        if (!isVideoFile(dropboxFile) || dropboxFile.size <= S3_UPLOAD_THRESHOLD) {
          fileOrder.push({
            index: fileIndex++,
            type: "dropbox",
            dropboxId: dropboxFile.dropboxId,
            name: dropboxFile.name,
          });
        } else {
          const s3DropboxFile = s3DropboxResults.find((s3f) => s3f.dropboxId === dropboxFile.dropboxId);
          if (s3DropboxFile) {
            fileOrder.push({
              index: fileIndex++,
              type: "s3",
              url: s3DropboxFile.s3Url,
              name: dropboxFile.name,
              dropboxId: dropboxFile.dropboxId,
            });
          }
        }
      });

      // Process frame.io files: videos go through S3, images stream as JSON blobs
      (frameioFiles || []).forEach((frameioFile) => {
        if (isVideoFile(frameioFile)) {
          const s3FrameioFile = (s3FrameioResults || []).find((s3f) => s3f.frameioId === frameioFile.frameioId);
          if (s3FrameioFile) {
            fileOrder.push({
              index: fileIndex++,
              type: "s3",
              url: s3FrameioFile.s3Url,
              name: frameioFile.name,
              frameioId: frameioFile.frameioId,
            });
          }
        } else {
          fileOrder.push({
            index: fileIndex++,
            type: "frameio",
            frameioId: frameioFile.frameioId,
            name: frameioFile.name,
          });
        }
      });

      // Process OneDrive files: videos go through S3, images are fetched server-side by ID
      (oneDriveFiles || []).forEach((oneDriveFile) => {
        if (isVideoFile(oneDriveFile)) {
          const s3OneDriveFile = (s3OneDriveResults || []).find((s3f) => s3f.oneDriveId === oneDriveFile.oneDriveId);
          if (s3OneDriveFile) {
            fileOrder.push({
              index: fileIndex++,
              type: "s3",
              url: s3OneDriveFile.s3Url,
              name: oneDriveFile.name,
              oneDriveId: oneDriveFile.oneDriveId,
            });
          }
        } else {
          fileOrder.push({
            index: fileIndex++,
            type: "onedrive",
            oneDriveId: oneDriveFile.oneDriveId,
            oneDriveDriveId: oneDriveFile.oneDriveDriveId,
            oneDriveItemId: oneDriveFile.oneDriveItemId,
            name: oneDriveFile.name,
          });
        }
      });

      if (importedFiles && importedFiles.length > 0) {
        importedFiles.forEach((metaFile) => {
          if (metaFile.type === "image") {
            fileOrder.push({
              index: fileIndex++,
              type: "metaImage",
              hash: metaFile.hash,
              name: metaFile.name,
            });
          } else if (metaFile.type === "video") {
            fileOrder.push({
              index: fileIndex++,
              type: "metaVideo",
              id: metaFile.id,
              name: metaFile.name,
            });
          }
        });
      }

      return fileOrder;
    };

    /**
     * Build file order metadata for a single carousel group
     * Iterates in group order so card positions match the group's drag order
     */
    const getCarouselPlacementMetadata = (file, fileId, uploadedFile = null) => {
      const aspectRatio = uploadedFile?.aspectRatio || aspectRatioMap[fileId] || (file?.width && file?.height ? file.width / file.height : null);
      return {
        ...(aspectRatio && { aspectRatio }),
        ...(file?.width && { width: file.width }),
        ...(file?.height && { height: file.height }),
      };
    };

    const buildCarouselFileOrderForGroup = (
      group,
      files,
      driveFiles,
      dropboxFiles,
      frameioFiles,
      s3Results,
      s3DriveResults,
      s3DropboxResults,
      s3FrameioResults,
      s3OneDriveResults,
      S3_UPLOAD_THRESHOLD,
      importedFiles,
      oneDriveFiles = [],
    ) => {
      const fileOrder = [];
      let fileIndex = 0;

      group.forEach((fileId) => {
        // Check local files
        const localFile = files.find((f) => getFileId(f) === fileId);
        if (localFile) {
          if (isVideoFile(localFile) && (localFile.isDraftAsset || localFile.size > S3_UPLOAD_THRESHOLD)) {
            const s3File = s3Results.find((s3f) => s3f.uniqueId === fileId || s3f.name === localFile.name);
            if (s3File) {
              fileOrder.push({
                index: fileIndex++,
                type: "s3",
                url: s3File.s3Url,
                name: localFile.name,
                ...getCarouselPlacementMetadata(localFile, fileId, s3File),
              });
            }
          } else {
            fileOrder.push({ index: fileIndex++, type: "local", name: localFile.name, ...getCarouselPlacementMetadata(localFile, fileId) });
          }
          return;
        }

        // Check drive files
        const driveFile = driveFiles.find((f) => f.id === fileId);
        if (driveFile) {
          if (isVideoFile(driveFile) && driveFile.size > S3_UPLOAD_THRESHOLD) {
            const s3File = s3DriveResults.find((s3f) => s3f.id === fileId);
            if (s3File) {
              fileOrder.push({
                index: fileIndex++,
                type: "s3",
                url: s3File.s3Url,
                name: driveFile.name,
                driveId: driveFile.id,
                ...getCarouselPlacementMetadata(driveFile, fileId, s3File),
              });
            }
          } else {
            fileOrder.push({
              index: fileIndex++,
              type: "drive",
              id: driveFile.id,
              name: driveFile.name,
              ...getCarouselPlacementMetadata(driveFile, fileId),
            });
          }
          return;
        }

        // Check dropbox files
        const dropboxFile = dropboxFiles.find((f) => f.dropboxId === fileId);
        if (dropboxFile) {
          if (isVideoFile(dropboxFile) && dropboxFile.size > S3_UPLOAD_THRESHOLD) {
            const s3File = s3DropboxResults.find((s3f) => s3f.dropboxId === fileId);
            if (s3File) {
              fileOrder.push({
                index: fileIndex++,
                type: "s3",
                url: s3File.s3Url,
                name: dropboxFile.name,
                dropboxId: dropboxFile.dropboxId,
                ...getCarouselPlacementMetadata(dropboxFile, fileId, s3File),
              });
            }
          } else {
            fileOrder.push({
              index: fileIndex++,
              type: "dropbox",
              dropboxId: dropboxFile.dropboxId,
              name: dropboxFile.name,
              ...getCarouselPlacementMetadata(dropboxFile, fileId),
            });
          }
          return;
        }

        // Check frame.io files: videos via S3, images via JSON blob
        const frameioFile = (frameioFiles || []).find((f) => f.frameioId === fileId);
        if (frameioFile) {
          if (isVideoFile(frameioFile)) {
            const s3File = (s3FrameioResults || []).find((s3f) => s3f.frameioId === fileId);
            if (s3File) {
              fileOrder.push({
                index: fileIndex++,
                type: "s3",
                url: s3File.s3Url,
                name: frameioFile.name,
                frameioId: frameioFile.frameioId,
                ...getCarouselPlacementMetadata(frameioFile, fileId, s3File),
              });
            }
          } else {
            fileOrder.push({
              index: fileIndex++,
              type: "frameio",
              frameioId: frameioFile.frameioId,
              name: frameioFile.name,
              ...getCarouselPlacementMetadata(frameioFile, fileId),
            });
          }
          return;
        }

        // Check OneDrive files: videos via S3, images by drive/item reference
        const oneDriveFile = (oneDriveFiles || []).find((f) => f.oneDriveId === fileId);
        if (oneDriveFile) {
          if (isVideoFile(oneDriveFile)) {
            const s3File = (s3OneDriveResults || []).find((s3f) => s3f.oneDriveId === fileId);
            if (s3File) {
              fileOrder.push({
                index: fileIndex++,
                type: "s3",
                url: s3File.s3Url,
                name: oneDriveFile.name,
                oneDriveId: oneDriveFile.oneDriveId,
                ...getCarouselPlacementMetadata(oneDriveFile, fileId, s3File),
              });
            }
          } else {
            fileOrder.push({
              index: fileIndex++,
              type: "onedrive",
              oneDriveId: oneDriveFile.oneDriveId,
              oneDriveDriveId: oneDriveFile.oneDriveDriveId,
              oneDriveItemId: oneDriveFile.oneDriveItemId,
              name: oneDriveFile.name,
              ...getCarouselPlacementMetadata(oneDriveFile, fileId),
            });
          }
          return;
        }

        // Check S3 results (for files that were already uploaded)
        const allS3 = [...s3Results, ...s3DriveResults, ...s3DropboxResults, ...(s3FrameioResults || []), ...(s3OneDriveResults || [])];
        const s3File = allS3.find((f) => f.uniqueId === fileId || f.id === fileId || f.dropboxId === fileId || f.frameioId === fileId || f.oneDriveId === fileId);
        if (s3File) {
          fileOrder.push({
            index: fileIndex++,
            type: "s3",
            url: s3File.s3Url,
            name: s3File.name,
            ...getCarouselPlacementMetadata(s3File, fileId, s3File),
          });
          return;
        }

        // Check meta library files
        if (importedFiles) {
          const metaFile = importedFiles.find((f) => (f.type === "image" && f.hash === fileId) || (f.type === "video" && f.id === fileId));
          if (metaFile) {
            if (metaFile.type === "image") {
              fileOrder.push({
                index: fileIndex++,
                type: "metaImage",
                hash: metaFile.hash,
                name: metaFile.name,
                ...getCarouselPlacementMetadata(metaFile, fileId),
              });
            } else {
              fileOrder.push({
                index: fileIndex++,
                type: "metaVideo",
                id: metaFile.id,
                name: metaFile.name,
                ...getCarouselPlacementMetadata(metaFile, fileId),
              });
            }
          }
        }
      });

      return fileOrder;
    };

    /**
     * Append media files from a specific carousel group to formData
     */
    const appendCarouselGroupMediaFiles = (
      formData,
      group,
      {
        files,
        smallDriveFiles,
        smallDropboxFiles,
        smallFrameioFiles = [],
        smallOneDriveFiles = [],
        s3Results,
        s3DriveResults,
        s3DropboxResults,
        s3FrameioResults = [],
        s3OneDriveResults = [],
        S3_UPLOAD_THRESHOLD,
        importedFiles,
      },
    ) => {
      group.forEach((fileId) => {
        // Local files
        const localFile = files.find((f) => getFileId(f) === fileId);
        if (localFile && !localFile.isDrive && !localFile.isDropbox) {
          if (localFile.isDraftAsset && isVideoFile(localFile)) {
            const s3File = s3Results.find((s3Result) => s3Result.uniqueId === fileId || s3Result.name === localFile.name);
            if (s3File) {
              formData.append("s3VideoUrls", s3File.s3Url);
              formData.append("s3VideoNames", s3File.name);
            }
          } else if (!isVideoFile(localFile) || localFile.size <= S3_UPLOAD_THRESHOLD) {
            formData.append("mediaFiles", localFile);
          }
          return;
        }

        // Drive files
        const driveFile = smallDriveFiles.find((f) => f.id === fileId);
        if (driveFile) {
          formData.append(
            "driveFiles",
            JSON.stringify({
              id: driveFile.id,
              name: driveFile.name,
              mimeType: driveFile.mimeType,
            }),
          );
          return;
        }

        // Dropbox files
        const dropboxFile = smallDropboxFiles.find((f) => f.dropboxId === fileId);
        if (dropboxFile) {
          formData.append(
            "dropboxFiles",
            JSON.stringify({
              dropboxId: dropboxFile.dropboxId,
              name: dropboxFile.name,
              directLink: dropboxFile.directLink,
              mimeType: dropboxFile.mimeType || getMimeFromName(dropboxFile.name),
            }),
          );
          return;
        }

        // Frame.io image files (videos go through s3 below)
        const frameioFile = smallFrameioFiles.find((f) => f.frameioId === fileId);
        if (frameioFile) {
          formData.append(
            "frameioFiles",
            JSON.stringify({
              frameioId: frameioFile.frameioId,
              frameioAccountId: frameioFile.frameioAccountId,
              name: frameioFile.name,
              mimeType: frameioFile.mimeType || getMimeFromName(frameioFile.name),
            }),
          );
          return;
        }

        // OneDrive image files (videos go through s3 below)
        const oneDriveFile = smallOneDriveFiles.find((f) => f.oneDriveId === fileId);
        if (oneDriveFile) {
          formData.append("oneDriveFiles", JSON.stringify(toOneDriveImageReference(oneDriveFile)));
          return;
        }

        // S3 files (videos only — local, drive, dropbox, frameio, onedrive video)
        const allS3 = [...s3Results, ...s3DriveResults, ...s3DropboxResults, ...s3FrameioResults, ...s3OneDriveResults];
        const s3File = allS3.find((f) => f.uniqueId === fileId || f.id === fileId || f.dropboxId === fileId || f.frameioId === fileId || f.oneDriveId === fileId);
        if (s3File) {
          formData.append("s3VideoUrls", s3File.s3Url);
          formData.append("s3VideoNames", s3File.name);
          return;
        }

        // Meta library files
        if (importedFiles) {
          const metaFile = importedFiles.find((f) => (f.type === "image" && f.hash === fileId) || (f.type === "video" && f.id === fileId));
          if (metaFile) {
            if (metaFile.type === "image") {
              formData.append("metaImageHashes", metaFile.hash);
              formData.append("metaImageNames", metaFile.name);
            } else {
              formData.append("metaVideoIds", metaFile.id);
              formData.append("metaVideoNames", metaFile.name);
            }
          }
        }
      });
    };

    const createAdApiCall = async (formData, API_BASE_URL, signal = null) => {
      const maxRetries = 5;
      const baseDelay = 1000;

      for (let attempt = 0; attempt < maxRetries; attempt++) {
        if (signal?.aborted) throw new DOMException("Job cancelled. Some Ads might still have been made.", "AbortError");
        try {
          const response = await axios.post(`${API_BASE_URL}/auth/create-ad`, formData, {
            withCredentials: true,
            headers: { "Content-Type": "multipart/form-data" },
            signal,
          });

          return response;
        } catch (error) {
          if (!error.response || error.code === "ECONNRESET") {
            throw error;
          }

          if (error.response && error.response.status === 400) {
            console.error("Create Ad Logic Error received (not retrying):", error.response.data);
            throw error;
          }

          if (attempt === maxRetries - 1) {
            throw error;
          }

          const delay = baseDelay * Math.pow(1.5, attempt) + Math.random() * 500;
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    };

    try {
      const promises = [];
      const promiseMetadata = []; // ADD THIS
      const draftMediaForRequest = (formData) => {
        if (restoredDraftAssets.length === 0) return [];
        const values = [...formData.values()];
        const stringValues = values.filter((value) => typeof value === "string");
        const requestFiles = values.filter((value) => typeof File !== "undefined" && value instanceof File);
        return restoredDraftAssets.filter(
          (media) =>
            requestFiles.some(
              (file) =>
                file.draftMediaId === media.draftMediaId || (file.name === media.name && file.size === media.size && file.type === media.type),
            ) ||
            (media.s3Url && stringValues.some((value) => value.includes(media.s3Url))),
        );
      };
      const queueCreateAdPromise = (formData, metadata = {}) => {
        if (isPoliticalAd) formData.append("isPoliticalAd", "true");
        if (jobPromoCodeAutoDetect) formData.append("promoCodeAutoDetect", "true");
        if (jobWhatsAppWelcomeMessage) formData.append("whatsAppWelcomeMessage", jobWhatsAppWelcomeMessage);
        const queuedAdName = formData.get("adName");
        if (typeof queuedAdName === "string" && queuedAdName.includes(PER_AD_SET_NAME_PLACEHOLDER)) {
          const queuedAdSetId = formData.get("adSetId");
          const queuedAdSetName = (adSets || []).find((entry) => String(entry.id) === String(queuedAdSetId))?.name || "";
          formData.set("adName", queuedAdName.replaceAll(PER_AD_SET_NAME_PLACEHOLDER, queuedAdSetName));
        }
        const selectedPixelTrackingOverride = Object.fromEntries(Object.entries(pixelTrackingOverride || {}).filter(([, value]) => Boolean(value)));
        if (Object.keys(selectedPixelTrackingOverride).length > 0) {
          formData.append("pixelTrackingOverride", JSON.stringify(selectedPixelTrackingOverride));
        }
        if (jobProductExtensionProductSetId && !formData.has("productExtensionProductSetId")) {
          formData.append("productExtensionProductSetId", jobProductExtensionProductSetId);
        }
        // One stable id per ad. Every create-ad request goes through here, so this
        // covers all ad types. The id is fixed at queue time (not per attempt), so a
        // retry — or a re-send of an in-flight request by the network layer — carries
        // the same id and the server can collapse it instead of making a second ad.
        if (!formData.has("clientRequestId")) {
          formData.append("clientRequestId", uuidv4());
        }
        promises.push(createAdApiCall(formData, API_BASE_URL, signal));
        promiseMetadata.push({
          adSetId: formData.get("adSetId"),
          adName: formData.get("adName"),
          ...metadata,
          draftMediaRefs: draftMediaForRequest(formData),
        });

        // Test multiple LPs: the same ad again for each extra landing page (existing posts keep their own link).
        if (jobExtraLandingPages.length > 0 && formData.has("link") && !formData.has("postId") && !formData.has("creativeId")) {
          const slugOf = (url) => {
            const path = (url || "").replace(/^https?:\/\//, "");
            const lastSlashIndex = path.lastIndexOf("/");
            return lastSlashIndex > 0 && lastSlashIndex < path.length - 1 ? path.substring(lastSlashIndex + 1) : "";
          };
          const usesUrlSlug = /\{\{URL Slug\}\}/i.test(jobData.formData.adNameFormulaV2?.rawInput || "");
          const baseSlug = slugOf(link[0]);
          jobExtraLandingPages.forEach((landingPage) => {
            const lpFormData = new FormData();
            for (const [key, value] of formData.entries()) lpFormData.append(key, value);
            lpFormData.set("link", JSON.stringify([landingPage]));
            lpFormData.set("clientRequestId", uuidv4());
            const lpAdName = formData.get("adName");
            if (usesUrlSlug && baseSlug && typeof lpAdName === "string") {
              lpFormData.set("adName", lpAdName.replaceAll(baseSlug, slugOf(landingPage)));
            }
            promises.push(createAdApiCall(lpFormData, API_BASE_URL, signal));
            promiseMetadata.push({
              adSetId: lpFormData.get("adSetId"),
              adName: lpFormData.get("adName"),
              ...metadata,
              draftMediaRefs: draftMediaForRequest(lpFormData),
            });
          });
        }
      };

      // Pre-compute common JSON strings and values
      // NOTE: derive phone-vs-link from THIS job's ad sets (not the component's
      // currently-active variant) so variants whose ad sets belong to different
      // campaigns (e.g. one PHONE_CALL, one WEBSITE) send the correct field.
      const usePhoneNumberField = (() => {
        if (duplicateAdSet) {
          const adset = adSets.find((a) => a.id === duplicateAdSet);
          return adset?.destination_type === "PHONE_CALL";
        }
        if (!selectedAdSets || selectedAdSets.length === 0) return false;
        return selectedAdSets.every((adsetId) => {
          const adset = adSets.find((a) => a.id === adsetId);
          return adset?.destination_type === "PHONE_CALL";
        });
      })();
      const usesOnAdLeadFormDestination = (adSetId) => {
        const adSet = adSets.find((entry) => String(entry.id) === String(adSetId));
        return adSet?.destination_type === "ON_AD";
      };
      const usesWebsiteAndPhoneCallDestination = (adSetId) => {
        const adSet = adSets.find((entry) => String(entry.id) === String(adSetId));
        return adSet?.destination_type === "WEBSITE_AND_PHONE_CALL";
      };
      const commonPrecomputed = preComputeCommonValues(headlines, descriptions, messages, link);

      // ============================================================================
      // SECTION 1: CAROUSEL ADS
      // ============================================================================

      if (isCatalogueJob) {
        const adSetIdsToUse = [...dynamicAdSetIds, ...nonDynamicAdSetIds];
        const catalogueMedia = [
          ...files.map((file) => ({ source: "local", file })),
          ...driveFiles.map((file) => ({ source: "drive", file })),
          ...dropboxFiles.map((file) => ({ source: "dropbox", file })),
          ...(frameioFiles || []).map((file) => ({ source: "frameio", file })),
          ...oneDriveFiles.map((file) => ({ source: "onedrive", file })),
          ...importedFiles.filter((file) => file.type === "image").map((file) => ({ source: "meta", file })),
        ];
        const catalogueAdsToCreate = catalogueMedia.length > 0 ? catalogueMedia : [null];
        let catalogueAdIndex = 0;

        adSetIdsToUse.forEach((adSetId) => {
          const productSetId = getJobAdSetProductSetId(adSetId) || (duplicateAdSet ? getJobAdSetProductSetId(duplicateAdSet) : null);
          if (!productSetId) {
            return;
          }

          catalogueAdsToCreate.forEach((media) => {
            const formData = new FormData();
            appendCommonFields(formData, {
              adName: computeAdNameFromFormula(media?.file || null, catalogueAdIndex, link[0], jobData.formData.adNameFormulaV2, adType),
              headlinesJSON: commonPrecomputed.headlinesJSON,
              descriptionsJSON: commonPrecomputed.descriptionsJSON,
              messagesJSON: commonPrecomputed.messagesJSON,
              selectedAdAccount,
              adSetId,
              pageId,
              instagramAccountId,
              linkJSON: commonPrecomputed.linkJSON,
              phoneNumber,
              usePhoneNumberField: false,
              cta,
              launchPaused,
              jobId: frontendJobId,
              selectedForm,
              isPartnershipAd,
              partnerIgAccountId,
              partnerFbPageId,
              partnershipIdentityMode,
              partnershipPrimaryIdentity,
              adScheduleStartTime,
              adScheduleEndTime,
            });
            formData.append("adType", "catalogue");
            formData.append("productSetId", productSetId);

            if (media?.source === "local") {
              appendSingleImageFile(formData, { file: media.file, thumbnail: null });
            } else if (media?.source === "drive") {
              appendSingleDriveFile(formData, media.file);
            } else if (media?.source === "dropbox") {
              appendSingleDropboxFile(formData, media.file);
            } else if (media?.source === "frameio") {
              appendSingleFrameioFile(formData, media.file);
            } else if (media?.source === "onedrive") {
              appendSingleOneDriveFile(formData, media.file);
            } else if (media?.source === "meta") {
              appendMetaImageFile(formData, media.file);
            }

            queueCreateAdPromise(formData, { fileName: media?.file?.name || "Catalogue Ad", mediaKeys: media?.file ? getMediaRestoreKeys(media.file) : [ALL_MEDIA] });
            catalogueAdIndex += 1;
          });
        });
      }

      if (importedPosts && importedPosts.length > 0 && !editAdCreativeMode) {
        // For each adset, create ads from each imported post
        const adSetIdsToUse = [...dynamicAdSetIds, ...nonDynamicAdSetIds];
        const jobImportedPostAdNames = jobData.formData.importedPostAdNames || {};
        const resolvePostAdNameForJob = (post, postIndex) => {
          if (jobData.formData.adNameFormulaV2?.overrideImportedPostName) {
            return computeAdNameFromFormula(
              { name: post.ad_name },
              postIndex,
              link[0],
              jobData.formData.adNameFormulaV2,
              null,
            );
          }
          const key = post?.ad_id || post?.post_id || post?.id || "";
          const template = jobImportedPostAdNames[key] !== undefined ? jobImportedPostAdNames[key] : post?.ad_name || "";

          if (template && /\{\{[^}]+\}\}/.test(template)) {
            return computeAdNameFromFormula(
              { name: post.ad_name },
              postIndex,
              link[0],
              { ...(jobData.formData.adNameFormulaV2 || {}), rawInput: template },
              null,
            );
          }
          return template;
        };

        adSetIdsToUse.forEach((adSetId, adSetIndex) => {
          importedPosts.forEach((post, postIndex) => {
            const formData = new FormData();
            // Basic fields
            formData.append("adName", resolvePostAdNameForJob(post, postIndex));
            formData.append("adAccountId", selectedAdAccount);
            formData.append("adSetId", adSetId);
            formData.append("pageId", pageId);
            formData.append("instagramAccountId", instagramAccountId || "");
            if (utmTemplate) formData.append("utmTemplate", utmTemplate);
            const selectedPage = pages.find((page) => String(page.id) === String(pageId));
            const selectedInstagramAccount = [selectedPage?.instagramAccount, ...(selectedPage?.additionalInstagramAccounts || [])].find(
              (account) => String(account?.id) === String(instagramAccountId),
            );
            if (selectedInstagramAccount?.username) formData.append("instagramUsername", selectedInstagramAccount.username);
            if (selectedInstagramAccount?.igId) formData.append("instagramAppUserId", selectedInstagramAccount.igId);
            formData.append("launchPaused", launchPaused);
            formData.append("discloseAiMedia", String(Boolean(discloseAiMedia)));
            formData.append("jobId", frontendJobId);

            // Send the creative ID for both modes so the backend can create a
            // fresh ad from the existing creative when an ad schedule is set.
            if (post.creative_id) {
              formData.append("creativeId", post.creative_id);
            }

            // POST-SPECIFIC: Send the post ID instead of media
            if (usePostID) {
              // Post ID mode - create ad from post using object_story_id
              formData.append("postId", post.post_id);
              formData.append("adType", "post");
            } else {
              // Duplication mode - use ad copies endpoint
              formData.append("adId", post.ad_id); // ← Changed from post.id to post.ad_id
              formData.append("adType", "duplication");
            }
            if (usePhoneNumberField || usesWebsiteAndPhoneCallDestination(adSetId)) {
              formData.append("phoneNumber", phoneNumber);
            }
            if ((!usePhoneNumberField || usesWebsiteAndPhoneCallDestination(adSetId)) && !usesOnAdLeadFormDestination(adSetId)) {
              formData.append("link", JSON.stringify(link));
            }
            if (usesOnAdLeadFormDestination(adSetId) && selectedForm) formData.append("leadgenFormId", selectedForm);

            if (adScheduleStartTime) formData.append("adScheduleStartTime", adScheduleStartTime);
            if (adScheduleEndTime) formData.append("adScheduleEndTime", adScheduleEndTime);

            queueCreateAdPromise(formData, { fileName: post.ad_name, mediaKeys: [`post:${post.id}`] });
          });
        });
      }

      // ============================================================================
      // SECTION: INSTAGRAM ORGANIC POST ADS
      // ============================================================================
      if (selectedIgOrganicPosts && selectedIgOrganicPosts.length > 0) {
        const adSetIdsToUse = [...dynamicAdSetIds, ...nonDynamicAdSetIds];

        adSetIdsToUse.forEach((adSetId) => {
          selectedIgOrganicPosts.forEach((igPost, postIndex) => {
            const formData = new FormData();

            const adName = computeAdNameFromFormula(null, postIndex, link[0], jobData.formData.adNameFormulaV2, null);
            formData.append("adName", adName);
            formData.append("adAccountId", selectedAdAccount);
            formData.append("adSetId", adSetId);
            formData.append("pageId", pageId);
            formData.append("instagramAccountId", instagramAccountId || "");
            if (utmTemplate) formData.append("utmTemplate", utmTemplate);
            const selectedPage = pages.find((page) => String(page.id) === String(pageId));
            const selectedInstagramAccount = [selectedPage?.instagramAccount, ...(selectedPage?.additionalInstagramAccounts || [])].find(
              (account) => String(account?.id) === String(instagramAccountId),
            );
            if (selectedInstagramAccount?.username) formData.append("instagramUsername", selectedInstagramAccount.username);
            if (selectedInstagramAccount?.igId) formData.append("instagramAppUserId", selectedInstagramAccount.igId);
            formData.append("launchPaused", launchPaused);
            formData.append("discloseAiMedia", String(Boolean(discloseAiMedia)));
            formData.append("jobId", frontendJobId);
            formData.append("cta", resolveCtaForServer(cta || "LEARN_MORE")); // placeholder CTA
            if (usePhoneNumberField || usesWebsiteAndPhoneCallDestination(adSetId)) {
              formData.append("phoneNumber", phoneNumber);
            }
            if ((!usePhoneNumberField || usesWebsiteAndPhoneCallDestination(adSetId)) && !usesOnAdLeadFormDestination(adSetId)) {
              formData.append("link", JSON.stringify(link));
            }
            if (usesOnAdLeadFormDestination(adSetId) && selectedForm) formData.append("leadgenFormId", selectedForm);

            // IG post specific
            formData.append("sourceInstagramMediaId", igPost.source_instagram_media_id);
            formData.append("adType", "instagram_post");

            if (adScheduleStartTime) formData.append("adScheduleStartTime", adScheduleStartTime);
            if (adScheduleEndTime) formData.append("adScheduleEndTime", adScheduleEndTime);

            queueCreateAdPromise(formData, { fileName: igPost.ad_name, mediaKeys: [`igpost:${igPost.source_instagram_media_id}`] });
          });
        });
      }

      // ============================================================================
      // SECTION: PARTNERSHIP AD CODE ADS (one ad per code per ad set)
      // ============================================================================
      if (jobPartnershipAdCodes.length > 0) {
        const adSetIdsToUse = [...dynamicAdSetIds, ...nonDynamicAdSetIds];

        adSetIdsToUse.forEach((adSetId) => {
          jobPartnershipAdCodes.forEach((adCode, codeIndex) => {
            const formData = new FormData();

            const adName = computeAdNameFromFormula(null, codeIndex, link[0], jobData.formData.adNameFormulaV2, null);
            formData.append("adName", adName);
            formData.append("adAccountId", selectedAdAccount);
            formData.append("adSetId", adSetId);
            formData.append("pageId", pageId);
            formData.append("instagramAccountId", instagramAccountId || "");
            if (utmTemplate) formData.append("utmTemplate", utmTemplate);
            const selectedPage = pages.find((page) => String(page.id) === String(pageId));
            const selectedInstagramAccount = [selectedPage?.instagramAccount, ...(selectedPage?.additionalInstagramAccounts || [])].find(
              (account) => String(account?.id) === String(instagramAccountId),
            );
            if (selectedInstagramAccount?.username) formData.append("instagramUsername", selectedInstagramAccount.username);
            if (selectedInstagramAccount?.igId) formData.append("instagramAppUserId", selectedInstagramAccount.igId);
            formData.append("launchPaused", launchPaused);
            formData.append("discloseAiMedia", String(Boolean(discloseAiMedia)));
            formData.append("jobId", frontendJobId);
            formData.append("cta", resolveCtaForServer(cta || "LEARN_MORE"));
            if (usePhoneNumberField || usesWebsiteAndPhoneCallDestination(adSetId)) {
              formData.append("phoneNumber", phoneNumber);
            }
            if ((!usePhoneNumberField || usesWebsiteAndPhoneCallDestination(adSetId)) && !usesOnAdLeadFormDestination(adSetId)) {
              formData.append("link", JSON.stringify(link));
            }
            if (usesOnAdLeadFormDestination(adSetId) && selectedForm) formData.append("leadgenFormId", selectedForm);

            // Partnership code specific — the server maps the identity mode to Meta's ad_format
            formData.append("partnershipAdCode", adCode);
            formData.append("partnershipIdentityMode", partnershipIdentityMode || "dynamic");
            // Only an edited caption is sent; otherwise Meta uses the creator's own caption.
            const editedCaption = jobData.formData.partnershipCodeCaptions?.[adCode];
            if (typeof editedCaption === "string" && editedCaption.trim()) formData.append("partnershipCaption", editedCaption);
            formData.append("adType", "partnership_code");

            if (adScheduleStartTime) formData.append("adScheduleStartTime", adScheduleStartTime);
            if (adScheduleEndTime) formData.append("adScheduleEndTime", adScheduleEndTime);

            queueCreateAdPromise(formData, { fileName: adName, mediaKeys: [`code:${String(adCode).trim()}`] });
          });
        });
      }

      if (!isCatalogueJob && isCarouselAd && dynamicAdSetIds.length === 0) {
        if (selectedAdSets.length === 0 && !duplicateAdSet) {
          toast.error("Please select at least one ad set for carousel");
          throw new Error("Please select at least one ad set for carousel");
        }

        // Determine groups: if user grouped files, use those. Otherwise treat all files as 1 group.
        const carouselGroups = fileGroups && fileGroups.length > 0 ? fileGroups : [null]; // null = all files (backward compat)

        const totalCarouselGroups = carouselGroups.length;

        carouselGroups.forEach((group, groupIndex) => {
          // Build file order for this group
          let groupFileOrder;
          if (group) {
            // Grouped: build order from group's fileId array (respects drag order)
            groupFileOrder = buildCarouselFileOrderForGroup(
              group,
              files,
              driveFiles,
              dropboxFiles,
              frameioFiles,
              s3Results,
              s3DriveResults,
              s3DropboxResults,
              s3FrameioResults,
              s3OneDriveResults,
              S3_UPLOAD_THRESHOLD,
              importedFiles,
              oneDriveFiles,
            );
          } else {
            // Ungrouped: build order from all files (original behavior)
            groupFileOrder = buildCarouselFileOrder(
              files,
              driveFiles,
              dropboxFiles,
              frameioFiles,
              s3Results,
              s3DriveResults,
              s3DropboxResults,
              s3FrameioResults,
              s3OneDriveResults,
              S3_UPLOAD_THRESHOLD,
              importedFiles,
              oneDriveFiles,
            );
          }

          if (enablePlacementCustomization && group && groupFileOrder.length !== getGroupFileIds(group).length) {
            throw new Error(`Could not prepare every asset in placement carousel group ${groupIndex + 1}`);
          }

          // Compute ad name for this group
          const firstFile = group
            ? (() => {
              const firstId = group[0];
              return (
                files.find((f) => getFileId(f) === firstId) ||
                driveFiles.find((f) => f.id === firstId) ||
                dropboxFiles.find((f) => f.dropboxId === firstId) ||
                frameioFiles.find((f) => f.frameioId === firstId) ||
                oneDriveFiles.find((f) => f.oneDriveId === firstId) ||
                (importedFiles || []).find((f) => (f.type === "image" && f.hash === firstId) || (f.type === "video" && f.id === firstId)) ||
                files[0]
              );
            })()
            : files[0] || driveFiles[0] || dropboxFiles[0] || frameioFiles[0] || oneDriveFiles[0] || (importedFiles?.[0] ? { name: importedFiles[0].name } : null);

          const carouselAdName = computeAdNameFromFormula(firstFile, groupIndex, link[0], jobData.formData.adNameFormulaV2, adType);

          // For each ad set, create a formData
          nonDynamicAdSetIds.forEach((adSetId) => {
            const formData = new FormData();

            // Common fields
            appendCommonFields(formData, {
              adName: carouselAdName,
              headlinesJSON: commonPrecomputed.headlinesJSON,
              descriptionsJSON: commonPrecomputed.descriptionsJSON,
              messagesJSON: commonPrecomputed.messagesJSON,
              selectedAdAccount,
              adSetId,
              pageId,
              instagramAccountId,
              linkJSON: commonPrecomputed.linkJSON,
              phoneNumber,
              usePhoneNumberField,
              cta,
              launchPaused,
              jobId: frontendJobId,
              selectedForm,
              isPartnershipAd,
              partnerIgAccountId,
              partnerFbPageId,
              partnershipIdentityMode,
              partnershipPrimaryIdentity,
              adScheduleStartTime,
              adScheduleEndTime,
            });

            // Carousel-specific fields
            formData.append("isCarouselAd", true);
            formData.append("enablePlacementCustomization", String(enablePlacementCustomization));
            formData.append("fileOrder", JSON.stringify(groupFileOrder));
            if (enablePlacementCustomization) {
              const placementCarouselCards = Array.from({ length: groupFileOrder.length / 2 }, (_, cardIndex) => [cardIndex * 2, cardIndex * 2 + 1]);
              formData.append("placementCarouselCards", JSON.stringify(placementCarouselCards));
            }

            // Group index for SSE progress
            formData.append("totalGroups", String(totalCarouselGroups));
            formData.append("currentGroupIndex", String(groupIndex + 1));

            // Append media files
            if (group) {
              // Grouped: only this group's files
              appendCarouselGroupMediaFiles(formData, group, {
                files,
                smallDriveFiles,
                smallDropboxFiles,
                smallFrameioFiles,
                smallOneDriveFiles,
                s3Results,
                s3DriveResults,
                s3DropboxResults,
                s3FrameioResults,
                s3OneDriveResults,
                S3_UPLOAD_THRESHOLD,
                importedFiles,
              });
            } else {
              // Ungrouped: all files (backward compat)
              files.forEach((file) => {
                if ((!file.isDraftAsset || !isVideoFile(file)) && (!isVideoFile(file) || file.size <= S3_UPLOAD_THRESHOLD)) {
                  formData.append("mediaFiles", file);
                }
              });

              smallDriveFiles.forEach((driveFile) => {
                formData.append(
                  "driveFiles",
                  JSON.stringify({
                    id: driveFile.id,
                    name: driveFile.name,
                    mimeType: driveFile.mimeType,
                  }),
                );
              });

              smallDropboxFiles.forEach((dropboxFile) => {
                formData.append(
                  "dropboxFiles",
                  JSON.stringify({
                    dropboxId: dropboxFile.dropboxId,
                    name: dropboxFile.name,
                    directLink: dropboxFile.directLink,
                    mimeType: dropboxFile.mimeType || getMimeFromName(dropboxFile.name),
                  }),
                );
              });

              smallFrameioFiles.forEach((frameioFile) => {
                formData.append(
                  "frameioFiles",
                  JSON.stringify({
                    frameioId: frameioFile.frameioId,
                    frameioAccountId: frameioFile.frameioAccountId,
                    name: frameioFile.name,
                    mimeType: frameioFile.mimeType || getMimeFromName(frameioFile.name),
                  }),
                );
              });

              smallOneDriveFiles.forEach((oneDriveFile) => {
                formData.append("oneDriveFiles", JSON.stringify(toOneDriveImageReference(oneDriveFile)));
              });

              [...s3Results, ...s3DriveResults, ...s3DropboxResults, ...s3FrameioResults, ...s3OneDriveResults].forEach((s3File) => {
                formData.append("s3VideoUrls", s3File.s3Url);
                formData.append("s3VideoNames", s3File.name);
              });

              if (importedFiles && importedFiles.length > 0) {
                importedFiles
                  .filter((f) => f.type === "image")
                  .forEach((metaFile) => {
                    formData.append("metaImageHashes", metaFile.hash);
                    formData.append("metaImageNames", metaFile.name);
                  });
                importedFiles
                  .filter((f) => f.type === "video")
                  .forEach((metaFile) => {
                    formData.append("metaVideoIds", metaFile.id);
                    formData.append("metaVideoNames", metaFile.name);
                  });
              }
            }

            // Shop destination
            appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);

            queueCreateAdPromise(formData, { fileName: group ? `Carousel Ad ${groupIndex + 1}` : carouselAdName, mediaKeys: group ? [...getGroupFileIds(group)].map(String) : [ALL_MEDIA] });
          });
        });
      }

      // ============================================================================
      // SECTION 2: FLEX-LIKE ADS TO NON-DYNAMIC AD SETS
      // ============================================================================
      if (!isCatalogueJob && isFlexLikeAdType && nonDynamicAdSetIds.length > 0) {
        if (fileGroups.length > 0) {
          // GROUPED FLEXIBLE ADS: Create one ad per group per ad set

          // Pre-compute ad names for each group
          const groupAdNames = fileGroups.map((group, groupIndex) => {
            const firstFileId = group[0];
            const firstFile =
              files.find((f) => getFileId(f) === firstFileId) ||
              driveFiles.find((f) => f.id === firstFileId) ||
              dropboxFiles.find((f) => f.dropboxId === firstFileId) || // ADD
              frameioFiles.find((f) => f.frameioId === firstFileId) ||
              oneDriveFiles.find((f) => f.oneDriveId === firstFileId) ||
              (importedFiles || []).find((f) => (f.type === "image" && f.hash === firstFileId) || (f.type === "video" && f.id === firstFileId));

            return computeAdNameFromFormula(
              firstFile || files[0] || driveFiles[0] || dropboxFiles[0] || frameioFiles[0] || oneDriveFiles[0],
              groupIndex,
              link[0],
              jobData.formData.adNameFormulaV2,
              adType,
            );
          });

          fileGroups.forEach((group, groupIndex) => {
            nonDynamicAdSetIds.forEach((adSetId) => {
              const formData = new FormData();

              // Append common fields
              appendCommonFields(formData, {
                adName: groupAdNames[groupIndex],
                headlinesJSON: commonPrecomputed.headlinesJSON,
                descriptionsJSON: commonPrecomputed.descriptionsJSON,
                messagesJSON: commonPrecomputed.messagesJSON,
                selectedAdAccount,
                adSetId,
                pageId,
                instagramAccountId,
                linkJSON: commonPrecomputed.linkJSON,
                phoneNumber,
                usePhoneNumberField,
                cta,
                launchPaused,
                jobId: frontendJobId,
                selectedForm,
                isPartnershipAd,
                partnerIgAccountId,
                partnerFbPageId,
                partnershipIdentityMode,
                partnershipPrimaryIdentity,
                adScheduleStartTime,
                adScheduleEndTime,
              });

              // Append flexible ad fields
              appendFlexibleAdFields(formData, {
                adType,
                totalGroups: fileGroups.length,
                currentGroupIndex: groupIndex + 1,
              });

              // Append group media files
              const groupVideoMetadata = appendGroupMediaFiles(formData, group, {
                files,
                smallDriveFiles,
                smallDropboxFiles,
                smallFrameioFiles,
                smallOneDriveFiles,
                s3Results,
                s3DriveResults,
                s3DropboxResults,
                s3FrameioResults,
                s3OneDriveResults,
                S3_UPLOAD_THRESHOLD,
                getFileId,
                isVideoFile,
                aspectRatioMap,
                importedFiles,
              });

              // Append shop destination
              appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);
              queueCreateAdPromise(formData, { fileName: groupAdNames[groupIndex], mediaKeys: [...getGroupFileIds(group)].map(String) });
            });
          });
        } else {
          // UNGROUPED FLEXIBLE ADS: Send ALL files

          // Pre-compute ad name once for ungrouped flexible
          const ungroupedFlexibleAdName = computeAdNameFromFormula(
            files[0] || driveFiles[0] || dropboxFiles[0] || frameioFiles[0] || oneDriveFiles[0] || (importedFiles?.[0] ? { name: importedFiles[0].name } : null),
            0,
            link[0],
            jobData.formData.adNameFormulaV2,
            adType,
          );

          nonDynamicAdSetIds.forEach((adSetId) => {
            const formData = new FormData();

            // Append common fields
            appendCommonFields(formData, {
              adName: ungroupedFlexibleAdName,
              headlinesJSON: commonPrecomputed.headlinesJSON,
              descriptionsJSON: commonPrecomputed.descriptionsJSON,
              messagesJSON: commonPrecomputed.messagesJSON,
              selectedAdAccount,
              adSetId,
              pageId,
              instagramAccountId,
              linkJSON: commonPrecomputed.linkJSON,
              phoneNumber,
              usePhoneNumberField,
              cta,
              launchPaused,
              jobId: frontendJobId,
              selectedForm,
              isPartnershipAd,
              partnerIgAccountId,
              partnerFbPageId,
              partnershipIdentityMode,
              partnershipPrimaryIdentity,
              adScheduleStartTime,
              adScheduleEndTime,
            });

            // Append flexible ad fields
            appendFlexibleAdFields(formData, { adType });

            // Append all media files
            appendAllMediaFiles(formData, {
              files,
              smallDriveFiles,
              smallDropboxFiles,
              smallFrameioFiles,
              smallOneDriveFiles,
              s3Results,
              s3DriveResults,
              s3DropboxResults,
              s3FrameioResults,
              s3OneDriveResults,
              S3_UPLOAD_THRESHOLD,
              importedFiles,
            });

            // Add video thumbnail if provided
            if (thumbnail) {
              formData.append("thumbnail", thumbnail);
            }

            // Append shop destination
            appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);
            queueCreateAdPromise(formData, { mediaKeys: [ALL_MEDIA] });
          });
        }
      }

      // ============================================================================
      // SECTION 3: DYNAMIC AD SETS
      // ============================================================================
      if (!isCatalogueJob && dynamicAdSetIds.length > 0) {
        // Pre-compute ad name for dynamic ads
        const dynamicAdName = computeAdNameFromFormula(
          files[0] || driveFiles[0] || dropboxFiles[0] || frameioFiles[0] || oneDriveFiles[0],
          0,
          link[0],
          jobData.formData.adNameFormulaV2,
        );

        // For each dynamic adset, create ONE request with ALL media files
        dynamicAdSetIds.forEach((adSetId) => {
          const formData = new FormData();

          // Append common fields
          appendCommonFields(formData, {
            adName: dynamicAdName,
            headlinesJSON: commonPrecomputed.headlinesJSON,
            descriptionsJSON: commonPrecomputed.descriptionsJSON,
            messagesJSON: commonPrecomputed.messagesJSON,
            selectedAdAccount,
            adSetId,
            pageId,
            instagramAccountId,
            linkJSON: commonPrecomputed.linkJSON,
            phoneNumber,
            usePhoneNumberField,
            cta,
            launchPaused,
            jobId: frontendJobId,
            selectedForm,
            isPartnershipAd,
            partnerIgAccountId,
            partnerFbPageId,
            partnershipIdentityMode,
            partnershipPrimaryIdentity,
            adScheduleStartTime,
            adScheduleEndTime,
          });

          // Append dynamic ad set fields. Multi-media ads intentionally keep the
          // flex-like request shape so the server can build media_sourcing_spec.
          if (adType === "multi_media") {
            appendFlexibleAdFields(formData, { adType });
          } else {
            appendDynamicAdSetFields(formData, { isCarouselAd, thumbnail });
          }

          // Append all media files
          appendAllMediaFiles(formData, {
            files,
            smallDriveFiles,
            smallDropboxFiles,
            smallFrameioFiles,
            smallOneDriveFiles,
            s3Results,
            s3DriveResults,
            s3DropboxResults,
            s3FrameioResults,
            s3OneDriveResults,
            S3_UPLOAD_THRESHOLD,
            importedFiles,
          });

          // Append shop destination
          appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);
          queueCreateAdPromise(formData, { mediaKeys: [ALL_MEDIA] });
        });
      }

      // ============================================================================
      // SECTION 4: NON-DYNAMIC AD SETS (Non-Carousel, Non-Flexible)
      // ============================================================================
      if (!isCatalogueJob && nonDynamicAdSetIds.length > 0 && !isCarouselAd && !isFlexLikeAdType) {
        nonDynamicAdSetIds.forEach((adSetId) => {
          const groupedFileIds = enablePlacementCustomization ? new Set(fileGroups.flat()) : new Set();
          const hasUngroupedFiles =
            files.some(
              (file) =>
                (!file.isDraftAsset || !isVideoFile(file)) &&
                !groupedFileIds.has(getFileId(file)) &&
                (!isVideoFile(file) || file.size <= S3_UPLOAD_THRESHOLD),
            ) ||
            smallDriveFiles.some((driveFile) => !groupedFileIds.has(driveFile.id)) ||
            smallDropboxFiles.some((dropboxFile) => !groupedFileIds.has(dropboxFile.dropboxId)) ||
            smallFrameioFiles.some((frameioFile) => !groupedFileIds.has(frameioFile.frameioId)) ||
            smallOneDriveFiles.some((oneDriveFile) => !groupedFileIds.has(oneDriveFile.oneDriveId)) ||
            [...s3Results, ...s3DriveResults, ...s3DropboxResults, ...s3FrameioResults, ...s3OneDriveResults].some(
              (s3File) =>
                !(
                  groupedFileIds.has(s3File.uniqueId) ||
                  groupedFileIds.has(s3File.id) ||
                  groupedFileIds.has(s3File.dropboxId) ||
                  groupedFileIds.has(s3File.frameioId) ||
                  groupedFileIds.has(s3File.oneDriveId)
                ),
            ) ||
            (importedFiles &&
              importedFiles.some((f) => {
                const fileId = f.type === "image" ? f.hash : f.id;
                return !groupedFileIds.has(fileId);
              }));

          let localIterationIndex = 0;

          // Process GROUPED files if placement customization is enabled
          if (enablePlacementCustomization && fileGroups.length > 0) {
            // Pre-compute ad names for grouped files
            const groupedAdNames = fileGroups.map((group, groupIndex) => {
              const firstFileId = group[0];

              const firstFileForNaming =
                files.find((f) => getFileId(f) === firstFileId) ||
                smallDriveFiles.find((f) => f.id === firstFileId) ||
                smallDropboxFiles.find((f) => f.dropboxId === firstFileId) ||
                smallFrameioFiles.find((f) => f.frameioId === firstFileId) ||
                smallOneDriveFiles.find((f) => f.oneDriveId === firstFileId) ||
                [...s3Results, ...s3DriveResults, ...s3DropboxResults, ...s3FrameioResults, ...s3OneDriveResults].find(
                  (f) => f.uniqueId === firstFileId || f.id === firstFileId || f.dropboxId === firstFileId || f.frameioId === firstFileId || f.oneDriveId === firstFileId,
                ) ||
                (importedFiles || []).find((f) => (f.type === "image" && f.hash === firstFileId) || (f.type === "video" && f.id === firstFileId));

              return computeAdNameFromFormula(
                firstFileForNaming || files[0] || driveFiles[0] || dropboxFiles[0] || frameioFiles[0] || oneDriveFiles[0],
                localIterationIndex + groupIndex,
                link[0],
                jobData.formData.adNameFormulaV2,
                adType,
              );
            });

            fileGroups.forEach((group, groupIndex) => {
              const formData = new FormData();

              // Append common fields
              appendCommonFields(formData, {
                adName: groupedAdNames[groupIndex],
                headlinesJSON: commonPrecomputed.headlinesJSON,
                descriptionsJSON: commonPrecomputed.descriptionsJSON,
                messagesJSON: commonPrecomputed.messagesJSON,
                selectedAdAccount,
                adSetId,
                pageId,
                instagramAccountId,
                linkJSON: commonPrecomputed.linkJSON,
                phoneNumber,
                usePhoneNumberField,
                cta,
                launchPaused,
                jobId: frontendJobId,
                selectedForm,
                isPartnershipAd,
                partnerIgAccountId,
                partnerFbPageId,
                partnershipIdentityMode,
                partnershipPrimaryIdentity,
                adScheduleStartTime,
                adScheduleEndTime,
              });

              // Append group media files
              const groupVideoMetadata = appendGroupMediaFiles(formData, group, {
                files,
                smallDriveFiles,
                smallDropboxFiles,
                smallFrameioFiles,
                smallOneDriveFiles,
                s3Results,
                s3DriveResults,
                s3DropboxResults,
                s3FrameioResults,
                s3OneDriveResults,
                S3_UPLOAD_THRESHOLD,
                getFileId,
                isVideoFile,
                aspectRatioMap,
                importedFiles,
              });

              // A file whose upload failed above (e.g. a large video that never reached S3) is silently left out
              // by appendGroupMediaFiles. Don't send a placement ad with missing files: mark this group as failed,
              // naming the file that didn't upload, so the user can retry just this group.
              const attachedMediaCount = ["mediaFiles", "driveFiles", "dropboxFiles", "frameioFiles", "oneDriveFiles", "s3VideoUrls", "metaImageHashes", "metaVideoIds"]
                .reduce((count, key) => count + formData.getAll(key).length, 0);
              if (attachedMediaCount < group.length) {
                const groupFileName = (fileId) =>
                  (
                    files.find((f) => getFileId(f) === fileId) ||
                    driveFiles.find((f) => f.id === fileId) ||
                    dropboxFiles.find((f) => f.dropboxId === fileId) ||
                    (frameioFiles || []).find((f) => f.frameioId === fileId) ||
                    (oneDriveFiles || []).find((f) => f.oneDriveId === fileId) ||
                    (importedFiles || []).find((f) => (f.type === "image" ? f.hash : f.id) === fileId)
                  )?.name || "a file";
                const readyNames = [
                  ...formData.getAll("mediaFiles").map((file) => file?.name),
                  ...["driveFiles", "dropboxFiles", "frameioFiles", "oneDriveFiles"].flatMap((key) =>
                    formData.getAll(key).map((value) => {
                      try {
                        return JSON.parse(value).name;
                      } catch {
                        return null;
                      }
                    }),
                  ),
                  ...formData.getAll("s3VideoNames"),
                  ...formData.getAll("metaImageNames"),
                  ...formData.getAll("metaVideoNames"),
                ].filter(Boolean);
                const unmatchedReady = [...readyNames];
                const missingNames = group.map(groupFileName).filter((name) => {
                  const readyIndex = unmatchedReady.indexOf(name);
                  if (readyIndex === -1) return true;
                  unmatchedReady.splice(readyIndex, 1);
                  return false;
                });
                const quote = (names) => names.map((name) => `"${name}"`).join(", ");
                const message =
                  `${missingNames.length ? quote(missingNames) : `${group.length - attachedMediaCount} file(s)`} didn't finish uploading, ` +
                  `so this placement customized ad wasn't created.` +
                  (readyNames.length ? ` Only ${quote(readyNames)} ${readyNames.length === 1 ? "was" : "were"} ready.` : "") +
                  " Retry this group (check your connection, and re-add the file if it still fails).";
                const skipped = Promise.reject(Object.assign(new Error(message), { response: { status: 400, data: { error: message } } }));
                skipped.catch(() => {}); // Handled when the job's results are collected.
                promises.push(skipped);
                promiseMetadata.push({ adSetId, adName: groupedAdNames[groupIndex], fileName: groupedAdNames[groupIndex], mediaKeys: [...getGroupFileIds(group)].map(String) });
                localIterationIndex++;
                return;
              }

              // Append placement customization fields
              appendPlacementCustomizationFields(formData, {
                enablePlacementCustomization,
                totalGroups: fileGroups.length,
                currentGroupIndex: groupIndex + 1,
                videoMetadata: groupVideoMetadata,
              });
              // Diagnostics only (the server logs it when the 2-4 asset check fails): the group's file IDs
              // as the form saw them, to compare with the files that actually reached the server.
              formData.append("diagnosticGroupFileIds", JSON.stringify(group));

              // Append shop destination
              appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);
              // Append has ungrouped files flag
              formData.append("hasUngroupedFiles", hasUngroupedFiles);
              queueCreateAdPromise(formData, { fileName: groupedAdNames[groupIndex], mediaKeys: [...getGroupFileIds(group)].map(String) });
              localIterationIndex++;
            });
          }

          // Process UNGROUPED files
          if (hasUngroupedFiles) {
            // Pre-compute ad names for all ungrouped files
            const ungroupedLocalFiles = files.filter(
              (file) =>
                (!file.isDraftAsset || !isVideoFile(file)) &&
                (!isVideoFile(file) || file.size <= S3_UPLOAD_THRESHOLD) &&
                !groupedFileIds.has(getFileId(file)),
            );
            const ungroupedDriveFiles = smallDriveFiles.filter((driveFile) => !groupedFileIds.has(driveFile.id));
            const ungroupedDropboxFiles = smallDropboxFiles.filter((dropboxFile) => !groupedFileIds.has(dropboxFile.dropboxId));
            const ungroupedFrameioFiles = smallFrameioFiles.filter((frameioFile) => !groupedFileIds.has(frameioFile.frameioId));
            const ungroupedOneDriveFiles = smallOneDriveFiles.filter((oneDriveFile) => !groupedFileIds.has(oneDriveFile.oneDriveId));
            const ungroupedS3Files = [...s3Results, ...s3DriveResults, ...s3DropboxResults, ...s3FrameioResults, ...s3OneDriveResults].filter(
              (s3File) =>
                !(
                  groupedFileIds.has(s3File.uniqueId) ||
                  groupedFileIds.has(s3File.id) ||
                  groupedFileIds.has(s3File.dropboxId) ||
                  groupedFileIds.has(s3File.frameioId) ||
                  groupedFileIds.has(s3File.oneDriveId)
                ),
            );

            // Pre-compute ad names
            const localFileAdNames = ungroupedLocalFiles.map((file, index) =>
              computeAdNameFromFormula(file, localIterationIndex + index, link[0], jobData.formData.adNameFormulaV2, adType),
            );

            localIterationIndex += ungroupedLocalFiles.length;

            const driveFileAdNames = ungroupedDriveFiles.map((driveFile, index) =>
              computeAdNameFromFormula(driveFile, localIterationIndex + index, link[0], jobData.formData.adNameFormulaV2, adType),
            );

            localIterationIndex += ungroupedDriveFiles.length;

            const dropboxFileAdNames = ungroupedDropboxFiles.map((dropboxFile, index) =>
              computeAdNameFromFormula(dropboxFile, localIterationIndex + index, link[0], jobData.formData.adNameFormulaV2, adType),
            );

            localIterationIndex += ungroupedDropboxFiles.length;

            const frameioFileAdNames = ungroupedFrameioFiles.map((frameioFile, index) =>
              computeAdNameFromFormula(frameioFile, localIterationIndex + index, link[0], jobData.formData.adNameFormulaV2, adType),
            );

            localIterationIndex += ungroupedFrameioFiles.length;

            const oneDriveFileAdNames = ungroupedOneDriveFiles.map((oneDriveFile, index) =>
              computeAdNameFromFormula(oneDriveFile, localIterationIndex + index, link[0], jobData.formData.adNameFormulaV2, adType),
            );

            localIterationIndex += ungroupedOneDriveFiles.length;

            const s3FileAdNames = ungroupedS3Files.map((s3File, index) =>
              computeAdNameFromFormula(s3File, localIterationIndex + index, link[0], jobData.formData.adNameFormulaV2, adType),
            );

            // Handle local files
            ungroupedLocalFiles.forEach((file, index) => {
              const formData = new FormData();

              // Append common fields
              appendCommonFields(formData, {
                adName: localFileAdNames[index],
                headlinesJSON: commonPrecomputed.headlinesJSON,
                descriptionsJSON: commonPrecomputed.descriptionsJSON,
                messagesJSON: commonPrecomputed.messagesJSON,
                selectedAdAccount,
                adSetId,
                pageId,
                instagramAccountId,
                linkJSON: commonPrecomputed.linkJSON,
                phoneNumber,
                usePhoneNumberField,
                cta,
                launchPaused,
                jobId: frontendJobId,
                selectedForm,
                isPartnershipAd,
                partnerIgAccountId,
                partnerFbPageId,
                partnershipIdentityMode,
                partnershipPrimaryIdentity,
                adScheduleStartTime,
                adScheduleEndTime,
              });

              // Append single image file
              appendSingleImageFile(formData, { file, thumbnail });

              // Append shop destination
              appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);
              queueCreateAdPromise(formData, { fileName: file.name, mediaKeys: getMediaRestoreKeys(file) });
            });

            // Handle small drive files
            ungroupedDriveFiles.forEach((driveFile, index) => {
              const formData = new FormData();

              // Append common fields
              appendCommonFields(formData, {
                adName: driveFileAdNames[index],
                headlinesJSON: commonPrecomputed.headlinesJSON,
                descriptionsJSON: commonPrecomputed.descriptionsJSON,
                messagesJSON: commonPrecomputed.messagesJSON,
                selectedAdAccount,
                adSetId,
                pageId,
                instagramAccountId,
                linkJSON: commonPrecomputed.linkJSON,
                phoneNumber,
                usePhoneNumberField,
                cta,
                launchPaused,
                jobId: frontendJobId,
                selectedForm,
                isPartnershipAd,
                partnerIgAccountId,
                partnerFbPageId,
                partnershipIdentityMode,
                partnershipPrimaryIdentity,
                adScheduleStartTime,
                adScheduleEndTime,
              });

              // Append single drive file
              appendSingleDriveFile(formData, driveFile);

              // Append shop destination
              appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);

              queueCreateAdPromise(formData, { fileName: driveFile.name, mediaKeys: getMediaRestoreKeys(driveFile) });
            });

            // Handle small dropbox files
            ungroupedDropboxFiles.forEach((dropboxFile, index) => {
              const formData = new FormData();

              appendCommonFields(formData, {
                adName: dropboxFileAdNames[index],
                headlinesJSON: commonPrecomputed.headlinesJSON,
                descriptionsJSON: commonPrecomputed.descriptionsJSON,
                messagesJSON: commonPrecomputed.messagesJSON,
                selectedAdAccount,
                adSetId,
                pageId,
                instagramAccountId,
                linkJSON: commonPrecomputed.linkJSON,
                phoneNumber,
                usePhoneNumberField,
                cta,
                launchPaused,
                jobId: frontendJobId,
                selectedForm,
                isPartnershipAd,
                partnerIgAccountId,
                partnerFbPageId,
                partnershipIdentityMode,
                partnershipPrimaryIdentity,
                adScheduleStartTime,
                adScheduleEndTime,
              });

              appendSingleDropboxFile(formData, dropboxFile);
              appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);

              queueCreateAdPromise(formData, { fileName: dropboxFile.name, mediaKeys: getMediaRestoreKeys(dropboxFile) });
            });

            // Handle Frame.io image files (videos go through ungroupedS3Files below)
            ungroupedFrameioFiles.forEach((frameioFile, index) => {
              const formData = new FormData();

              appendCommonFields(formData, {
                adName: frameioFileAdNames[index],
                headlinesJSON: commonPrecomputed.headlinesJSON,
                descriptionsJSON: commonPrecomputed.descriptionsJSON,
                messagesJSON: commonPrecomputed.messagesJSON,
                selectedAdAccount,
                adSetId,
                pageId,
                instagramAccountId,
                linkJSON: commonPrecomputed.linkJSON,
                phoneNumber,
                usePhoneNumberField,
                cta,
                launchPaused,
                jobId: frontendJobId,
                selectedForm,
                isPartnershipAd,
                partnerIgAccountId,
                partnerFbPageId,
                partnershipIdentityMode,
                partnershipPrimaryIdentity,
                adScheduleStartTime,
                adScheduleEndTime,
              });

              appendSingleFrameioFile(formData, frameioFile);
              appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);

              queueCreateAdPromise(formData, { fileName: frameioFile.name, mediaKeys: getMediaRestoreKeys(frameioFile) });
            });

            // Handle OneDrive image files (videos go through ungroupedS3Files below)
            ungroupedOneDriveFiles.forEach((oneDriveFile, index) => {
              const formData = new FormData();

              appendCommonFields(formData, {
                adName: oneDriveFileAdNames[index],
                headlinesJSON: commonPrecomputed.headlinesJSON,
                descriptionsJSON: commonPrecomputed.descriptionsJSON,
                messagesJSON: commonPrecomputed.messagesJSON,
                selectedAdAccount,
                adSetId,
                pageId,
                instagramAccountId,
                linkJSON: commonPrecomputed.linkJSON,
                phoneNumber,
                usePhoneNumberField,
                cta,
                launchPaused,
                jobId: frontendJobId,
                selectedForm,
                isPartnershipAd,
                partnerIgAccountId,
                partnerFbPageId,
                partnershipIdentityMode,
                partnershipPrimaryIdentity,
                adScheduleStartTime,
                adScheduleEndTime,
              });

              appendSingleOneDriveFile(formData, oneDriveFile);
              appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);

              queueCreateAdPromise(formData, { fileName: oneDriveFile.name, mediaKeys: getMediaRestoreKeys(oneDriveFile) });
            });

            // Handle S3 uploaded files
            ungroupedS3Files.forEach((s3File, index) => {
              const formData = new FormData();

              // Append common fields
              appendCommonFields(formData, {
                adName: s3FileAdNames[index],
                headlinesJSON: commonPrecomputed.headlinesJSON,
                descriptionsJSON: commonPrecomputed.descriptionsJSON,
                messagesJSON: commonPrecomputed.messagesJSON,
                selectedAdAccount,
                adSetId,
                pageId,
                instagramAccountId,
                linkJSON: commonPrecomputed.linkJSON,
                phoneNumber,
                usePhoneNumberField,
                cta,
                launchPaused,
                jobId: frontendJobId,
                selectedForm,
                isPartnershipAd,
                partnerIgAccountId,
                partnerFbPageId,
                partnershipIdentityMode,
                partnershipPrimaryIdentity,
                adScheduleStartTime,
                adScheduleEndTime,
              });

              // Append single S3 file
              appendSingleS3File(formData, s3File);

              // Append shop destination
              appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);

              queueCreateAdPromise(formData, { fileName: s3File.name || s3File.originalName || "S3 Video", mediaKeys: getMediaRestoreKeys(s3File) });
            });

            // Handle Meta library imported files
            // Handle Meta library imported files - ONLY ungrouped ones
            const metaImages = (importedFiles || []).filter((f) => f.type === "image" && !groupedFileIds.has(f.hash));
            const metaVideos = (importedFiles || []).filter((f) => f.type === "video" && !groupedFileIds.has(f.id));

            // Pre-compute ad names for meta files
            const metaImageAdNames = metaImages.map((file, index) =>
              computeAdNameFromFormula({ name: file.name }, localIterationIndex + index, link[0], jobData.formData.adNameFormulaV2, adType),
            );

            localIterationIndex += metaImages.length;

            const metaVideoAdNames = metaVideos.map((file, index) =>
              computeAdNameFromFormula({ name: file.name }, localIterationIndex + index, link[0], jobData.formData.adNameFormulaV2, adType),
            );

            // Handle Meta library images
            metaImages.forEach((metaFile, index) => {
              const formData = new FormData();

              appendCommonFields(formData, {
                adName: metaImageAdNames[index],
                headlinesJSON: commonPrecomputed.headlinesJSON,
                descriptionsJSON: commonPrecomputed.descriptionsJSON,
                messagesJSON: commonPrecomputed.messagesJSON,
                selectedAdAccount,
                adSetId,
                pageId,
                instagramAccountId,
                linkJSON: commonPrecomputed.linkJSON,
                phoneNumber,
                usePhoneNumberField,
                cta,
                launchPaused,
                jobId: frontendJobId,
                selectedForm,
                isPartnershipAd,
                partnerIgAccountId,
                partnerFbPageId,
                partnershipIdentityMode,
                partnershipPrimaryIdentity,
                adScheduleStartTime,
                adScheduleEndTime,
              });

              appendMetaImageFile(formData, metaFile);
              appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);

              queueCreateAdPromise(formData, { fileName: metaFile.name, mediaKeys: getMediaRestoreKeys(metaFile) });
            });

            // Handle Meta library videos
            metaVideos.forEach((metaFile, index) => {
              const formData = new FormData();

              appendCommonFields(formData, {
                adName: metaVideoAdNames[index],
                headlinesJSON: commonPrecomputed.headlinesJSON,
                descriptionsJSON: commonPrecomputed.descriptionsJSON,
                messagesJSON: commonPrecomputed.messagesJSON,
                selectedAdAccount,
                adSetId,
                pageId,
                instagramAccountId,
                linkJSON: commonPrecomputed.linkJSON,
                phoneNumber,
                usePhoneNumberField,
                cta,
                launchPaused,
                jobId: frontendJobId,
                selectedForm,
                isPartnershipAd,
                partnerIgAccountId,
                partnerFbPageId,
                partnershipIdentityMode,
                partnershipPrimaryIdentity,
                adScheduleStartTime,
                adScheduleEndTime,
              });

              appendMetaVideoFile(formData, metaFile);
              appendShopDestination(formData, selectedShopDestination, selectedShopDestinationType, showShopDestinationSelector);

              queueCreateAdPromise(formData, { fileName: metaFile.name, mediaKeys: getMediaRestoreKeys(metaFile) });
            });
          }
        });
      }

      if (promises.length === 0) {
        setIsLoading(false);
        throw new Error("All your files failed to upload or import. Please retry; for cloud files, reconnect the source if the issue continues.");
      }

      setLiveProgress({ completed: 0, succeeded: 0, failed: 0, total: promises.length, errors: [] });

      try {
        setJobId(frontendJobId);
        // Small delay to let SSE connect
        await new Promise((resolve) => setTimeout(resolve, 100));
        // const responses = await Promise.allSettled(trackedPromises); // 🆕 Changed from promises to trackedPromises

        const responses = new Array(promises.length);

        const trackedPromises = promises.map((promise, index) =>
          promise
            .then((result) => {
              // 1. Update Live Counter
              setLiveProgress((prev) => ({
                ...prev,
                completed: prev.completed + 1,
                succeeded: prev.succeeded + 1,
              }));

              // 2. Record Success explicitly
              responses[index] = { status: "fulfilled", value: result };
              return result;
            })
            .catch((error) => {
              // Check if this is a cancellation (frontend abort or backend 499)
              const isCancellation =
                axios.isCancel(error) || error.name === "AbortError" || error.response?.status === 499 || error.response?.data?.cancelled;

              if (isCancellation) {
                setLiveProgress((prev) => ({
                  ...prev,
                  completed: prev.completed + 1,
                  // Don't increment failed — this was user-initiated
                }));
                responses[index] = { status: "cancelled" };
                return null;
              }

              // Real error — existing logic
              // Transport failure (no HTTP response, or connection reset): the
              // request may have reached Meta and created the ad even though we
              // never got a reply. Never auto-retried — tell the user to verify.
              const isConnectionLoss = !error.response || error.code === "ECONNRESET" || error.code === "ERR_NETWORK";

              let errorMsg = "Unknown error";
              if (isConnectionLoss) {
                errorMsg =
                  "Connection to Meta dropped, so this ad couldn't be confirmed. It may still have been created — check Ads Manager for your ad count before retrying.";
              } else if (error.response?.data?.error) {
                errorMsg = explainAdError(error.response.data.error);
              } else if (error.response?.data) {
                errorMsg = error.response.data;
              } else if (error.message) {
                errorMsg = error.message;
              }

              setLiveProgress((prev) => ({
                ...prev,
                completed: prev.completed + 1,
                failed: prev.failed + 1,
                errors: [
                  ...prev.errors,
                  {
                    adName: promiseMetadata[index]?.adName || null,
                    fileName: promiseMetadata[index]?.fileName || null,
                    error: errorMsg,
                  },
                ],
              }));

              responses[index] = { status: "rejected", reason: error };
              return null;
            }),
        );

        // We use Promise.all because we are catching rejections internally in trackedPromises
        await Promise.all(trackedPromises);

        const successCount = responses.filter((r) => r.status === "fulfilled").length;
        const failureCount = responses.filter((r) => r.status === "rejected").length;
        const totalCount = responses.length;
        const successfulAdCountsByAdSet = responses.reduce((acc, response, index) => {
          if (response?.status !== "fulfilled") {
            return acc;
          }

          const adSetId = promiseMetadata[index]?.adSetId;
          if (!adSetId) {
            return acc;
          }

          acc[adSetId] = (acc[adSetId] || 0) + 1;
          return acc;
        }, {});
        const successfulAdNames = responses
          .map((response, index) => ({ response, meta: promiseMetadata[index] }))
          .filter(({ response }) => response?.status === "fulfilled")
          .map(({ meta }) => meta?.adName || meta?.fileName)
          .filter(Boolean);
        responses.forEach((response, index) => {
          if (response?.status !== "fulfilled") return;
          (promiseMetadata[index]?.draftMediaRefs || []).forEach((media) => {
            const cleanupKey = JSON.stringify([media.draftAdAccountId, media.draftId, media.draftMediaId]);
            pendingDraftMediaCleanupRef.current.set(cleanupKey, media);
          });
        });

        if (Object.keys(successfulAdCountsByAdSet).length > 0) {
          onAdSetCountsCreated?.(successfulAdCountsByAdSet);
        }

        const errorMessages = responses
          .map((r, index) => ({ response: r, meta: promiseMetadata[index] }))
          .filter(({ response }) => response.status === "rejected")
          .map(({ response, meta }) => {
            let errorMsg = "Unknown error";
            if (response.reason?.response?.data?.error) {
              errorMsg = explainAdError(response.reason.response.data.error);
            } else if (response.reason?.response?.data) {
              errorMsg = response.reason.response.data;
            } else if (response.reason?.message) {
              errorMsg = response.reason.message;
            }
            return {
              adName: meta?.adName || null,
              fileName: meta?.fileName || null,
              error: errorMsg,
              errorCode: response.reason?.response?.data?.errorCode || null,
            };
          });
        const requiresMetaAction = errorMessages.some((item) => item.errorCode === META_AD_CREATION_ACTION_REQUIRED);
        // Which ad set + media each ad used, split by outcome, so "Restore to form"
        // on a partial success brings back only what failed.
        const restoreScope = promiseMetadata.reduce(
          (scope, meta, index) => {
            const entry = { adSetId: meta?.adSetId ? String(meta.adSetId) : "", mediaKeys: meta?.mediaKeys || [] };
            scope[responses[index]?.status === "fulfilled" ? "succeeded" : "failed"].push(entry);
            return scope;
          },
          { succeeded: [], failed: [] },
        );

        let jobStatus = "complete";
        let jobMessage = "All ads created successfully!";

        if (signal.aborted) {
          // User cancelled — determine what actually happened
          if (successCount === 0 && failureCount === 0) {
            jobStatus = "cancelled";
            jobMessage = "Job cancelled. Some Ads might still have been made.";
          } else if (successCount === totalCount) {
            // Everything finished before cancel propagated
            jobStatus = "complete";
            jobMessage = `All ${totalCount} ads were created before cancellation took effect.`;
          } else if (successCount > 0) {
            jobStatus = "partial-success";
            jobMessage = `Cancelled. ${successCount} of ${totalCount} ads were already created. This count could be inaccurate.`;
          } else {
            // Only failures and cancellations, no successes
            jobStatus = "cancelled";
            jobMessage = "Job cancelled Some Ads might still have been made..";
          }
        } else {
          // Normal (non-cancelled) completion
          if (failureCount > 0 && successCount > 0) {
            jobStatus = "partial-success";
            jobMessage = requiresMetaAction
              ? META_ACTION_REQUIRED_MESSAGE
              : `${successCount} of ${totalCount} ads created. ${failureCount} failed.`;
          } else if (failureCount === totalCount) {
            jobStatus = "error";
            const firstError = responses.find((r) => r.status === "rejected");
            let errorMsg = "Unknown error";
            if (firstError?.reason?.response?.data?.error) {
              errorMsg = explainAdError(firstError.reason.response.data.error);
            } else if (firstError?.reason?.response?.data) {
              errorMsg = firstError.reason.response.data;
            } else if (firstError?.reason?.message) {
              errorMsg = firstError.reason.message;
            }
            jobMessage = `${errorMsg}`;
          }
        }

        try {
          await axios.post(
            `${API_BASE_URL}/auth/complete-job`,
            {
              jobId: frontendJobId,
              status: jobStatus,
              message: jobMessage,
              successCount,
              failureCount,
              totalCount,
              errorMessages,
              successfulAdNames,
              selectedAdSets,
              selectedAdAccount,
              selectedTemplate,
            },
            {
              withCredentials: true,
              timeout: 5000,
            },
          );
        } catch (completeError) {
          console.warn("Failed to update progress tracker");
        }

        return {
          status: jobStatus,
          message: jobMessage,
          metaData: { successCount, failureCount, totalCount, errorMessages, successfulAdNames, restoreScope },
        };
      } catch (error) {
        console.error("Unexpected error:", error);
        throw error;
      }
    } catch (error) {
      // If user cancelled, don't treat as an error
      if (error.name === "AbortError" || axios.isCancel(error)) {
        // Notify backend to mark job as cancelled
        try {
          await axios.post(
            `${API_BASE_URL}/auth/cancel-job`,
            { jobId: currentJobIdRef.current || jobId || currentJob?.id },
            { withCredentials: true, timeout: 3000 },
          );
        } catch (e) {
          /* best-effort */
        }
        throw error; // Let the queue starter clear this job if SSE never existed.
      }

      let errorMessage = "Unknown error occurred";

      if (typeof error.response?.data === "string") {
        errorMessage = error.response.data;
      } else if (error.response?.data?.error?.code === 2 && error.response?.data?.error?.is_transient) {
        errorMessage = "Facebook's server had a temporary issue. Please try again in a few seconds.";
      } else if (error.response?.data?.error?.message) {
        errorMessage = error.response.data.error.message;
      } else if (error.message) {
        errorMessage = error.message;
      }

      console.log("❌ handleCreateAd catch:", error.message);
      throw new Error(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const clearQueuedMedia = () => {
    setFiles([]);
    setDriveFiles([]);
    setDropboxFiles([]);
    setFrameioFiles([]);
    setOneDriveFiles?.([]);
    setVideoThumbs({});
    setThumbnail(null);
    setFileGroups([]);
    setEnablePlacementCustomization(false);
    setImportedPosts([]);
    setImportedFiles([]);
    setSelectedIgOrganicPosts([]);
    setFileVariantMap({});
    setGroupVariantMap({});
    setPostVariantMap({});
    setSelectedFiles(new Set());
  };

  const handleSaveDraft = async (targetDraft = null, { copyPreviewLink = false } = {}) => {
    const trimmedName = targetDraft?.name || draftName.trim();
    if (!targetDraft && !trimmedName) {
      toast.error("Enter a draft name");
      return;
    }
    if (!selectedAdAccount) {
      toast.error("Select an ad account before saving a draft");
      return;
    }
    // React state does not disable the buttons until the next render. The ref
    // closes the small window where Enter + click or a rapid double-click could
    // start two competing saves.
    if (draftSaveAbortControllerRef.current) return;
    const controller = new AbortController();
    draftSaveAbortControllerRef.current = controller;
    if (copyPreviewLink) setFailedPreviewUrl("");
    setDraftSaveMode(copyPreviewLink ? "preview" : targetDraft ? "update" : "save");
    setSavingDraft(true);
    setDraftSaveProgress({
      value: 0,
      message: copyPreviewLink ? "Preparing preview..." : targetDraft ? `Updating ${targetDraft.name}...` : "Preparing draft...",
    });
    let draftSaved = false;
    let previewCopyFailed = false;
    try {
      const resolvedAdName = computeAdNameFromFormula(adNamePreviewFile, 0, link[0], null, adType);
      const creativeSourceFiles = [
        ...files,
        ...driveFiles.map((file) => ({ ...file, isDrive: true })),
        ...dropboxFiles.map((file) => ({ ...file, isDropbox: true })),
        ...frameioFiles.map((file) => ({ ...file, isFrameio: true })),
        ...oneDriveFiles.map((file) => ({ ...file, isOneDrive: true })),
        ...importedFiles.map((file) => ({ ...file, isMetaLibrary: true })),
        ...importedPosts
          .filter((post) => post.image_url)
          .map((post) => ({
            ...post,
            name: post.ad_name || post.name || "Existing ad",
            type: "image/jpeg",
            draftKey: `post:${post.id}`,
          })),
        ...selectedIgOrganicPosts
          .filter((post) => post.image_url || post.previewUrl || post.thumbnail_url || post.media_url)
          .map((post) => ({
            ...post,
            name: post.caption || "Instagram post",
            type: "image/jpeg",
            draftKey: `igpost:${post.source_instagram_media_id}`,
          })),
      ];
      const uniqueCreativeSources = Array.from(
        new Map(creativeSourceFiles.map((file) => [String(getDraftCreativeKey(file) || ""), file]).filter(([key]) => key)).entries(),
      );
      const creativeFileByKey = new Map(uniqueCreativeSources);
      const groupedCreativeKeys = new Set(fileGroups.flatMap(getGroupFileIds).map(String));
      const orderedVariants = [
        variants.find((variant) => variant.id === "default"),
        ...variants.filter((variant) => variant.id !== "default"),
      ].filter(Boolean);
      const creativeAdNames = Object.fromEntries(
        orderedVariants.map((variant) => {
          const snapshot = getVariantState(variant.id) || {};
          const names = { groups: {}, files: {} };
          let iterationIndex = 0;
          const formula = {
            ...(snapshot.adNameFormulaV2 || {}),
            selectedTemplate: snapshot.selectedTemplate || "",
            adSetNameContext: snapshot.duplicateAdSet
              ? (snapshot.newAdSetName || "").trim()
              : (snapshot.adSets || adSets).find(
                (entry) => String(entry.id) === String((snapshot.selectedAdSets || [])[0]),
              )?.name || "",
          };
          const destination = snapshot.link?.[0] || "";

          fileGroups.forEach((group, groupIndex) => {
            const groupKey = Array.isArray(group) || !group?.id ? `group-${groupIndex}` : String(group.id);
            const assignedVariant = Array.isArray(group) || !group?.id ? "default" : groupVariantMap[group.id] || "default";
            if (assignedVariant !== variant.id) return;
            const firstFile = getGroupFileIds(group)
              .map((key) => creativeFileByKey.get(String(key)))
              .find(Boolean);
            names.groups[groupKey] = computeAdNameFromFormula(firstFile, iterationIndex, destination, formula, adType);
            iterationIndex += 1;
          });

          uniqueCreativeSources.forEach(([originalKey, file]) => {
            if (groupedCreativeKeys.has(originalKey)) return;
            const assignmentMap = originalKey.startsWith("post:") || originalKey.startsWith("igpost:") ? postVariantMap : fileVariantMap;
            const assignedVariant = uniqueCreativeSources.length <= 1 ? variant.id : assignmentMap[originalKey] || "default";
            if (assignedVariant !== variant.id) return;
            names.files[originalKey] = computeAdNameFromFormula(file, iterationIndex, destination, formula, adType);
            iterationIndex += 1;
          });
          return [variant.id, names];
        }),
      );
      setAdName((current) => (current === resolvedAdName ? current : resolvedAdName));
      const savedDraft = await onSaveDraft(trimmedName, {
        resolvedAdName,
        creativeAdNames,
        targetDraft,
        signal: controller.signal,
        onProgress: setDraftSaveProgress,
      });
      draftSaved = true;
      if (!targetDraft) setDraftName("");

      if (copyPreviewLink) {
        setDraftSaveProgress({ value: 100, message: "Creating preview link..." });
        const previewUrl = await createDraftShareUrl({
          draftId: savedDraft.id,
          adAccountId: selectedAdAccount,
        });
        try {
          await navigator.clipboard.writeText(previewUrl);
        } catch (copyError) {
          console.warn("Automatic preview link copy failed:", copyError);
          setFailedPreviewUrl(previewUrl);
          previewCopyFailed = true;
        }
      }

      setDraftUpdateMenuOpen(false);
      setDraftMenuOpen(false);
      if (previewCopyFailed) return;
      toast.success(copyPreviewLink ? "Preview link copied" : targetDraft ? `“${targetDraft.name}” updated` : "Draft saved");
    } catch (error) {
      if (controller.signal.aborted) {
        toast.info(targetDraft ? "Draft update cancelled" : "Draft save cancelled");
      } else if (copyPreviewLink && draftSaved) {
        setDraftUpdateMenuOpen(false);
        setDraftMenuOpen(false);
        toast.error(`Draft saved, but the preview link could not be copied${error.message ? `: ${error.message}` : "."}`);
      } else if (error?.name === "AbortError") {
        console.error("Draft save was interrupted without a user cancellation", error);
        toast.error(
          targetDraft
            ? "Draft update was interrupted. Check your connection and try again."
            : "Draft save was interrupted. Check your connection and try again.",
        );
      } else {
        toast.error(error.message || (targetDraft ? "Failed to update draft" : "Failed to save draft"));
      }
    } finally {
      if (draftSaveAbortControllerRef.current === controller) {
        draftSaveAbortControllerRef.current = null;
      }
      setSavingDraft(false);
      setDraftSaveProgress({ value: 0, message: "" });
    }
  };

  const handleRetryPreviewCopy = async () => {
    if (!failedPreviewUrl) return;

    try {
      await navigator.clipboard.writeText(failedPreviewUrl);
      setFailedPreviewUrl("");
      toast.success("Preview link copied");
    } catch (error) {
      toast.error(`Could not copy the preview link${error?.message ? `: ${error.message}` : "."}`);
    }
  };

  const loadDraftUpdateOptions = async () => {
    if (!selectedAdAccount) {
      setDraftUpdateOptions([]);
      return;
    }
    setDraftUpdateOptions([]);
    setLoadingDraftUpdateOptions(true);
    try {
      setDraftUpdateOptions(await listDrafts(selectedAdAccount));
    } catch (error) {
      toast.error(error.message || "Failed to load drafts");
      setDraftUpdateOptions([]);
    } finally {
      setLoadingDraftUpdateOptions(false);
    }
  };

  const handleDraftUpdateMenuChange = (nextOpen) => {
    if (savingDraft) return;
    setDraftUpdateMenuOpen(nextOpen && draftUpdateOptions.length > 0);
  };

  const handleCancelDraftSave = () => {
    if (!draftSaveAbortControllerRef.current) return;
    setDraftSaveProgress((current) => ({ ...current, message: "Cancelling draft save..." }));
    draftSaveAbortControllerRef.current.abort();
  };

  const handleQueueJob = async (e) => {
    e.preventDefault();

    if (queueingJobsRef.current) {
      return;
    }

    if (
      !isCatalogueAd &&
      files.length === 0 &&
      driveFiles.length === 0 &&
      dropboxFiles.length === 0 &&
      frameioFiles.length === 0 &&
      oneDriveFiles.length === 0 &&
      importedPosts.length === 0 &&
      importedFiles.length === 0 &&
      selectedIgOrganicPosts.length === 0 &&
      activePartnershipCodes.length === 0
    ) {
      toast.error("Please upload at least one file");
      return;
    }

    const orderedVariants = [variants.find((variant) => variant.id === "default"), ...variants.filter((variant) => variant.id !== "default")].filter(
      Boolean,
    );

    const newJobs = [];

    for (const variant of orderedVariants) {
      const job = captureFormDataAsJob(variant.id);
      if (!job || job.adCount === 0 || (!hasMediaInFormData(job.formData) && getPartnershipAdCodes(job.formData).length === 0)) {
        continue;
      }

      if ((job.formData.selectedAdSets || []).length === 0 && !job.formData.duplicateAdSet) {
        toast.error(`${variant.name}: please select at least one ad set`);
        return;
      }

      if (job.formData.duplicateAdSet && (job.formData.newAdSetName || "").length > 400) {
        toast.error(`${variant.name}: new ad set names must be 400 characters or fewer.`);
        return;
      }

      if (!job.formData.selectedAdAccount) {
        toast.error(`${variant.name}: please select an ad account`);
        return;
      }

      if (!job.formData.pageId && !isDuplicationMode) {
        toast.error(`${variant.name}: please select a Facebook page`);
        return;
      }

      const jobAdSetTimingIssue = getAdSetTimingIssue(job.formData);
      if (jobAdSetTimingIssue) {
        toast.error(`${variant.name}: ${jobAdSetTimingIssue.message}`);
        return;
      }

      newJobs.push(job);
    }

    if (newJobs.length === 0) {
      toast.error("No variants have files assigned. Nothing to publish.");
      return;
    }

    const extraLandingPageUrls = IS_STAGING && testMultipleLps ? extraLandingPages.map((entry) => entry.url.trim()).filter(Boolean) : [];
    if (IS_STAGING && testMultipleLps) {
      if (extraLandingPageUrls.length === 0) {
        toast.error("Add at least one more landing page, or turn off Test multiple LPs");
        return;
      }
      const invalidLandingPage = extraLandingPageUrls.find((url) => !isValidDomainLink(url));
      if (invalidLandingPage) {
        toast.error(`${invalidLandingPage} is not a valid URL`);
        return;
      }
    }

    const shouldShowVariantLabel = newJobs.some((job) => job.variantId !== "default");
    // One in-memory copy of the whole form per batch, shared by its jobs, so a failed
    // job (or a fully failed batch) can be restored with every variant and its media.
    const batchId = uuidv4();
    const batchSnapshot = captureBatchSnapshot
      ? {
        ...captureBatchSnapshot(),
        formExtras: {
          importedPostAdNames: { ...importedPostAdNames },
          promoCodeAutoDetect,
          whatsAppWelcomeMessage,
          testMultipleLps,
          extraLandingPages: extraLandingPages.map((entry) => ({ ...entry })),
        },
      }
      : null;
    const queuedJobs = newJobs.map((job) => {
      // Extra landing pages only apply to a single website link (not per-card carousel links).
      const jobExtraLandingPages =
        !isCatalogueAd && job.formData.destinationType === "website" && job.formData.link?.length === 1 ? extraLandingPageUrls : [];
      return {
        ...job,
        batchId,
        batchJobCount: newJobs.length,
        batchSnapshot,
        adCount: job.adCount * (1 + jobExtraLandingPages.length),
        showVariantLabel: shouldShowVariantLabel,
        formData: {
          ...job.formData, promoCodeAutoDetect: supportsPromoCode && promoCodeAutoDetect, extraLandingPages: jobExtraLandingPages,
          whatsAppWelcomeMessage: isWhatsAppDestination ? whatsAppWelcomeMessage.trim() : "",
        },
      };
    });

    // All form/media snapshots above are captured before any network request.
    const prepareSharedAdSet = shareNewAdSet && variants.length > 1 && queuedJobs.some((job) => job.formData.duplicateAdSet);
    const defaultSnapshot = getVariantState("default");
    queueingJobsRef.current = true;
    setIsQueueingJobs(true);

    try {
      // A preparation entry holds the captured batch until its shared target is
      // ready. It uses the same queue, cancellation and error UI as ad jobs.
      const jobsToQueue = prepareSharedAdSet ? [{
        id: uuidv4(),
        kind: "shared-ad-set",
        createdAt: Date.now(),
        batchId,
        batchSnapshot,
        jobs: queuedJobs,
        defaultSnapshot: structuredClone(defaultSnapshot),
      }] : queuedJobs;
      setJobQueue((previous) => [...previous, ...jobsToQueue]);
      setHasStartedAnyJob(true);
      setIsJobTrackerExpanded(true);

      if (!preserveMedia) {
        try {
          await onBeforeMediaClear?.();
        } catch (error) {
          console.error("Failed to launch media preview animation:", error);
        }

        clearQueuedMedia();
      }
    } catch (error) {
      const apiError = error.response?.data?.error;
      toast.error(typeof apiError === "string" ? apiError : apiError?.message || error.message || "Unable to prepare the shared ad set.");
    } finally {
      queueingJobsRef.current = false;
      setIsQueueingJobs(false);
    }
  };

  const populatedVariantSummaries = variants
    .map((variant) => ({
      id: variant.id,
      name: variant.name,
      count: countFilesForVariant(variant.id),
    }))
    .filter((variant) => variant.count > 0);
  const hasConfiguredFormSplits = populatedVariantSummaries.some((variant) => variant.id !== "default");
  const shouldScrollVariantPicker = variants.length > 5;
  const formatQueuedJobLabel = (job, prefix) => {
    if (job.kind === "shared-ad-set") {
      return `${prefix === "Posting" ? "Creating" : prefix + ": create"} shared ad set “${job.defaultSnapshot.newAdSetName || "New ad set"}” · ${job.jobs.length} variants`;
    }
    const summary = `${job.adCount} ad${job.adCount !== 1 ? "s" : ""} to ${job.formData.adSetDisplayName}`;
    return job.showVariantLabel && job.variantName ? `${prefix} ${job.variantName}: ${summary}` : `${prefix} ${summary}`;
  };

  const isPageMissing = !pageId && !isDuplicationMode;
  const variantsToValidate = populatedVariantSummaries.length > 0 ? populatedVariantSummaries : [{ id: activeVariantId }];
  const adSetTimingIssue = variantsToValidate.reduce((issue, variant) => {
    if (issue) return issue;
    const variantState = getVariantState(variant.id);
    return variantState ? getAdSetTimingIssue(variantState) : null;
  }, null);
  // Missing ad set is pulled out of the bundled blocking flag below so we can
  // surface a dedicated message only when it's the sole remaining issue.
  const isAdSetMissing = variants.length <= 1 && selectedAdSets.length === 0 && !duplicateAdSet;
  const hasPublishBlockingIssueBeforePage =
    variants.length > 1
      ? !isLoggedIn ||
      (!isCatalogueAd &&
        files.length === 0 &&
        driveFiles.length === 0 &&
        dropboxFiles.length === 0 &&
        frameioFiles.length === 0 &&
        oneDriveFiles.length === 0 &&
        importedPosts.length === 0 &&
        importedFiles.length === 0 &&
        selectedIgOrganicPosts.length === 0 &&
        activePartnershipCodes.length === 0) ||
      hasCatalogueInvalidMedia ||
      selectedFiles.size > 0 ||
      (!isCarouselAd && hasDuplicates)
      : !isLoggedIn ||
      (!isCatalogueAd &&
        files.length === 0 &&
        driveFiles.length === 0 &&
        dropboxFiles.length === 0 &&
        frameioFiles.length === 0 &&
        oneDriveFiles.length === 0 &&
        importedPosts.length === 0 &&
        importedFiles.length === 0 &&
        selectedIgOrganicPosts.length === 0 &&
        activePartnershipCodes.length === 0) ||
      (duplicateAdSet && (!newAdSetName || newAdSetName.trim() === "")) ||
      (adType === "carousel" && files.length + driveFiles.length + importedFiles.length + dropboxFiles.length + frameioFiles.length + oneDriveFiles.length < 2) ||
      (isFlexLikeAdType &&
        fileGroups.length === 0 &&
        files.length + driveFiles.length + importedFiles.length + dropboxFiles.length + frameioFiles.length + oneDriveFiles.length > 10) ||
      (isCatalogueAd && !hasCatalogueEligibleAdSets) ||
      hasCatalogueInvalidMedia ||
      (showShopDestinationSelector && !selectedShopDestination) ||
      isMissingDestinationValue ||
      selectedFiles.size > 0 ||
      (shouldShowLeadFormSelector && !selectedForm) ||
      (!isCarouselAd && hasDuplicates);
  const hasOverlongAdSetName = variantsToValidate.some((variant) => {
    const snapshot = getVariantState(variant.id);
    return snapshot?.duplicateAdSet && (snapshot.newAdSetName || "").length > 400;
  });
  const publishDisabled = hasOverlongAdSetName || hasOverlongHeadlines || hasOverlongCarouselHeadlines || hasPublishBlockingIssueBeforePage || isAdSetMissing || isPageMissing || Boolean(adSetTimingIssue) || isFacebookShareLink;

  const showImportedPostMode = isDuplicationMode && importedPosts.length > 0;
  const importedSafeIndex = showImportedPostMode ? Math.min(activeImportedPostIndex, importedPosts.length - 1) : 0;
  const importedActivePost = showImportedPostMode ? importedPosts[importedSafeIndex] : null;
  const importedActiveKey = importedActivePost ? getImportedPostKey(importedActivePost) : "";
  const importedActiveValue = importedActivePost
    ? importedPostAdNames[importedActiveKey] !== undefined
      ? importedPostAdNames[importedActiveKey]
      : importedActivePost.ad_name || ""
    : "";
  const handleImportedPostNameChange = (value) => {
    if (!importedActivePost) return;
    setImportedPostAdNames((prev) => ({ ...prev, [importedActiveKey]: value }));
  };
  const hasMediaForAdPreview =
    files.length > 0 ||
    driveFiles.length > 0 ||
    dropboxFiles.length > 0 ||
    frameioFiles.length > 0 ||
    oneDriveFiles.length > 0 ||
    importedFiles.length > 0 ||
    importedPosts.length > 0 ||
    selectedIgOrganicPosts.length > 0;
  // Shortcuts into "Split Ad Data" (variants) from the fields people most often want to vary per ad.
  // Same rule as the media preview's Split Ad Data button: shown once media is added and before any split.
  const canStartVariantsFromForm =
    variants.length === 1 && hasMediaForAdPreview && !showImportedPostMode && typeof handleAddVariant === "function";
  const renderStartVariantsLink = (label, className = "") =>
    canStartVariantsFromForm ? (
      <button
        type="button"
        onClick={handleAddVariant}
        disabled={!isLoggedIn}
        className={cn(
          "shrink-0 whitespace-nowrap text-xs text-gray-700 underline decoration-dotted decoration-gray-500 underline-offset-[3px] transition hover:text-black disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
      >
        {label}
      </button>
    ) : null;
  const adNameSection = (
    <div id="adName" className="space-y-1">
      <Label htmlFor="adName" className="flex items-center justify-between w-full">
        <div className="flex items-center gap-2">
          {renderDiffMark("adNameFormulaV2")}
          <LabelIcon className="w-4 h-4" />
          Ad Name
        </div>
        {selectedAdAccount && !adAccountSettings?.adNameFormulaV2?.rawInput && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => navigate(`/settings?tab=adaccount&adAccount=${selectedAdAccount}`)}
            className="text-xs gap-1 px-3 pl-2 border-gray-300 rounded-2xl py-4.5 bg-zinc-800 text-white shadow hover:text-white hover:bg-zinc-900"
          >
            <CogIcon className="w-3 h-3 text-white" />
            Set Up Ad Name Formula
          </Button>
        )}
      </Label>

      <ReorderAdNameParts
        formulaInput={showImportedPostMode ? importedActiveValue : adNameFormulaV2?.rawInput || ""}
        onFormulaChange={showImportedPostMode ? handleImportedPostNameChange : (newRawInput) => setAdNameFormulaV2({ rawInput: newRawInput })}
        variant="home"
        customVariables={showImportedPostMode ? [] : adAccountSettings.customVariables || []}
        allowedVariableIds={showImportedPostMode ? ["dateDefault", "dateMonthName", "dateCustom", "iteration"] : null}
        showAdSetNameVariable={!showImportedPostMode && showAdSetNameVariable}
        postSwitcher={
          showImportedPostMode
            ? {
              currentIndex: importedSafeIndex,
              total: importedPosts.length,
              onPrev: () => setActiveImportedPostIndex((prev) => Math.max(0, prev - 1)),
              onNext: () => setActiveImportedPostIndex((prev) => Math.min(importedPosts.length - 1, prev + 1)),
            }
            : null
        }
      />

      {!showImportedPostMode && (
        <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <Label className="min-w-0 text-xs text-gray-500 [overflow-wrap:anywhere]">
            Ad Name Preview:{" "}
            {hasMediaForAdPreview
              ? computeAdNameFromFormula(adNamePreviewFile, 0, link[0], null, adType)
              : "Upload a file to see example"}
          </Label>
          {renderStartVariantsLink("Customize Ad Name per Ad", "ml-auto")}
        </div>
      )}
    </div>
  );

  return (
    <Card className=" !bg-white border border-gray-300 max-w-[calc(100vw-1rem)] shadow-[0_2px_4px_rgba(0,0,0,0.08)] rounded-3xl">
      {hasStartedAnyJob && (
        <div className="fixed bottom-4 right-4 z-50">
          {/* Collapsed State */}
          {!isJobTrackerExpanded && (
            <div
              className="bg-white rounded-3xl border border-gray-200/50 border-4 shadow-xl p-2 flex items-center gap-3 cursor-pointer transition-all duration-300 ease-in-out transform hover:scale-105"
              onClick={() => setIsJobTrackerExpanded(true)}
            >
              <div className="flex items-center gap-2">
                <RocketIcon2
                  alt="Rocket Icon"
                  className="!w-10 h-10 object-contain" // Image fills its container
                />
                <span className="font-medium text-sm">Job Queue</span>
              </div>
              <span className="bg-blue-100 text-blue-700 px-2 py-1 rounded-full text-xs font-semibold">
                {jobQueue.length + (currentJob && jobQueue.length === 0 ? 1 : 0)} Active
              </span>
              <ChevronDown className="h-4 w-4 text-gray-500 rotate-180" />
            </div>
          )}

          {/* Expanded State */}
          {isJobTrackerExpanded && (
            <div className="bg-white border border-gray-200/50 border-4 rounded-[20px] shadow-lg w-96 max-h-[600px] overflow-hidden flex flex-col transition-all duration-300 ease-in-out animate-in slide-in-from-bottom-2">
              {/* Header */}
              <div className="p-3 border-b border-gray-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {/* Fixed size container for the RocketIcon */}
                  <div className="w-12 h-12 flex-shrink-0">
                    <RocketIcon2
                      alt="Rocket Icon"
                      className="w-full h-full object-contain" // Image fills its container
                    />
                  </div>
                  <div className="flex flex-col">
                    <h3 className="font-semibold text-sm">Job Queue</h3>
                    <p className="text-sm font-medium text-gray-400">{jobQueue.length + (currentJob && jobQueue.length === 0 ? 1 : 0)} Active</p>
                  </div>
                </div>
                <button onClick={() => setIsJobTrackerExpanded(false)} className="text-gray-500 hover:text-gray-700">
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>

              {/* Jobs List */}
              <ScrollArea ref={jobListRef} className="flex-1 min-h-0" viewportClassName="max-h-[516px]">
                {/* Completed Jobs */}

                {completedJobs.map((job) => {
                  const successfulAdNames = Array.isArray(job.successfulAdNames) ? job.successfulAdNames.filter(Boolean) : [];
                  const requiresMetaAction = job.errorMessages?.some((item) => item.errorCode === META_AD_CREATION_ACTION_REQUIRED);

                  return (
                    <div key={job.id} className="p-3.5 border-b border-gray-100">
                      {/* Main job row */}
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0">
                          {job.status === "cancelled" ? (
                            <Ban className="w-6 h-6 text-orange-500" />
                          ) : job.status === "error" ? (
                            <CircleX className="w-6 h-6 text-red-500" />
                          ) : job.status === "partial-success" ? (
                            <PartialSuccess className="w-6 h-6" />
                          ) : job.status === "retry" ? (
                            <AlertTriangle className="w-6 h-6 text-orange-500" />
                          ) : (
                            <CheckIcon className="w-6 h-6" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0 overflow-hidden">
                          <p
                            style={{ overflowWrap: "anywhere" }}
                            className={`text-sm break-words ${job.status === "cancelled"
                              ? "text-orange-500"
                              : job.status === "error"
                                ? "text-red-600"
                                : job.status === "partial-success"
                                  ? "text-[#F0A000]"
                                  : job.status === "retry"
                                    ? "text-orange-600"
                                    : "text-gray-700"
                              }`}
                          >
                            {job.message}
                          </p>
                          {job.status === "cancelled" && job.totalCount > 0 && job.successCount > 0 && (
                            <div className="flex gap-2 mt-1.5">
                              <div className="flex items-center gap-1 px-2 py-0.5 bg-green-50 border border-green-200 rounded-lg">
                                <CheckIcon className="w-3 h-3 text-green-600" />
                                <span className="text-xs font-medium text-green-700">{job.successCount} created</span>
                              </div>
                              {job.failureCount > 0 && (
                                <div className="flex items-center gap-1 px-2 py-0.5 bg-red-50 border border-red-200 rounded-lg">
                                  <CircleX className="w-3 h-3 text-red-500" />
                                  <span className="text-xs font-medium text-red-600">{job.failureCount} failed</span>
                                </div>
                              )}
                            </div>
                          )}

                          {job.status === "retry" && <span className="block text-xs text-orange-500 mt-1">Reload page to try again.</span>}

                          {(job.status === "error" || job.status === "partial-success") && !job.errorMessages?.length && renderErrorSupportLink()}
                        </div>

                        <div className="flex items-center gap-1 flex-shrink-0 ml-2">
                          {job.status === "retry" && (
                            <button onClick={refreshPage} className="text-orange-600 hover:text-orange-800 p-1 rounded" title="Retry job">
                              <RotateCcw className="h-4 w-4" />
                            </button>
                          )}

                          {job.selectedAdSets && job.selectedAdSets.length > 0 && job.selectedAdAccount && (
                            <TooltipProvider delayDuration={0}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    onClick={() => {
                                      const account = adAccounts.find((a) => a.id === job.selectedAdAccount);
                                      const bizId = account?.business_id || "";
                                      const url = `https://adsmanager.facebook.com/adsmanager/manage/adsets/edit/standalone?${job.selectedAdAccount.replace("_", "=")}&selected_adset_ids=${job.selectedAdSets[0]}&business_id=${bizId}&global_scope_id=${bizId}`;
                                      window.open(url, "_blank");
                                    }}
                                    className="cursor-pointer text-gray-500 hover:text-blue-500 transition-colors p-1"
                                    aria-label="View in Ads Manager"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent
                                  side="left"
                                  align="start"
                                  className="max-w-[320px] rounded-xl border border-gray-200 bg-white p-3 text-xs text-gray-900 shadow-lg"
                                >
                                  <div className="space-y-2">
                                    <p className="font-semibold">{job.kind === "shared-ad-set" ? "View Shared Ad Set" : "View Ads Created"}</p>
                                    {successfulAdNames.length > 0 ? (
                                      <ul className="ml-3 list-disc space-y-1">
                                        {successfulAdNames.map((name, index) => (
                                          <CreatedAdName key={`${name}-${index}`} name={name} />
                                        ))}
                                      </ul>
                                    ) : (
                                      <p className="text-gray-500">{job.kind === "shared-ad-set" ? "Open the shared ad set in Ads Manager." : "Ad names unavailable"}</p>
                                    )}
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}

                          {job.sharedAdSetJob && job.batchSnapshot && (
                            <button type="button" title="Restore all variants to form"
                              className="text-gray-500 hover:text-blue-500 transition-colors p-1"
                              onClick={() => handleRetryJob(job)}>
                              <RotateCcw className="h-4 w-4" />
                            </button>
                          )}

                          {(job.status === "error" || job.status === "partial-success") && job.formData && job.batchSnapshot && (
                            <button
                              onClick={() => handleRetryJob(job)}
                              className="text-gray-500 hover:text-blue-500 transition-colors p-1"
                              title={getFullyFailedBatchJobs(job) && job.batchSnapshot.variants.length > 1 ? "Restore all variants to form" : "Restore to form"}
                            >
                              <RotateCcw className="h-4 w-4" />
                            </button>
                          )}

                          <button
                            onClick={() => setCompletedJobs((prev) => prev.filter((j) => j.id !== job.id))}
                            className="text-gray-400 hover:text-gray-600 p-1"
                            title="Remove job"
                          >
                            <CircleX className="h-4 w-4 text-gray-500" />
                          </button>
                        </div>
                      </div>

                      {requiresMetaAction && (
                        <div className="mt-3 ml-9 space-y-2">
                          <Button
                            type="button"
                            className="h-10 w-full rounded-xl bg-blue-600 text-white hover:bg-blue-700"
                            onClick={() => {
                              setMetaActionAdAccountId(job.selectedAdAccount || null);
                              setShowMetaActionHelp(true);
                            }}
                          >
                            How to continue
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="h-10 w-full rounded-xl border-gray-800 bg-transparent text-gray-900 hover:bg-gray-100 hover:text-gray-900"
                            onClick={showMessenger}
                          >
                            Chat with Support
                          </Button>
                        </div>
                      )}

                      {/* Error details (moved outside the flex row) */}
                      {(job.status === "partial-success" || job.status === "cancelled") && job.errorMessages?.length > 0 && (
                        <div className="mt-2 ml-9">
                          <details className="text-xs">
                            <summary className="cursor-pointer text-[#FF0000] font-medium">View error details</summary>
                            <div className="mt-2 ml-1 space-y-3">
                              {(() => {
                                const errorGroups = job.errorMessages.reduce((acc, item) => {
                                  const key = item.error;
                                  if (!acc[key]) acc[key] = { error: item.error, failedAds: [] };
                                  if (item.adName || item.fileName) {
                                    acc[key].failedAds.push({ adName: item.adName, fileName: item.fileName });
                                  }
                                  return acc;
                                }, {});

                                return Object.values(errorGroups).map((group, idx) => {
                                  const count = group.failedAds.length || 1;
                                  return (
                                    <div key={idx} className="border-l-2 border-[#FF0000]/40 pl-2">
                                      <div className="text-[#FF0000] font-medium flex items-start gap-1.5">
                                        <span className="flex-1">{group.error}</span>
                                        <span className="shrink-0 px-1.5 rounded bg-[#FF0000]/10 text-[#FF0000]">
                                          {count} {count === 1 ? "ad" : "ads"}
                                        </span>
                                      </div>
                                      {group.failedAds.length > 0 && (
                                        <ul className="mt-1.5 ml-3 list-disc space-y-1">
                                          {group.failedAds.map((failedAd, i) => (
                                            <ErrorFileName key={i} adName={failedAd.adName} fileName={failedAd.fileName} />
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                  );
                                });
                              })()}
                            </div>
                          </details>
                          {(job.status === "partial-success" || job.status === "error") && !requiresMetaAction && renderErrorSupportLink()}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Current Job */}
                {currentJob && (
                  <div className="p-3.5 border-b border-gray-100">
                    <div className="flex items-center gap-3 mb-2.5">
                      <div className="flex-shrink-0">
                        <UploadIcon className="w-6 h-6" />
                      </div>
                      <p className="flex-1 text-sm font-medium text-gray-700 break-all">{formatQueuedJobLabel(currentJob, "Posting")}</p>
                      <span className="text-sm font-semibold text-gray-900">{Math.round(progress || trackedProgress)}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 bg-gray-200 rounded-full h-2">
                        <div
                          className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                          style={{ width: `${progress || trackedProgress}%` }}
                        />
                      </div>
                      <button
                        onClick={async () => {
                          setIsCancelling(true);
                          if (currentAbortController) {
                            currentAbortController.abort();
                          }
                          const cancelJobId = currentJobIdRef.current || jobId;
                          if (cancelJobId) {
                            try {
                              await axios.post(`${API_BASE_URL}/auth/cancel-job`, { jobId: cancelJobId }, { withCredentials: true, timeout: 3000 });
                            } catch (e) {
                              /* best-effort */
                            }
                          }
                        }}
                        className="flex-shrink-0 text-gray-400 hover:text-red-500 transition-colors"
                        title="Cancel job"
                      >
                        <CircleX className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex justify-between items-center mt-2">
                      {isCancelling ? (
                        <div className="flex items-center gap-1.5">
                          <Loader className="animate-spin h-3 w-3 text-red-400" />
                          <span className="text-xs text-red-400">Cancelling...</span>
                        </div>
                      ) : (
                        <p className="text-xs text-gray-500">{progressMessage || trackedMessage}</p>
                      )}
                      <div className="flex items-center gap-2">
                        {(progressMessage || trackedMessage) && liveProgress.total > 0 && (
                          <div className="flex gap-2">
                            <div className="flex items-center gap-1 px-2 py-1 bg-green-50 border border-green-200 rounded-lg">
                              <CheckIcon className="w-4 h-4 text-green-600" />
                              <span className="text-xs font-medium text-green-700">
                                {liveProgress.succeeded}/{liveProgress.total}
                              </span>
                            </div>
                            {liveProgress.failed > 0 && (
                              <div className="flex items-center gap-1 px-2 py-1 bg-red-50 border border-red-200 rounded-lg">
                                <CircleX className="w-4 h-4 text-red-500" />
                                <span className="text-xs font-medium text-red-600">
                                  {liveProgress.failed}/{liveProgress.total}
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Live error details */}
                    {liveProgress.errors && liveProgress.errors.length > 0 && (
                      <div className="mt-2">
                        <details className="text-xs" open>
                          <summary className="cursor-pointer text-[#FF0000] font-medium">View error details</summary>
                          <div className="mt-2 ml-1 space-y-3">
                            {(() => {
                              const errorGroups = liveProgress.errors.reduce((acc, item) => {
                                const key = item.error;
                                if (!acc[key]) acc[key] = { error: item.error, fileNames: [] };
                                if (item.fileName) acc[key].fileNames.push(item.fileName);
                                return acc;
                              }, {});

                              return Object.values(errorGroups).map((group, idx) => {
                                const count = group.fileNames.length || 1;
                                return (
                                  <div key={idx} className="border-l-2 border-[#FF0000]/40 pl-2">
                                    <div className="text-[#FF0000] font-medium flex items-start gap-1.5">
                                      <span className="flex-1">{group.error}</span>
                                      <span className="shrink-0 px-1.5 rounded bg-[#FF0000]/10 text-[#FF0000]">
                                        {count} {count === 1 ? "ad" : "ads"}
                                      </span>
                                    </div>
                                    {group.fileNames.length > 0 && (
                                      <ul className="mt-1.5 ml-3 list-disc space-y-1">
                                        {group.fileNames.map((name, i) => (
                                          <ErrorFileName key={i} name={name} />
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                );
                              });
                            })()}
                          </div>
                        </details>
                      </div>
                    )}
                  </div>
                )}

                {/* Queued Jobs */}
                {jobQueue.slice(currentJob ? 1 : 0).map((job, index) => (
                  <div key={job.id || index} className="p-3.5 border-b border-gray-100 flex items-center gap-3">
                    <div className="flex-shrink-0">
                      <QueueIcon className="w-6 h-6 text-yellow-600" />
                    </div>
                    <p className="flex-1 text-sm text-gray-600">{formatQueuedJobLabel(job, "Queued")}</p>
                    <button
                      onClick={() => setJobQueue((prev) => prev.filter((_, i) => i !== (currentJob ? index + 1 : index)))}
                      className="text-gray-400 hover:text-red-600"
                    >
                      <CircleX className="h-4 w-4 text-red-500" />
                    </button>
                  </div>
                ))}
              </ScrollArea>
            </div>
          )}
        </div>
      )}

      <CardHeader>
        <CardTitle className="flex flex-col md:flex-row items-start md:items-center justify-between w-full gap-4 md:gap-2">
          <div className="flex items-center gap-2">
            <ConfigIcon className="w-5 h-5" />
            Select ad preferences
          </div>
          {!(isDuplicationMode || selectedIgOrganicPosts.length > 0) && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Label htmlFor="ad-type" className="text-sm whitespace-nowrap">
                Ad Type:
              </Label>
              <TooltipProvider delayDuration={0}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className={activeVariantId !== "default" ? "cursor-not-allowed" : ""}>
                      <Select
                        value={adType === "flexible" && !campaignSupportsFlexibleAds ? "regular" : adType}
                        onValueChange={(value) => {
                          if (value === "flexible" && !campaignSupportsFlexibleAds) {
                            setAdType("regular");
                            return;
                          }

                          if (value === "catalogue" && !hasCatalogueEligibleAdSets) {
                            setAdType("regular");
                            return;
                          }

                          if (activeVariantId !== "default") {
                            return;
                          }

                          setAdType(value);

                          // Reset link states when switching away from carousel
                          if (value !== "carousel" && link.length > 1) {
                            setLink([link[0] || ""]);
                            setLinkCustomStates({});
                            setShowCustomLink(false);
                          }

                          // Reset the "apply to all" states and restore from template
                          if (value !== "carousel") {
                            setApplyTextToAllCards(false);
                            setApplyHeadlinesToAllCards(false);

                            if (selectedTemplate && copyTemplates[selectedTemplate]) {
                              const tpl = copyTemplates[selectedTemplate];
                              setMessages(tpl.primaryTexts || [""]);
                              setHeadlines(tpl.headlines || [""]);
                              setDescriptions(tpl.descriptions || [""]);
                              setAddDescriptions((tpl.descriptions || []).some((description) => description !== ""));
                            } else {
                              setAddDescriptions(false);
                              setDescriptions([""]);
                            }
                          }
                        }}
                        disabled={!isLoggedIn || activeVariantId !== "default"}
                      >
                        <SelectTrigger className={cn("w-[180px] h-10 py-2 font-medium", formFieldChrome)}>
                          <SelectValue placeholder="Select ad type" />
                        </SelectTrigger>
                        <SelectContent className="bg-white rounded-xl gap-4">
                          <SelectItem
                            value="regular"
                            className="rounded-xl data-[highlighted]:bg-gray-100 data-[state=checked]:bg-gray-100 transition-all my-0.5"
                          >
                            Image / Video
                          </SelectItem>

                          <SelectItem
                            value="carousel"
                            className="rounded-xl data-[highlighted]:bg-gray-100 data-[state=checked]:bg-gray-100 transition-all my-0.5"
                          >
                            Carousel
                          </SelectItem>

                          <TooltipProvider delayDuration={0}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <SelectItem
                                  value="flexible"
                                  onPointerDown={(event) => {
                                    if (!campaignSupportsFlexibleAds) {
                                      event.preventDefault();
                                    }
                                  }}
                                  onSelect={(event) => {
                                    if (!campaignSupportsFlexibleAds) {
                                      event.preventDefault();
                                    }
                                  }}
                                  aria-disabled={!campaignSupportsFlexibleAds}
                                  className={cn(
                                    "rounded-xl data-[highlighted]:bg-gray-100 data-[state=checked]:bg-gray-100 transition-all my-0.5",
                                    !campaignSupportsFlexibleAds && "cursor-not-allowed opacity-50",
                                  )}
                                >
                                  Flexible
                                </SelectItem>
                              </TooltipTrigger>
                              {!campaignSupportsFlexibleAds && (
                                <TooltipContent side="right" className="max-w-xs text-xs">
                                  Campaign doesnt support flex ads
                                </TooltipContent>
                              )}
                            </Tooltip>
                          </TooltipProvider>

                          <SelectItem
                            value="multi_media"
                            className="rounded-xl data-[highlighted]:bg-gray-100 data-[state=checked]:bg-gray-100 transition-all my-0.5"
                          >
                            Multi-Media Ad
                          </SelectItem>

                          {hasCatalogueEligibleAdSets && (
                            <SelectItem
                              value="catalogue"
                              className="rounded-xl data-[highlighted]:bg-gray-100 data-[state=checked]:bg-gray-100 transition-all my-0.5"
                            >
                              Catalogue
                            </SelectItem>
                          )}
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
          )}
        </CardTitle>
      </CardHeader>

      <CardContent>
        <form
          onSubmit={handleQueueJob}
          onKeyDown={(e) => {
            // Prevent Enter from submitting unless it's in a textarea (for line breaks)
            if (e.key === "Enter" && e.target.tagName !== "TEXTAREA") {
              e.preventDefault();
            }
          }}
          className="space-y-6"
        >
          <div className="space-y-10 overflow-hidden">
            {isDuplicationMode ? (
              <div className="relative space-y-6">
                {adNameSection}
                <PostSelectorInline
                  adAccountId={selectedAdAccount}
                  onImport={setImportedPosts}
                  usePostID={usePostID}
                  setUsePostID={setUsePostID}
                  campaigns={campaigns}
                  selectedAdAccount={selectedAdAccount}
                  importedPosts={importedPosts} // add this
                />
              </div>
            ) : (
              // Show regular form content when toggle is OFF
              <>
                <FacebookReauthDialog
                  open={isLinkPagesOpen}
                  onOpenChange={setIsLinkPagesOpen}
                  redirectState="home"
                  contentClassName="!top-[calc(50%+40px)]"
                />
                <PageBackedInstagramDialog
                  open={isPageBackedIgOpen}
                  onOpenChange={setIsPageBackedIgOpen}
                  page={selectedFormPage}
                  onCreated={handlePageBackedIgCreated}
                />
                <div className="space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="flex items-center gap-2">
                        {renderDiffMark("pageId")}
                        <FacebookIcon className="w-4 h-4" />
                        Select a Page
                      </Label>
                      <RefreshCcw
                        className={cn(
                          "h-4 w-4 cursor-pointer transition-all duration-200",
                          isPagesLoading ? "h-3.5 w-3.5 text-gray-300 animate-[spin_3s_linear_infinite]" : "text-gray-500 hover:text-gray-700",
                        )}
                        onClick={refreshPages}
                      />
                    </div>
                    <Popover open={openPage} onOpenChange={setOpenPage}>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={openPage}
                          disabled={!isLoggedIn || pagesLoading || isPagesLoading} // 👈 Disable while loading
                          id="page"
                          className={cn("w-full justify-between", formDropdownTriggerChrome)}
                        >
                          {pagesLoading || isPagesLoading ? ( // 👈 Show loading state in button
                            <div className="flex items-center gap-2">
                              <Loader className="h-4 w-4 animate-spin" />
                              <span>Loading pages...</span>
                            </div>
                          ) : pageId ? (
                            <div className="flex items-center gap-2">
                              <img
                                src={pages.find((page) => page.id === pageId)?.profilePicture || "https://api.withblip.com/backup_page_image.png"}
                                alt="Page"
                                className="w-5 h-5 rounded-full object-cover"
                              />
                              <span>{pages.find((page) => page.id === pageId)?.name || pageId}</span>
                            </div>
                          ) : !hasPages ? (
                            <span className="truncate text-gray-500">
                              No pages found.{" "}
                              <span className="text-xs font-medium text-black underline underline-offset-2">Click to link more pages</span>
                            </span>
                          ) : (
                            "Select a Page"
                          )}

                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        className="min-w-[--radix-popover-trigger-width] !max-w-none p-0 bg-white shadow-lg rounded-2xl"
                        align="start"
                        sideOffset={4}
                        side="bottom"
                        avoidCollisions={false}
                        style={{
                          minWidth: "var(--radix-popover-trigger-width)",
                          width: "auto",
                          maxWidth: "var(--radix-popover-trigger-width)",
                        }}
                      >
                        <Command filter={() => 1} loop={false} defaultValue={pageId}>
                          <CommandInput
                            placeholder="Search pages..."
                            value={pageSearchValue}
                            onValueChange={setPageSearchValue}
                            className="bg-transparent"
                            wrapperClassName="bg-gray-50 border-gray-200 rounded-[20px]"
                          />
                          <CommandList className="max-h-none overflow-hidden rounded-2xl" selectOnFocus={false}>
                            <ScrollArea viewportClassName="max-h-[300px]">
                              {filteredPages.length > 0 ? (
                                <CommandGroup>
                                  {filteredPages.map((page) => (
                                    <CommandItem
                                      key={page.id}
                                      value={page.id}
                                      onSelect={() => {
                                        if (page.id !== pageId) {
                                          setSelectedShopDestination("");
                                          setSelectedShopDestinationType("");
                                          setSelectedShopProductCatalogId("");
                                          setProductExtensionProductSetId("");
                                          setProductExtensionProductCatalogId("");
                                        }
                                        if (destinationType === "instant_experience" && page.id !== pageId) {
                                          setInstantExperienceId("");
                                          setLink([""]);
                                        }
                                        setPageId(page.id);
                                        setOpenPage(false);
                                        if (page.instagramAccount?.id) {
                                          setInstagramAccountId(page.instagramAccount.id);
                                        } else {
                                          setInstagramAccountId(""); // Clear if not available
                                        }
                                        setPartnerIgAccountId("");
                                        setPartnerFbPageId("");
                                      }}
                                      className={cn(
                                        "px-3 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150",
                                        "data-[selected=true]:bg-gray-100",
                                        pageId === page.id && "bg-gray-100 rounded-2xl font-semibold",
                                        "hover:bg-gray-100",
                                        "flex items-center gap-2", // 👈 for image + name layout
                                      )}
                                      data-selected={page.id === pageId}
                                    >
                                      <img
                                        src={page.profilePicture || "/placeholder.svg"}
                                        alt={`${page.name} profile`}
                                        className="w-6 h-6 rounded-full object-cover border border-gray-300"
                                      />
                                      <span className="truncate">{page.name}</span>
                                      <span className="text-xs text-gray-400 ml-2">{page.id}</span> {/* 👈 Gray ID on same line */}
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              ) : (
                                <div className="px-4 py-5 text-center">
                                  <p className="mb-2 text-sm text-gray-500">No pages found.</p>
                                  <Button
                                    type="button"
                                    variant="link"
                                    onClick={handleLinkMorePages}
                                    className="h-auto p-0 text-xs font-medium text-black underline underline-offset-2 hover:text-gray-700"
                                  >
                                    Confirm Blip has access to pages to make ads
                                  </Button>
                                </div>
                              )}
                            </ScrollArea>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  </div>

                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      {renderDiffMark("instagramAccountId")}
                      <InstagramIcon className="w-4 h-4" />
                      Select Instagram Account
                    </Label>
                    <Popover open={openInstagram} onOpenChange={setOpenInstagram}>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={openInstagram}
                          className={cn("w-full justify-between", formDropdownTriggerChrome)}
                        >
                          {instagramAccountId ? (
                            <div className="flex items-center gap-2">
                              <img
                                src={
                                  selectedInstagramDetails?.profilePictureUrl ||
                                  "https://api.withblip.com/backup_page_image.png" ||
                                  "/placeholder.svg"
                                }
                                alt="Instagram"
                                className="w-5 h-5 rounded-full object-cover"
                              />
                              <span>
                                {selectedInstagramDetails?.username || instagramAccountId}
                              </span>
                            </div>
                          ) : selectedPageNeedsInstagram ? (
                            <span className="truncate text-gray-500">
                              No IG account for this page.{" "}
                              <span
                                className="text-xs font-medium text-black underline underline-offset-2 cursor-pointer"
                                onClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  handleOpenPageBackedIg();
                                }}
                              >
                                Click to create one
                              </span>
                            </span>
                          ) : !hasInstagramAccounts ? (
                            <span className="truncate text-gray-500">
                              No IG accounts found.{" "}
                              <span className="text-xs font-medium text-black underline underline-offset-2">Click to link more pages</span>
                            </span>
                          ) : (
                            "Select Instagram Account"
                          )}

                          <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        className="min-w-[--radix-popover-trigger-width] !max-w-none p-0 bg-white shadow-lg rounded-2xl"
                        align="start"
                        sideOffset={4}
                        side="bottom"
                        avoidCollisions={false}
                        style={{
                          minWidth: "var(--radix-popover-trigger-width)",
                          width: "auto",
                          maxWidth: "var(--radix-popover-trigger-width)",
                        }}
                      >
                        <Command filter={() => 1} loop={false}>
                          <CommandInput
                            placeholder="Search Instagram usernames..."
                            value={instagramSearchValue}
                            onValueChange={setInstagramSearchValue}
                            className="bg-transparent"
                            wrapperClassName="bg-gray-50 border-gray-200 rounded-[20px]"
                          />
                          <CommandList className="max-h-none overflow-hidden rounded-2xl" selectOnFocus={false}>
                            <ScrollArea viewportClassName="max-h-[300px]">
                              {selectedPageNeedsInstagram && (
                                <div className="px-4 py-4 text-center border-b border-gray-100">
                                  <p className="mb-2 text-sm text-gray-500">{selectedFormPage?.name} has no Instagram account.</p>
                                  <Button
                                    type="button"
                                    variant="link"
                                    onClick={handleOpenPageBackedIg}
                                    className="h-auto p-0 text-xs font-medium text-black underline underline-offset-2 hover:text-gray-700"
                                  >
                                    Create a page-backed Instagram account
                                  </Button>
                                </div>
                              )}
                              {filteredInstagramAccounts.length > 0 ? (
                                <CommandGroup>
                                  {filteredInstagramAccounts.map((page) => (
                                    <CommandItem
                                      key={page.instagramAccount.id}
                                      value={page.instagramAccount.id}
                                      onSelect={() => {
                                        setInstagramAccountId(page.instagramAccount.id);
                                        setOpenInstagram(false);
                                      }}
                                      className={cn(
                                        "px-3 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150",
                                        instagramAccountId === page.instagramAccount.id && "bg-gray-100 font-semibold",
                                        "hover:bg-gray-100 flex items-center gap-2",
                                      )}
                                    >
                                      <img
                                        src={page.instagramAccount.profilePictureUrl || "https://api.withblip.com/backup_page_image.png"}
                                        alt={`${page.instagramAccount.username} profile`}
                                        className="w-6 h-6 rounded-full object-cover border border-gray-300"
                                      />
                                      <span>{page.instagramAccount.username}</span>
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              ) : selectedPageNeedsInstagram ? null : (
                                <div className="px-4 py-5 text-center">
                                  <p className="mb-2 text-sm text-gray-500">No IG accounts found.</p>
                                  <Button
                                    type="button"
                                    variant="link"
                                    onClick={handleLinkMorePages}
                                    className="h-auto p-0 text-xs font-medium text-black underline underline-offset-2 hover:text-gray-700"
                                  >
                                    Confirm Blip has access to pages to make ads
                                  </Button>
                                </div>
                              )}
                            </ScrollArea>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>

                    {/* Partnership Ad Toggle */}
                    <div className="space-y-4 pt-1">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-gray-600" />
                        <Label htmlFor="partnership-toggle" className="cursor-pointer">
                          <span className="inline-flex items-center gap-1">
                            {renderDiffMark("isPartnershipAd")}
                            <span>Add Partnership</span>
                          </span>
                        </Label>
                        <Switch
                          id="partnership-toggle"
                          checked={isPartnershipAd}
                          onCheckedChange={handlePartnershipToggle}
                          disabled={!instagramAccountId}
                        />
                      </div>

                      {!instagramAccountId && <p className="text-xs text-gray-500">Select an Instagram account to fetch linked partners for</p>}

                      {/* Partner Selector (only shown when toggle is ON) */}
                      {isPartnershipAd && (
                        <div className="space-y-4 p-4 bg-gray-50 rounded-2xl border border-gray-200">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <Label className="block text-sm font-medium leading-5 text-gray-700">Select Partner Creator</Label>
                              <p className="flex items-center gap-1 text-[11px] leading-4 text-gray-400">
                                <CalendarDays className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>
                                  Last updated: {partnersLastUpdated ? (
                                    <time dateTime={new Date(partnersLastUpdated).toISOString()}>
                                      {new Date(partnersLastUpdated).toLocaleString(undefined, {
                                        day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
                                      })}
                                    </time>
                                  ) : "—"}
                                </span>
                              </p>
                            </div>
                            <button
                              type="button"
                              aria-label="Refresh partners"
                              title="Refresh partners"
                              disabled={isLoadingPartners}
                              onClick={refetchPartners}
                              className="bg-transparent p-0 shadow-none disabled:cursor-not-allowed"
                            >
                              <RefreshCcw
                                className={cn(
                                  "h-4 w-4 transition-all duration-200",
                                  isLoadingPartners ? "text-gray-300 animate-[spin_3s_linear_infinite]" : "text-gray-500 hover:text-gray-700",
                                )}
                              />
                            </button>
                          </div>

                          {partnersError && (
                            <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 p-2 rounded-lg">
                              <AlertTriangle className="w-4 h-4" />
                              <span>{partnersError}</span>
                            </div>
                          )}

                          {/* Partner Instagram Selector */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <Label className="flex items-center gap-2 text-sm text-gray-600">
                                {renderDiffMark("partnerIgAccountId")}
                                <InstagramIcon className="w-4 h-4" />
                                {partnershipSource === "code" ? "Enter Partnership Ad Codes" : "Partner Instagram Account"}
                              </Label>
                              <Tabs value={partnershipSource} onValueChange={setPartnershipSource} className="shrink-0">
                                <TabsList className="h-auto rounded-2xl border border-gray-200 bg-gray-100 p-1">
                                  <TabsTrigger
                                    value="creator"
                                    className="rounded-xl px-2.5 py-1 text-[11px] font-semibold text-gray-500 hover:text-black data-[state=active]:bg-white data-[state=active]:text-black data-[state=active]:shadow-sm"
                                  >
                                    Choose Creator
                                  </TabsTrigger>
                                  <TabsTrigger
                                    value="code"
                                    className="rounded-xl px-2.5 py-1 text-[11px] font-semibold text-gray-500 hover:text-black data-[state=active]:bg-white data-[state=active]:text-black data-[state=active]:shadow-sm"
                                  >
                                    Enter Partnership Code
                                  </TabsTrigger>
                                </TabsList>
                              </Tabs>
                            </div>
                            {partnershipSource === "code" ? (
                              <div className="space-y-2">
                                {partnershipAdCodes.map((code, index) => {
                                  const lookup = partnershipCodeLookups[code.trim()];
                                  const lookupError =
                                    lookup?.status === "error"
                                      ? lookup.error
                                      : lookup?.status === "ok" && lookup.post?.eligible === false
                                        ? lookup.post.eligibilityMessage || "This post isn't eligible for a partnership ad"
                                        : null;
                                  return (
                                    <div key={index} className="space-y-1">
                                      <div className="flex items-center gap-2">
                                        <div className="relative w-full">
                                          <Input
                                            value={code}
                                            onChange={(e) => updatePartnershipAdCode(index, e.target.value)}
                                            placeholder="Paste partnership ad code"
                                            aria-label={`Partnership ad code ${index + 1}`}
                                            className={cn("rounded-2xl bg-white pr-9", lookupError && "!border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.3)]")}
                                          />
                                          {/* not_found codes can still be used: no tick, no error. */}
                                          {code.trim() && lookup && lookup.status !== "not_found" && (
                                            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                                              {lookup.status === "loading" ? (
                                                <Loader className="h-4 w-4 animate-spin text-gray-400" aria-label="Verifying code" />
                                              ) : lookupError ? (
                                                <AlertTriangle className="h-4 w-4 text-red-500" aria-label="Code problem" />
                                              ) : (
                                                <Check className="h-4 w-4 text-green-600" aria-label="Code verified" />
                                              )}
                                            </span>
                                          )}
                                        </div>
                                        {partnershipAdCodes.length > 1 && (
                                          <button
                                            type="button"
                                            aria-label={`Remove partnership ad code ${index + 1}`}
                                            onClick={() => removePartnershipAdCode(index)}
                                            className="shrink-0 rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                                          >
                                            <X className="h-4 w-4" />
                                          </button>
                                        )}
                                      </div>
                                      {lookupError && <p className="pl-1 text-xs text-red-500">{lookupError}</p>}
                                      {lookup?.status === "not_found" && (
                                        <p className="pl-1 text-xs text-amber-600">
                                          Couldn't find a preview for this post. You can still create the ad, but double-check the code.
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                                <Button
                                  type="button"
                                  onClick={() => setPartnershipAdCodes((prev) => [...prev, ""])}
                                  className="w-full rounded-xl bg-black text-white hover:bg-gray-800"
                                >
                                  <Plus className="mr-1 h-4 w-4" />
                                  Add another code
                                </Button>
                                <p className="text-xs text-gray-500">Each code creates its own ad in every selected ad set.</p>
                              </div>
                            ) : (
                            <Popover open={openPartnerSelector} onOpenChange={setOpenPartnerSelector}>
                              <PopoverTrigger asChild>
                                <Button
                                  variant="outline"
                                  role="combobox"
                                  aria-expanded={openPartnerSelector}
                                  className={cn("w-full justify-between", formDropdownTriggerChrome)}
                                  disabled={isLoadingPartners || availablePartners.length === 0}
                                >
                                  {isLoadingPartners ? (
                                    <div className="flex items-center gap-2">
                                      <Loader className="h-4 w-4 animate-spin" />
                                      <span>Loading partners...</span>
                                    </div>
                                  ) : selectedPartner ? (
                                    <div className="flex items-center gap-2">
                                      <span>@{selectedPartner.creatorUsername}</span>
                                      <span className="text-xs text-gray-400">({selectedPartner.creatorIgId})</span>
                                    </div>
                                  ) : availablePartners.length === 0 ? (
                                    "No approved partners found"
                                  ) : (
                                    "Select a partner creator"
                                  )}
                                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent
                                className="min-w-[--radix-popover-trigger-width] !max-w-none p-0 bg-white shadow-lg rounded-xl"
                                align="start"
                                sideOffset={4}
                                side="bottom"
                                avoidCollisions={false}
                                style={{
                                  minWidth: "var(--radix-popover-trigger-width)",
                                  width: "auto",
                                  maxWidth: "var(--radix-popover-trigger-width)",
                                }}
                              >
                                <Command loop={false}>
                                  <CommandInput placeholder="Search partners..." value={partnerSearchValue} onValueChange={setPartnerSearchValue} />
                                  <CommandEmpty>No partners found.</CommandEmpty>
                                  <CommandList className="max-h-[300px] overflow-y-auto rounded-xl custom-scrollbar" selectOnFocus={false}>
                                    <CommandGroup>
                                      {filteredPartners.map((partner) => (
                                        <CommandItem
                                          key={partner.creatorIgId}
                                          value={`${partner.creatorUsername} ${partner.creatorIgId}`}
                                          onSelect={() => handlePartnerSelect(partner)}
                                          className={cn(
                                            "px-3 py-2 cursor-pointer m-1 rounded-xl transition-colors duration-150",
                                            partnerIgAccountId === partner.creatorIgId && "bg-gray-100 font-semibold",
                                            "hover:bg-gray-100 flex items-center gap-2",
                                          )}
                                        >
                                          <div className="flex flex-col">
                                            <span>@{partner.creatorUsername ?? "Username not available"}</span>
                                            <span className="text-xs text-gray-400">ID: {partner.creatorIgId}</span>
                                          </div>
                                        </CommandItem>
                                      ))}
                                    </CommandGroup>
                                  </CommandList>
                                </Command>
                              </PopoverContent>
                            </Popover>
                            )}
                          </div>

                          {/* Partner FB Page ID (auto-filled, read-only) */}
                          {partnershipSource === "creator" && partnerFbPageId && (
                            <div className="space-y-2">
                              <Label className="flex items-center gap-2 text-sm text-gray-600">
                                {renderDiffMark("partnerFbPageId")}
                                <FacebookIcon className="w-4 h-4" />
                                Partner Facebook Page ID
                              </Label>
                              <div className="flex items-center gap-2 px-3 py-2 bg-white border border-gray-300 rounded-xl">
                                <span className="text-sm text-gray-700">
                                  @{selectedPartner?.creatorUsername} ({partnerFbPageId})
                                </span>
                                <span className="text-xs text-green-600 ml-auto">✓ Auto-filled</span>
                              </div>
                            </div>
                          )}

                          <div className="space-y-2">
                            <Label className="text-sm text-gray-600">
                              <span className="inline-flex items-center gap-1">
                                {renderDiffMark("partnershipIdentityMode")}
                                <span>Select identities in header</span>
                              </span>
                            </Label>
                            <RadioGroup
                              value={partnershipIdentityMode}
                              onValueChange={setPartnershipIdentityMode}
                              className="flex items-center gap-4"
                            >
                              <div className="flex items-center gap-2">
                                <RadioGroupItem value="dynamic" id="identity-dynamic" />
                                <Label htmlFor="identity-dynamic" className="text-sm font-normal cursor-pointer">
                                  Dynamic
                                </Label>
                              </div>
                              <TooltipProvider delayDuration={0}>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <div className="flex items-center gap-2">
                                      <RadioGroupItem
                                        value="first_identity_only"
                                        id="identity-first"
                                        disabled={partnershipSource === "creator" && !partnerFbPageId && partnerIgAccountId}
                                      />
                                      <Label
                                        htmlFor="identity-first"
                                        className={cn(
                                          "text-sm font-normal cursor-pointer",
                                          partnershipSource === "creator" && !partnerFbPageId && partnerIgAccountId && "text-gray-400 cursor-not-allowed",
                                        )}
                                      >
                                        First identity only
                                      </Label>
                                    </div>
                                  </TooltipTrigger>
                                  {partnershipSource === "creator" && !partnerFbPageId && partnerIgAccountId && (
                                    <TooltipContent side="right" className="max-w-xs text-xs">
                                      You can't choose first identity only without an approved Facebook page for the partner
                                    </TooltipContent>
                                  )}
                                </Tooltip>
                              </TooltipProvider>
                              <div className="flex items-center gap-2">
                                <RadioGroupItem value="both_identities" id="identity-both" />
                                <Label htmlFor="identity-both" className="text-sm font-normal cursor-pointer">
                                  Both identities
                                </Label>
                              </div>
                            </RadioGroup>
                          </div>

                          {/* Primary identity picker — only for "Both identities" with a chosen creator
                              (an ad code always shows the creator's post, so there's no primary to pick) */}
                          {partnershipSource === "creator" && partnershipIdentityMode === "both_identities" && (
                            <div className="space-y-2">
                              <Label className="text-sm text-gray-600">
                                <span className="inline-flex items-center gap-1">
                                  {renderDiffMark("partnershipPrimaryIdentity")}
                                  <span>Pick Primary Identity</span>
                                </span>
                              </Label>
                              <RadioGroup
                                value={partnershipPrimaryIdentity}
                                onValueChange={setPartnershipPrimaryIdentity}
                                className="flex items-center gap-4"
                              >
                                <div className="flex items-center gap-2">
                                  <RadioGroupItem value="brand" id="primary-brand" />
                                  <Label htmlFor="primary-brand" className="text-sm font-normal cursor-pointer">
                                    {(() => {
                                      const brandUsername = selectedInstagramDetails?.username;
                                      return brandUsername ? `@${brandUsername}` : "Main brand IG";
                                    })()}
                                  </Label>
                                </div>
                                <TooltipProvider delayDuration={0}>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <div className="flex items-center gap-2">
                                        <RadioGroupItem value="partner" id="primary-partner" disabled={!partnerFbPageId} />
                                        <Label
                                          htmlFor="primary-partner"
                                          className={cn("text-sm font-normal cursor-pointer", !partnerFbPageId && "text-gray-400 cursor-not-allowed")}
                                        >
                                          {selectedPartner?.creatorUsername ? `@${selectedPartner.creatorUsername}` : "Partner IG"}
                                        </Label>
                                      </div>
                                    </TooltipTrigger>
                                    {!partnerFbPageId && (
                                      <TooltipContent side="right" className="max-w-xs text-xs">
                                        The partner needs an approved Facebook page to be the primary identity. They'll still appear as the secondary
                                        identity.
                                      </TooltipContent>
                                    )}
                                  </Tooltip>
                                </TooltipProvider>
                              </RadioGroup>
                            </div>
                          )}

                          {availablePartners.length === 0 && !isLoadingPartners && !partnersError && (
                            <p className="text-xs text-gray-500">
                              No approved partnership ad permissions found. Partners need to approve your brand first.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {adNameSection}

                {selectedIgOrganicPosts.length === 0 && !showPartnershipCodeCopy ? (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Label className="flex items-center gap-2 mb-0">
                          <TemplateIcon className="w-4 h-4" />
                          Select a Copy Template
                        </Label>

                        {/* No templates + no content → Setup button */}
                        {selectedAdAccount && Object.keys(copyTemplates).length === 0 && !hasAnyContent && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/settings?tab=adaccount&adAccount=${selectedAdAccount}`)}
                            className="text-xs gap-1 px-3 pl-2 border-gray-300 rounded-2xl py-4.5 bg-zinc-800 text-white shadow hover:text-white hover:bg-zinc-900 ml-auto"
                          >
                            <CogIcon className="w-3 h-3 text-white" />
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
                              disabled={isSavingNew || isUpdatingTemplate || !!existingDuplicateTemplate || hasDuplicates}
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
                              disabled={isSavingNew || isUpdatingTemplate || !!existingDuplicateTemplate || hasDuplicates}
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
                                disabled={isUpdatingTemplate || isSavingNew || !!existingDuplicateTemplate || hasDuplicates}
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
                            className={`w-full justify-between ${formFieldChrome} hover:bg-white`}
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
                          className="min-w-[--radix-popover-trigger-width] w-auto !max-w-none p-0 rounded-xl bg-white"
                          align="start"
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
                                {/* Sort button */}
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
                                        <TooltipProvider delayDuration={0}>
                                          {[
                                            { value: "default", label: "Recently Made" },
                                            { value: "oldest", label: "Oldest First" },
                                            { value: "most_used", label: "Most Used" },
                                            { value: "alphabetical", label: "Alphabetical (A–Z)" },
                                          ].map((option) => (
                                            <button
                                              key={option.value}
                                              type="button"
                                              className="w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 flex items-center justify-between"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setSortMode(option.value);
                                                setShowSortMenu(false);
                                              }}
                                            >
                                              <span className="flex items-center gap-1.5">
                                                {option.label}
                                                {option.value === "most_used" && (
                                                  <Tooltip>
                                                    <TooltipTrigger asChild onClick={(e) => e.stopPropagation()}>
                                                      <Info className="h-3 w-3 text-gray-400" />
                                                    </TooltipTrigger>
                                                    <TooltipContent side="right" className="text-xs">
                                                      Tracking since 20th Apr '26
                                                    </TooltipContent>
                                                  </Tooltip>
                                                )}
                                              </span>
                                              {sortMode === option.value && <Check className="h-3.5 w-3.5 text-blue-500" />}
                                            </button>
                                          ))}
                                        </TooltipProvider>
                                      </div>
                                    </>
                                  )}
                                </div>
                                {/* Bulk delete button */}
                                {bulkDeleteMode && selectedForDelete.size > 0 ? (
                                  <button
                                    type="button"
                                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-red-500 text-white text-xs font-medium hover:bg-red-600 transition-colors disabled:opacity-70"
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
                              {sortedFilteredTemplates.map(([tplName, tplData]) => (
                                <CommandItem
                                  key={tplName}
                                  value={tplName}
                                  onSelect={() => {
                                    if (bulkDeleteMode) {
                                      toggleDeleteSelection(tplName);
                                    } else {
                                      handleTemplateSelect(tplName);
                                      setTemplateDropdownOpen(false);
                                      setTemplateSearch("");
                                    }
                                  }}
                                  className="px-3 py-2 cursor-pointer m-1 rounded-xl transition-colors duration-150 hover:bg-gray-100"
                                >
                                  <div className="flex items-center gap-2 w-full">
                                    {bulkDeleteMode && (
                                      <Checkbox
                                        checked={selectedForDelete.has(tplName)}
                                        className="border-gray-300 w-4 h-4 rounded-md pointer-events-none"
                                      />
                                    )}
                                    <span className="text-sm truncate flex-1">{tplName}</span>
                                    {sortMode === "most_used" && tplData?.usageCount > 0 && (
                                      <span className="text-xs text-gray-400 shrink-0">{tplData.usageCount} ads</span>
                                    )}
                                    {tplName === defaultTemplateName && (
                                      <span className="ml-2 text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded-lg shrink-0">Default</span>
                                    )}
                                    {!bulkDeleteMode && tplName === selectedTemplate && <Check className="h-4 w-4 text-blue-500 shrink-0" />}
                                  </div>
                                </CommandItem>
                              ))}
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                    </div>

                    <div className="space-y-2">
                      {/* Primary text Section */}
                      <div className="space-y-2">
                        <Label className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1">
                            {renderDiffMark("messages")}
                            {isCarouselAd ? "Headline" : "Primary Text"}
                            {isCarouselAd && <span className="text-sm text-gray-500 ml-1">(One per carousel card)</span>}
                          </span>
                          {isCarouselAd && (
                            <div className="flex items-center space-x-1 ">
                              <Checkbox
                                id="apply-text-all"
                                checked={applyTextToAllCards}
                                onCheckedChange={(checked) => {
                                  setApplyTextToAllCards(checked);
                                  if (checked && messages.length > 0) {
                                    const firstMessage = messages[0];
                                    const fileCount =
                                      files.length + driveFiles.length + dropboxFiles.length + importedFiles.length + frameioFiles.length + oneDriveFiles.length;
                                    const cardCount = enablePlacementCustomization ? Math.floor(fileCount / 2) : fileCount;
                                    if (cardCount > 0) {
                                      setMessages(new Array(cardCount).fill(firstMessage));
                                    }
                                  } else if (!checked && selectedTemplate && copyTemplates[selectedTemplate]) {
                                    const tpl = copyTemplates[selectedTemplate];
                                    setMessages(tpl.primaryTexts || [""]);
                                  }
                                }}
                                className="border-gray-300 w-4 h-4 rounded-md"
                              />
                              <label htmlFor="apply-text-all" className="text-xs font-medium">
                                Apply To All Cards
                              </label>
                            </div>
                          )}
                        </Label>
                        <div className="space-y-3">
                          {messages.slice(0, !isCarouselAd && isProfileDestinationEngagement ? profilePrimaryTextLimit : messages.length).map((value, index) => (
                            <div key={index} className={`flex items-start gap-2 ${isCarouselAd && applyTextToAllCards && index > 0 ? "hidden" : ""}`}>
                              <div className="flex flex-col w-full">
                                {isCarouselAd && <span className="mb-1 text-xs text-gray-500">{applyTextToAllCards ? "All cards" : `Card ${index + 1}`}</span>}
                                {isCatalogueAd ? (
                                  <CatalogueVariableField
                                    value={value}
                                    onValueChange={(nextValue) => {
                                      updateField(setMessages, messages, index, nextValue);
                                    }}
                                    placeholder="Add text option"
                                    disabled={!isLoggedIn}
                                    multiline
                                    minRows={2}
                                    maxRows={10}
                                    className={`${formTextareaChrome} ${duplicateIndices.messages.has(index) || isOverlongCarouselHeadline(value) ? "!border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.3)]" : ""
                                      }`}
                                    style={{
                                      scrollbarWidth: "thin",
                                      scrollbarColor: "#c7c7c7 transparent",
                                    }}
                                  />
                                ) : (
                                  <TextareaAutosize
                                    value={value}
                                    onChange={(e) => {
                                      if (isCarouselAd && applyTextToAllCards) {
                                        setMessages(new Array(messages.length).fill(e.target.value));
                                      } else {
                                        updateField(setMessages, messages, index, e.target.value);
                                      }
                                    }}
                                    placeholder={isCarouselAd ? `Headline for card ${index + 1}` : "Add text option"}
                                    disabled={!isLoggedIn}
                                    minRows={2}
                                    maxRows={10}
                                    className={`${formTextareaChrome} ${duplicateIndices.messages.has(index) || isOverlongCarouselHeadline(value) ? "!border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.3)]" : ""
                                      }`}
                                    style={{
                                      scrollbarWidth: "thin",
                                      scrollbarColor: "#c7c7c7 transparent",
                                    }}
                                  />
                                )}
                                {isOverlongCarouselHeadline(value) && (
                                  <p className="text-xs text-red-500 mt-1">
                                    Carousel headlines with placement customization must be 255 characters or fewer ({value.length}/255).
                                  </p>
                                )}
                                {duplicateIndices.messages.has(index) && (
                                  <p className="text-xs text-red-500 mt-1">Duplicate values can cause errors when making ads</p>
                                )}
                              </div>
                              {!isCatalogueAd && messages.length > 1 && !(isCarouselAd && applyTextToAllCards) && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  className="border border-gray-400 rounded-xl bg-white shadow-xs"
                                  size="icon"
                                  onClick={() => removeField(setMessages, messages, index)}
                                >
                                  <Trash2 className="w-4 h-4 text-gray-600 cursor-pointer hover:text-red-500" />
                                  <span className="sr-only">Remove</span>
                                </Button>
                              )}
                            </div>
                          ))}
                          {!isCatalogueAd &&
                            messages.length < (isCarouselAd ? 10 : isProfileDestinationEngagement ? profilePrimaryTextLimit : 5) &&
                            !(isCarouselAd && applyTextToAllCards) && (
                              <Button
                                type="button"
                                size="sm"
                                className=" w-full rounded-xl shadow bg-zinc-600 hover:bg-black text-white"
                                onClick={() => addField(setMessages, messages)}
                              >
                                <Plus className="mr-2 h-4 w-4 text-white" />
                                {isCarouselAd ? "Add card headline" : "Add text option"}
                              </Button>
                            )}
                        </div>
                      </div>
                    </div>

                    {/* Headlines Section */}
                    {(isCarouselAd || !isProfileDestinationEngagement || profileSupportsHeadlines) && <div className="space-y-2">
                      <Label className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1">
                          {renderDiffMark("headlines")}
                          {isCarouselAd ? "Description" : "Headlines"}
                          {isCarouselAd && <span className="text-sm text-gray-500 ml-1">(One per carousel card)</span>}
                        </span>
                        {isCarouselAd && (
                          <div className="flex items-center space-x-1">
                            <Checkbox
                              id="apply-headlines-all"
                              checked={applyHeadlinesToAllCards}
                              onCheckedChange={(checked) => {
                                setApplyHeadlinesToAllCards(checked);
                                if (checked && headlines.length > 0) {
                                  const firstHeadline = headlines[0];
                                  const fileCount =
                                    files.length + driveFiles.length + dropboxFiles.length + importedFiles.length + frameioFiles.length + oneDriveFiles.length;
                                  const cardCount = enablePlacementCustomization ? Math.floor(fileCount / 2) : fileCount;
                                  if (cardCount > 0) {
                                    setHeadlines(new Array(cardCount).fill(firstHeadline));
                                  }
                                } else if (!checked && selectedTemplate && copyTemplates[selectedTemplate]) {
                                  const tpl = copyTemplates[selectedTemplate];
                                  setHeadlines(tpl.headlines || [""]);
                                }
                              }}
                              className="border-gray-300 w-4 h-4 rounded-md"
                            />
                            <label htmlFor="apply-headlines-all" className="text-xs font-medium">
                              Apply To All Cards
                            </label>
                          </div>
                        )}
                      </Label>
                      <div className="space-y-3">
                        {headlines.slice(0, !isCarouselAd && isProfileDestinationEngagement ? profileHeadlineLimit : headlines.length).map((value, index) => (
                          <div
                            key={index}
                            className={`flex items-center gap-2 ${isCarouselAd && applyHeadlinesToAllCards && index > 0 ? "hidden" : ""}`}
                          >
                            <div className="flex flex-col w-full">
                              {isCarouselAd && <span className="mb-1 text-xs text-gray-500">{applyHeadlinesToAllCards ? "All cards" : `Card ${index + 1}`}</span>}
                              {isCatalogueAd ? (
                                <CatalogueVariableField
                                  value={value}
                                  onValueChange={(nextValue) => {
                                    updateField(setHeadlines, headlines, index, nextValue);
                                  }}
                                  minRows={1}
                                  maxRows={10}
                                  className={`${formTextareaChrome} ${(duplicateIndices.headlines.has(index) || (!isCarouselAd && value.length > 255)) ? "!border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.3)]" : ""
                                    }`}
                                  style={{
                                    scrollbarWidth: "thin",
                                    scrollbarColor: "#c7c7c7 transparent",
                                  }}
                                  placeholder="Enter headline"
                                  disabled={!isLoggedIn}
                                  multiline
                                />
                              ) : (
                                <TextareaAutosize
                                  value={value}
                                  onChange={(e) => {
                                    if (isCarouselAd && applyHeadlinesToAllCards) {
                                      const newHeadlines = new Array(headlines.length).fill(e.target.value);
                                      setHeadlines(newHeadlines);
                                    } else {
                                      updateField(setHeadlines, headlines, index, e.target.value);
                                    }
                                  }}
                                  minRows={1}
                                  maxRows={10}
                                  className={`${formTextareaChrome} ${(duplicateIndices.headlines.has(index) || (!isCarouselAd && value.length > 255)) ? "!border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.3)]" : ""
                                    }`}
                                  style={{
                                    scrollbarWidth: "thin",
                                    scrollbarColor: "#c7c7c7 transparent",
                                  }}
                                  placeholder={isCarouselAd ? `Description for card ${index + 1}` : "Enter headline"}
                                  disabled={!isLoggedIn}
                                />
                              )}
                              {!isCarouselAd && value.length > 255 && (
                                <p className="text-xs text-red-500 mt-1">Headlines must be 255 characters or fewer.</p>
                              )}
                              {duplicateIndices.headlines.has(index) && (
                                <p className="text-xs text-red-500 mt-1">Duplicate values can cause errors when making ads</p>
                              )}
                            </div>
                            {!isCatalogueAd && headlines.length > 1 && !(isCarouselAd && applyHeadlinesToAllCards) && (
                              <Button
                                type="button"
                                variant="ghost"
                                className="border border-gray-400 rounded-xl bg-white shadow-xs"
                                size="icon"
                                onClick={() => removeField(setHeadlines, headlines, index)}
                              >
                                <Trash2 className="w-4 h-4 text-gray-600 cursor-pointer !hover:text-red-500" />
                                <span className="sr-only">Remove</span>
                              </Button>
                            )}
                          </div>
                        ))}
                        {!isCatalogueAd &&
                          headlines.length < (isCarouselAd ? 10 : isProfileDestinationEngagement ? profileHeadlineLimit : 5) &&
                          !(isCarouselAd && applyHeadlinesToAllCards) && (
                            <Button
                              type="button"
                              size="sm"
                              className=" w-full rounded-xl shadow bg-zinc-600 hover:bg-black text-white"
                              onClick={() => addField(setHeadlines, headlines)}
                            >
                              <Plus className="mr-2 h-4 w-4 text-white" />
                              {isCarouselAd ? "Add card description" : "Add headline option"}
                            </Button>
                          )}
                      </div>
                    </div>}

                    {!isCarouselAd && (!isProfileDestinationEngagement || profileSupportsDescriptions) && (
                      <div className="flex items-center gap-2 pt-1">
                        <Checkbox
                          id="addDescriptions"
                          checked={addDescriptions}
                          onCheckedChange={handleAddDescriptionsToggle}
                          className="border-gray-300 w-4 h-4 rounded-md"
                          disabled={!isLoggedIn}
                        />
                        <label htmlFor="addDescriptions" className="text-xs text-gray-600 cursor-pointer">
                          Add Descriptions
                        </label>
                        {/* With descriptions on, this link moves below the last description field. */}
                        {!addDescriptions && renderStartVariantsLink("Customize Copy Per Ad", "ml-auto")}
                      </div>
                    )}

                    {/* Descriptions Section */}

                    {(isCarouselAd || (!isProfileDestinationEngagement && showDescriptions) || (profileSupportsDescriptions && addDescriptions)) && (
                      <div className="space-y-2">
                        <Label className="inline-flex items-center gap-1">
                          {renderDiffMark("descriptions")}
                          <span>{isCarouselAd ? "Primary Text" : "Descriptions"}</span>
                        </Label>
                        {hasPlacementCustomizationExtraDescriptions && (
                          <p className="text-xs text-red-500">Placement Customized Ads can only have 1 description field.</p>
                        )}
                        <div className="space-y-3">
                          {isCarouselAd ? (
                            <div className="flex items-center gap-2">
                              <TextareaAutosize
                                value={descriptions[0] || ""}
                                onChange={(e) => setDescriptions([e.target.value])}
                                minRows={2}
                                maxRows={10}
                                className={formTextareaChrome}
                                style={{
                                  scrollbarWidth: "thin",
                                  scrollbarColor: "#c7c7c7 transparent",
                                }}
                                placeholder="Enter primary text"
                                disabled={!isLoggedIn}
                              />
                            </div>
                          ) : (
                            <>
                              {descriptions.map((value, index) => {
                                const isInactivePlacementDescription = isPlacementCustomizedSingleDescription && index > 0;

                                return (
                                  <div key={index} className={`flex items-center gap-2 ${isInactivePlacementDescription ? "opacity-60" : ""}`}>
                                    <div className="flex flex-col w-full">
                                      {isCatalogueAd ? (
                                        <CatalogueVariableField
                                          value={value}
                                          onValueChange={(nextValue) => updateField(setDescriptions, descriptions, index, nextValue)}
                                          minRows={1}
                                          maxRows={10}
                                          className={`${formTextareaChrome} ${duplicateIndices.descriptions.has(index) ? "!border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.3)]" : ""
                                            } ${isInactivePlacementDescription ? "!bg-gray-100 text-gray-500 cursor-not-allowed" : ""}`}
                                          style={{
                                            scrollbarWidth: "thin",
                                            scrollbarColor: "#c7c7c7 transparent",
                                          }}
                                          placeholder="Enter description"
                                          disabled={!isLoggedIn || isInactivePlacementDescription}
                                          multiline
                                        />
                                      ) : (
                                        <TextareaAutosize
                                          value={value}
                                          onChange={(e) => updateField(setDescriptions, descriptions, index, e.target.value)}
                                          minRows={1}
                                          maxRows={10}
                                          className={`${formTextareaChrome} ${duplicateIndices.descriptions.has(index) ? "!border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.3)]" : ""
                                            } ${isInactivePlacementDescription ? "!bg-gray-100 text-gray-500 cursor-not-allowed" : ""}`}
                                          style={{
                                            scrollbarWidth: "thin",
                                            scrollbarColor: "#c7c7c7 transparent",
                                          }}
                                          placeholder="Enter description"
                                          disabled={!isLoggedIn || isInactivePlacementDescription}
                                        />
                                      )}
                                      {duplicateIndices.descriptions.has(index) && (
                                        <p className="text-xs text-red-500 mt-1">Duplicate values can cause errors when making ads</p>
                                      )}
                                    </div>
                                    {!isCatalogueAd && descriptions.length > 1 && (
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        className="border border-gray-400 rounded-xl bg-white shadow-xs"
                                        size="icon"
                                        onClick={() => removeField(setDescriptions, descriptions, index)}
                                      >
                                        <Trash2 className="w-4 h-4 text-gray-600 cursor-pointer hover:text-red-500" />
                                        <span className="sr-only">Remove</span>
                                      </Button>
                                    )}
                                  </div>
                                );
                              })}
                              {!isCatalogueAd &&
                                descriptions.length < 5 &&
                                (isPlacementCustomizedSingleDescription ? (
                                  descriptions.length <= 1 ? (
                                    <TooltipProvider delayDuration={0}>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <span className="block w-full">
                                            <Button
                                              type="button"
                                              size="sm"
                                              className="w-full rounded-xl shadow bg-gray-200 text-gray-500 cursor-not-allowed hover:bg-gray-200"
                                              disabled
                                            >
                                              <Plus className="mr-2 h-4 w-4 text-gray-500" />
                                              Add description option
                                            </Button>
                                          </span>
                                        </TooltipTrigger>
                                        <TooltipContent className="text-xs">
                                          You can't add more than 1 description to placement customized ads.
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                  ) : (
                                    <Button
                                      type="button"
                                      size="sm"
                                      className="w-full rounded-xl shadow bg-gray-200 text-gray-500 cursor-not-allowed hover:bg-gray-200"
                                      disabled
                                    >
                                      <Plus className="mr-2 h-4 w-4 text-gray-500" />
                                      Add description option
                                    </Button>
                                  )
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="w-full rounded-xl shadow bg-zinc-600 hover:bg-black text-white"
                                    onClick={() => addField(setDescriptions, descriptions)}
                                  >
                                    <Plus className="mr-2 h-4 w-4 text-white" />
                                    Add description option
                                  </Button>
                                ))}
                            </>
                          )}
                        </div>
                        {canStartVariantsFromForm && (
                          <div className="flex justify-end">{renderStartVariantsLink("Customize Copy Per Ad")}</div>
                        )}
                      </div>
                    )}

                    {isWhatsAppDestination && (
                      <div className="space-y-2">
                        <Label htmlFor="whatsapp-welcome-message">WhatsApp Welcome Message (optional)</Label>
                        <TextareaAutosize
                          id="whatsapp-welcome-message"
                          value={whatsAppWelcomeMessage}
                          onChange={(e) => setWhatsAppWelcomeMessage(e.target.value)}
                          minRows={2}
                          maxRows={10}
                          className={formTextareaChrome}
                          style={{
                            scrollbarWidth: "thin",
                            scrollbarColor: "#c7c7c7 transparent",
                          }}
                          placeholder="Hi! Thanks for reaching out. How can we help?"
                          disabled={!isLoggedIn}
                        />
                        <p className="text-xs text-gray-500">Sent in the chat when someone taps your ad. Leave empty to use WhatsApp's default.</p>
                      </div>
                    )}

                    {hasCatalogueStaticCardVariableWarning && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        Catalog variables in the headline or description work on product cards, but they will not resolve on the uploaded static card.
                      </div>
                    )}
                  </div>
                ) : selectedIgOrganicPosts.length > 0 ? (
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      <TemplateIcon className="w-4 h-4" />
                      <span>Ad Copy</span>
                      {selectedIgOrganicPosts.length > 1 && (
                        <div className="flex items-center gap-1 ml-auto">
                          <span className="text-xs text-gray-600">
                            {activeIgCaptionIndex + 1}/{selectedIgOrganicPosts.length}
                          </span>
                          <button
                            type="button"
                            disabled={activeIgCaptionIndex === 0}
                            onClick={() => setActiveIgCaptionIndex((prev) => prev - 1)}
                            className={`p-0.5 rounded transition-colors ${activeIgCaptionIndex === 0 ? "text-gray-300 cursor-not-allowed" : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                              }`}
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={activeIgCaptionIndex === selectedIgOrganicPosts.length - 1}
                            onClick={() => setActiveIgCaptionIndex((prev) => prev + 1)}
                            className={`p-0.5 rounded transition-colors ${activeIgCaptionIndex === selectedIgOrganicPosts.length - 1
                              ? "text-gray-300 cursor-not-allowed"
                              : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                              }`}
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </Label>
                    <TextareaAutosize
                      value={selectedIgOrganicPosts[activeIgCaptionIndex]?.caption || ""}
                      disabled
                      minRows={2}
                      maxRows={10}
                      className="border border-gray-200 shadom-md rounded-xl bg-gray-100 w-full px-3 py-2 text-sm resize-none focus:outline-none text-gray-500 cursor-not-allowed"
                      style={{
                        scrollbarWidth: "thin",
                        scrollbarColor: "#c7c7c7 transparent",
                      }}
                      placeholder="No caption available"
                    />
                    <div className="px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl">
                      <p className="text-xs text-blue-700">Ad copy will be sourced from the selected Instagram posts.</p>
                    </div>
                  </div>
                ) : (
                  // Partnership code posts: same caption switcher as Instagram posts, but editable.
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      <TemplateIcon className="w-4 h-4" />
                      <span>Ad Copy</span>
                      {resolvedPartnershipCodePosts.length > 1 && (
                        <div className="flex items-center gap-1 ml-auto">
                          <span className="text-xs text-gray-600">
                            {safeCodeCaptionIndex + 1}/{resolvedPartnershipCodePosts.length}
                          </span>
                          <button
                            type="button"
                            aria-label="Previous post caption"
                            disabled={safeCodeCaptionIndex === 0}
                            onClick={() => setActiveCodeCaptionIndex(safeCodeCaptionIndex - 1)}
                            className={`p-0.5 rounded transition-colors ${safeCodeCaptionIndex === 0 ? "text-gray-300 cursor-not-allowed" : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                              }`}
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Next post caption"
                            disabled={safeCodeCaptionIndex === resolvedPartnershipCodePosts.length - 1}
                            onClick={() => setActiveCodeCaptionIndex(safeCodeCaptionIndex + 1)}
                            className={`p-0.5 rounded transition-colors ${safeCodeCaptionIndex === resolvedPartnershipCodePosts.length - 1
                              ? "text-gray-300 cursor-not-allowed"
                              : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                              }`}
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </Label>
                    <TextareaAutosize
                      value={activeCodePost ? partnershipCodeCaptions[activeCodePost.code] ?? activeCodePost.caption ?? "" : ""}
                      onChange={(e) => {
                        if (!activeCodePost) return;
                        const nextValue = e.target.value;
                        setPartnershipCodeCaptions((prev) => ({ ...prev, [activeCodePost.code]: nextValue }));
                      }}
                      minRows={2}
                      maxRows={10}
                      className={formTextareaChrome}
                      style={{
                        scrollbarWidth: "thin",
                        scrollbarColor: "#c7c7c7 transparent",
                      }}
                      placeholder="No caption available"
                    />
                    <div className="px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl">
                      <p className="text-xs text-blue-700">Ad copy starts from each creator post's caption. Edit it here to change the ad's text.</p>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  {hasWebsiteAndPhoneCallAdSets && (
                    <div className="space-y-2">
                      <Label htmlFor="website-call-phone" className="flex items-center gap-2">
                        <Phone className="w-4 h-4" />
                        Phone Number {renderDiffMark("phoneNumber")}
                      </Label>
                      <p className="text-gray-500 text-[12px] font-regular">
                        This phone number will be used for your call ads. <span className="font-semibold">Please add country code as well</span>
                      </p>
                      <Input
                        id="website-call-phone"
                        type="tel"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        className={cn("w-full", formInputChrome)}
                        placeholder="+15551234567. You must add country code without spaces."
                        disabled={!isLoggedIn}
                        required
                      />
                    </div>
                  )}
                  {!isProfileDestinationEngagement && !areAllAdSetsOnAd && <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="flex items-center gap-2">
                        {renderDiffMark(isCatalogueAd ? "link" : showPhoneNumberField ? "phoneNumber" : "link")}
                        {!isCatalogueAd && showPhoneNumberField ? <Phone className="w-4 h-4" /> : <LinkIcon className="w-4 h-4" />}
                        {!isCatalogueAd && showPhoneNumberField
                          ? "Phone Number"
                          : destinationType === "instant_experience"
                            ? "Instant Experience"
                            : "Link (URL)"}
                      </Label>
                      <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
                        {/* Website / Instant Experience switcher hidden from the UI; destinationType logic is unchanged. */}
                        {SHOW_DESTINATION_TYPE_SWITCHER && supportsInstantExperience && (
                          <Tabs
                            value={destinationType}
                            onValueChange={(nextDestinationType) => {
                              if (nextDestinationType === destinationType) return;

                              if (nextDestinationType === "instant_experience") {
                                setDestinationType("instant_experience");
                                setInstantExperienceId("");
                                setLink([""]);
                                setCustomLink("");
                                setShowCustomLink(false);
                                return;
                              }

                              setDestinationType("website");
                              setInstantExperienceId("");
                              setLink([""]);
                            }}
                          >
                            <TabsList className="h-8 rounded-xl bg-gray-100 p-0.5">
                              <TabsTrigger value="website" className="h-7 rounded-lg px-2.5 py-1 text-[11px]">
                                Website
                              </TabsTrigger>
                              <TabsTrigger value="instant_experience" className="h-7 rounded-lg px-2.5 py-1 text-[11px]">
                                Instant Experience
                              </TabsTrigger>
                            </TabsList>
                          </Tabs>
                        )}
                        {isCarouselAd && destinationType === "website" && !showPhoneNumberField && !isCatalogueAd && (
                          <div className="flex items-center space-x-1">
                            <Checkbox
                              id="apply-link-all"
                              checked={link.length === 1}
                              onCheckedChange={(checked) => {
                                if (checked) {
                                  const currentLink = customLink.trim() || link[0] || "";
                                  setLink([currentLink]);
                                } else {
                                  const currentLink = customLink.trim() || link[0] || "";
                                  setLink([currentLink, ""]);
                                }
                              }}
                              className="border-gray-300 w-4 h-4 rounded-md"
                            />
                            <label htmlFor="apply-link-all" className="text-xs font-medium">
                              Apply To All Cards
                            </label>
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Fixed-height row so the Save Link button appearing doesn't shift the input below. */}
                    <div className="flex min-h-6 items-center justify-between gap-2">
                    <p className="min-w-0 text-gray-500 text-[12px] font-regular">
                      {!isCatalogueAd && showPhoneNumberField ? (
                        <>
                          This phone number will be used for your call ads. <span className="font-semibold">Please add country code as well</span>
                        </>
                      ) : isCatalogueAd ? (
                        "Optional destination URL for the catalogue creative."
                      ) : destinationType === "instant_experience" ? (
                        "Choose a published Instant Experience connected to the selected Facebook Page."
                      ) : (
                        "Your UTMs will be auto applied from Preferences"
                      )}
                    </p>
                    {canOfferSaveLink && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!!existingSavedLink}
                        onClick={() => setShowSaveLinkDialog(true)}
                        className="h-6 shrink-0 rounded-full border-gray-300 bg-zinc-800 px-2.5 py-0 text-[11px] text-white hover:bg-zinc-900 hover:text-white animate-in fade-in slide-in-from-bottom-1 duration-500 ease-out fill-mode-both"
                      >
                        {existingSavedLink
                          ? existingSavedLink.title?.trim()
                            ? `Already saved as "${existingSavedLink.title.trim()}"`
                            : "Already saved"
                          : "Save Link"}
                      </Button>
                    )}
                    </div>

                    {isCatalogueAd ? (
                      <Input
                        type="text"
                        value={link[0] || ""}
                        onChange={(event) => {
                          setCustomLink(event.target.value);
                          setLink([event.target.value]);
                        }}
                        className={cn("w-full", formInputChrome)}
                        placeholder="https://example.com"
                        disabled={!isLoggedIn}
                      />
                    ) : showPhoneNumberField ? (
                      <div className="space-y-3">
                        <Input
                          type="tel"
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          className={cn("w-full", formInputChrome)}
                          placeholder="+15551234567. You must add country code without spaces."
                          disabled={!isLoggedIn}
                          required
                        />
                      </div>
                    ) : destinationType === "instant_experience" ? (
                      <div className="space-y-2">
                        <Select
                          value={instantExperienceId || ""}
                          onValueChange={(experienceId) => {
                            setInstantExperienceId(experienceId);
                            setLink([`https://fb.com/canvas_doc/${experienceId}`]);
                          }}
                          disabled={!isLoggedIn || !pageId || instantExperiencesLoading || instantExperiences.length === 0}
                        >
                          <SelectTrigger className={cn("w-full", formFieldChrome)}>
                            <SelectValue
                              placeholder={
                                !pageId
                                  ? "Please select a Facebook Page to fetch related Instant Experiences"
                                  : instantExperiencesLoading
                                    ? "Loading Instant Experiences..."
                                    : instantExperiencesError || "Select an Instant Experience"
                              }
                            />
                          </SelectTrigger>
                          <SelectContent className="max-h-[300px] overflow-y-auto bg-white shadow-lg rounded-xl">
                            {instantExperiences.map((experience) => (
                              <SelectItem
                                key={experience.id}
                                value={experience.id}
                                className="cursor-pointer px-3 py-2 hover:bg-gray-100 rounded-xl mx-2 my-1"
                              >
                                {experience.name || `Instant Experience ${experience.id}`}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : !isCarouselAd || link.length === 1 ? (
                      // Single link mode (normal ads or carousel with "apply to all")
                      <div className="space-y-3">
                        {!showCustomLink && availableLinks.length > 0 && (
                          <SavedLinkSelector links={availableLinks} value={link[0] || ""} onValueChange={handleSavedLinkSelect} disabled={!isLoggedIn} className={formFieldChrome} />
                        )}

                        <div className="flex items-center space-x-2">
                          <div className="space-y-2 w-full">
                            {/* Custom link input */}
                            {(showCustomLink || availableLinks.length === 0) && (
                              <div className="w-full">
                                <Input
                                  type="text"
                                  value={customLink}
                                  onChange={(e) => {
                                    setCustomLink(e.target.value);
                                    handleSavedLinkSelect(e.target.value);
                                  }}
                                  className={cn("w-full", formInputChrome)}
                                  placeholder="https://example.com"
                                  disabled={!isLoggedIn}
                                  required
                                />
                              </div>
                            )}

                            {(availableLinks.length > 0 || IS_STAGING) && (
                              <div className="flex items-center justify-between gap-3">
                                {/* Checkbox toggle - only show if they have saved links */}
                                {availableLinks.length > 0 && (
                                  <div className="flex items-center space-x-2">
                                    <Checkbox
                                      id="custom-link-toggle"
                                      checked={showCustomLink}
                                      onCheckedChange={(checked) => {
                                        setShowCustomLink(checked);
                                        if (!checked) {
                                          setCustomLink("");
                                          const dropdownValue = defaultLink?.url || "";
                                          handleSavedLinkSelect(dropdownValue);
                                        }
                                      }}
                                      className="border-gray-300 w-4 h-4 rounded-md"
                                    />
                                    <label htmlFor="custom-link-toggle" className="text-xs font-medium text-gray-600">
                                      Enter custom link
                                    </label>
                                  </div>
                                )}
                                {IS_STAGING && (
                                  <div className="flex items-center space-x-2">
                                    <Checkbox
                                      id="test-multiple-lps"
                                      checked={testMultipleLps}
                                      onCheckedChange={(checked) => {
                                        setTestMultipleLps(checked === true);
                                        setExtraLandingPages(checked === true ? [{ url: "", custom: availableLinks.length === 0 }] : []);
                                      }}
                                      disabled={!isLoggedIn}
                                      className="border-gray-300 w-4 h-4 rounded-md"
                                    />
                                    <label htmlFor="test-multiple-lps" className="text-xs font-medium text-gray-600">
                                      Test multiple LPs
                                    </label>
                                  </div>
                                )}
                              </div>
                            )}

                            {IS_STAGING && testMultipleLps && (
                              <div className="space-y-2">
                                {extraLandingPages.map((entry, index) => {
                                  const updateEntry = (patch) =>
                                    setExtraLandingPages((previous) => previous.map((item, i) => (i === index ? { ...item, ...patch } : item)));
                                  return (
                                    <div key={index} className="flex items-center gap-2">
                                      <div className="flex-1 min-w-0">
                                        {availableLinks.length > 0 && !entry.custom ? (
                                          <SavedLinkSelector
                                            links={availableLinks}
                                            value={entry.url}
                                            onValueChange={(url) => updateEntry({ url })}
                                            disabled={!isLoggedIn}
                                            className={formFieldChrome}
                                          />
                                        ) : (
                                          <Input
                                            type="text"
                                            value={entry.url}
                                            onChange={(e) => updateEntry({ url: e.target.value })}
                                            className={cn("w-full", formInputChrome)}
                                            placeholder="https://example.com"
                                            disabled={!isLoggedIn}
                                          />
                                        )}
                                      </div>
                                      {availableLinks.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => updateEntry({ custom: !entry.custom, url: "" })}
                                          className="text-xs font-medium text-gray-500 hover:text-gray-700 whitespace-nowrap"
                                        >
                                          {entry.custom ? "Saved" : "Custom"}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setExtraLandingPages((previous) => previous.filter((_, i) => i !== index))}
                                        className="p-0.5 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                                        title="Remove landing page"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={() => setExtraLandingPages((previous) => [...previous, { url: "", custom: availableLinks.length === 0 }])}
                                  disabled={!isLoggedIn}
                                  className="flex items-center text-xs font-medium text-gray-600 hover:text-gray-800"
                                >
                                  <Plus className="mr-1 h-3.5 w-3.5" />
                                  Add landing page
                                </button>
                                <p className="text-gray-500 text-[12px]">
                                  You're making {1 + extraLandingPages.length} ads per creative, one for each landing page.
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      // Multiple links mode (carousel with separate links per card)
                      <div className="space-y-4">
                        {link.map((value, index) => (
                          <div key={index} className="border border-gray-200 rounded-xl p-3 space-y-3">
                            <Label className="text-sm font-medium">Card {index + 1} Link</Label>

                            {(!linkCustomStates || !linkCustomStates[index]) && (
                              <SavedLinkSelector links={availableLinks} value={value || ""} onValueChange={url => handleSavedLinkSelect(url, index)} disabled={!isLoggedIn || availableLinks.length === 0} className={formFieldChrome} />
                            )}

                            <div className="flex items-center justify-between">
                              <div className="flex items-center space-x-2">
                                <Checkbox
                                  id={`custom-link-${index}`}
                                  checked={linkCustomStates?.[index] || false}
                                  onCheckedChange={(checked) => {
                                    const newStates = { ...linkCustomStates };
                                    newStates[index] = checked;
                                    setLinkCustomStates(newStates);

                                    if (!checked) {
                                      // Reset to dropdown value
                                      handleSavedLinkSelect(defaultLink?.url || "", index);
                                    }
                                  }}
                                  className="border-gray-300 w-4 h-4 rounded-md"
                                />
                                <label htmlFor={`custom-link-${index}`} className="text-xs font-medium text-gray-600">
                                  Use custom link
                                </label>
                              </div>

                              {link.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => {
                                    const newLinks = link.filter((_, i) => i !== index);
                                    setLink(newLinks);
                                    // Also clean up custom states
                                    const newStates = { ...linkCustomStates };
                                    delete newStates[index];
                                    setLinkCustomStates(newStates);
                                  }}
                                >
                                  <Trash2 className="w-4 h-4 text-gray-600 hover:text-red-500" />
                                </Button>
                              )}
                            </div>

                            {linkCustomStates?.[index] && (
                              <Input
                                type="text"
                                value={value}
                                onChange={(e) => {
                                  handleSavedLinkSelect(e.target.value, index);
                                }}
                                className={formInputChrome}
                                placeholder="https://example.com"
                                disabled={!isLoggedIn}
                                required
                              />
                            )}
                          </div>
                        ))}

                        {link.length < 10 && (
                          <Button
                            type="button"
                            size="sm"
                            className="w-full rounded-xl shadow bg-zinc-600 hover:bg-black text-white"
                            onClick={() => setLink([...link, ""])}
                          >
                            <Plus className="mr-2 h-4 w-4 text-white" />
                            Add Card Link
                          </Button>
                        )}
                      </div>
                    )}
                    {!showPhoneNumberField && destinationType !== "instant_experience" && selectedIgOrganicPosts.length === 0 && availableDisplayLinks.length > 1 && (
                      <div className="space-y-2 pt-2">
                        <Label htmlFor="display-link" className="flex items-center gap-2">
                          <LinkIcon className="h-4 w-4" />
                          Display Link {renderDiffMark("displayLink")}
                        </Label>
                        <Select value={displayLink || availableDisplayLinks[0]} onValueChange={setDisplayLink} disabled={!isLoggedIn}>
                          <SelectTrigger id="display-link" className={cn("w-full", formFieldChrome)}>
                            <SelectValue placeholder="Select a display link" />
                          </SelectTrigger>
                          <SelectContent className="max-h-[300px] overflow-y-auto bg-white shadow-lg rounded-xl">
                            {availableDisplayLinks.map(url => (
                              <SelectItem key={url} value={url} className="cursor-pointer px-3 py-2 hover:bg-gray-100 rounded-xl mx-2 my-1">
                                {url}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    {availableUtmTemplates.length > 1 && (
                      <div className="space-y-2 pt-2">
                        <Label htmlFor="utm-template" className="flex items-center gap-2">
                          <LinkIcon className="h-4 w-4" />
                          UTMs {renderDiffMark("utmTemplate")}
                        </Label>
                        <UtmTemplateSelector
                          id="utm-template"
                          templates={availableUtmTemplates}
                          value={utmTemplate}
                          onValueChange={setUtmTemplate}
                          disabled={!isLoggedIn}
                          className={formFieldChrome}
                        />
                      </div>
                    )}
                  </div>}

                  {isProfileDestinationEngagement && (
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2">
                        <LinkIcon className="h-4 w-4" />
                        Destination
                      </Label>
                      <div className={cn("grid gap-2", isUnifiedProfileDestination && "sm:grid-cols-2")}>
                        {isWhatsAppDestination && (
                          <div className="flex min-w-0 items-center gap-2 rounded-2xl border border-gray-200 bg-white px-3 py-2 shadow">
                            <img
                              src={selectedProfilePage?.profilePicture || "https://api.withblip.com/backup_page_image.png"}
                              alt={selectedProfilePage?.name || "WhatsApp"}
                              className="h-6 w-6 rounded-full border border-gray-300 object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">
                                {whatsAppPhoneNumbers.length ? whatsAppPhoneNumbers.join(", ") : selectedProfilePage?.name || pageId}
                              </p>
                              <p className="text-xs text-gray-500">
                                {whatsAppPhoneNumbers.length ? "WhatsApp" : "WhatsApp number linked to this Page"}
                              </p>
                            </div>
                          </div>
                        )}
                        {!isWhatsAppDestination && profileDestinationType !== "INSTAGRAM_PROFILE" && (
                          <div className="flex min-w-0 items-center gap-2 rounded-2xl border border-gray-200 bg-white px-3 py-2 shadow">
                            <img
                              src={selectedProfilePage?.profilePicture || "https://api.withblip.com/backup_page_image.png"}
                              alt={selectedProfilePage?.name || "Facebook Page"}
                              className="h-6 w-6 rounded-full border border-gray-300 object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{selectedProfilePage?.name || pageId}</p>
                              <p className="text-xs text-gray-500">Facebook Page</p>
                            </div>
                          </div>
                        )}
                        {!isWhatsAppDestination && profileDestinationType !== "FACEBOOK_PAGE" && (
                          <div className="flex min-w-0 items-center gap-2 rounded-2xl border border-gray-200 bg-white px-3 py-2 shadow">
                            <img
                              src={selectedProfileInstagram?.profilePictureUrl || "https://api.withblip.com/backup_page_image.png"}
                              alt={selectedProfileInstagram?.username || "Instagram Profile"}
                              className="h-6 w-6 rounded-full border border-gray-300 object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">
                                {selectedProfileInstagram?.username ? `@${selectedProfileInstagram.username}` : instagramAccountId}
                              </p>
                              <p className="text-xs text-gray-500">Instagram Profile</p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="cta" className="flex items-center gap-2">
                      {renderDiffMark("cta")}
                      <CTAIcon className="w-4 h-4" />
                      Call-to-Action (CTA)
                    </Label>
                    <Popover open={isProfileDestinationEngagement ? false : ctaOpen} onOpenChange={setCtaOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          id="cta"
                          disabled={!isLoggedIn || isProfileDestinationEngagement}
                          variant="outline"
                          role="combobox"
                          className={cn(formDropdownTriggerChrome, "w-full justify-between px-3 text-sm font-normal")}
                        >
                          <span className={cn("truncate", !isProfileDestinationEngagement && !selectedCtaLabel && "text-muted-foreground")}>
                            {isProfileDestinationEngagement ? fixedProfileCtaLabel : selectedCtaLabel || "Select a CTA"}
                          </span>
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
                            placeholder="Search CTAs..."
                            value={ctaSearch}
                            onValueChange={setCtaSearch}
                            className="bg-transparent"
                            wrapperClassName="bg-gray-50 border-gray-200 rounded-[20px]"
                          />
                          <CommandList className="max-h-none overflow-hidden rounded-2xl" selectOnFocus={false}>
                            <ScrollArea viewportClassName="max-h-[350px]">
                              <CommandGroup>
                                {filteredCtaOptions.map((option) => (
                                  <CommandItem
                                    key={option.value}
                                    value={option.value}
                                    onSelect={() => handleCtaSelect(option.value)}
                                    className={`
                                    px-4 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150
                                    hover:bg-gray-100
                                    ${cta === option.value ? "bg-gray-100 font-semibold" : ""}
                                    `}
                                    data-selected={option.value === cta}
                                  >
                                    {option.label}
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            </ScrollArea>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  </div>
                  {/* Shop Destination Selector - Only show when needed */}
                  <ShopDestinationSelector
                    pageId={pageId}
                    adAccountId={selectedAdAccount}
                    selectedShopDestination={selectedShopDestination}
                    setSelectedShopDestination={setSelectedShopDestination}
                    selectedShopDestinationType={selectedShopDestinationType}
                    setSelectedShopDestinationType={setSelectedShopDestinationType}
                    selectedProductCatalogId={selectedShopProductCatalogId}
                    setSelectedProductCatalogId={setSelectedShopProductCatalogId}
                    isFieldModified={() =>
                      isFormFieldModified?.([
                        "selectedShopDestination",
                        "selectedShopDestinationType",
                        "selectedShopProductCatalogId",
                      ])
                    }
                    isVisible={showShopDestinationSelector}
                  />
                  <ShopDestinationSelector
                    pageId={pageId}
                    adAccountId={selectedAdAccount}
                    selectedShopDestination={productExtensionProductSetId}
                    setSelectedShopDestination={setProductExtensionProductSetId}
                    setSelectedShopDestinationType={NOOP}
                    selectedProductCatalogId={productExtensionProductCatalogId}
                    setSelectedProductCatalogId={setProductExtensionProductCatalogId}
                    isFieldModified={() =>
                      isFormFieldModified?.(["productExtensionProductCatalogId", "productExtensionProductSetId"])
                    }
                    isVisible={showProductExtensionSelector}
                    allowedTypes={["product_set"]}
                    label="Product Set (Optional)"
                    description={
                      <>
                        <span className="text-gray-400">You are seeing this because the catalog items creative enhancement is enabled.</span> Not
                        selecting a product set here can lead to Meta errors.
                      </>
                    }
                    placeholder="Select product set"
                    searchPlaceholder="Search product sets..."
                    emptyLabel="No product sets available"
                    triggerClassName={formFieldChrome}
                  />
                  {showPixelTrackingOverride && selectedAdAccount && (
                    <div className="pt-5">
                      <PixelTracking
                        pixelTracking={pixelTrackingOverride}
                        setPixelTracking={setPixelTrackingOverride}
                        selectedAdAccount={selectedAdAccount}
                        title="Pixel Tracking"
                        description={null}
                        isModified={isFormFieldModified?.("pixelTrackingOverride")}
                        bare
                      />
                    </div>
                  )}
                </div>

                {shouldShowLeadFormSelector && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="leadgen-form" className="flex items-center gap-2">
                        {renderDiffMark("selectedForm")}
                        <FileText className="w-4 h-4" />
                        Select a Form
                      </Label>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!pageId || loadingForms) return;
                          setLoadingForms(true);
                          try {
                            const response = await fetch(`${API_BASE_URL}/auth/fetch-leadgen-forms?pageId=${encodeURIComponent(pageId)}`, {
                              credentials: "include",
                            });
                            const data = await response.json();
                            if (data.success && data.forms) {
                              setLeadgenForms(data.forms);
                            } else {
                              setLeadgenForms([]);
                            }
                          } catch (error) {
                            setLeadgenForms([]);
                          } finally {
                            setLoadingForms(false);
                          }
                        }}
                        disabled={loadingForms}
                        className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 transition-colors disabled:opacity-50"
                      >
                        <RefreshCcw className={cn("w-4 h-4", loadingForms && "animate-spin")} />
                      </button>
                    </div>

                    <Popover open={leadFormOpen} onOpenChange={setLeadFormOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          id="leadgen-form"
                          disabled={!isLoggedIn || loadingForms || leadgenForms.length === 0}
                          variant="outline"
                          role="combobox"
                          className={cn(formDropdownTriggerChrome, "w-full justify-between px-3 text-sm font-normal")}
                        >
                          <span className={cn("truncate", !selectedForm && "text-muted-foreground")}>
                            {loadingForms ? "Loading forms..." : leadgenForms.length === 0 ? "No forms available" : leadgenForms.find((form) => form.id === selectedForm)?.name || "Select a form"}
                          </span>
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        className="min-w-[--radix-popover-trigger-width] w-auto !max-w-none p-0 bg-white shadow-lg rounded-2xl"
                        align="start"
                        sideOffset={4}
                        side="bottom"
                        avoidCollisions={false}
                        style={{ minWidth: "var(--radix-popover-trigger-width)", width: "auto" }}
                      >
                        <Command filter={() => 1} loop={false} value="">
                          <CommandInput
                            placeholder="Search forms..."
                            value={leadFormSearch}
                            onValueChange={setLeadFormSearch}
                            className="bg-transparent"
                            wrapperClassName="bg-gray-50 border-gray-200 rounded-[20px]"
                          />
                          <CommandList className="max-h-none overflow-hidden rounded-2xl" selectOnFocus={false}>
                            <ScrollArea viewportClassName="max-h-[350px]">
                              <CommandGroup>
                                {leadgenForms.filter((form) => form.name?.toLowerCase().includes(leadFormSearch.toLowerCase())).map((form) => (
                                  <CommandItem
                                    key={form.id}
                                    value={form.id}
                                    onSelect={() => {
                                      setSelectedForm(form.id);
                                      setLeadFormOpen(false);
                                      setLeadFormSearch("");
                                    }}
                                    className={cn(
                                      "px-4 py-2 cursor-pointer m-1 rounded-2xl transition-colors duration-150 hover:bg-gray-100",
                                      selectedForm === form.id && "bg-gray-100 font-semibold",
                                    )}
                                    data-selected={form.id === selectedForm}
                                  >
                                    {form.name}
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            </ScrollArea>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  </div>
                )}

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="block">Upload Media</Label>
                      {isCatalogueAd && (
                        <p className="mt-1 text-xs text-gray-500">Optional: add static images. Each image creates a separate catalogue ad.</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {/* "Get Top Ads For Flex" — only when the user has chosen the
                          flexible ad type. Opens a modal that fetches the same
                          flex-ad candidates as the analytics dashboard and imports
                          the selected assets directly into importedFiles. */}
                      {adType === "flexible" && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            if (!selectedAdAccount) {
                              toast.error("Please select an ad account first");
                              return;
                            }
                            setFlexAdsImportOpen(true);
                          }}
                          // Purple border + faint purple drop-shadow to match the
                          // BicepsFlexed icon (text-purple-500 == rgb(168, 85, 247)).
                          // Drop-shadow alpha kept at ~0.25 so it reads as a subtle
                          // lift rather than competing with the sibling button.
                          className={cn(
                            "h-9 px-3 flex items-center gap-1.5 text-black bg-white hover:bg-white border !border-purple-500 shadow-[0_1px_4px_0_rgba(168,85,247,0.25)]",
                            formFieldChrome,
                          )}
                        >
                          <BicepsFlexed className="h-4 w-4 text-purple-500" />
                          View Top Creatives for Flexible Ads
                        </Button>
                      )}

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
                        <PopoverContent align="end" className="bg-white rounded-xl p-2 w-72 border border-gray-200 shadow-lg">
                          <div className="flex flex-col">
                            {UPLOAD_SOURCE_OPTIONS.map((src) => {
                              const checked = uploadSources.includes(src.id);
                              return (
                                <label key={src.id} className="flex items-center gap-2 px-2 py-2 rounded-lg cursor-pointer hover:bg-gray-100">
                                  <Checkbox checked={checked} onCheckedChange={() => toggleUploadSource(src.id)} />
                                  <img src={src.icon} alt="" className={src.dropdownIconClass || "h-4 w-4 object-contain"} />
                                  <span className="text-sm text-gray-800">{src.name}</span>
                                </label>
                              );
                            })}
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>

                  <input ref={csvFileInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvFilePickerChange} />

                  {uploadSources.includes("local") && (
                    <div
                      {...getRootProps()}
                      className={`group cursor-pointer border-2 border-dashed rounded-2xl p-6 text-center transition-colors ${isDragActive ? "border-primary bg-primary/5" : "border-gray-300 hover:border-primary/50"
                        }`}
                    >
                      <input {...getInputProps()} disabled={!isLoggedIn || isImportingCsv} />
                      <div className="flex flex-col items-center gap-2">
                        {isImportingCsv ? (
                          <Loader className="h-6 w-6 animate-spin text-blue-600" />
                        ) : (
                          <Upload className="h-6 w-6 text-gray-500 group-hover:text-black" />
                        )}
                        {isDragActive ? (
                          <p className="text-sm text-gray-500 group-hover:text-black">Drop files here ...</p>
                        ) : (
                          <p className="text-sm text-gray-500 group-hover:text-black">
                            {isImportingCsv
                              ? "Importing CSV…"
                              : isCatalogueAd
                                ? "Drag & drop one image here, or click to select an image"
                                : "Drag & drop media or one CSV here, or click to select files"}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {(() => {
                    const rowSources = uploadSources.filter((s) => {
                      if (s === "local") return false;
                      if (isCatalogueAd && (s === "instagram" || s === "meta_library")) return false;
                      return true;
                    });
                    if (rowSources.length === 0) return null;
                    const mode = rowSources.length <= 2 ? "full" : rowSources.length === 3 ? "compact" : "icon";

                    const renderButton = (src, onClick, disabled = false) => {
                      const fullLabel = src.fullLabel;
                      const compactLabel = src.compactLabel;
                      const iconImg = <img src={src.icon} alt={src.name} className={src.iconClass || "h-4 w-4 object-contain"} />;
                      return (
                        <Button
                          type="button"
                          onClick={onClick}
                          disabled={disabled}
                          className="w-full bg-black hover:bg-zinc-800 text-white rounded-2xl h-[48px] flex items-center justify-center gap-2 px-3 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500 disabled:opacity-100"
                        >
                          {iconImg}
                          {mode === "full" && <span className="truncate">{fullLabel}</span>}
                          {mode === "compact" && <span className="truncate">{compactLabel}</span>}
                        </Button>
                      );
                    };

                    const hasFastUploadSource = rowSources.some((id) => ["drive", "dropbox", "frameio", "onedrive"].includes(id));

                    return (
                      <div className="mb-2 space-y-1">
                        <div className="flex gap-2">
                          {rowSources.map((id) => {
                            const src = UPLOAD_SOURCE_OPTIONS.find((o) => o.id === id);
                            if (!src) return null;

                            if (id === "instagram" || id === "meta_library") {
                              return (
                                <div className="flex-1" key={id}>
                                  <MetaMediaLibraryModal
                                    adAccountId={selectedAdAccount}
                                    isLoggedIn={isLoggedIn}
                                    importedFiles={importedFiles}
                                    setImportedFiles={setImportedFiles}
                                    instagramAccountId={instagramAccountId}
                                    selectedIgOrganicPosts={selectedIgOrganicPosts}
                                    setSelectedIgOrganicPosts={setSelectedIgOrganicPosts}
                                    showSourceSwitcher={false}
                                    renderTrigger={(openWithSource) => {
                                      // Lets the variant overview open the same library from its rows.
                                      metaLibraryOpenersRef.current[id] = openWithSource;
                                      return renderButton(src, () => openWithSource(id));
                                    }}
                                  />
                                </div>
                              );
                            }

                            const clickHandler =
                              id === "csv"
                                ? handleCsvSourceClick
                                : id === "drive"
                                  ? handleDriveClick
                                  : id === "dropbox"
                                    ? handleDropboxClick
                                    : id === "frameio"
                                      ? handleFrameioClick
                                      : id === "onedrive"
                                        ? handleOneDriveClick
                                        : id === "drafts"
                                        ? () => setDraftsModalOpen(true)
                                        : () => { };

                            const draftDisabled = id === "drafts" && !selectedAdAccount;
                            const sourceButton = renderButton(src, clickHandler, draftDisabled);

                            return (
                              <div className="flex-1" key={id}>
                                {draftDisabled ? (
                                  <TooltipProvider delayDuration={0}>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <div className="w-full">{sourceButton}</div>
                                      </TooltipTrigger>
                                      <TooltipContent side="top" className="max-w-xs rounded-xl text-xs">
                                        Select an ad account at the top to view drafts.
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                ) : (
                                  sourceButton
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {hasFastUploadSource && (
                          <p className="px-1 text-[11px] leading-tight text-gray-500">Google Drive/Dropbox/Frame/OneDrive files upload 5X faster</p>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <FrameioPickerModal
                  open={frameioPickerOpen}
                  onOpenChange={setFrameioPickerOpen}
                  onConfirm={handleFrameioFilesSelected}
                  onSwitchAccount={() => launchFrameioAuthPopup({ switchAccount: true })}
                />

                {/* Flex Ads import modal — opened by the "Get Top Ads For Flex"
                    button. mode defaults to 'cpr' since the form doesn't track
                    a CPA/ROAS preference today; the column label adjusts but
                    backend candidate selection is unaffected. */}
                <FlexAdsImportModal
                  open={flexAdsImportOpen}
                  onOpenChange={setFlexAdsImportOpen}
                  adAccountId={selectedAdAccount}
                  conversionEvent={adAccountSettings?.conversionEvent}
                  importedFiles={importedFiles}
                  setImportedFiles={setImportedFiles}
                />

                <DraftsModal
                  open={draftsModalOpen}
                  onOpenChange={setDraftsModalOpen}
                  adAccountId={selectedAdAccount}
                  adAccountName={adAccounts.find((account) => String(account.id) === String(selectedAdAccount))?.name || ""}
                  onRestore={onRestoreDraft}
                />

                {/* Google Picker normally writes absolute top/left coordinates
                    when setVisible runs. Keep this stylesheet mounted before the
                    iframe is created so every launch path is centered from its
                    first painted frame, including CSV/native-file-picker flows. */}
                <style>{`
                  .picker-dialog-bg {
                    position: fixed !important;
                    inset: 0 !important;
                    width: 100vw !important;
                    height: 100vh !important;
                    height: 100dvh !important;
                    z-index: 2147483645 !important;
                  }

                  .picker-dialog {
                    position: fixed !important;
                    top: 50% !important;
                    left: 50% !important;
                    right: auto !important;
                    bottom: auto !important;
                    margin: 0 !important;
                    transform: translate(-50%, -50%) !important;
                    z-index: 2147483646 !important;
                  }

                  .picker-dialog,
                  .picker-dialog-content,
                  .picker-frame {
                    border-radius: 16px !important;
                  }

                  .picker-dialog,
                  .picker-dialog-content {
                    overflow: hidden !important;
                  }
                `}</style>

                {showFolderInput && (
                  <div
                    className="fixed left-1/2 z-[2147483647] w-[calc(100vw-1rem)] max-w-[500px] -translate-x-1/2 rounded-2xl border border-gray-200 bg-white p-3 shadow-lg"
                    style={{
                      // The CSS contract above centers the picker. Anchor this panel's
                      // bottom edge above its calculated top edge and outer frame.
                      bottom: `calc(50% + ${Math.ceil(pickerDialogHeight / 2) + 40}px)`,
                    }}
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <h3 className="min-w-0 truncate font-semibold text-sm">
                          {pendingCsvDriveImport ? "Navigate to Folder" : "Quick Navigate to Folder"}
                        </h3>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setShowFolderInput(false);
                            setFolderLinkValue("");
                          }}
                          className="h-6 w-6 p-0"
                        ></Button>
                      </div>

                      {pendingCsvDriveImport && (
                        <p className="text-xs leading-relaxed text-gray-600">
                          Enter a link to the folder containing these files and select all and import. Google Drive requires explicit file imports
                          into the app. Or manually navigate to the folder in the picker below and import the files
                        </p>
                      )}

                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          type="text"
                          placeholder={pendingCsvDriveImport ? "Paste the CSV creatives folder link" : "Paste Google Drive folder link here"}
                          value={folderLinkValue}
                          onChange={(e) => setFolderLinkValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              handleImportFromFolder();
                            }
                          }}
                          className={cn("min-w-0 flex-1 bg-white", formInputChrome)}
                        />
                        <Button
                          type="button"
                          onClick={handleImportFromFolder}
                          disabled={!folderLinkValue}
                          className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 sm:w-auto"
                        >
                          {isImportingFolder ? (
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
                )}
              </>
            )}
          </div>

          <div className="space-y-1">
            <Popover
              open={draftMenuOpen}
              onOpenChange={(nextOpen) => {
                if (savingDraft && !nextOpen) return;
                setDraftMenuOpen(nextOpen);
                if (!nextOpen) setDraftUpdateMenuOpen(false);
                if (nextOpen && SHOW_DRAFT_UPDATE) loadDraftUpdateOptions();
              }}
            >
              <PopoverAnchor asChild>
                <div className="group flex h-12 w-full overflow-hidden rounded-2xl bg-neutral-950 text-white">
                  <Button
                    type="submit"
                    className="peer h-12 flex-1 rounded-none bg-neutral-950 text-white hover:bg-blue-700 disabled:bg-zinc-400 disabled:text-white disabled:opacity-100 disabled:hover:bg-zinc-400"
                    disabled={publishDisabled || isQueueingJobs}
                  >
                    {isQueueingJobs ? "Publishing Ads..." : "Publish Ads"}
                  </Button>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="relative flex h-12 w-12 items-center justify-center bg-neutral-950 transition before:pointer-events-none before:absolute before:left-0 before:top-3 before:h-6 before:w-px before:bg-white/25 before:transition-opacity hover:bg-zinc-800 group-hover:before:opacity-0 peer-hover:!bg-blue-700 disabled:opacity-50"
                      disabled={savingDraft || !selectedAdAccount}
                      aria-label="Save as draft"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </PopoverTrigger>
                </div>
              </PopoverAnchor>
              <PopoverContent
                align="end"
                side="bottom"
                sideOffset={6}
                avoidCollisions={false}
                className="w-[var(--radix-popover-trigger-width)] rounded-3xl border border-gray-200 bg-gray-100 p-2 shadow-xl"
              >
                <div className="flex items-center gap-1.5">
                  <Input
                    value={draftName}
                    onChange={(event) => setDraftName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        handleSaveDraft();
                      }
                    }}
                    placeholder="Draft name"
                    maxLength={120}
                    className="h-9 min-w-0 flex-1 rounded-xl bg-white px-2.5"
                    autoFocus
                  />
                  <Button
                    type="button"
                    onClick={() => handleSaveDraft()}
                    disabled={savingDraft || !draftName.trim()}
                    className="h-9 shrink-0 rounded-xl bg-black px-3 text-white hover:bg-blue-700"
                  >
                    {savingDraft && draftSaveMode === "save" ? (
                      <>
                        <Loader className="mr-1.5 h-4 w-4 animate-spin" /> Saving...
                      </>
                    ) : (
                      <>
                        <Save className="mr-1 h-4 w-4" /> Save Draft
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleSaveDraft(null, { copyPreviewLink: true })}
                    disabled={savingDraft || !draftName.trim()}
                    className="h-9 shrink-0 rounded-xl bg-blue-600 px-3 text-white hover:bg-blue-700"
                  >
                    {savingDraft && draftSaveMode === "preview" ? (
                      <>
                        <Loader className="mr-1.5 h-4 w-4 animate-spin" /> Copying...
                      </>
                    ) : (
                      <>
                        <Link2 className="mr-1 h-4 w-4" /> Copy Preview Link
                      </>
                    )}
                  </Button>
                  {SHOW_DRAFT_UPDATE && !loadingDraftUpdateOptions && draftUpdateOptions.length > 0 && (
                    <Popover open={draftUpdateMenuOpen} onOpenChange={handleDraftUpdateMenuChange}>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={savingDraft}
                          className="h-9 shrink-0 rounded-xl border-gray-300 bg-white px-3 hover:border-blue-600 hover:bg-blue-600 hover:text-white"
                        >
                          {savingDraft && draftSaveMode === "update" ? (
                            <>
                              <Loader className="mr-1.5 h-4 w-4 animate-spin" /> Updating...
                            </>
                          ) : (
                            "Update"
                          )}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="end" sideOffset={6} className="w-72 rounded-2xl border-gray-200 bg-white p-2 shadow-xl">
                        <p className="px-2 pb-1.5 text-xs font-medium text-gray-500">Select a draft to update</p>
                        <ScrollArea className="h-56">
                          {draftUpdateOptions.map((draft) => (
                            <button
                              key={draft.id}
                              type="button"
                              onClick={() => handleSaveDraft(draft)}
                              className="block w-full rounded-lg px-2.5 py-2 text-left hover:bg-gray-100"
                            >
                              <span className="block truncate text-sm font-medium text-gray-900">{draft.name}</span>
                            </button>
                          ))}
                        </ScrollArea>
                      </PopoverContent>
                    </Popover>
                  )}
                </div>
                {savingDraft && (
                  <div className="mt-2 rounded-xl bg-white px-2 py-1.5">
                    <div className="mb-1 flex items-center justify-between gap-3 text-[11px] text-gray-600">
                      <span className="truncate">{draftSaveProgress.message || "Saving draft..."}</span>
                      <span className="shrink-0 font-medium">{draftSaveProgress.value}%</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Progress value={draftSaveProgress.value} className="h-1.5 flex-1 bg-gray-200 [&>div]:bg-blue-600" />
                      <button
                        type="button"
                        onClick={handleCancelDraftSave}
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-red-600 transition hover:bg-red-50 hover:text-red-700"
                        aria-label="Cancel draft save"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </PopoverContent>
            </Popover>

            {adSetTimingIssue && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">{adSetTimingIssue.message}</div>
            )}

            {variants.length > 1 && hasConfiguredFormSplits && (
              <div className="text-xs text-gray-500 mt-2">
                Publishing {populatedVariantSummaries.length} job{populatedVariantSummaries.length === 1 ? "" : "s"}:{" "}
                {populatedVariantSummaries.map((variant) => `${variant.name} (${variant.count})`).join(" · ")}
              </div>
            )}

            {duplicateFileNameWarnings.map((warning) => (
              <div key={warning.key} className="flex items-start gap-1 p-2 bg-orange-50 border border-orange-200 rounded-xl mt-2">
                <AlertTriangle className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                <span className="text-xs text-orange-700">
                  Group {warning.groupNumber} has 2 files which share the same name {warning.fileName}. This can lead to errors when processing the
                  file by Meta. Consider renaming one of them.
                </span>
              </div>
            ))}

            {hasOverlongAdSetName && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                New ad set names must be 400 characters or fewer. Shorten the name in the affected variant, or in Default when using one new ad set.
              </div>
            )}

            {hasOverlongHeadlines && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                Headlines must be 255 characters or fewer. Please shorten them before publishing.
              </div>
            )}

            {hasOverlongCarouselHeadlines && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                Carousel headlines must be 255 characters or fewer when placement customization is on. Please shorten them before publishing.
              </div>
            )}

            {!isCarouselAd && hasDuplicates && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                Duplicate values found in your text fields — this can lead to errors when making ads. Please remove duplicates before publishing.
              </div>
            )}

            {showShopDestinationSelector && !selectedShopDestination && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">Please select a shop destination</div>
            )}

            {hasCatalogueInvalidMedia && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                Catalogue ads support image files only. Remove videos, GIFs, or unsupported files before publishing.
              </div>
            )}

            {adLimitWarnings.map((warning) => (
              <div key={warning.key} className="flex items-start gap-1 p-1 pl-2 bg-orange-50 border border-orange-200 rounded-2xl mt-2">
                <AlertTriangle className="w-4 h-4 text-orange-500 shrink-0 mt-0.5 mr-0.5" />
                <span className="text-xs text-orange-700">
                  {warning.message}
                </span>
              </div>
            ))}

            {isCarouselAd &&
              files.length + driveFiles.length + dropboxFiles.length + frameioFiles.length + oneDriveFiles.length > 0 &&
              files.length + driveFiles.length + dropboxFiles.length + frameioFiles.length + oneDriveFiles.length < 2 && (
                <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                  Carousel ads require at least 2 files. You have {files.length + driveFiles.length + dropboxFiles.length + frameioFiles.length + oneDriveFiles.length}.
                </div>
              )}

            {isFlexLikeAdType &&
              fileGroups.length === 0 &&
              files.length + driveFiles.length + importedFiles.length + dropboxFiles.length + frameioFiles.length + oneDriveFiles.length > 10 && (
                <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                  This ad type can have maximum 10 files per ad. You have{" "}
                  {files.length + driveFiles.length + importedFiles.length + dropboxFiles.length + frameioFiles.length + oneDriveFiles.length}. Use the group ads button to
                  split them into multiple ads.
                </div>
              )}

            {isMissingDestinationValue && !isDestinationLinkInvalid && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                {showPhoneNumberField || (hasWebsiteAndPhoneCallAdSets && !phoneNumber.trim()) ? "Please provide a phone number" : "Please provide a link URL"}
              </div>
            )}
            {isDestinationLinkInvalid && delayedInvalidLink === destinationLinkValue && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                {destinationLinkValue} is not a valid URL
              </div>
            )}
            {isFacebookShareLink && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                Facebook share links can't be used as the ad link. Open the link and paste the full URL it goes to (for example facebook.com/events/…)
              </div>
            )}
            {enablePlacementCustomization && !isCarouselAd && !isFlexLikeAdType && selectedFiles && selectedFiles.size > 1 && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                You have ungrouped files for placement customization. Use the group ads button on the top right to group files{" "}
              </div>
            )}

            {shouldShowLeadFormSelector && !selectedForm && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                Please select a lead form to publish lead ads
              </div>
            )}

            {!isDuplicationMode && !hasPublishBlockingIssueBeforePage && isPageMissing && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">
                Please select a Facebook page to publish ads
              </div>
            )}

            {!hasPublishBlockingIssueBeforePage && !isPageMissing && isAdSetMissing && (
              <div className="text-xs text-red-600 text-left p-2 bg-red-50 border border-red-200 rounded-xl">Please select an ad set to post to</div>
            )}

            {!isDuplicationMode &&
              !publishDisabled &&
              !hasAdNameFormulaConfigured &&
              adName === "Ad Generated Through Blip" &&
              !(showShopDestinationSelector && !selectedShopDestination) &&
              !(!isCarouselAd && hasDuplicates) &&
              !isMissingDestinationValue &&
              !(shouldShowLeadFormSelector && !selectedForm) && (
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
                  disabled={!isLoggedIn}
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

              {/* Schedule — pushed to the right, only for sales/app promo */}
              {canShowAdSchedule && (
                <div className="flex items-center gap-2">
                  <Popover open={showSchedule} onOpenChange={setShowSchedule}>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className={cn(
                          "inline-flex h-10 min-w-[128px] items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium shadow-sm transition-colors",
                          adScheduleStartTime || adScheduleEndTime
                            ? "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                            : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50",
                        )}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {renderDiffMark(["adScheduleStartTime", "adScheduleEndTime"])}
                        <span>Ad Schedule</span>
                      </button>
                    </PopoverTrigger>

                    <PopoverContent
                      className="w-[380px] max-w-[92vw] rounded-[21px] border border-gray-200 bg-white p-5 shadow-xl"
                      align="end"
                      sideOffset={10}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-sm font-semibold text-gray-800">Ad Schedule</p>
                          <span className="truncate text-xs font-medium text-gray-400">{userTimeZone}</span>
                        </div>

                        <ScheduleDateTimePicker
                          label="Start Time"
                          value={adScheduleStartTime}
                          minDateTime={scheduleStartMinTime}
                          onChange={(iso) => setAdScheduleStartTime(iso)}
                          onClear={() => setAdScheduleStartTime(null)}
                        />

                        <ScheduleDateTimePicker
                          label="End Time"
                          value={adScheduleEndTime}
                          onChange={(iso) => setAdScheduleEndTime(iso)}
                          onClear={() => setAdScheduleEndTime(null)}
                        />

                        {formatScheduleLabel() && (
                          <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2">
                            <p className="text-xs font-medium text-gray-600">{formatScheduleLabel()}</p>

                            {isStartScheduleNotFuture && <p className="text-xs text-amber-700">Start time selected is in the past.</p>}
                          </div>
                        )}

                        {isEndScheduleBeforeStart && (
                          <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                            End time must be after start time
                          </p>
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              )}
            </div>

            {/* Schedule summary — right-aligned */}
            {canShowAdSchedule && formatScheduleLabel() && (
              <div className="flex items-center justify-end gap-1.5">
                <p className="text-xs text-blue-600">{formatScheduleLabel()}</p>
                <button
                  type="button"
                  onClick={() => {
                    setAdScheduleStartTime(null);
                    setAdScheduleEndTime(null);
                  }}
                  className="p-0.5 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                  title="Clear schedule"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center space-x-2 rounded-xl transition-colors duration-150">
              <Checkbox
                id="discloseAiMedia"
                checked={discloseAiMedia}
                onCheckedChange={(checked) => setDiscloseAiMedia(Boolean(checked))}
                disabled={!isLoggedIn}
                className="rounded-md focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0"
              />
              <Label htmlFor="discloseAiMedia" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                Disclose AI Media
              </Label>
            </div>

            <div className="flex items-center space-x-2 rounded-xl transition-colors duration-150">
              <Checkbox
                id="preserveMedia"
                checked={preserveMedia}
                onCheckedChange={setPreserveMedia}
                disabled={!isLoggedIn}
                className="rounded-md focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0"
              />
              <Label htmlFor="preserveMedia" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                Don't clear media after publishing ads
              </Label>
            </div>
          </div>
          {hasPoliticalCampaign && (
            <div className="flex items-center space-x-2 rounded-xl transition-colors duration-150">
              <Checkbox
                id="isPoliticalAd"
                checked={isPoliticalAd}
                onCheckedChange={(checked) => setIsPoliticalAd(checked === true)}
                disabled={!isLoggedIn}
                className="rounded-md focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0"
              />
              <Label htmlFor="isPoliticalAd" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                Political Ad
              </Label>
            </div>
          )}
          {supportsPromoCode && (
          <div className="space-y-1">
            <div className="flex items-center space-x-2 rounded-xl transition-colors duration-150">
              <Checkbox
                id="promoCodeAutoDetect"
                checked={promoCodeAutoDetect}
                onCheckedChange={(checked) => setPromoCodeAutoDetect(checked === true)}
                disabled={!isLoggedIn}
                className="rounded-md focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0"
              />
              <Label htmlFor="promoCodeAutoDetect" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                Promo code
              </Label>
            </div>
            {promoCodeAutoDetect && (
              <p className="text-gray-500 text-[12px] pl-6">
                This only works if Meta can auto-detect a promo code in your primary text.
              </p>
            )}
          </div>
          )}
        </form>
      </CardContent>
      {showSaveNewDialog && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center"
          style={{ position: "fixed", top: -20, left: 0, right: 0, bottom: 0 }}
        >
          {/* Overlay */}
          <div
            className="absolute inset-0 bg-black/30"
            onClick={() => {
              setShowSaveNewDialog(false);
              setNewTemplateNameInput("");
            }}
            style={{ animation: "templateBtnIn 0.2s ease-out forwards" }}
          />
          {/* Dialog */}
          <div
            className="relative bg-white rounded-2xl shadow-xl border border-gray-200 w-[400px] p-6 space-y-4"
            style={{ animation: "templateBtnIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-lg font-semibold">Save as New Template</h3>
              <p className="text-sm text-gray-500 mt-1">Give your new copy template a name.</p>
            </div>
            <Input
              value={newTemplateNameInput}
              onChange={(e) => setNewTemplateNameInput(e.target.value)}
              placeholder="e.g. Summer Sale Copy"
              className={formFieldChrome}
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && !copyTemplates[newTemplateNameInput.trim()] && handleSaveAsNewTemplate()}
            />
            {copyTemplates[newTemplateNameInput.trim()] && <p className="text-xs text-red-500">A template with this name already exists.</p>}
            <div className="flex justify-end gap-2 pt-2">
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
                className="bg-blue-600 text-white rounded-xl hover:bg-blue-700 min-w-[80px]"
                disabled={!newTemplateNameInput.trim() || !!copyTemplates[newTemplateNameInput.trim()] || isSavingNew}
                onClick={handleSaveAsNewTemplate}
              >
                {isSavingNew ? (
                  <>
                    <Loader className="w-3 h-3 animate-spin mr-1" />
                    Saving Template...
                  </>
                ) : (
                  "Save"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
      {showSaveLinkDialog && (
        // Appears instantly — no entry animation on the overlay or the dialog.
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center"
          style={{ position: "fixed", top: -20, left: 0, right: 0, bottom: 0 }}
        >
          <div className="absolute inset-0 bg-black/30" onClick={closeSaveLinkDialog} />
          <div
            className="relative bg-white rounded-2xl shadow-xl border border-gray-200 w-[400px] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-lg font-semibold">Save Link</h3>
              <p className="text-sm text-gray-500 mt-1">Add it to this ad account's saved links.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="save-link-title" className="flex items-center gap-1.5 text-xs text-gray-600">
                <Type className="h-3.5 w-3.5" aria-hidden="true" />
                Title (optional)
              </Label>
              <Input
                id="save-link-title"
                value={newLinkTitleInput}
                onChange={(e) => setNewLinkTitleInput(e.target.value)}
                placeholder="e.g. Summer Sale LP"
                className={formFieldChrome}
                autoFocus
                onKeyDown={(e) => e.key === "Enter" && !isSavingLink && handleSaveCustomLink()}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="save-link-url" className="flex items-center gap-1.5 text-xs text-gray-600">
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Link
              </Label>
              <TooltipProvider delayDuration={200}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Input
                      id="save-link-url"
                      value={customLinkToSave}
                      readOnly
                      tabIndex={-1}
                      className={cn("w-[352px] truncate cursor-default", formFieldChrome, "text-black")}
                    />
                  </TooltipTrigger>
                  <TooltipContent className="z-[10000] max-w-sm break-all rounded-xl bg-zinc-800 px-3 py-2 text-white">
                    {customLinkToSave}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <Button variant="outline" className="w-full rounded-xl" onClick={closeSaveLinkDialog}>
                Cancel
              </Button>
              <Button
                className="w-full bg-blue-600 text-white rounded-xl hover:bg-blue-700"
                disabled={isSavingLink || !customLinkToSave || !!existingSavedLink}
                onClick={handleSaveCustomLink}
              >
                {isSavingLink ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        </div>
      )}
      {showCsvImportGuide && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/35"
            onClick={() => {
              setShowCsvImportGuide(false);
              setSelectedCsvFile(null);
              setIsCsvDragActive(false);
            }}
          />
          <div
            className="relative max-h-[calc(100vh-2rem)] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto rounded-[28px] border border-gray-200 bg-white p-6 shadow-xl"
            style={{ animation: "templateBtnIn 0.2s ease-out forwards" }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close CSV import guide"
              className="absolute right-4 top-4 rounded-full p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-black"
              onClick={() => {
                setShowCsvImportGuide(false);
                setSelectedCsvFile(null);
                setIsCsvDragActive(false);
              }}
            >
              <X className="h-4 w-4" />
            </button>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <img src={CsvFileIcon} alt="" className="h-6 w-6 object-contain" />
                <h3 className="pr-10 text-lg font-semibold text-gray-900">Import ad variants from CSV</h3>
              </div>
            </div>

            <div className="mt-4 text-left text-sm leading-6 text-gray-700">
              <ul className="list-disc space-y-2 pl-5">
                <li>Each CSV Row becomes a new form variant.</li>
                <li>
                  Columns Supported: <strong>Campaign Name</strong>, <strong>Ad Set Name</strong>, <strong>Ad Name</strong>,{" "}
                  <strong>Facebook Page</strong>, <strong>URL</strong>, <strong>Google Drive Link</strong>, <strong>Primary Text</strong>,{" "}
                  <strong>Headlines</strong> and <strong>Descriptions</strong> 1 through 5, and <strong>CTA</strong>.
                </li>
                <li>CTA takes any call to action from the form's CTA list, e.g. Shop Now or Learn More.</li>
                <li>
                  For a placement-customized ad, fill <strong>Google Drive Link 2</strong> and <strong>3</strong> (optional) with the other
                  sizes of the same creative. The 2–3 files in one row become one ad.
                </li>
                <li>Ad Name and Facebook Page are suggested to be setup in preferences.</li>
                <li>All other columns are optional and can be omitted.</li>
                <li>
                  When Drive links are included, keep the creatives in one folder. After the CSV is read, paste that folder link and select all
                  referenced files in Google Drive.
                </li>
                <li>
                  If you're not using google drive then you can leave out that column and manually upload creatives and assign them to variants as
                  well.
                </li>
                <li>Only single image/video ad type is currently supported.</li>
              </ul>
            </div>

            <div className="mt-5 space-y-5 border-t border-gray-100 pt-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-gray-900">1. Prepare your sheet</p>
                  <p className="mt-0.5 text-xs text-gray-500">Start with the latest CSV template.</p>
                </div>
                <Button
                  type="button"
                  className="h-10 shrink-0 rounded-xl bg-gray-100 px-4 text-black shadow-none hover:bg-gray-200 hover:text-black"
                  onClick={() => void downloadCsvTemplate()}
                >
                  Download Template
                </Button>
              </div>

              <div>
                <p className="text-sm font-semibold text-gray-900">2. Upload and import</p>
                <button
                  type="button"
                  className={cn(
                    "mt-2 flex min-h-24 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-4 text-center transition-colors",
                    isCsvDragActive ? "border-blue-500 bg-blue-50" : "border-gray-300 bg-gray-50 hover:border-blue-400 hover:bg-blue-50/50",
                  )}
                  disabled={isImportingCsv}
                  onClick={() => csvFileInputRef.current?.click()}
                  onDragEnter={(event) => {
                    event.preventDefault();
                    if (!isImportingCsv) setIsCsvDragActive(true);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (!isImportingCsv) setIsCsvDragActive(true);
                  }}
                  onDragLeave={(event) => {
                    event.preventDefault();
                    if (!event.currentTarget.contains(event.relatedTarget)) setIsCsvDragActive(false);
                  }}
                  onDrop={handleCsvGuideDrop}
                >
                  <Upload className="h-5 w-5 text-gray-500" />
                  {selectedCsvFile ? (
                    <>
                      <span className="mt-2 max-w-full truncate text-sm font-medium text-gray-900">{selectedCsvFile.name}</span>
                      <span className="mt-0.5 text-xs text-gray-500">Click or drop another CSV to replace it</span>
                    </>
                  ) : (
                    <>
                      <span className="mt-2 text-sm font-medium text-gray-700">Drag &amp; drop your CSV here</span>
                      <span className="mt-0.5 text-xs text-gray-500">or click to choose a file</span>
                    </>
                  )}
                </button>
              </div>

              <Button
                type="button"
                className="h-12 w-full rounded-2xl bg-zinc-900 text-white hover:bg-zinc-800"
                disabled={!selectedCsvFile || isImportingCsv}
                onClick={() => handleCsvSelection(selectedCsvFile)}
              >
                {isImportingCsv && <Loader className="mr-2 h-4 w-4 animate-spin" />}
                {isImportingCsv ? "Importing CSV…" : "Import CSV"}
              </Button>
            </div>
          </div>
        </div>
      )}
      {showFrameioConnectDialog && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/35"
            onClick={() => {
              setShowFrameioConnectDialog(false);
              setShowFrameioConnectHelp(false);
            }}
          />
          <div
            className="relative w-[min(28rem,calc(100vw-2rem))] rounded-[28px] border border-gray-200 bg-white p-6 shadow-xl"
            style={{ animation: "templateBtnIn 0.2s ease-out forwards" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <img src={FrameIcon} alt="Frame.io" className="h-7 w-7 rounded-sm object-cover" />
                <h3 className="text-lg font-semibold text-gray-900">Connect Frame IO</h3>
              </div>
              <p className="text-sm text-gray-600">
                Heads up, your Frame.io account needs to be connected to Adobe Authentication for this integratation to work.
              </p>
              <p className="text-sm font-bold text-gray-600">This is mostly an issue for older Frame Accounts.</p>
              <button
                type="button"
                onClick={() => setShowFrameioConnectHelp((prev) => !prev)}
                className="inline-flex w-full items-start justify-start gap-1 text-left text-sm font-medium text-blue-600 transition-colors hover:text-blue-700"
              >
                What to do if your Frame account is not connected to Adobe / Not sure if it is.
                <ChevronDown className={cn("h-4 w-4 transition-transform", showFrameioConnectHelp && "rotate-180")} />
              </button>
            </div>

            {showFrameioConnectHelp && (
              <div className="mt-3 rounded-2xl bg-blue-50 p-4 text-sm text-blue-900">
                <div className="space-y-2">
                  <p>
                    <span className="mr-1 font-semibold">1.</span>
                    In Frame.io go to{" "}
                    <span className="font-bold">Avatar → Settings → Profile → Authentication → Connect next to Adobe Authentication.</span>
                  </p>
                  <p>
                    <span className="mr-1 font-semibold">2.</span>
                    Your Adobe and Frame emails must match.
                  </p>
                  <p>
                    <span className="mr-1 font-semibold">3.</span>
                    If Connect Option is missing, it could be due to SSO or Google sign-in being enabled. You will have to disbale those.
                  </p>
                </div>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="outline"
                className="rounded-xl"
                onClick={() => {
                  setShowFrameioConnectDialog(false);
                  setShowFrameioConnectHelp(false);
                }}
              >
                Cancel
              </Button>
              <Button
                className="rounded-xl bg-blue-600 text-white hover:bg-blue-700"
                onClick={() => {
                  setShowFrameioConnectDialog(false);
                  setShowFrameioConnectHelp(false);
                  launchFrameioAuthPopup();
                }}
              >
                Continue to Sign In
              </Button>
            </div>
          </div>
        </div>
      )}
      {failedPreviewUrl && (
        <div
          role="alert"
          className="fixed bottom-6 left-6 z-[10000] w-[min(24rem,calc(100vw-3rem))] rounded-[28px] border border-[#bffdd9] bg-[#edfef3] p-5 shadow-2xl animate-in fade-in slide-in-from-bottom-3 duration-200"
        >
          <button
            type="button"
            aria-label="Close preview link copy notification"
            onClick={() => setFailedPreviewUrl("")}
            className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border border-[#bffdd9] bg-[#edfef3] text-[#008a2e] shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008a2e] focus-visible:ring-offset-2"
          >
            <X className="h-3 w-3" />
          </button>
          <p className="text-sm font-medium text-[#008a2e]">Auto link copy failed. Form saved as a draft.</p>
          <Button
            type="button"
            onClick={handleRetryPreviewCopy}
            className="mt-3 h-10 w-full rounded-xl bg-[#008a2e] px-3 text-white hover:bg-[#007526]"
          >
            <Link2 className="mr-1.5 h-4 w-4" />
            Click to Copy link
          </Button>
        </div>
      )}
      {showVariantsGuide && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-[60] bg-black/60 animate-in fade-in duration-200"
            onClick={dismissVariantsGuide}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="variants-guide-title"
            className="fixed bottom-[6.5rem] left-1/2 z-[62] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 rounded-3xl bg-white p-5 pr-10 text-gray-900 shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-300"
          >
            <button
              type="button"
              onClick={dismissVariantsGuide}
              aria-label="Close variants guide"
              className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 id="variants-guide-title" className="sr-only">About variants</h2>
            <ol className="space-y-3 text-sm leading-snug">
              {[
                "You are now creating 'variants' of the ad data.",
                "You can then assign the different media files to different variants on the right panel.",
                "In each variant you can change the copy, ad name, ad set posted to, landing page URL and more!",
              ].map((text, index) => (
                <li key={index} className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-[11px] font-semibold text-white">
                    {index + 1}
                  </span>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
            {/* Pointer toward the variant pill below */}
            <span aria-hidden="true" className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-white" />
          </div>
        </>
      )}
      {variants.length > 1 && (
        <div
          // Raised above the guide's overlay so the pill stays visible; any click on it also closes the guide.
          onClickCapture={showVariantsGuide ? dismissVariantsGuide : undefined}
          className={cn(
            "fixed bottom-6 left-1/2 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-2 rounded-full border border-black bg-black px-2 py-2 text-white shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300",
            showVariantsGuide ? "z-[61]" : "z-40",
          )}
        >
          <ScrollArea type="always" className={cn("rounded-full", shouldScrollVariantPicker && "w-[34rem] max-w-[calc(100vw-9rem)] pb-2")}>
            <div className="flex w-max items-center gap-1 pr-1">
              {variants.map((variant) => {
                const isActive = variant.id === activeVariantId;
                const assignedCount = countFilesForVariant(variant.id);

                return (
                  <div key={variant.id} className="group flex shrink-0 items-center">
                    <button
                      type="button"
                      onClick={() => {
                        switchVariant(variant.id);
                        if (showVariantOverview) onToggleVariantOverview(false);
                      }}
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
                        aria-label={`Delete ${variant.name}`}
                        className="ml-0.5 rounded-full p-1 text-white/60 opacity-0 transition group-hover:opacity-100 hover:bg-white/10 hover:text-white"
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
            <button
              type="button"
              onClick={handleAddVariant}
              aria-label="Add variant"
              className="rounded-full p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
            >
              <Plus className="h-4 w-4" />
            </button>
            {showVariantOverview ? (
              <button
                type="button"
                onClick={() => onToggleVariantOverview(false)}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 py-2 text-sm font-medium text-black transition hover:bg-white/90"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to editor
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onToggleVariantOverview(true)}
                aria-label="View variant overview"
                className="rounded-full p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
              >
                <Eye className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDeleteAllVariantsDialog(true)}
              aria-label="Delete all variants"
              className="rounded-full p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
      {showVariantOverview &&
        variantOverviewHost &&
        createPortal(
          <VariantOverview
            rows={variantOverviewRows}
            campaigns={campaigns}
            pages={pages}
            copyTemplates={copyTemplates}
            defaultTemplateName={defaultTemplateName}
            availableLinks={availableLinks}
            ctaOptions={ctaOptions}
            uploadSources={overviewUploadSources}
            onUpload={handleOverviewUpload}
            customVariables={adAccountSettings.customVariables || []}
            showAdSetNameVariable={showAdSetNameVariable}
            loadingAdSetVariantIds={loadingAdSetVariantIds}
            onCampaignToggle={handleOverviewCampaignToggle}
            onAdSetsChange={handleOverviewAdSetsChange}
            onStartNewAdSet={handleOverviewStartNewAdSet}
            onNewAdSetChange={handleOverviewNewAdSetChange}
            onPageSelect={handleOverviewPageSelect}
            onPageInstagramCreated={handleOverviewPageInstagramCreated}
            onTemplateSelect={handleOverviewTemplateSelect}
            onLinkSelect={handleOverviewLinkSelect}
            onLinkInputChange={handleOverviewLinkInputChange}
            onCustomLinkChange={handleOverviewCustomLinkChange}
            onCustomLinkToggle={handleOverviewCustomLinkToggle}
            onFieldsChange={updateVariantFields}
            onCopyChange={handleOverviewCopyChange}
          />,
          variantOverviewHost,
        )}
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
              <Button variant="outline" className="w-full rounded-xl" onClick={() => setShowDeleteAllVariantsDialog(false)}>
                Cancel
              </Button>
              <Button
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
      <Dialog open={showMetaActionHelp} onOpenChange={setShowMetaActionHelp}>
        <DialogContent disableSlide overlayClassName="bg-gray-900/20" className="w-[min(32rem,calc(100vw-2rem))] rounded-[28px] border-gray-200 p-6 sm:rounded-[28px]">
          {/* Testing a 2FA re-auth workaround. If it doesn't clear the block, restore this copy:
          <DialogHeader>
            <DialogTitle>How to continue ad creation</DialogTitle>
            <DialogDescription>Complete these steps in Meta, then try publishing through Blip again.</DialogDescription>
          </DialogHeader>
          <ol className="ml-5 list-decimal space-y-4 text-sm leading-6 text-gray-700">
            <li>Sometimes Meta’s AI system can falsely flag and stop ads from getting published when made through an app. Here’s how to fix it.</li>
            <li>
              Manually make a campaign → ad set → ad in Ads Manager. Then publish a new ad through Blip in this freshly made ad set. It sends a positive
              signal to Meta to continue ad creation.
            </li>
          </ol>
          */}
          <DialogHeader>
            <DialogTitle>Verify your identity</DialogTitle>
            <DialogDescription>Meta requires you to verify your identity to confirm ad creation.</DialogDescription>
          </DialogHeader>
          <Button
            type="button"
            className="w-full bg-[#1877F2] hover:bg-[#0866FF] text-white rounded-2xl shadow-md flex items-center justify-center gap-2 h-[44px]"
            onClick={() => {
              const actId = String(metaActionAdAccountId || "").replace(/^act_/, "");
              const account = adAccounts.find((a) => a.id === metaActionAdAccountId);
              const bizId = account?.business_id || "";
              const next = `https://business.facebook.com/adsmanager/manage/campaigns?act=${actId}${bizId ? `&business_id=${bizId}` : ""}`;
              window.open(`https://business.facebook.com/security/twofactor/reauth/?twofac_next=${encodeURIComponent(next)}`, "_blank");
            }}
          >
            <img src="https://api.withblip.com/facebooklogo.png" alt="Facebook" className="w-5 h-5" />
            Verify identity
          </Button>
          <p className="text-sm font-semibold leading-6 text-gray-900">Once you've verified, come back to Blip and try creating your ads again.</p>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
