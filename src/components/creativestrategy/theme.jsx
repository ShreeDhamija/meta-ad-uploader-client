// Creative Strategy's look: the <body> tag its styles hang off, dark mode and
// the tinted backdrop. Dark mode and the backdrop are per browser.
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import PropTypes from "prop-types";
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
