// Creative Strategy look: "paper" (the new beige, card-based design) or
// "classic" (the original). The choice is per browser and switches instantly;
// nothing about the data or the tabs depends on it.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Sparkles } from "lucide-react";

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
  try { return localStorage.getItem(STORAGE_KEY) === "classic" ? "classic" : "paper"; } catch { return "paper"; }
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
