// The optimization goal of an ad account: CPA or ROAS focused, the conversion
// event CPA is measured on, and the target.
//
// One definition for the whole app. Analytics (onboarding and the Optimization
// Focus popup) and Creative Strategy (account setup) read and write the same
// ad-account settings through these helpers, so changing it in one place
// changes it in the other:
//   analyticsMode    'cpa' | 'roas'
//   conversionEvent  Meta action_type for CPA (null for ROAS)
//   targetCPA / targetROAS
import { saveSettings } from "@/lib/saveSettings";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://api.withblip.com";

/** Form state for an account nobody has configured yet. */
export const EMPTY_GOAL = { mode: "roas", conversionEvent: null, targetCPA: "", targetROAS: "" };

/**
 * The conversion events an account's ad sets optimize for, most used first,
 * and the mode most of them imply ('roas' when most optimize for value).
 */
export async function fetchConversionEvents(adAccountId) {
  const res = await fetch(`${API_BASE_URL}/api/analytics/conversion-events?adAccountId=${encodeURIComponent(adAccountId)}`, { credentials: "include" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load conversion events");
  return { events: data.events || [], suggestedMode: data.suggestedMode === "roas" ? "roas" : data.suggestedMode === "cpa" ? "cpa" : null };
}

/** Form state → the ad-account settings that are saved. */
export function goalToAdAccountSettings(goal) {
  const isCpa = goal.mode === "cpa";
  const number = (value) => { const n = parseFloat(value); return Number.isFinite(n) && n > 0 ? n : null; };
  return {
    analyticsMode: isCpa ? "cpa" : "roas",
    conversionEvent: isCpa ? goal.conversionEvent || null : null,
    targetCPA: isCpa ? number(goal.targetCPA) : null,
    targetROAS: isCpa ? null : number(goal.targetROAS),
  };
}

/** Saved ad-account settings → form state, or null when no goal was ever chosen. */
export function goalFromAdAccountSettings(settings) {
  const mode = settings?.analyticsMode === "roas" ? "roas" : settings?.analyticsMode === "cpa" ? "cpa" : null;
  if (!mode) return null;
  return {
    mode,
    conversionEvent: mode === "cpa" ? settings.conversionEvent || null : null,
    targetCPA: settings.targetCPA != null ? String(settings.targetCPA) : "",
    targetROAS: settings.targetROAS != null ? String(settings.targetROAS) : "",
  };
}

/** The account's saved goal (null when none was ever chosen). */
export async function loadOptimizationGoal(adAccountId) {
  const res = await fetch(`${API_BASE_URL}/settings/ad-account?adAccountId=${encodeURIComponent(adAccountId)}`, { credentials: "include" });
  if (res.status === 404) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok && data.error !== "Document not found") throw new Error(data.error || "Failed to load the account's settings");
  return goalFromAdAccountSettings(data.settings);
}

/** Save the goal to the account's settings. Returns what was saved. */
export async function saveOptimizationGoal(adAccountId, goal) {
  const adAccountSettings = goalToAdAccountSettings(goal);
  await saveSettings({ adAccountId, adAccountSettings });
  return adAccountSettings;
}

/** "offsite_conversion.fb_pixel_purchase" → "purchase"; used where no label was loaded. */
export function conversionEventName(event) {
  return String(event || "").replace(/^offsite_conversion\.(fb_pixel_custom\.|fb_pixel_|custom\.)?/, "").replace(/^omni_/, "").replace(/_/g, " ").trim();
}
