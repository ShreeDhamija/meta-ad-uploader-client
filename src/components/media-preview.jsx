"use client";

import Groupads from "@/assets/icons/groupads.svg?react";
import RocketImg from "@/assets/rocketpreview.webp";
import Uploadimg from "@/assets/upload.webp";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronDown, CirclePlus, ExternalLink, GripVertical, Loader2, Play, Rocket, Trash, X } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { v4 as uuidv4 } from "uuid";
const API_BASE_URL = import.meta.env.VITE_API_URL || "https://api.withblip.com";

function withUniqueId(file) {
  if (file.isDrive || file.isDropbox || file.isFrameio || file.isOneDrive) return file; // Drive/Dropbox already have unique id
  if (file.uniqueId) return file; // already tagged
  file.uniqueId = `${file.name}-${file.lastModified || Date.now()}-${uuidv4()}`;
  return file;
}

// Helper function to get unique file ID
const getFileId = (file) => {
  if (file.isDrive) return file.id;
  if (file.isDropbox) return file.dropboxId;
  if (file.isFrameio) return file.frameioId;
  if (file.isOneDrive) return file.oneDriveId;
  if (file.isMetaLibrary) return file.type === "image" ? file.hash : file.id;
  return file.uniqueId || file.name;
};

const isVideoFile = (file) => {
  if (!file) return false;
  const type = file.type || file.mimeType || "";
  if (type.startsWith("video/") || type === "video/quicktime") return true;

  const name = file.name || file.originalname || "";
  return /\.(mov|mp4|avi|webm|mkv|m4v)$/i.test(name);
};

const VARIANT_COLORS = ["#6b7280", "#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899"];

const getGroupFileIds = (group) => (Array.isArray(group) ? group : group?.fileIds || []);

const createFileGroup = (fileIds) => ({
  id: uuidv4(),
  fileIds: [...fileIds],
});

const getPlacementCarouselCardId = (groupId, pair) => JSON.stringify([groupId, ...pair]);

function VariantDot({ variantId, variants }) {
  const idx = variants.findIndex((variant) => variant.id === variantId);
  const color = VARIANT_COLORS[Math.max(0, idx) % VARIANT_COLORS.length];

  return <span className="inline-block h-2 w-2 rounded-full shrink-0" style={{ background: color }} />;
}

