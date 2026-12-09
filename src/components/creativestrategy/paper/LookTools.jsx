// The paper look's small tools popup in the top bar: the highlight colour, pill
// style, main button colour and the tinted background. Every choice is per
// browser, applies at once, and never touches the classic look.
import { useCallback, useLayoutEffect, useState } from "react";
import PropTypes from "prop-types";
import { Palette, RotateCcw } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export const DEFAULT_HIGHLIGHT = "#ff9447";
const HIGHLIGHT_PRESETS = ["#ff9447", "#ff7a1a", "#ff6a00", "#ff5a1f", "#ff4d00", "#ffa200"];
const BUTTON_PRESETS = ["#ff6a00", "#ff5a1f", "#ff7a1a", "#ffa200", "#ff3d7f", "#c6ff3d"];

const KEYS = { highlight: "cs-highlight", pills: "cs-pills", button: "cs-button" };
const HEX = /^#[0-9a-f]{6}$/i;

const read = (key) => { try { return localStorage.getItem(key) || ""; } catch { return ""; } };
const write = (key, value) => {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch { /* Keep it for this visit. */ }
};

const rgbOf = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const luminance = (hex) => {
  const [r, g, b] = rgbOf(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Dark or white text, whichever reads better on the colour. */
const textOn = (hex) => {
  const lum = luminance(hex);
  return (lum + 0.05) / 0.06 >= 1.05 / (lum + 0.05) ? "#16130f" : "#ffffff";
};

/**
 * The look tools' choices, applied to <body> as CSS variables and data
 * attributes so popups rendered outside the app root follow too. Only applied
 * while the look is paper. `button` is "" for the original black button.
 */
export function useLookTools(theme) {
  const [highlight, setHighlightState] = useState(() => (HEX.test(read(KEYS.highlight)) ? read(KEYS.highlight) : DEFAULT_HIGHLIGHT));
  const [outline, setOutlineState] = useState(() => read(KEYS.pills) === "outline");
  const [button, setButtonState] = useState(() => (HEX.test(read(KEYS.button)) ? read(KEYS.button) : ""));

  const setHighlight = useCallback((next) => {
    const value = HEX.test(next || "") ? next.toLowerCase() : DEFAULT_HIGHLIGHT;
    setHighlightState(value);
    write(KEYS.highlight, value === DEFAULT_HIGHLIGHT ? "" : value);
  }, []);
  const setOutline = useCallback((next) => {
    setOutlineState(!!next);
    write(KEYS.pills, next ? "outline" : "");
  }, []);
  const setButton = useCallback((next) => {
    const value = HEX.test(next || "") ? next.toLowerCase() : "";
    setButtonState(value);
    write(KEYS.button, value);
  }, []);

  const paper = theme === "paper";
  useLayoutEffect(() => {
    if (!paper) return undefined;
    const { style, dataset } = document.body;
    style.setProperty("--cs-pick", highlight);
    style.setProperty("--cs-pick-rgb", rgbOf(highlight).join(", "));
    style.setProperty("--cs-pick-on", textOn(highlight));
    if (outline) dataset.csPills = "outline";
    if (button) {
      dataset.csBtn = "custom";
      style.setProperty("--cs-btn", button);
      style.setProperty("--cs-btn-on", textOn(button));
    }
    return () => {
      ["--cs-pick", "--cs-pick-rgb", "--cs-pick-on", "--cs-btn", "--cs-btn-on"].forEach((name) => style.removeProperty(name));
      delete dataset.csPills;
      delete dataset.csBtn;
    };
  }, [paper, highlight, outline, button]);

  return { highlight, setHighlight, outline, setOutline, button, setButton };
}

function ColourRow({ label, hint, value, fallback, presets, isDefault, onChange, onReset, resetLabel }) {
  const shown = value || fallback;
  return (
    <div className="csp-tools__group">
      <div className="csp-tools__label">
        <span>{label}</span>
        {!isDefault && (
          <button type="button" className="csp-tools__reset" onClick={onReset}>
            <RotateCcw aria-hidden="true" />{resetLabel}
          </button>
        )}
      </div>
      <div className="csp-tools__colour">
        <label className="csp-tools__well" style={{ background: shown }}>
          <input type="color" value={shown} aria-label={label} onChange={(event) => onChange(event.target.value)} />
        </label>
        <div className="csp-tools__swatches">
          {presets.map((preset) => (
            <button key={preset} type="button" className="csp-tools__swatch" style={{ background: preset }} aria-label={`Use ${preset}`} aria-pressed={shown === preset} title={preset} onClick={() => onChange(preset)} />
          ))}
        </div>
        <code className="csp-tools__hex">{shown}</code>
      </div>
      {hint && <p className="csp-tools__hint">{hint}</p>}
    </div>
  );
}
ColourRow.propTypes = {
  label: PropTypes.string.isRequired,
  hint: PropTypes.string,
  value: PropTypes.string.isRequired,
  fallback: PropTypes.string.isRequired,
  presets: PropTypes.arrayOf(PropTypes.string).isRequired,
  isDefault: PropTypes.bool.isRequired,
  onChange: PropTypes.func.isRequired,
  onReset: PropTypes.func.isRequired,
  resetLabel: PropTypes.string.isRequired,
};

function Choice({ label, options, value, onChange }) {
  return (
    <div className="csp-tools__group">
      <div className="csp-tools__label"><span>{label}</span></div>
      <div className="csp-tools__seg" role="group" aria-label={label}>
        {options.map((option) => (
          <button key={option.label} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>
        ))}
      </div>
    </div>
  );
}
Choice.propTypes = {
  label: PropTypes.string.isRequired,
  options: PropTypes.arrayOf(PropTypes.shape({ label: PropTypes.string.isRequired, value: PropTypes.bool.isRequired })).isRequired,
  value: PropTypes.bool.isRequired,
  onChange: PropTypes.func.isRequired,
};

/** The top bar's palette button and its popup. */
export default function LookTools({ tools, dark, tint, onTintChange }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="csp-dark-toggle" aria-label="Look tools" title="Colours and background">
          <Palette aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="csp-scope csp-tools">
        <ColourRow
          label="Highlight colour"
          hint={dark ? "Pills, tab switchers, bars and links." : "Shows in dark mode: pills, tab switchers, bars and links."}
          value={tools.highlight}
          fallback={DEFAULT_HIGHLIGHT}
          presets={HIGHLIGHT_PRESETS}
          isDefault={tools.highlight === DEFAULT_HIGHLIGHT}
          onChange={tools.setHighlight}
          onReset={() => tools.setHighlight(DEFAULT_HIGHLIGHT)}
          resetLabel="Reset"
        />
        <Choice
          label="Pills"
          options={[{ label: "Filled", value: false }, { label: "Outline", value: true }]}
          value={tools.outline}
          onChange={tools.setOutline}
        />
        <ColourRow
          label="Main buttons"
          hint="Text and shadows adjust to the colour."
          value={tools.button}
          fallback="#000000"
          presets={BUTTON_PRESETS}
          isDefault={!tools.button}
          onChange={tools.setButton}
          onReset={() => tools.setButton("")}
          resetLabel="Back to black"
        />
        <Choice
          label="Background"
          options={[{ label: "Tinted", value: true }, { label: "Plain", value: false }]}
          value={tint}
          onChange={onTintChange}
        />
      </PopoverContent>
    </Popover>
  );
}
LookTools.propTypes = {
  tools: PropTypes.shape({
    highlight: PropTypes.string.isRequired,
    setHighlight: PropTypes.func.isRequired,
    outline: PropTypes.bool.isRequired,
    setOutline: PropTypes.func.isRequired,
    button: PropTypes.string.isRequired,
    setButton: PropTypes.func.isRequired,
  }).isRequired,
  dark: PropTypes.bool.isRequired,
  tint: PropTypes.bool.isRequired,
  onTintChange: PropTypes.func.isRequired,
};
