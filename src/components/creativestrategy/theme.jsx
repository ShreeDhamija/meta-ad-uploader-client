// Creative Strategy's look: the <body> tag its styles hang off, dark mode and
// the tinted backdrop. Dark mode and the backdrop are per browser.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { creativeApi } from "@/lib/creativeApi";
import { Moon, Sun } from "./icons";

/** Tags <body> while Creative Strategy is open, so the page behind the app and popups rendered outside it match the canvas. */
export function useCsLook() {
  useEffect(() => {
    document.body.dataset.csTheme = "paper";
    return () => { delete document.body.dataset.csTheme; };
  }, []);
}

// Dark mode follows the clock: on from 6pm to 6am (the browser's local time).
// The top bar button overrides that until the next switch time (6pm or 6am).
const DARK_KEY = "cs-dark-override";
const NIGHT_FROM = 18;
const NIGHT_UNTIL = 6;
const isNight = (date = new Date()) => date.getHours() >= NIGHT_FROM || date.getHours() < NIGHT_UNTIL;
/** The next 6pm or 6am, as a timestamp. */
const nextSwitch = (date = new Date()) => {
  const at = new Date(date);
  at.setMinutes(0, 0, 0);
  if (date.getHours() < NIGHT_UNTIL) at.setHours(NIGHT_UNTIL);
  else if (date.getHours() < NIGHT_FROM) at.setHours(NIGHT_FROM);
  else { at.setDate(at.getDate() + 1); at.setHours(NIGHT_UNTIL); }
  return at.getTime();
};
/** The manual choice, while it still applies: true, false, or null to follow the clock. */
const readOverride = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(DARK_KEY) || "null");
    return saved && Date.now() < saved.until ? Boolean(saved.dark) : null;
  } catch { return null; }
};

/**
 * [dark, setDark] for dark mode. It switches on by itself at 6pm and off at
 * 6am; a manual switch holds until the next of those times. Tags <body> too,
 * so popups rendered outside the app root match.
 */
export function useCsDark() {
  const [override, setOverride] = useState(readOverride);
  const [night, setNight] = useState(() => isNight());
  // Wake at the next switch time: follow the clock again and drop a lapsed manual choice.
  useEffect(() => {
    let timer;
    const arm = () => {
      timer = setTimeout(() => { setNight(isNight()); setOverride(readOverride()); arm(); }, Math.min(nextSwitch() - Date.now() + 1000, 2 ** 31 - 1));
    };
    arm();
    // A laptop that slept through the switch catches up when the tab is looked at again.
    const onVisible = () => { if (!document.hidden) { setNight(isNight()); setOverride(readOverride()); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  const setDark = useCallback((next) => {
    const value = !!next;
    // Choosing what the clock already says goes back to following the clock.
    const follows = value === isNight();
    setOverride(follows ? null : value);
    try {
      if (follows) localStorage.removeItem(DARK_KEY);
      else localStorage.setItem(DARK_KEY, JSON.stringify({ dark: value, until: nextSwitch() }));
    } catch { /* Keep it for this visit. */ }
  }, []);
  const dark = override ?? night;
  useLayoutEffect(() => {
    if (!dark) return undefined;
    document.body.dataset.csDark = "true";
    return () => { delete document.body.dataset.csDark; };
  }, [dark]);
  return [dark, setDark];
}

/** The top bar's dark mode button: a moon, or a sun while dark is on. */
export function DarkToggle({ dark, onChange }) {
  const Icon = dark ? Sun : Moon;
  return (
    <button type="button" className="csp-dark-toggle" aria-pressed={dark} aria-label="Dark mode" title={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={() => onChange(!dark)}>
      <Icon aria-hidden="true" />
    </button>
  );
}
DarkToggle.propTypes = { dark: PropTypes.bool.isRequired, onChange: PropTypes.func.isRequired };

const BACKDROP_KEY = "cs-backdrop";
const readTint = () => {
  try { return localStorage.getItem(BACKDROP_KEY) !== "flat"; } catch { return true; }
};

/** [tint, setTint]: the faint tinted gradient behind the page. On until switched off, per browser. */
export function useCsBackdrop() {
  const [tint, setTintState] = useState(readTint);
  const setTint = useCallback((next) => {
    setTintState(!!next);
    try {
      if (next) localStorage.removeItem(BACKDROP_KEY);
      else localStorage.setItem(BACKDROP_KEY, "flat");
    } catch { /* Keep it for this visit. */ }
  }, []);
  return [tint, setTint];
}

/**
 * The first primary color with a visible hue, as "h, s%, l%" for the glow.
 * Lightness is fixed so a dark brand color stays a soft glow. Black, white and
 * greys give null: they have no hue to tint with.
 */
const glowOf = (primaryColors) => {
  for (const row of Array.isArray(primaryColors) ? primaryColors : []) {
    const value = typeof row === "string" ? row : row?.hex || row?.hex_code || row?.color;
    const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value || "").trim());
    if (!match) continue;
    const hex = match[1].length === 3 ? match[1].replace(/./g, "$&$&") : match[1];
    const [r, g, b] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    if (chroma < 0.12) continue;
    const hue = 60 * (max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4);
    const saturation = chroma / (1 - Math.abs(max + min - 1));
    return `${hue.toFixed(1)}, ${(saturation * 100).toFixed(1)}%, 70%`;
  }
  return null;
};

const BRAND_COLORS_EVENT = "cs-brand-colors";
/** The brand editor reports the colors it loaded or saved, so the glow follows without a reload. */
export const announceBrandColors = (clientId, primaryColors) =>
  window.dispatchEvent(new CustomEvent(BRAND_COLORS_EVENT, { detail: { clientId, primaryColors } }));

/** The selected product's primary brand color for the backdrop glow, or null for the default (colors are saved per account).
 * Switching accounts keeps the last glow until the new one is known (`settling`: its products are
 * still loading, so one may be about to be selected), so it never flashes the default in between. */
export function useCsGlow(clientId, productId, settling) {
  const [glow, setGlow] = useState(null);
  const waiting = settling && !productId;
  const current = useRef(null);
  current.current = productId ? clientId : null;
  useEffect(() => {
    if (!clientId || !productId) {
      if (!clientId || !waiting) setGlow(null);
      return undefined;
    }
    let stale = false;
    creativeApi.getBranding(clientId)
      .then((r) => { if (!stale) setGlow(glowOf(r.guidelines?.primaryColors)); })
      .catch(() => { if (!stale) setGlow(null); });
    return () => { stale = true; };
  }, [clientId, productId, waiting]);
  useEffect(() => {
    const onColors = ({ detail }) => { if (detail.clientId === current.current) setGlow(glowOf(detail.primaryColors)); };
    window.addEventListener(BRAND_COLORS_EVENT, onColors);
    return () => window.removeEventListener(BRAND_COLORS_EVENT, onColors);
  }, []);
  return glow;
}