function VariantAssignmentPopover({ assignedVariantId, variants, onAssignVariant, onAddVariant, triggerClassName = "", sideOffset = 6, triggerLabel, disabled = false }) {
  const [open, setOpen] = useState(false);
  const activeVariantName = variants.find((variant) => variant.id === assignedVariantId)?.name || "Default";

  const knownVariantIdsRef = useRef(null);
  if (knownVariantIdsRef.current === null) {
    knownVariantIdsRef.current = new Set(variants.map((variant) => variant.id));
  }

  useEffect(() => {
    variants.forEach((variant) => knownVariantIdsRef.current.add(variant.id));
  }, [variants]);

  const handleSelect = (variantId) => {
    onAssignVariant(variantId);
    setOpen(false);
  };

  const handleAdd = () => {
    onAddVariant?.();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-gray-200 bg-white px-2.5 py-1 text-xs text-gray-900 shadow-sm transition hover:bg-white ${triggerClassName}`.trim()}
          onClick={(e) => e.stopPropagation()}
        >
          {assignedVariantId && <VariantDot variantId={assignedVariantId} variants={variants} />}
          <span className="whitespace-nowrap">{triggerLabel || activeVariantName}</span>
          <ChevronDown className="h-3 w-3 shrink-0 text-gray-500" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={sideOffset}
        className="w-44 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg"
        style={{ minWidth: "var(--radix-popover-trigger-width)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {variants.map((variant) => {
          const isNew = !knownVariantIdsRef.current.has(variant.id);
          return (
            <button
              key={variant.id}
              type="button"
              onClick={() => handleSelect(variant.id)}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-gray-100 ${isNew ? "animate-in slide-in-from-top-2 fade-in duration-300" : ""}`}
            >
              <VariantDot variantId={variant.id} variants={variants} />
              <span className="whitespace-nowrap">{variant.name}</span>
            </button>
          );
        })}
        {onAddVariant && (
          <>
            <div className="my-1 h-px bg-gray-100" />
            <button
              type="button"
              onClick={handleAdd}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
            >
              <CirclePlus className="h-3.5 w-3.5 shrink-0 text-gray-500" />
              <span className="whitespace-nowrap">Add variant</span>
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function FileNameTooltip({ name }) {
  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>
          <p className="mt-1 ml-1 text-sm truncate">{name}</p>
        </TooltipTrigger>
        <TooltipContent side="top" align="start" className="max-w-[320px] break-words text-xs">
          {name}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

const LOCAL_VIDEO_SCRUB_FRAME_COUNT = 6;
const LOCAL_VIDEO_SCRUB_MAX_SIZE = 320;
const LOCAL_VIDEO_SCRUB_QUALITY = 0.7;
const localVideoScrubCache = new Map();
const localVideoScrubPendingCache = new Map();

function waitForVideoEvent(video, eventName, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timeout);
      video.removeEventListener(eventName, handleEvent);
      video.removeEventListener("error", handleError);
    };
    const handleEvent = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(new Error(`Video ${eventName} failed`));
    };
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Video ${eventName} timed out`));
    }, timeoutMs);

    video.addEventListener(eventName, handleEvent, { once: true });
    video.addEventListener("error", handleError, { once: true });
  });
}

async function generateLocalVideoScrubFrames(file) {
  const fileId = getFileId(file);
  if (localVideoScrubCache.has(fileId)) return localVideoScrubCache.get(fileId);
  if (localVideoScrubPendingCache.has(fileId)) return localVideoScrubPendingCache.get(fileId);

  const pending = generateLocalVideoScrubFramesUncached(file, fileId).finally(() => localVideoScrubPendingCache.delete(fileId));
  localVideoScrubPendingCache.set(fileId, pending);
  return pending;
}

async function generateLocalVideoScrubFramesUncached(file, fileId) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");

  try {
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    await waitForVideoEvent(video, "loadedmetadata");
    if (video.readyState < 2) {
      await waitForVideoEvent(video, "loadeddata");
    }

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const scale = Math.min(1, LOCAL_VIDEO_SCRUB_MAX_SIZE / Math.max(video.videoWidth || 1, video.videoHeight || 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((video.videoWidth || LOCAL_VIDEO_SCRUB_MAX_SIZE) * scale));
    canvas.height = Math.max(1, Math.round((video.videoHeight || LOCAL_VIDEO_SCRUB_MAX_SIZE) * scale));
    const ctx = canvas.getContext("2d");
    const frames = [];

    for (let i = 0; i < LOCAL_VIDEO_SCRUB_FRAME_COUNT; i += 1) {
      const progress = (i + 0.5) / LOCAL_VIDEO_SCRUB_FRAME_COUNT;
      const targetTime = Math.min(Math.max(duration * progress, 0.05), Math.max(duration - 0.05, 0));

      if (Math.abs(video.currentTime - targetTime) > 0.01) {
        video.currentTime = targetTime;
        await waitForVideoEvent(video, "seeked");
      }

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL("image/jpeg", LOCAL_VIDEO_SCRUB_QUALITY));
    }

    localVideoScrubCache.set(fileId, frames);
    if (localVideoScrubCache.size > 60) {
      localVideoScrubCache.delete(localVideoScrubCache.keys().next().value);
    }

    return frames;
  } finally {
    URL.revokeObjectURL(url);
    video.removeAttribute("src");
    video.load();
  }
}

function LocalVideoScrubber({ file, thumbnailSrc, fallbackSrc, className }) {
  const [frames, setFrames] = useState(() => localVideoScrubCache.get(getFileId(file)) || null);
  const [activeFrameIndex, setActiveFrameIndex] = useState(0);
  const [cursorRatio, setCursorRatio] = useState(0.5);
  const [isHovering, setIsHovering] = useState(false);
  const [isLoadingFrames, setIsLoadingFrames] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setFrames(localVideoScrubCache.get(getFileId(file)) || null);
    setActiveFrameIndex(0);
    setCursorRatio(0.5);
    setIsHovering(false);
    setIsLoadingFrames(false);
  }, [file]);

  const ensureFrames = useCallback(async () => {
    if (frames || isLoadingFrames) return;

    setIsLoadingFrames(true);
    try {
      const nextFrames = await generateLocalVideoScrubFrames(file);
      if (isMountedRef.current) setFrames(nextFrames);
    } catch (error) {
      console.error(`Video scrub preview failed for ${file.name}:`, error);
    } finally {
      if (isMountedRef.current) setIsLoadingFrames(false);
    }
  }, [file, frames, isLoadingFrames]);

  const handleMouseMove = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
    const boundedRatio = Math.min(1, Math.max(0, ratio));
    setCursorRatio(boundedRatio);

    if (frames?.length) {
      const nextIndex = Math.min(frames.length - 1, Math.max(0, Math.floor(boundedRatio * frames.length)));
      setActiveFrameIndex(nextIndex);
    }
  };

  const displaySrc = isHovering && frames?.length ? frames[activeFrameIndex] : thumbnailSrc;

  return (
    <div
      className="relative"
      onMouseEnter={() => {
        setIsHovering(true);
        ensureFrames();
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => {
        setIsHovering(false);
        setActiveFrameIndex(0);
        setCursorRatio(0.5);
      }}
    >
      <img
        src={displaySrc || fallbackSrc}
        alt={file.name}
        title={file.name}
        className={className}
        onError={(e) => {
          e.target.onerror = null;
          e.target.src = fallbackSrc;
        }}
        onLoad={(e) => {
          if (e.target.naturalWidth === 0) {
            e.target.src = fallbackSrc;
          }
        }}
      />
      {isHovering && (
        <span
          className="pointer-events-none absolute inset-y-0 w-px bg-gray-200/90 shadow-[0_0_0_1px_rgba(0,0,0,0.18)]"
          style={{ left: `${cursorRatio * 100}%` }}
        />
      )}
      {isHovering && isLoadingFrames && !frames?.length && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/20">
          <Loader2 className="h-5 w-5 animate-spin text-white" />
        </div>
      )}
    </div>
  );
}

function DriveVideoPreview({ file, isActive, onOpen, onClose }) {
  const thumbnailSrc = `https://drive.google.com/thumbnail?id=${file.id}&sz=w400-h300`;
  const fallbackSrc = "https://api.withblip.com/thumbnail.jpg";

  useEffect(() => {
    if (!isActive) return undefined;

    const previousBodyOverflow = document.body.style.overflow;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isActive, onClose]);

  return (
    <>
      <div className="group/drive-preview relative">
        <img
          src={thumbnailSrc}
          alt={file.name}
          title={file.name}
          className="w-full h-auto object-cover"
          onError={(event) => {
            event.currentTarget.onerror = null;
            event.currentTarget.src = fallbackSrc;
          }}
        />
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpen();
          }}
          className="absolute left-1/2 top-1/2 z-20 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-black/65 text-white opacity-0 shadow-lg transition duration-150 hover:scale-105 hover:bg-black/80 group-hover/drive-preview:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          aria-label={`Play preview for ${file.name}`}
          title="Play video preview"
        >
          <Play className="ml-0.5 h-4 w-4 fill-current" />
        </button>
      </div>

      {isActive &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm sm:p-8"
            role="dialog"
            aria-modal="true"
            aria-label={`Video preview for ${file.name}`}
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
          >
            <div
              className="relative w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-neutral-950 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex h-12 items-center justify-between gap-3 border-b border-white/10 bg-neutral-900 px-4 text-white">
                <p className="min-w-0 truncate text-sm font-medium" title={file.name}>
                  {file.name}
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  aria-label={`Close preview for ${file.name}`}
                  title="Close preview"
                  autoFocus
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="aspect-video w-full bg-black">
                <iframe
                  src={`https://drive.google.com/file/d/${encodeURIComponent(file.id)}/preview?autoplay=1`}
                  title={`Preview ${file.name}`}
                  className="h-full w-full border-0 bg-black"
                  allow="autoplay; fullscreen"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

function SortablePlacementCarouselCard({ id, cardIndex, children }) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        transition,
        zIndex: isDragging ? 30 : "auto",
      }}
      className={`min-w-0 rounded-xl border border-gray-300 bg-white/90 p-2 shadow-sm ring-1 ring-white/80 ${isDragging ? "opacity-70 shadow-lg" : ""}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            variant="ghost"
            size="icon"
            className="h-5 w-5 shrink-0 touch-none cursor-grab rounded-md border border-gray-300 bg-white p-0 active:cursor-grabbing"
            aria-label={`Reorder card ${cardIndex + 1}`}
          >
            <GripVertical className="h-3 w-3 text-gray-500" />
          </Button>
          <span className="truncate text-xs font-semibold text-gray-700">Card {cardIndex + 1}</span>
        </div>
        <span className="shrink-0 text-[10px] text-gray-400">2 assets</span>
      </div>
      {children}
    </div>
  );
}

// Sortable item component
const SortableMediaItem = React.memo(function SortableMediaItem({
  file,
  index,
  isCarouselAd,
  videoThumbs,
  onRemove,
  isSelected,
  onSelect,
  groupNumber,
  enablePlacementCustomization,
  adType,
  cardIndex,
  dimmed,
  showVariantDropdown,
  assignedVariantId,
  variants,
  onAssignVariant,
  onAddVariant,
  isAssignmentSelected = false,
  assignmentLabel,
  isRemoving,
  disableSorting = false,
  isDrivePreviewActive = false,
  onOpenDrivePreview,
  onCloseDrivePreview,
}) {
  const fileId = getFileId(file);
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({
    id: fileId,
    disabled: disableSorting,
  });

  const style = {
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    transition,
    zIndex: isDragging ? 1000 : "auto",
  };

  const isFlexLikeAdType = adType === "flexible" || adType === "multi_media";
  const isSelectable = (enablePlacementCustomization || isFlexLikeAdType || isCarouselAd) && groupNumber == null;
  const hasMetaSourceLink = file.isMetaLibrary && file.source;

  const openMetaSourceLink = (event) => {
    event.stopPropagation();
    const openedWindow = window.open(file.source, "_blank", "noopener,noreferrer");
    if (openedWindow) openedWindow.opener = null;
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`relative group ${isSelectable ? "cursor-pointer" : ""} ${isRemoving ? "media-preview-remove-item" : ""}`}
      onClick={isSelectable ? () => onSelect(fileId) : undefined}
    >
      {/* Selection background for placement customization - only show when NOT grouped */}
      {(isSelectable || isAssignmentSelected) && (
        <div
          className={`absolute rounded-2xl border-2 transition-all pointer-events-none ${
            isAssignmentSelected ? "bg-green-100 border-green-300" : isSelected ? "bg-blue-100 border-blue-300" : "border-transparent bg-transparent"
          }`}
          style={{
            zIndex: 0,
            top: "-6px",
            left: "-6px",
            right: "-6px",
            bottom: "-10px",
          }}
        />
      )}

      {/* Selection checkbox for placement customization - only show when NOT grouped */}
      {isSelectable && (
        <div className={`absolute z-20 ${isCarouselAd ? "top-1 right-2" : "top-1 left-1"}`} onClick={(e) => e.stopPropagation()}>
          <Checkbox checked={isSelected} onCheckedChange={() => onSelect(fileId)} className="bg-white border-gray-300 rounded-md" />
        </div>
      )}

      <div className="relative z-10">
        {isCarouselAd && (
          <Button
            type="button"
            ref={setActivatorNodeRef}
            {...listeners}
            variant="ghost"
            size="icon"
            className={`absolute top-1.5 left-1.5 border border-gray-400 rounded-md bg-white shadow-xs w-4.5 h-4.5 z-10 cursor-move touch-none transition-opacity ${dimmed ? "opacity-30" : isDragging ? "opacity-50" : "opacity-100"}`}
            style={{ backgroundColor: "white" }}
            onClick={(e) => e.stopPropagation()}
          >
            <GripVertical className="h-2 w-2 text-gray-600" />
          </Button>
        )}

        <div className="relative overflow-hidden rounded-xl shadow-lg border border-gray-200">
          <div className={`transition-opacity ${dimmed ? "opacity-30" : isDragging ? "opacity-50" : "opacity-100"}`}>
            {file.isMetaLibrary ? (
              // Meta library file
              <img
                src={file.type === "image" ? file.url : file.thumbnail_url || "https://api.withblip.com/thumbnail.jpg"}
                alt={file.name}
                title={file.name}
                className="w-full h-auto object-cover"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = "https://api.withblip.com/thumbnail.jpg";
                }}
              />
            ) : isVideoFile(file) ? (
              file.isDrive ? (
                // Load Google's embedded player only after the user asks to preview.
                <DriveVideoPreview file={file} isActive={isDrivePreviewActive} onOpen={onOpenDrivePreview} onClose={onCloseDrivePreview} />
              ) : file.isDropbox ? (
                // Dropbox video - use icon or fallback thumbnail
                <img
                  src={videoThumbs[getFileId(file)] || "https://api.withblip.com/thumbnail.jpg"}
                  alt={file.name}
                  title={file.name}
                  className="w-full h-auto object-cover"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = "https://api.withblip.com/thumbnail.jpg";
                  }}
                />
              ) : file.isFrameio || file.isOneDrive ? (
                // Frame.io / OneDrive video - use pickerThumbnail or fallback thumbnail
                <img
                  src={file.pickerThumbnail || "https://api.withblip.com/thumbnail.jpg"}
                  alt={file.name}
                  title={file.name}
                  className="w-full h-auto object-cover"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = "https://api.withblip.com/thumbnail.jpg";
                  }}
                />
              ) : // Local video - use generated thumbnail
              videoThumbs[getFileId(file)] ? (
                <LocalVideoScrubber
                  file={file}
                  thumbnailSrc={videoThumbs[getFileId(file)]}
                  fallbackSrc="https://api.withblip.com/thumbnail.jpg"
                  className="w-full h-auto object-cover"
                />
              ) : (
                <div className="w-full h-32 bg-gray-200 flex items-center justify-center">
                  <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
                  <span className="ml-2 text-sm text-gray-500">Generating...</span>
                </div>
              )
            ) : (
              // Image files
              <img
                src={
                  file.isDrive
                    ? `https://drive.google.com/thumbnail?id=${file.id}&sz=w400-h300`
                    : file.isDropbox
                      ? videoThumbs[getFileId(file)] || file.directLink || file.icon
                      : file.isFrameio || file.isOneDrive
                        ? file.pickerThumbnail || "https://api.withblip.com/thumbnail.jpg"
                        : URL.createObjectURL(file)
                }
                alt={file.name}
                title={file.name}
                className="w-full h-auto object-cover"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = "https://api.withblip.com/thumbnail.jpg";
                }}
              />
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            className={`absolute border rounded-lg bg-white shadow-xs z-30 transition-opacity ${
              isCarouselAd
                ? `${hasMetaSourceLink ? "bottom-9" : "bottom-1.5"} right-1.5 border-gray-300 h-6 w-6 p-2`
                : "top-1.5 right-1.5 border-gray-400 h-7 w-7 p-3"
            } ${dimmed ? "opacity-30" : "opacity-90"}`}
            style={{ backgroundColor: "white" }}
            onClick={(e) => {
              e.stopPropagation();
              if (isDrivePreviewActive) onCloseDrivePreview?.();
              onRemove();
            }}
          >
            <Trash className={isCarouselAd ? "h-1.5 w-1.5" : "h-2 w-2"} />
            <span className="sr-only">Remove</span>
          </Button>
          {hasMetaSourceLink && (
            <Button
              type="button"
              variant="ghost"
              className={`absolute bottom-1.5 right-1.5 z-30 h-5 w-5 rounded-md border border-gray-300 bg-white p-0 text-gray-800 shadow-xs transition-opacity hover:bg-white hover:text-black ${dimmed ? "opacity-30" : "opacity-90"}`}
              style={{ backgroundColor: "white" }}
              onClick={openMetaSourceLink}
              title="Open video in new tab"
            >
              <ExternalLink className="h-3 w-3" />
              <span className="sr-only">Open video in new tab</span>
            </Button>
          )}
          {showVariantDropdown && (
            <div className="absolute bottom-2 left-2 z-30">
              <VariantAssignmentPopover
                assignedVariantId={assignedVariantId}
                variants={variants}
                onAssignVariant={onAssignVariant}
                onAddVariant={onAddVariant}
                triggerLabel={assignmentLabel}
              />
            </div>
          )}
        </div>
        <div className={`transition-opacity ${dimmed ? "opacity-30" : isDragging ? "opacity-50" : "opacity-100"}`}>
          <FileNameTooltip name={file.name} />

          {isCarouselAd && (
            <span className="text-[10px] px-2 py-1 border border-gray-200 rounded-lg bg-gray-100 text-gray-700 mt-1 block w-fit">
              Card {(cardIndex !== undefined ? cardIndex : index) + 1}
            </span>
          )}
        </div>
      </div>
    </div>
  );
});

