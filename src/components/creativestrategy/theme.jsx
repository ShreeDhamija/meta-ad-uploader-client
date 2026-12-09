// Creative Strategy look: "paper" (the new beige, card-based design) or
// "classic" (the original). The choice is per browser and switches instantly;
// nothing about the data or the tabs depends on it.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState } from "react";
import PropTypes from "prop-types";
import { Moon, Palette, Sparkles, Sun } from "lucide-react";

export const CS_THEMES = [
  { key: "paper", label: "New look" },
  { key: "classic", label: "Classic" },
];

const STORAGE_KEY = "cs-theme";

/**
 * The look around the current view: `theme` is the chosen look and `native`
 * is true when the open tab has been redesigned for paper (so it lays itself
 * out on the canvas). The layout provides it; portaled content still reads it.
 */
export const CsLookContext = createContext({ theme: "classic", native: false });
/** True inside a tab that is laid out for the paper look. */
export const usePaperLook = () => { const look = useContext(CsLookContext); return look.theme === "paper" && look.native; };
/** True whenever the paper look is on, redesigned tab or not (for shared panels such as the ad drawer). */
export const usePaperTheme = () => useContext(CsLookContext).theme === "paper";

const readTheme = () => {
  try { return localStorage.getItem(STORAGE_KEY) === "paper" ? "paper" : "classic"; } catch { return "classic"; }
};

/** [theme, setTheme]. Also tags <body> so the page behind the app matches the canvas. */
export function useCsTheme() {
  const [theme, setThemeState] = useState(readTheme);
  const setTheme = useCallback((next) => {
    const value = next === "classic" ? "classic" : "paper";
    setThemeState(value);
    try { localStorage.setItem(STORAGE_KEY, value); } catch { /* Keep it for this visit. */ }
  }, []);
  useEffect(() => {
    document.body.dataset.csTheme = theme;
    return () => { delete document.body.dataset.csTheme; };
  }, [theme]);
  return [theme, setTheme];
}

const DARK_KEY = "cs-dark";
const readDark = () => {
  try { return localStorage.getItem(DARK_KEY) === "1"; } catch { return false; }
};

/**
 * [dark, setDark] for the paper look's dark mode. The choice is per browser,
 * off until switched on, and does not follow the system setting. `dark` is
 * only ever true while the look is paper; the stored choice survives a visit
 * to classic. Tags <body> too, so popups rendered outside the app root match.
 */
export function useCsDark(theme) {
  const [wanted, setWanted] = useState(readDark);
  const setDark = useCallback((next) => {
    setWanted(!!next);
    try {
      if (next) localStorage.setItem(DARK_KEY, "1");
      else localStorage.removeItem(DARK_KEY);
    } catch { /* Keep it for this visit. */ }
  }, []);
  const dark = wanted && theme === "paper";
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

/** [tint, setTint]: the paper look's faint tinted gradient behind the page. On until switched off, per browser. */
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

/** The top bar's background button: tinted gradient or the plain canvas. */
export function BackdropToggle({ tint, onChange }) {
  return (
    <button type="button" className="csp-dark-toggle" aria-pressed={tint} aria-label="Tinted background" title={tint ? "Switch to the plain background" : "Switch to the tinted background"} onClick={() => onChange(!tint)}>
      <Palette aria-hidden="true" />
    </button>
  );
}
BackdropToggle.propTypes = { tint: PropTypes.bool.isRequired, onChange: PropTypes.func.isRequired };

/** Two-option switch with a sliding thumb. Works in either sidebar. */
export function ThemeSwitch({ theme, onChange, className = "" }) {
  return (
    <div className={`csp-theme ${className}`} data-value={theme} role="group" aria-label="Creative Strategy look">
      <span className="csp-theme__thumb" aria-hidden="true" />
      {CS_THEMES.map(({ key, label }) => (
        <button key={key} type="button" className="csp-theme__option" aria-pressed={theme === key} onClick={() => onChange(key)}>
          {key === "paper" && <Sparkles aria-hidden="true" />}
          {label}
        </button>
      ))}
    </div>
  );
}
ThemeSwitch.propTypes = { theme: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired, className: PropTypes.string };

/** The look the switch would move to, for the icon-only sidebar's single button. */
export const otherTheme = (theme) => (theme === "paper" ? "classic" : "paper");
export const themeLabel = (theme) => CS_THEMES.find((item) => item.key === theme)?.label || theme;
