// Fitting a chart's category label into its column: wrap on words to at most
// `maxLines` lines, and end with "…" wherever the text still doesn't fit.
// Pure (the caller supplies `measure`), so it runs in tests without a DOM.

const ELLIPSIS = "…";

/** `text` cut to fit `maxWidth`, ending in "…" when anything was dropped. */
function ellipsize(text, maxWidth, measure) {
  if (measure(text) <= maxWidth) return text;
  let kept = text;
  while (kept.length > 1 && measure(`${kept.trimEnd()}${ELLIPSIS}`) > maxWidth) kept = kept.slice(0, -1);
  return `${kept.trimEnd()}${ELLIPSIS}`;
}

/**
 * { lines, cut }: the label as it fits in `maxWidth` pixels, and whether any
 * of it was cut (so the caller can offer the full text on hover).
 * `measure(text)` returns a rendered width in pixels.
 */
export function fitLabel(text, maxWidth, measure, maxLines = 2) {
  // A line can break at a space or right after a hyphen ("Face-to-|camera").
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean).flatMap((w) => w.split(/(?<=-)(?=.)/));
  const join = (parts) => parts.reduce((s, part, i) => (i === 0 ? part : s.endsWith("-") ? s + part : `${s} ${part}`), "");
  const lines = [];
  let rest = words;
  // Greedy: each line takes as many words as fit (always at least one).
  while (rest.length && lines.length < maxLines) {
    let n = 1;
    while (n < rest.length && measure(join(rest.slice(0, n + 1))) <= maxWidth) n++;
    // One word too wide for a line ends the label there ("Headlin…"), rather
    // than leaving a cut word above the rest ("Headlin…" / "led").
    if (measure(join(rest.slice(0, n))) > maxWidth) n = rest.length;
    lines.push(join(rest.slice(0, n)));
    rest = rest.slice(n);
  }
  // Words left over join the last line, which is then cut to fit with "…".
  if (rest.length) lines[lines.length - 1] = join([lines[lines.length - 1], ...rest]);
  const fitted = lines.map((line) => ellipsize(line, maxWidth, measure));
  return { lines: fitted, cut: fitted.some((line, i) => line !== lines[i]) };
}

let canvas = null;
const widths = new Map();
/** Rendered width of `text` in the page's font at `fontSize` px (cached). */
export function measureText(text, fontSize) {
  const key = `${fontSize}|${text}`;
  if (widths.has(key)) return widths.get(key);
  canvas ??= typeof document !== "undefined" ? document.createElement("canvas") : null;
  const ctx = canvas?.getContext("2d");
  if (!ctx) return text.length * fontSize * 0.58;
  ctx.font = `${fontSize}px ${getComputedStyle(document.body).fontFamily || "sans-serif"}`;
  const width = ctx.measureText(text).width;
  widths.set(key, width);
  return width;
}