export default function MediaPreview({
  files,
  setFiles,
  importedPosts,
  setImportedPosts,
  driveFiles,
  setDriveFiles,
  dropboxFiles,
  setDropboxFiles,
  frameioFiles,
  setFrameioFiles,
  oneDriveFiles = [],
  setOneDriveFiles,
  importedFiles,
  setImportedFiles,
  videoThumbs,
  isCarouselAd,
  adType,
  enablePlacementCustomization,
  setEnablePlacementCustomization,
  fileGroups,
  setFileGroups,
  selectedAdSets,
  adSets,
  duplicateAdSet,
  selectedFiles,
  setSelectedFiles,
  selectedIgOrganicPosts = [],
  setSelectedIgOrganicPosts,
  partnershipCodePosts = [],
  onRemovePartnershipCode,
  variants,
  activeVariantId,
  handleAddVariant,
  handleDeleteAllVariants,
  fileVariantMap,
  setFileVariantMap,
  groupVariantMap,
  setGroupVariantMap,
  postVariantMap,
  setPostVariantMap,
  isLaunchingMedia = false,
}) {
  // const [selectedFiles, setSelectedFiles] = useState(new Set());
  const [isAIGrouping, setIsAIGrouping] = useState(false);
  const [isFlexAutoGrouping, setIsFlexAutoGrouping] = useState(false);
  const [showDisableVariantsDialog, setShowDisableVariantsDialog] = useState(false);
  const [removingMediaIds, setRemovingMediaIds] = useState(new Set());
  const [activeDrivePreviewId, setActiveDrivePreviewId] = useState(null);
  const [assignmentSelection, setAssignmentSelection] = useState(new Set());
  const [isShiftHeld, setIsShiftHeld] = useState(false);

  useEffect(() => {
    const handleKey = (event) => {
      setIsShiftHeld(event.shiftKey);
      if (event.key === "Escape") setAssignmentSelection(new Set());
    };
    const handleBlur = () => setIsShiftHeld(false);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("keyup", handleKey);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("keyup", handleKey);
      window.removeEventListener("blur", handleBlur);
    };
  }, []);

  const sensors = useSensors(useSensor(PointerSensor));
  const isFlexLikeAdType = adType === "flexible" || adType === "multi_media";
  const isPlacementCustomizedCarousel = isCarouselAd && enablePlacementCustomization;
  const hideUngroupedVariantDropdowns = isCarouselAd;

  const groupedFileIds = useMemo(() => new Set(fileGroups.flatMap((group) => getGroupFileIds(group))), [fileGroups]);

  // Memoized computations
  const ungroupedFiles = useMemo(() => {
    const ungroupedLocalFiles = files.filter((file) => !groupedFileIds.has(file.isDrive ? file.id : file.uniqueId || file.name));

    // Ungrouped Dropbox files
    const ungroupedDropboxFiles = (dropboxFiles || [])
      .map((file) => ({ ...file, isDropbox: true }))
      .filter((file) => !groupedFileIds.has(file.dropboxId));

    const ungroupedFrameioFiles = (frameioFiles || [])
      .map((file) => ({ ...file, isFrameio: true }))
      .filter((file) => !groupedFileIds.has(file.frameioId));

    const ungroupedOneDriveFiles = (oneDriveFiles || [])
      .map((file) => ({ ...file, isOneDrive: true }))
      .filter((file) => !groupedFileIds.has(file.oneDriveId));

    const ungroupedImportedFiles = importedFiles
      .map((file) => ({
        ...file,
        isMetaLibrary: true,
        name: file.name,
      }))
      .filter((file) => !groupedFileIds.has(file.type === "image" ? file.hash : file.id));

    return [...ungroupedLocalFiles, ...ungroupedDropboxFiles, ...ungroupedFrameioFiles, ...ungroupedOneDriveFiles, ...ungroupedImportedFiles];
  }, [files, dropboxFiles, frameioFiles, oneDriveFiles, importedFiles, groupedFileIds]);

  // const totalFileCount = useMemo(() => {
  //   return files.filter(f => !f.isDrive).length + driveFiles.length + (dropboxFiles?.length || 0) + importedFiles.length;
  // }, [files, driveFiles, dropboxFiles, importedFiles]);

  const totalFileCount = useMemo(() => {
    return (
      files.filter((f) => !f.isDrive).length +
      driveFiles.length +
      (dropboxFiles?.length || 0) +
      (frameioFiles?.length || 0) +
      (oneDriveFiles?.length || 0) +
      importedFiles.length +
      importedPosts.length +
      selectedIgOrganicPosts.length
    );
  }, [files, driveFiles, dropboxFiles, frameioFiles, oneDriveFiles, importedFiles, importedPosts, selectedIgOrganicPosts]);

  const canGroupFiles = useMemo(() => {
    if (isPlacementCustomizedCarousel) {
      return selectedFiles.size >= 4 && selectedFiles.size <= 20 && selectedFiles.size % 2 === 0;
    }
    const maxGroupSize = isFlexLikeAdType || isCarouselAd ? 10 : 4;
    if (selectedFiles.size >= 2 && selectedFiles.size <= maxGroupSize) return true;
    // Exactly 2 total files and fewer than 2 selected — allow one-click grouping
    if (enablePlacementCustomization && totalFileCount === 2 && ungroupedFiles.length === 2 && selectedFiles.size === 0) return true;
    return false;
  }, [
    selectedFiles.size,
    isFlexLikeAdType,
    isCarouselAd,
    isPlacementCustomizedCarousel,
    enablePlacementCustomization,
    totalFileCount,
    ungroupedFiles.length,
  ]);

  const canAIGroup = useMemo(() => {
    const allFiles = [
      ...files,
      ...driveFiles.filter((df) => !files.some((f) => f.isDrive && f.id === df.id)).map((f) => ({ ...f, isDrive: true })),
      ...(dropboxFiles || []).map((f) => ({ ...f, isDropbox: true })),
      ...(frameioFiles || []).map((f) => ({ ...f, isFrameio: true })),
      ...(oneDriveFiles || []).map((f) => ({ ...f, isOneDrive: true })),
    ];
    const imageFiles = allFiles.filter((file) => !isVideoFile(file));
    const videoFiles = allFiles.filter(isVideoFile);
    return imageFiles.length >= 2 || videoFiles.length >= 2;
  }, [files, driveFiles, dropboxFiles, frameioFiles, oneDriveFiles]);

  const compressAndConvertToBase64 = async (file) => {
    return new Promise(async (resolve, reject) => {
      // 1. Determine if we need to fetch via Proxy
      let blobToProcess = file;

      if (file.isDrive || file.isDropbox || file.isOneDrive) {
        try {
          const provider = file.isDrive ? "google" : file.isDropbox ? "dropbox" : "onedrive";
          // Dropbox IDs usually start with 'id:', ensuring we pass the ID correctly
          // const fileId = file.id;
          const fileId = file.isDrive ? file.id : file.isDropbox ? file.dropboxId : file.oneDriveItemId;
          // OneDrive item IDs are only unique within their drive, so the drive ID rides along.
          const driveParam = file.isOneDrive ? `&driveId=${encodeURIComponent(file.oneDriveDriveId)}` : "";
          // Fetch from YOUR backend
          const res = await fetch(`${API_BASE_URL}/api/proxy/cloud-image?fileId=${encodeURIComponent(fileId)}&provider=${provider}${driveParam}`, {
            credentials: "include", // Important to send session cookies for auth
          });

          if (!res.ok) {
            throw new Error(`Failed to fetch cloud image: ${res.statusText}`);
          }

          blobToProcess = await res.blob();
        } catch (err) {
          console.error("Error fetching cloud file:", err);
          return reject(err);
        }
      }

      if (file.isFrameio) {
        try {
          if (!file.pickerThumbnail) {
            throw new Error("Frame.io file missing pickerThumbnail");
          }
          const res = await fetch(file.pickerThumbnail, {
            credentials: "include",
          });
          if (!res.ok) {
            throw new Error(`Failed to fetch Frame.io thumbnail: ${res.statusText}`);
          }
          const blob = await res.blob();
          if (!blob.type.startsWith("image/")) {
            throw new Error(`Frame.io thumbnail returned non-image (${blob.type})`);
          }
          blobToProcess = blob;
        } catch (err) {
          console.error("Error fetching Frame.io file:", err);
          return reject(err);
        }
      }

      // 2. Standard Canvas Resizing Logic (Same as before)
      const reader = new FileReader();
      const img = new Image();

      reader.onload = (e) => {
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");

          const maxDim = 1024; // Increased slightly for better AI analysis
          let width = img.width;
          let height = img.height;

          if (width > height && width > maxDim) {
            height = (height * maxDim) / width;
            width = maxDim;
          } else if (height > maxDim) {
            width = (width * maxDim) / height;
            height = maxDim;
          }

          canvas.width = width;
          canvas.height = height;
          ctx.drawImage(img, 0, 0, width, height);

          // Convert to base64
          const base64 = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
          resolve(base64);
        };
        img.onerror = () => reject(new Error(`Failed to load image: ${file.name}`));
        img.src = e.target.result;
      };
      reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`));

      // Read the blob (either local file or downloaded blob)
      reader.readAsDataURL(blobToProcess);
    });
  };

  const getAspectRatio = async (file) => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const ratio = img.width / img.height;
        resolve(Number.isFinite(ratio) && ratio > 0 ? ratio : null);
      };
      img.onerror = () => resolve(null); // Fallback on error

      if (file.isDrive) {
        img.src = `https://drive.google.com/thumbnail?id=${file.id}&sz=w400`;
      } else if (file.isDropbox) {
        img.src = file.icon || file.directLink;
      } else if (file.isFrameio || file.isOneDrive) {
        img.src = file.pickerThumbnail;
      } else {
        img.src = URL.createObjectURL(file);
      }
    });
  };

  const hasAnyDynamicCreativeAdSets = useMemo(() => {
    if (selectedAdSets.length > 0) {
      return selectedAdSets.map((id) => adSets.find((a) => a.id === id)).some((adset) => adset && adset.is_dynamic_creative);
    }
    if (duplicateAdSet) {
      const originalAdset = adSets.find((a) => a.id === duplicateAdSet);
      return originalAdset && originalAdset.is_dynamic_creative;
    }
    return false;
  }, [selectedAdSets, adSets, duplicateAdSet]);

  const hasProfileVisitDestinationAdSets = useMemo(() => {
    const profileDestinations = new Set(["FACEBOOK_PAGE", "INSTAGRAM_PROFILE", "INSTAGRAM_PROFILE_AND_FACEBOOK_PAGE", "WHATSAPP"]);
    const targetAdSetIds = duplicateAdSet ? [duplicateAdSet] : selectedAdSets;
    return targetAdSetIds.some((id) => {
      const adSet = adSets.find((entry) => String(entry.id) === String(id));
      return profileDestinations.has(adSet?.destination_type);
    });
  }, [adSets, duplicateAdSet, selectedAdSets]);

  const showPlacementCustomizationRow =
    !hasProfileVisitDestinationAdSets && !isFlexLikeAdType && importedPosts.length === 0 && selectedIgOrganicPosts.length === 0;
  const showVariantSetupButton = variants.length > 1 || totalFileCount >= 1;
  const isSingleMediaSplit = totalFileCount === 1;
  const isSingleGroupSplit =
    (isCarouselAd || enablePlacementCustomization || isFlexLikeAdType) && fileGroups.length === 1 &&
    totalFileCount > 1 && importedPosts.length === 0 && selectedIgOrganicPosts.length === 0 &&
    ungroupedFiles.length === 0 && groupedFileIds.size === totalFileCount;
  const showVariantButtonInPlacementRow = showVariantSetupButton && showPlacementCustomizationRow;
  const showVariantButtonInHeader = showVariantSetupButton && !showPlacementCustomizationRow;
  const variantSetupLabel = variants.length === 1 ? "Split Ad Data" : "Disable Split";

  const assignmentTargets = useMemo(() => {
    const targets = new Set();
    if (variants.length < 2) return targets;
    if (!isSingleGroupSplit) fileGroups.forEach((group) => targets.add(JSON.stringify(["group", group.id])));
    if (!isSingleMediaSplit) {
      if (!hideUngroupedVariantDropdowns && !(isFlexLikeAdType && fileGroups.length > 0)) {
        ungroupedFiles.forEach((file) => targets.add(JSON.stringify(["file", getFileId(file)])));
      }
      importedPosts.forEach((post) => targets.add(JSON.stringify(["post", `post:${post.id}`])));
      selectedIgOrganicPosts.forEach((post) => targets.add(JSON.stringify(["post", `igpost:${post.source_instagram_media_id}`])));
    }
    return targets;
  }, [variants.length, fileGroups, isSingleGroupSplit, isSingleMediaSplit, hideUngroupedVariantDropdowns, isFlexLikeAdType, ungroupedFiles, importedPosts, selectedIgOrganicPosts]);

  useEffect(() => {
    setAssignmentSelection((current) => {
      const next = new Set([...current].filter((key) => assignmentTargets.has(key)));
      return next.size === current.size ? current : next;
    });
  }, [assignmentTargets]);

  const assignmentLabel = isShiftHeld && assignmentSelection.size > 0 ? "Assigning" : undefined;
  const assignmentSelectionProps = (type, id) => {
    const key = JSON.stringify([type, id]);
    if (!assignmentTargets.has(key)) return {};
    return {
      "data-variant-assignable": true,
      onPointerDownCapture: (event) => {
        if (!event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
      },
      onClickCapture: (event) => {
        if (!event.shiftKey) return;
        event.preventDefault();
        event.stopPropagation();
        setIsShiftHeld(true);
        window.getSelection()?.removeAllRanges();
        setAssignmentSelection((current) => {
          const next = new Set(current);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        });
      },
    };
  };

  const assignSelectedToVariant = (variantId) => {
    const selected = [...assignmentSelection].filter((key) => assignmentTargets.has(key)).map((key) => JSON.parse(key));
    const updateAssignments = (type, setter) => {
      const ids = selected.filter(([itemType]) => itemType === type).map(([, id]) => id);
      if (!ids.length) return;
      setter((current) => {
        const next = { ...current };
        ids.forEach((id) => {
          if (variantId === "default") delete next[id];
          else next[id] = variantId;
        });
        return next;
      });
    };
    updateAssignments("file", setFileVariantMap);
    updateAssignments("group", setGroupVariantMap);
    updateAssignments("post", setPostVariantMap);
    setAssignmentSelection(new Set());
  };

  const renderBulkVariantAssignment = () => variants.length > 1 && (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex" tabIndex={assignmentSelection.size === 0 ? 0 : undefined}>
            <VariantAssignmentPopover
              variants={variants}
              onAssignVariant={assignSelectedToVariant}
              onAddVariant={handleAddVariant}
              triggerLabel="Select variant"
              disabled={assignmentSelection.size === 0 || isLaunchingMedia}
              triggerClassName="py-2 disabled:opacity-50 disabled:pointer-events-none"
            />
          </span>
        </TooltipTrigger>
        {assignmentSelection.size === 0 && (
          <TooltipContent>
            Hold Shift and click the files or groups you want to assign, then select a variant.
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  );

  const renderVariantSetupButton = () => (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (variants.length === 1) {
                handleAddVariant();
              } else {
                setShowDisableVariantsDialog(true);
              }
            }}
            className="rounded-xl bg-white"
          >
            {variantSetupLabel}
          </Button>
        </TooltipTrigger>
        {variants.length === 1 && (
          <TooltipContent className="max-w-xs">
            upload all your media once and split it into different ad sets with different naming, copy & more.
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  );

  const renderSingleMediaSplitNote = () =>
    (isSingleMediaSplit || isSingleGroupSplit) && variants.length > 1 ? (
      <span className="block text-xs text-gray-500 leading-tight mt-1">
        {isSingleGroupSplit
          ? "Note: With 1 group and no other media, every variant will reuse the same group while you edit all other fields independently."
          : "Note: With 1 file uploaded, every variant will reuse the same file while you edit all other fields independently."}
      </span>
    ) : null;

  // Event handlers with useCallback
  const removeFile = useCallback(
    (file) => {
      const fileId = getFileId(file);
      const removeDelay = 180;

      setRemovingMediaIds((prev) => {
        if (prev.has(fileId)) return prev;
        const next = new Set(prev);
        next.add(fileId);
        return next;
      });

      window.setTimeout(() => {
        // Remove from selection
        setSelectedFiles((prev) => {
          const newSet = new Set(prev);
          newSet.delete(fileId);
          return newSet;
        });

        // Remove from groups
        setFileGroups((prev) =>
          prev
            .map((group) => ({
              ...group,
              fileIds: getGroupFileIds(group).filter((id) => id !== fileId),
            }))
            .filter((group) => group.fileIds.length > 0),
        );

        // Remove from appropriate state
        if (file.isMetaLibrary) {
          setImportedFiles((prev) => prev.filter((f) => (file.type === "image" ? f.hash !== file.hash : f.id !== file.id)));
        } else if (file.isDropbox) {
          setDropboxFiles((prev) => prev.filter((f) => f.dropboxId !== file.dropboxId));
        } else if (file.isFrameio) {
          setFrameioFiles((prev) => prev.filter((f) => f.frameioId !== file.frameioId));
        } else if (file.isOneDrive) {
          setOneDriveFiles((prev) => prev.filter((f) => f.oneDriveId !== file.oneDriveId));
        } else if (file.isDrive) {
          setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
        } else {
          setFiles((prev) => prev.filter((f) => (f.uniqueId || f.name) !== (file.uniqueId || file.name)));
        }

        setRemovingMediaIds((prev) => {
          const next = new Set(prev);
          next.delete(fileId);
          return next;
        });
      }, removeDelay);
    },
    [setSelectedFiles, setFileGroups, setDropboxFiles, setFrameioFiles, setOneDriveFiles, setDriveFiles, setFiles, setImportedFiles],
  );

  const handlePlacementCustomizationChange = useCallback(
    (checked) => {
      const hasAssignments = Object.keys(fileVariantMap).length > 0 || Object.keys(groupVariantMap).length > 0;

      if (checked !== enablePlacementCustomization && variants.length > 1 && hasAssignments) {
        const confirmed = window.confirm("Changing placement customization will clear all variant media assignments. Continue?");
        if (!confirmed) return;
        setFileVariantMap({});
        setGroupVariantMap({});
      }

      setEnablePlacementCustomization(checked);
      if (!checked || isCarouselAd) {
        // Carousel grouping changes shape when placement customization changes.
        setFileGroups([]);
        setSelectedFiles(new Set());
      }
    },
    [
      enablePlacementCustomization,
      fileVariantMap,
      groupVariantMap,
      isCarouselAd,
      setEnablePlacementCustomization,
      setFileGroups,
      setFileVariantMap,
      setGroupVariantMap,
      setSelectedFiles,
      variants.length,
    ],
  );

  // Auto-disable placement customization when the selected ad set cannot use it.
  useEffect(() => {
    if ((hasAnyDynamicCreativeAdSets || hasProfileVisitDestinationAdSets) && enablePlacementCustomization) {
      setEnablePlacementCustomization(false);
      setFileGroups([]);
      setSelectedFiles(new Set());
    }
  }, [enablePlacementCustomization, hasAnyDynamicCreativeAdSets, hasProfileVisitDestinationAdSets, setEnablePlacementCustomization, setFileGroups, setSelectedFiles]);

  const handleFileSelect = useCallback(
    (fileId) => {
      setSelectedFiles((prev) => {
        const newSet = new Set(prev);
        if (newSet.has(fileId)) {
          newSet.delete(fileId);
        } else {
          newSet.add(fileId);
        }
        return newSet;
      });
    },
    [setSelectedFiles],
  );

  const handleGroupAds = useCallback(() => {
    if (isPlacementCustomizedCarousel) {
      if (selectedFiles.size < 4 || selectedFiles.size > 20 || selectedFiles.size % 2 !== 0) {
        alert("Select 4–20 assets in pairs: one 9:16 plus one square or 4:5 per carousel card");
        return;
      }
      setFileGroups((prev) => [...prev, createFileGroup(Array.from(selectedFiles))]);
      setSelectedFiles(new Set());
      return;
    }

    if (isFlexLikeAdType || isCarouselAd) {
      if (selectedFiles.size > 10) {
        alert(isCarouselAd ? "Carousel ads can have maximum 10 cards" : "This ad type can contain maximum 10 files");
        return;
      }
      if (isCarouselAd && selectedFiles.size < 2) {
        alert("Carousel ads need at least 2 cards");
        return;
      }

      const newGroup = Array.from(selectedFiles);
      setFileGroups((prev) => [...prev, createFileGroup(newGroup)]);
      setSelectedFiles(new Set());
      return;
    }

    // Auto-group when exactly 2 total files exist and not enough are selected
    if (enablePlacementCustomization && totalFileCount === 2 && ungroupedFiles.length === 2 && selectedFiles.size === 0) {
      const newGroup = ungroupedFiles.map((f) => getFileId(f));
      setFileGroups((prev) => [...prev, createFileGroup(newGroup)]);
      setSelectedFiles(new Set());
      return;
    }

    if (selectedFiles.size >= 2 && selectedFiles.size <= 4) {
      const newGroup = Array.from(selectedFiles);
      setFileGroups((prev) => [...prev, createFileGroup(newGroup)]);

      const selectedFileIds = Array.from(selectedFiles);

      // Get selected files from all arrays
      const selectedLocalFiles = files.filter((file) => {
        const fileId = file.isDrive ? file.id : file.uniqueId || file.name;
        return selectedFileIds.includes(fileId);
      });

      const selectedDriveFiles = driveFiles
        .filter((file) => {
          const alreadyInLocal = selectedLocalFiles.some((localFile) => localFile.isDrive && localFile.id === file.id);
          return selectedFileIds.includes(file.id) && !alreadyInLocal;
        })
        .map((file) => ({ ...file, isDrive: true }));

      const selectedDropboxFiles = (dropboxFiles || [])
        .filter((file) => {
          return selectedFileIds.includes(file.dropboxId);
        })
        .map((file) => ({ ...file, isDropbox: true }));

      const selectedFrameioFiles = (frameioFiles || [])
        .filter((file) => {
          return selectedFileIds.includes(file.frameioId);
        })
        .map((file) => ({ ...file, isFrameio: true }));

      const selectedOneDriveFiles = (oneDriveFiles || [])
        .filter((file) => selectedFileIds.includes(file.oneDriveId))
        .map((file) => ({ ...file, isOneDrive: true }));

      const selectedMetaFiles = importedFiles
        .filter((file) => {
          const fileId = file.type === "image" ? file.hash : file.id;
          return selectedFileIds.includes(fileId);
        })
        .map((file) => ({ ...file, isMetaLibrary: true }));

      // Get unselected files
      const unselectedLocalFiles = files.filter((file) => {
        const fileId = file.isDrive ? file.id : file.uniqueId || file.name;
        return !selectedFileIds.includes(fileId);
      });

      const unselectedDriveFiles = driveFiles
        .filter((file) => {
          const alreadyInLocal = unselectedLocalFiles.some((localFile) => localFile.isDrive && localFile.id === file.id);
          return !selectedFileIds.includes(file.id) && !alreadyInLocal;
        })
        .map((file) => ({ ...file, isDrive: true }));

      const unselectedDropboxFiles = (dropboxFiles || [])
        .filter((file) => {
          return !selectedFileIds.includes(file.dropboxId);
        })
        .map((file) => ({ ...file, isDropbox: true }));

      const unselectedFrameioFiles = (frameioFiles || [])
        .filter((file) => {
          return !selectedFileIds.includes(file.frameioId);
        })
        .map((file) => ({ ...file, isFrameio: true }));

      const unselectedOneDriveFiles = (oneDriveFiles || [])
        .filter((file) => !selectedFileIds.includes(file.oneDriveId))
        .map((file) => ({ ...file, isOneDrive: true }));

      const unselectedMetaFiles = importedFiles
        .filter((file) => {
          const fileId = file.type === "image" ? file.hash : file.id;
          return !selectedFileIds.includes(fileId);
        })
        .map((file) => ({ ...file, isMetaLibrary: true }));

      // Combine files: unselected first, then selected
      const allLocalFiles = [...unselectedLocalFiles, ...selectedLocalFiles];
      const allDriveFiles = [...unselectedDriveFiles, ...selectedDriveFiles];
      const allDropboxFiles = [...unselectedDropboxFiles, ...selectedDropboxFiles];
      const allFrameioFiles = [...unselectedFrameioFiles, ...selectedFrameioFiles];
      const allOneDriveFiles = [...unselectedOneDriveFiles, ...selectedOneDriveFiles];
      const allMetaFiles = [...unselectedMetaFiles, ...selectedMetaFiles];

      // Remove duplicates and set state
      const seenFiles = new Set();
      const newLocalFiles = [];
      const newDriveFiles = [];
      const newDropboxFiles = [];
      const newFrameioFiles = [];
      const newOneDriveFiles = [];

      [...allLocalFiles, ...allDriveFiles, ...allDropboxFiles, ...allFrameioFiles, ...allOneDriveFiles].forEach((file) => {
        const uniqueKey = getFileId(file);
        if (!seenFiles.has(uniqueKey)) {
          seenFiles.add(uniqueKey);
          if (file.isDropbox) {
            newDropboxFiles.push(file);
          } else if (file.isFrameio) {
            newFrameioFiles.push(file);
          } else if (file.isOneDrive) {
            newOneDriveFiles.push(file);
          } else if (file.isDrive) {
            newDriveFiles.push(file);
          } else {
            newLocalFiles.push(file);
          }
        }
      });

      setFiles(newLocalFiles);
      setDriveFiles(newDriveFiles);
      setDropboxFiles(newDropboxFiles);
      setFrameioFiles(newFrameioFiles);
      setOneDriveFiles(newOneDriveFiles);
      setImportedFiles(
        allMetaFiles.filter(
          (file, index, self) =>
            index === self.findIndex((f) => (f.type === "image" ? f.hash : f.id) === (file.type === "image" ? file.hash : file.id)),
        ),
      );
      setSelectedFiles(new Set());
    }
  }, [
    selectedFiles,
    setFileGroups,
    files,
    driveFiles,
    dropboxFiles,
    frameioFiles,
    oneDriveFiles,
    importedFiles,
    setFiles,
    setDriveFiles,
    setDropboxFiles,
    setFrameioFiles,
    setOneDriveFiles,
    setImportedFiles,
    setSelectedFiles,
    adType,
    enablePlacementCustomization,
    isCarouselAd,
    isFlexLikeAdType,
    isPlacementCustomizedCarousel,
    totalFileCount,
    ungroupedFiles,
  ]);

  // const handleAIGroup = useCallback(async () => {
  //   try {
  //     setIsAIGrouping(true);

  //     // Combine all file sources (same pattern used by handleFlexibleAutoGroup)
  //     const allFiles = [
  //       ...files,
  //       ...driveFiles.filter(df => !files.some(f => f.isDrive && f.id === df.id)).map(f => ({ ...f, isDrive: true })),
  //       ...(dropboxFiles || []).map(f => ({ ...f, isDropbox: true })),
  //     ];

  //     // Only process image files
  //     const imageFiles = allFiles.filter(file => !isVideoFile(file));

  //     const processedImages = await Promise.all(
  //       imageFiles.map(async (file, index) => {
  //         const base64 = await compressAndConvertToBase64(file);
  //         const aspectRatio = await getAspectRatio(file);

  //         return {
  //           base64,
  //           mimeType: file.type || file.mimeType || 'image/jpeg',
  //           aspectRatio,
  //           index,
  //           fileId: getFileId(file)
  //         };
  //       })
  //     );

  //     const response = await fetch(`${API_BASE_URL}/api/grouping/group-images`, {
  //       method: 'POST',
  //       headers: {
  //         'Content-Type': 'application/json',
  //       },
  //       credentials: 'include',
  //       body: JSON.stringify({ images: processedImages })
  //     });

  //     const responseText = await response.text();

  //     if (!response.ok) {
  //       throw new Error(`Grouping failed: ${responseText}`);
  //     }

  //     const result = JSON.parse(responseText);

  //     // Convert AI indices to actual fileIds using imageFiles (not files)
  //     const newGroups = result.groups.map(indexGroup =>
  //       indexGroup.map(idx => {
  //         const file = imageFiles[idx];
  //         return getFileId(file);
  //       })
  //     );

  //     setFileGroups(newGroups);
  //     setSelectedFiles(new Set());
  //   } catch (error) {
  //     console.error('AI grouping error:', error);
  //     alert(`Failed to group images: ${error.message}`);
  //   } finally {
  //     setIsAIGrouping(false);
  //   }
  // }, [files, driveFiles, dropboxFiles, setFileGroups, setSelectedFiles]);

  const handleAIGroup = useCallback(async () => {
    try {
      setIsAIGrouping(true);

      const allFiles = [
        ...files,
        ...driveFiles.filter((df) => !files.some((f) => f.isDrive && f.id === df.id)).map((f) => ({ ...f, isDrive: true })),
        ...(dropboxFiles || []).map((f) => ({ ...f, isDropbox: true })),
        ...(frameioFiles || []).map((f) => ({ ...f, isFrameio: true })),
        ...(oneDriveFiles || []).map((f) => ({ ...f, isOneDrive: true })),
      ];

      const imageFiles = allFiles.filter((file) => !isVideoFile(file));
      const videoFiles = allFiles.filter(isVideoFile);

      const processedImages = [];
      const CONCURRENCY_LIMIT = 5; // Process 5 images at a time to prevent browser freeze

      for (let i = 0; i < imageFiles.length; i += CONCURRENCY_LIMIT) {
        const batch = imageFiles.slice(i, i + CONCURRENCY_LIMIT);

        const batchResults = await Promise.all(
          batch.map(async (file, batchIndex) => {
            const actualIndex = i + batchIndex; // Maintain correct 0-49 index for the AI
            const base64 = await compressAndConvertToBase64(file); // Kept at 1024px for text
            const aspectRatio = await getAspectRatio(file);

            return {
              base64,
              mimeType: file.type || file.mimeType || "image/jpeg",
              aspectRatio,
              index: actualIndex,
              fileId: getFileId(file),
            };
          }),
        );

        processedImages.push(...batchResults);
      }

      const requestGroups = async (url, body) => {
        const response = await fetch(`${API_BASE_URL}${url}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(body),
        });
        const responseText = await response.text();
        if (!response.ok) throw new Error(`Grouping failed: ${responseText}`);
        return JSON.parse(responseText);
      };

      // Video files are intentionally represented by names only. No video bytes,
      // URLs, thumbnails, or cloud-provider identifiers are sent to the server.
      const maxGroupSize = isPlacementCustomizedCarousel ? 2 : isCarouselAd ? 3 : 4;
      const [imageResult, videoResult] = await Promise.all([
        processedImages.length >= 2
          ? requestGroups("/api/grouping/group-images", {
              images: processedImages,
              maxGroupSize,
            })
          : Promise.resolve({ groups: [] }),
        videoFiles.length >= 2
          ? requestGroups("/api/grouping/group-videos", {
              videos: videoFiles.map((file) => ({ name: file.name || file.originalname || "" })),
              maxGroupSize,
            })
          : Promise.resolve({ groups: [] }),
      ]);

      const resolveGroups = (groups, sourceFiles, minSize, maxSize) =>
        (groups || [])
          .map((indexGroup) =>
            indexGroup
              .map((idx) => sourceFiles[idx])
              .filter(Boolean)
              .map((file) => getFileId(file)),
          )
          .filter((ids) => ids.length >= minSize && ids.length <= maxSize);

      const matchedGroups = [
        ...resolveGroups(imageResult.groups, imageFiles, 2, maxGroupSize),
        ...resolveGroups(videoResult.groups, videoFiles, 2, maxGroupSize),
      ];

      let newGroups;
      if (isPlacementCustomizedCarousel) {
        const cards = matchedGroups.filter((ids) => ids.length === 2);
        const carouselGroups = [];

        for (let i = 0; i < cards.length; i += 10) {
          carouselGroups.push(cards.slice(i, i + 10));
        }

        // A placement carousel needs at least two cards. If the final chunk has
        // only one, borrow a card from the preceding chunk when possible.
        if (carouselGroups.length > 1 && carouselGroups.at(-1).length === 1) {
          const previous = carouselGroups.at(-2);
          carouselGroups.at(-1).unshift(previous.pop());
        }

        newGroups = carouselGroups.filter((groupCards) => groupCards.length >= 2).map((groupCards) => createFileGroup(groupCards.flat()));
      } else {
        // For a regular carousel each matched asset becomes a card in the same
        // shape produced by the manual "Group Cards" action.
        newGroups = matchedGroups.map((ids) => createFileGroup(ids));
      }

      setFileGroups(newGroups);
      setSelectedFiles(new Set());
    } catch (error) {
      console.error("AI grouping error:", error);
      alert(`Failed to group media: ${error.message}`);
    } finally {
      setIsAIGrouping(false);
    }
  }, [files, driveFiles, dropboxFiles, frameioFiles, oneDriveFiles, isCarouselAd, isPlacementCustomizedCarousel, setFileGroups, setSelectedFiles]);

  const handleFlexibleAutoGroup = useCallback(async () => {
    setIsFlexAutoGrouping(true);
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Combine all file sources
    const allFiles = [
      ...files,
      ...driveFiles.filter((df) => !files.some((f) => f.isDrive && f.id === df.id)),
      ...(dropboxFiles || []).map((f) => ({ ...f, isDropbox: true })),
      ...(frameioFiles || []).map((f) => ({ ...f, isFrameio: true })),
      ...(oneDriveFiles || []).map((f) => ({ ...f, isOneDrive: true })),
      ...importedFiles.map((f) => ({ ...f, isMetaLibrary: true })),
    ];

    const newGroups = [];
    for (let i = 0; i < allFiles.length; i += 10) {
      const group = allFiles.slice(i, i + 10).map((file) => {
        if (file.isMetaLibrary) return file.type === "image" ? file.hash : file.id;
        if (file.isDropbox) return file.dropboxId;
        if (file.isFrameio) return file.frameioId;
        return getFileId(file);
      });
      newGroups.push(createFileGroup(group));
    }

    setFileGroups(newGroups);
    setSelectedFiles(new Set());
    setIsFlexAutoGrouping(false);
  }, [files, driveFiles, dropboxFiles, frameioFiles, oneDriveFiles, importedFiles, setFileGroups, setSelectedFiles]);

  const handleUngroup = useCallback(
    (groupId) => {
      setFileGroups((prev) => prev.filter((group) => group.id !== groupId));
    },
    [setFileGroups],
  );

  const handleGroupDragEnd = useCallback(
    (groupId, event) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      setFileGroups((prev) => {
        const newGroups = [...prev];
        const groupIndex = newGroups.findIndex((group) => group.id === groupId);
        if (groupIndex === -1) return prev;
        const group = [...getGroupFileIds(newGroups[groupIndex])];
        const oldIdx = group.indexOf(String(active.id));
        const newIdx = group.indexOf(String(over.id));
        if (oldIdx === -1 || newIdx === -1) return prev;
        newGroups[groupIndex] = { ...newGroups[groupIndex], fileIds: arrayMove(group, oldIdx, newIdx) };
        return newGroups;
      });
    },
    [setFileGroups],
  );

  const handlePlacementCarouselCardDragEnd = useCallback(
    (groupId, event) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      setFileGroups((prev) => {
        const groupIndex = prev.findIndex((group) => group.id === groupId);
        if (groupIndex === -1) return prev;

        const groupFileIds = getGroupFileIds(prev[groupIndex]);
        const cards = Array.from({ length: Math.ceil(groupFileIds.length / 2) }, (_, cardIndex) =>
          groupFileIds.slice(cardIndex * 2, cardIndex * 2 + 2),
        );
        const cardIds = cards.map((pair) => getPlacementCarouselCardId(groupId, pair));
        const oldIndex = cardIds.indexOf(String(active.id));
        const newIndex = cardIds.indexOf(String(over.id));
        if (oldIndex === -1 || newIndex === -1) return prev;

        const reorderedCards = arrayMove(cards, oldIndex, newIndex);
        const next = [...prev];
        next[groupIndex] = { ...prev[groupIndex], fileIds: reorderedCards.flat() };
        return next;
      });
    },
    [setFileGroups],
  );

  const handleDragEnd = useCallback(
    (event) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      // Combine all files in current order
      const allFiles = [
        ...files,
        ...driveFiles.filter((df) => !files.some((f) => f.isDrive && f.id === df.id)),
        ...(dropboxFiles || []).map((f) => ({ ...f, isDropbox: true })),
        ...(frameioFiles || []).map((f) => ({ ...f, isFrameio: true })),
        ...(oneDriveFiles || []).map((f) => ({ ...f, isOneDrive: true })),
        ...importedFiles.map((f) => ({ ...f, isMetaLibrary: true })),
      ];

      const getFileKey = (file) => {
        if (file.isMetaLibrary) return file.type === "image" ? file.hash : file.id;
        if (file.isDropbox) return file.dropboxId;
        if (file.isFrameio) return file.frameioId;
        if (file.isOneDrive) return file.oneDriveId;
        return file.isDrive ? file.id : file.uniqueId || file.name;
      };

      const oldIndex = allFiles.findIndex((file) => getFileKey(file) === active.id);
      const newIndex = allFiles.findIndex((file) => getFileKey(file) === over.id);

      if (oldIndex !== -1 && newIndex !== -1) {
        const newAllFiles = arrayMove(allFiles, oldIndex, newIndex);
        setFiles(newAllFiles.filter((f) => !f.isDrive && !f.isDropbox && !f.isFrameio && !f.isOneDrive && !f.isMetaLibrary));
        setDriveFiles(newAllFiles.filter((f) => f.isDrive));
        setDropboxFiles(newAllFiles.filter((f) => f.isDropbox));
        setFrameioFiles(newAllFiles.filter((f) => f.isFrameio));
        setOneDriveFiles(newAllFiles.filter((f) => f.isOneDrive));
        setImportedFiles(
          newAllFiles
            .filter((f) => f.isMetaLibrary)
            .map((f) => {
              const { isMetaLibrary, ...rest } = f;
              return rest;
            }),
        );
      }
    },
    [
      files,
      driveFiles,
      dropboxFiles,
      frameioFiles,
      oneDriveFiles,
      importedFiles,
      setFiles,
      setDriveFiles,
      setDropboxFiles,
      setFrameioFiles,
      setOneDriveFiles,
      setImportedFiles,
    ],
  );

  const assignFileToVariant = useCallback(
    (fileId, variantId) => {
      setFileVariantMap((prev) => {
        if (variantId === "default") {
          const next = { ...prev };
          delete next[fileId];
          return next;
        }

        return { ...prev, [fileId]: variantId };
      });
    },
    [setFileVariantMap],
  );

  const assignGroupToVariant = useCallback(
    (groupId, variantId) => {
      setGroupVariantMap((prev) => {
        if (variantId === "default") {
          const next = { ...prev };
          delete next[groupId];
          return next;
        }

        return { ...prev, [groupId]: variantId };
      });
    },
    [setGroupVariantMap],
  );

  const assignPostToVariant = useCallback(
    (postKey, variantId) => {
      setPostVariantMap((prev) => {
        if (variantId === "default") {
          const next = { ...prev };
          delete next[postKey];
          return next;
        }

        return { ...prev, [postKey]: variantId };
      });
    },
    [setPostVariantMap],
  );

  const findFileById = useCallback(
    (fileId) => {
      let file = files.find((entry) => getFileId(entry) === fileId);
      if (file) return file;

      file = driveFiles.find((entry) => entry.id === fileId);
      if (file) return { ...file, isDrive: true };

      file = (dropboxFiles || []).find((entry) => entry.dropboxId === fileId);
      if (file) return { ...file, isDropbox: true };

      file = (frameioFiles || []).find((entry) => entry.frameioId === fileId);
      if (file) return { ...file, isFrameio: true };

      file = (oneDriveFiles || []).find((entry) => entry.oneDriveId === fileId);
      if (file) return { ...file, isOneDrive: true };

      file = importedFiles.find((entry) => getFileId({ ...entry, isMetaLibrary: true }) === fileId);
      if (file) return { ...file, isMetaLibrary: true, name: file.name };

      return null;
    },
    [driveFiles, dropboxFiles, frameioFiles, oneDriveFiles, files, importedFiles],
  );
  return (
    <>
      {files.length > 0 ||
      driveFiles.length > 0 ||
      (dropboxFiles?.length || 0) > 0 ||
      (frameioFiles?.length || 0) > 0 ||
      (oneDriveFiles?.length || 0) > 0 ||
      importedPosts.length > 0 ||
      importedFiles.length > 0 ||
      selectedIgOrganicPosts.length > 0 ||
      partnershipCodePosts.length > 0 ? (
        <>
          <style>{`
            @keyframes mediaPreviewSlingshot {
              0% {
                transform: translate3d(0, 0, 0) scale(1);
                opacity: 1;
              }
              100% {
                transform: translate3d(0, -105%, 0) scale(0.97);
                opacity: 0;
              }
            }

            .media-preview-launch-item {
              animation: mediaPreviewSlingshot 560ms cubic-bezier(0.22, 0.7, 0.2, 1) forwards;
              will-change: transform, opacity;
              transform-origin: center bottom;
              pointer-events: none;
            }

            @keyframes mediaPreviewRemove {
              to {
                opacity: 0;
                transform: translate3d(0, 6px, 0) scale(0.8);
              }
            }

            .media-preview-remove-item {
              animation: mediaPreviewRemove 180ms ease-out forwards;
              will-change: transform, opacity;
              transform-origin: center;
              pointer-events: none;
            }

            @media (prefers-reduced-motion: reduce) {
              .media-preview-launch-item,
              .media-preview-remove-item {
                animation-duration: 120ms;
              }
            }
          `}</style>
          <Card
            className={`flex flex-col sticky top-4 w-full border border-gray-300 !bg-white rounded-3xl ${isShiftHeld ? "select-none [&_[data-variant-assignable]]:!cursor-pointer [&_[data-variant-assignable]_*]:!cursor-pointer" : ""}`}
            style={{ height: "calc(100vh - 140px)" }}
            onMouseDownCapture={(event) => {
              if (event.shiftKey) event.preventDefault();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              // const droppedFiles = Array.from(e.dataTransfer.files);
              const droppedFiles = Array.from(e.dataTransfer.files).map(withUniqueId);
              setFiles((prev) => [...prev, ...droppedFiles]);
            }}
          >
            <CardHeader className={`w-full ${showVariantButtonInHeader || showPlacementCustomizationRow ? "pb-4" : ""}`}>
              <div className="flex w-full items-start justify-between gap-3 flex-nowrap">
                <div className="flex flex-col items-start">
                  <CardTitle className="text-left">Uploads Preview</CardTitle>
                  <CardDescription className="text-left">
                    {`${totalFileCount} file${totalFileCount > 1 ? "s" : ""} selected`}
                  </CardDescription>
                </div>

                <div className="flex shrink-0 gap-2">
                  {(enablePlacementCustomization || isFlexLikeAdType || isCarouselAd) && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleGroupAds}
                        disabled={!canGroupFiles}
                        className="bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200 rounded-xl"
                      >
                        <Groupads />
                        {isCarouselAd ? "Group Cards" : "Group Ads"}
                      </Button>

                      {!isFlexLikeAdType && (!isCarouselAd || enablePlacementCustomization) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleAIGroup}
                          disabled={!canAIGroup || isAIGrouping}
                          className="bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200 rounded-xl hover:text-purple-800"
                        >
                          {isAIGrouping ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin mr-2" />
                              Grouping...
                            </>
                          ) : (
                            <>
                              <Rocket className="h-4 w-4 mr-2" />
                              AI Auto Group
                            </>
                          )}
                        </Button>
                      )}
                    </>
                  )}

                  {isFlexLikeAdType && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleFlexibleAutoGroup}
                      disabled={isFlexAutoGrouping}
                      className="bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200 rounded-xl hover:text-purple-800"
                    >
                      {isFlexAutoGrouping ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Grouping...
                        </>
                      ) : (
                        <>
                          <Rocket className="h-4 w-4 mr-2" />
                          Auto Group
                        </>
                      )}
                    </Button>
                  )}

                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      setFiles([]);
                      setDriveFiles([]);
                      setDropboxFiles([]);
                      setFrameioFiles([]);
                      setOneDriveFiles?.([]);
                      setSelectedFiles(new Set());
                      setFileGroups([]);
                      setImportedPosts([]);
                      setImportedFiles([]);
                      setSelectedIgOrganicPosts([]);
                      setFileVariantMap({});
                      setGroupVariantMap({});
                      setActiveDrivePreviewId(null);
                    }}
                    className="min-w-[100px] bg-red-500 hover:bg-red-600 text-white rounded-xl mt-0"
                  >
                    Clear All
                  </Button>
                </div>
              </div>

              {isCarouselAd && (
                <div className="mt-1 min-w-0 max-w-full">
                  <CardDescription className="block max-w-full whitespace-normal break-words text-left text-xs leading-4 text-gray-500 [overflow-wrap:anywhere]">
                    {isPlacementCustomizedCarousel
                      ? "Select files for same card consecutively. Use one 9:16 plus one square or 4:5 per pair. Every 2 selected assets become one card; group 4–20 assets per carousel ad."
                      : fileGroups.length > 0
                        ? "Drag to reorder cards within each carousel group. Select files to create new groups."
                        : "Select files to group into separate carousel ads, or drag to reorder cards"}
                  </CardDescription>
                </div>
              )}

              {showPlacementCustomizationRow && (
                <div className="mt-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="placementCustomization"
                        checked={enablePlacementCustomization}
                        onCheckedChange={handlePlacementCustomizationChange}
                        disabled={hasAnyDynamicCreativeAdSets}
                        className="border-gray-400 rounded-md"
                      />
                      <label
                        htmlFor="placementCustomization"
                        className={`text-sm font-medium leading-none ${hasAnyDynamicCreativeAdSets ? "cursor-not-allowed opacity-50" : "peer-disabled:cursor-not-allowed peer-disabled:opacity-70"}`}
                      >
                        Placement Customization{" "}
                        <span className="text-xs text-gray-400">
                          {isCarouselAd ? "(2 assets per carousel card)" : "(Group Square & Vertical Assets)"}
                        </span>
                        {hasAnyDynamicCreativeAdSets && (
                          <span className="text-xs text-gray-400 ml-1">(not available for dynamic creative ad sets)</span>
                        )}
                      </label>
                    </div>

                    {showVariantButtonInPlacementRow && <div className="shrink-0">{renderVariantSetupButton()}</div>}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      {enablePlacementCustomization && (
                        <span className="block text-xs leading-tight text-gray-500">
                          AI Auto grouping analyzes the actual file for images.
                          <span className="block font-semibold text-black">For Videos it only analyzes file names.</span>
                        </span>
                      )}
                    </div>
                    <div className="ml-auto shrink-0">{renderBulkVariantAssignment()}</div>
                  </div>
                  {showVariantButtonInPlacementRow && renderSingleMediaSplitNote()}
                </div>
              )}

              {showVariantButtonInHeader && (
                <>
                  <div className="mt-2 flex justify-end">{renderVariantSetupButton()}</div>
                  <div className="mt-2 flex justify-end">{renderBulkVariantAssignment()}</div>
                  {renderSingleMediaSplitNote()}
                </>
              )}
            </CardHeader>

            <CardContent
              className={`flex-1 overflow-y-auto min-h-0 pr-2 ${isLaunchingMedia ? "pointer-events-none" : ""}`}
              style={{
                scrollbarWidth: "thin",
                scrollbarColor: "#CBD5E0 transparent",
              }}
            >
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={isCarouselAd ? handleDragEnd : () => {}}>
                <SortableContext
                  items={[
                    ...files.map((file) => (file.isDrive ? file.id : file.uniqueId || file.name)),
                    ...(dropboxFiles || []).map((file) => file.dropboxId),
                    ...(frameioFiles || []).map((file) => file.frameioId),
                    ...(oneDriveFiles || []).map((file) => file.oneDriveId),
                    ...importedFiles.map((file) => (file.type === "image" ? file.hash : file.id)),
                  ]}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-4">
                    {fileGroups.map((group, groupIndex) => {
                      const isAssignmentSelected = assignmentSelection.has(JSON.stringify(["group", group.id]));
                      const isGroupDimmed = !isSingleGroupSplit && (groupVariantMap[group.id] || "default") !== activeVariantId;
                      const groupFileIds = getGroupFileIds(group);
                      const placementCarouselCards = isPlacementCustomizedCarousel
                        ? Array.from({ length: Math.ceil(groupFileIds.length / 2) }, (_, cardIndex) =>
                            groupFileIds.slice(cardIndex * 2, cardIndex * 2 + 2),
                          )
                        : [];

                      return (
                        <div
                          key={group.id || `group-${groupIndex}`}
                          {...assignmentSelectionProps("group", group.id)}
                          className={`relative ${isLaunchingMedia && !isGroupDimmed ? "media-preview-launch-item" : ""}`}
                        >
                          {/* Shared group background */}
                          <div
                            className={`absolute inset-0 -z-10 rounded-2xl border-2 transition-opacity ${isGroupDimmed && !isAssignmentSelected ? "opacity-30" : "opacity-100"} ${
                              isAssignmentSelected ? "bg-green-100 border-green-300" : groupIndex % 2 === 0 ? "bg-blue-100 border-blue-300" : "bg-orange-100 border-orange-300"
                            }`}
                            style={{ margin: "0px" }}
                          />

                          {/* Ungroup button */}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleUngroup(group.id)}
                            className="absolute top-2 right-2 z-20 bg-white hover:bg-red-50 text-red-700 border-red-200 rounded-xl text-xs px-2 py-1"
                          >
                            Ungroup
                          </Button>
                          {variants.length > 1 && !isSingleGroupSplit && (
                            <div className="absolute bottom-2 left-2 z-20">
                              <VariantAssignmentPopover
                                assignedVariantId={groupVariantMap[group.id] || "default"}
                                variants={variants}
                                onAssignVariant={(variantId) => assignGroupToVariant(group.id, variantId)}
                                onAddVariant={handleAddVariant}
                                triggerLabel={assignmentLabel}
                              />
                            </div>
                          )}
                          {/* Group label */}
                          <div
                            className={`absolute bottom-2 right-2 z-20 text-white text-xs px-2 py-1 rounded-xl font-semibold transition-opacity ${isGroupDimmed && !isAssignmentSelected ? "opacity-30" : "opacity-100"} ${
                              isAssignmentSelected ? "bg-green-500" : groupIndex % 2 === 0 ? "bg-blue-500" : "bg-orange-500"
                            }`}
                          >
                            {isCarouselAd ? `Carousel Ad ${groupIndex + 1}` : `Group ${groupIndex + 1}`}
                          </div>

                          {isCarouselAd ? (
                            isPlacementCustomizedCarousel ? (
                              <DndContext
                                sensors={sensors}
                                collisionDetection={closestCenter}
                                onDragEnd={(event) => handlePlacementCarouselCardDragEnd(group.id, event)}
                              >
                                <SortableContext
                                  items={placementCarouselCards.map((pair) => getPlacementCarouselCardId(group.id, pair))}
                                  strategy={rectSortingStrategy}
                                >
                                  <div
                                    className={`grid min-w-0 grid-cols-2 gap-2 p-3 pb-10 pt-12 transition-opacity ${isGroupDimmed ? "opacity-30" : "opacity-100"}`}
                                  >
                                    {placementCarouselCards.map((pair, cardIdx) => (
                                      <SortablePlacementCarouselCard
                                        key={getPlacementCarouselCardId(group.id, pair)}
                                        id={getPlacementCarouselCardId(group.id, pair)}
                                        cardIndex={cardIdx}
                                      >
                                        <div className="grid min-w-0 grid-cols-2 gap-2">
                                          {pair.map((fileId, assetIdx) => {
                                            const file = findFileById(fileId);
                                            if (!file) return null;
                                            return (
                                              <div key={fileId} className="min-w-0">
                                                <div className="mb-1 text-[10px] font-medium uppercase tracking-wide text-gray-500">
                                                  {assetIdx === 0 ? "Asset A" : "Asset B"}
                                                </div>
                                                <SortableMediaItem
                                                  file={file}
                                                  index={assetIdx}
                                                  isCarouselAd={false}
                                                  videoThumbs={videoThumbs}
                                                  onRemove={() => removeFile(file)}
                                                  isSelected={false}
                                                  onSelect={handleFileSelect}
                                                  groupNumber={groupIndex + 1}
                                                  enablePlacementCustomization={enablePlacementCustomization}
                                                  adType={adType}
                                                  dimmed={false}
                                                  showVariantDropdown={false}
                                                  assignedVariantId={groupVariantMap[group.id] || "default"}
                                                  variants={variants}
                                                  onAssignVariant={() => {}}
                                                  isRemoving={removingMediaIds.has(fileId)}
                                                  disableSorting
                                                  isDrivePreviewActive={activeDrivePreviewId === fileId}
                                                  onOpenDrivePreview={() => setActiveDrivePreviewId(fileId)}
                                                  onCloseDrivePreview={() =>
                                                    setActiveDrivePreviewId((current) => (current === fileId ? null : current))
                                                  }
                                                />
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </SortablePlacementCarouselCard>
                                    ))}
                                  </div>
                                </SortableContext>
                              </DndContext>
                            ) : (
                              /* Per-group DndContext for carousel reordering */
                              <div className={`transition-opacity ${isGroupDimmed ? "opacity-30" : "opacity-100"}`}>
                                <DndContext
                                  sensors={sensors}
                                  collisionDetection={closestCenter}
                                  onDragEnd={(event) => handleGroupDragEnd(group.id, event)}
                                >
                                  <SortableContext items={getGroupFileIds(group)} strategy={verticalListSortingStrategy}>
                                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3">
                                      {getGroupFileIds(group).map((fileId, cardIdx) => {
                                        const file = findFileById(fileId);
                                        if (!file) {
                                          console.warn(`File not found for ID: ${fileId}`);
                                          return null;
                                        }
                                        return (
                                          <SortableMediaItem
                                            key={fileId}
                                            file={file}
                                            index={cardIdx}
                                            cardIndex={cardIdx}
                                            isCarouselAd={isCarouselAd}
                                            videoThumbs={videoThumbs}
                                            onRemove={() => removeFile(file)}
                                            isSelected={false}
                                            onSelect={handleFileSelect}
                                            groupNumber={groupIndex + 1}
                                            enablePlacementCustomization={enablePlacementCustomization}
                                            adType={adType}
                                            dimmed={false}
                                            showVariantDropdown={false}
                                            assignedVariantId={groupVariantMap[group.id] || "default"}
                                            variants={variants}
                                            onAssignVariant={() => {}}
                                            isRemoving={removingMediaIds.has(fileId)}
                                            isDrivePreviewActive={activeDrivePreviewId === fileId}
                                            onOpenDrivePreview={() => setActiveDrivePreviewId(fileId)}
                                            onCloseDrivePreview={() => setActiveDrivePreviewId((current) => (current === fileId ? null : current))}
                                          />
                                        );
                                      })}
                                    </div>
                                  </SortableContext>
                                </DndContext>
                              </div>
                            )
                          ) : (
                            /* Original non-DnD group rendering for placement customization / flexible */
                            <div
                              className={`grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 transition-opacity ${isGroupDimmed ? "opacity-30" : "opacity-100"}`}
                            >
                              {getGroupFileIds(group).map((fileId) => {
                                const file = findFileById(fileId);
                                if (!file) {
                                  console.warn(`File not found for ID: ${fileId}`);
                                  return null;
                                }
                                const index = files.findIndex((f) => (f.isDrive ? f.id : f.uniqueId || f.name) === fileId);
                                return file ? (
                                  <SortableMediaItem
                                    key={fileId}
                                    file={file}
                                    index={index}
                                    isCarouselAd={isCarouselAd}
                                    videoThumbs={videoThumbs}
                                    onRemove={() => removeFile(file)}
                                    isSelected={false}
                                    onSelect={handleFileSelect}
                                    groupNumber={groupIndex + 1}
                                    enablePlacementCustomization={enablePlacementCustomization}
                                    adType={adType}
                                    dimmed={false}
                                    showVariantDropdown={false}
                                    assignedVariantId={groupVariantMap[group.id] || "default"}
                                    variants={variants}
                                    onAssignVariant={() => {}}
                                    isRemoving={removingMediaIds.has(fileId)}
                                    isDrivePreviewActive={activeDrivePreviewId === fileId}
                                    onOpenDrivePreview={() => setActiveDrivePreviewId(fileId)}
                                    onCloseDrivePreview={() => setActiveDrivePreviewId((current) => (current === fileId ? null : current))}
                                  />
                                ) : null;
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Ungrouped files */}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-6" style={{ padding: "6px" }}>
                      {ungroupedFiles.map((file, index) => {
                        const fileId = getFileId(file); // ✅ Use the helper that handles all file types
                        const assignedVariantId = fileVariantMap[fileId] || "default";
                        const isDimmed = !isSingleMediaSplit && !enablePlacementCustomization && assignedVariantId !== activeVariantId;
                        const showVariantDropdown =
                          variants.length > 1 &&
                          !hideUngroupedVariantDropdowns &&
                          !(isFlexLikeAdType && fileGroups.length > 0) &&
                          !isSingleMediaSplit;
                        return (
                          <div key={fileId} {...assignmentSelectionProps("file", fileId)} className={isLaunchingMedia && !isDimmed ? "media-preview-launch-item" : ""}>
                            <SortableMediaItem
                              file={file}
                              index={index}
                              cardIndex={index}
                              isCarouselAd={isCarouselAd}
                              videoThumbs={videoThumbs}
                              onRemove={() => removeFile(file)}
                              isSelected={selectedFiles.has(fileId)}
                              onSelect={handleFileSelect}
                              groupNumber={null}
                              enablePlacementCustomization={enablePlacementCustomization}
                              adType={adType}
                              dimmed={isDimmed}
                              showVariantDropdown={showVariantDropdown}
                              isAssignmentSelected={assignmentSelection.has(JSON.stringify(["file", fileId]))}
                              assignmentLabel={assignmentLabel}
                              assignedVariantId={assignedVariantId}
                              variants={variants}
                              onAssignVariant={(variantId) => assignFileToVariant(fileId, variantId)}
                              onAddVariant={handleAddVariant}
                              isRemoving={removingMediaIds.has(fileId)}
                              isDrivePreviewActive={activeDrivePreviewId === fileId}
                              onOpenDrivePreview={() => setActiveDrivePreviewId(fileId)}
                              onCloseDrivePreview={() => setActiveDrivePreviewId((current) => (current === fileId ? null : current))}
                            />
                          </div>
                        );
                      })}

                      {importedPosts.map((post, index) => {
                        const postKey = `post:${post.id}`;
                        const isAssignmentSelected = assignmentSelection.has(JSON.stringify(["post", postKey]));
                        const assignedVariantId = postVariantMap[postKey] || "default";
                        const isDimmed = !isSingleMediaSplit && assignedVariantId !== activeVariantId;
                        const showVariantDropdown = variants.length > 1 && !isSingleMediaSplit;
                        return (
                          <div
                            key={post.id}
                            {...assignmentSelectionProps("post", postKey)}
                            className={`relative group ${isAssignmentSelected ? "rounded-xl bg-green-100 ring-4 ring-green-100 outline outline-2 outline-offset-4 outline-green-300" : ""} ${isLaunchingMedia && !isDimmed ? "media-preview-launch-item" : ""}`}
                            title={post.ad_name}
                          >
                            <div className="overflow-hidden rounded-xl shadow-lg border border-gray-200 relative">
                              <div className="transition-opacity" style={{ opacity: isDimmed ? 0.3 : 1 }}>
                                <img
                                  src={post.image_url || "https://api.withblip.com/thumbnail.jpg"}
                                  alt="Post"
                                  className="w-full h-auto object-cover"
                                />
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                className={`absolute top-1.5 right-1.5 border border-gray-400 rounded-lg bg-white shadow-xs h-7 w-7 p-3 z-30 transition-opacity ${isDimmed ? "opacity-30" : "opacity-90"}`}
                                style={{ backgroundColor: "white" }}
                                onClick={() => setImportedPosts((prev) => prev.filter((p) => p.id !== post.id))}
                              >
                                <Trash className="h-2 w-2" />
                              </Button>
                              {showVariantDropdown && (
                                <div className="absolute bottom-2 left-2 z-30">
                                  <VariantAssignmentPopover
                                    assignedVariantId={assignedVariantId}
                                    variants={variants}
                                    onAssignVariant={(variantId) => assignPostToVariant(postKey, variantId)}
                                    onAddVariant={handleAddVariant}
                                    triggerLabel={assignmentLabel}
                                  />
                                </div>
                              )}
                            </div>
                            {/* post name below the image card */}
                            <p
                              className="mt-1 ml-1 text-sm truncate max-w-full transition-opacity"
                              style={{ opacity: isDimmed ? 0.3 : 1 }}
                            >
                              {post.ad_name}
                            </p>
                          </div>
                        );
                      })}

                      {selectedIgOrganicPosts.map((post, index) => {
                        const postKey = `igpost:${post.source_instagram_media_id}`;
                        const isAssignmentSelected = assignmentSelection.has(JSON.stringify(["post", postKey]));
                        const assignedVariantId = postVariantMap[postKey] || "default";
                        const isDimmed = !isSingleMediaSplit && assignedVariantId !== activeVariantId;
                        const showVariantDropdown = variants.length > 1 && !isSingleMediaSplit;
                        return (
                          <div
                            key={`ig-${post.source_instagram_media_id}`}
                            {...assignmentSelectionProps("post", postKey)}
                            className={`relative group ${isAssignmentSelected ? "rounded-xl bg-green-100 ring-4 ring-green-100 outline outline-2 outline-offset-4 outline-green-300" : ""} ${isLaunchingMedia && !isDimmed ? "media-preview-launch-item" : ""}`}
                            title={post.ad_name}
                          >
                            <div className="overflow-hidden rounded-xl shadow-lg border border-gray-200 relative">
                              <div className="transition-opacity" style={{ opacity: isDimmed ? 0.3 : 1 }}>
                                <img
                                  src={post.previewUrl || "https://api.withblip.com/thumbnail.jpg"}
                                  alt={post.ad_name}
                                  className="w-full h-auto object-cover"
                                  onError={(e) => {
                                    e.target.onerror = null;
                                    e.target.src = "https://api.withblip.com/thumbnail.jpg";
                                  }}
                                />
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                className={`absolute top-1.5 right-1.5 border border-gray-400 rounded-lg bg-white shadow-xs h-7 w-7 p-3 z-30 transition-opacity ${isDimmed ? "opacity-30" : "opacity-90"}`}
                                style={{ backgroundColor: "white" }}
                                onClick={() =>
                                  setSelectedIgOrganicPosts((prev) =>
                                    prev.filter((p) => p.source_instagram_media_id !== post.source_instagram_media_id),
                                  )
                                }
                              >
                                <Trash className="h-2 w-2" />
                              </Button>
                              {showVariantDropdown && (
                                <div className="absolute bottom-2 left-2 z-30">
                                  <VariantAssignmentPopover
                                    assignedVariantId={assignedVariantId}
                                    variants={variants}
                                    onAssignVariant={(variantId) => assignPostToVariant(postKey, variantId)}
                                    onAddVariant={handleAddVariant}
                                    triggerLabel={assignmentLabel}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Creator posts resolved from partnership ad codes (one ad per code). */}
                      {partnershipCodePosts.map((post) => (
                        <div
                          key={`partnership-code-${post.code}`}
                          className={`relative group ${isLaunchingMedia ? "media-preview-launch-item" : ""}`}
                          title={post.caption || post.code}
                        >
                          <div className="overflow-hidden rounded-xl shadow-lg border border-gray-200 relative">
                            <img
                              src={post.thumbnailUrl || "https://api.withblip.com/thumbnail.jpg"}
                              alt={post.authorName ? `Post by @${post.authorName}` : "Partnership post"}
                              className="w-full h-auto object-cover"
                              onError={(e) => {
                                e.target.onerror = null;
                                e.target.src = "https://api.withblip.com/thumbnail.jpg";
                              }}
                            />
                            {onRemovePartnershipCode && (
                              <Button
                                type="button"
                                variant="ghost"
                                className="absolute top-1.5 right-1.5 border border-gray-400 rounded-lg bg-white shadow-xs h-7 w-7 p-3 z-30 opacity-90"
                                style={{ backgroundColor: "white" }}
                                onClick={() => onRemovePartnershipCode(post.code)}
                              >
                                <Trash className="h-2 w-2" />
                              </Button>
                            )}
                          </div>
                          {/* creator handle where the file name usually goes */}
                          <p className="mt-1 ml-1 text-sm truncate max-w-full">
                            {post.previewNotFound ? "Preview not found" : post.authorName ? `@${post.authorName}` : "Partnership post"}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </SortableContext>
              </DndContext>
            </CardContent>
          </Card>
          {showDisableVariantsDialog && (
            <div className="fixed inset-0 z-[9999] flex items-center justify-center">
              <div className="absolute inset-0 bg-black/30" onClick={() => setShowDisableVariantsDialog(false)} />
              <div
                className="relative w-[min(26rem,calc(100vw-2rem))] rounded-[32px] border border-gray-200 bg-white p-6 shadow-xl"
                style={{ animation: "templateBtnIn 0.2s ease-out forwards" }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="space-y-2">
                  <h3 className="text-lg font-semibold">Disable variants?</h3>
                  <p className="text-sm text-gray-500">This will remove all variants and move every assignment back to Default.</p>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <Button variant="outline" className="w-full rounded-xl" onClick={() => setShowDisableVariantsDialog(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    className="w-full rounded-xl"
                    onClick={() => {
                      setShowDisableVariantsDialog(false);
                      handleDeleteAllVariants();
                    }}
                  >
                    Disable Variants
                  </Button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="sticky top-4 w-full mx-auto" style={{ height: "calc(100vh - 140px)" }}>
          <div
            className="w-full h-full flex items-center justify-center relative overflow-hidden rounded-3xl border border-gray-200 shadow-md"
            style={{
              backgroundColor: "#ffffff",
              backgroundImage: `repeating-linear-gradient(
                135deg,
                transparent,
                transparent 5px,
                rgba(125, 125, 125, 0.2) 5px,
                rgba(125, 125, 125, 0.2) 6px
              )`,
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const droppedFiles = Array.from(e.dataTransfer.files).map(withUniqueId);
              setFiles((prev) => [...prev, ...droppedFiles]);
            }}
          >
            <div className="bg-white rounded-2xl shadow-md p-8 max-w-sm w-full mx-4 text-center min-h-[500px] border border-gray-100 flex flex-col justify-center">
              {/* UPLOAD Text */}
              <div className="mb-8">
                <img src={Uploadimg} alt="Upload illustration" className="w-24 h-5 mx-auto" />
              </div>

              {/* Your server image */}
              <div className="mb-8">
                <img src={RocketImg} alt="Upload illustration" className="w-[204px] h-[350px] max-w-xs mx-auto" />
              </div>

              {/* Text */}
              <div className="space-y-1">
                <h3 className="text-md font-semibold text-gray-800">Media Previews Will Appear Here</h3>
                <p className="text-xs text-gray-400">You can drag and drop to upload files</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
