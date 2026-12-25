// An image the user can draw on (mouse, pen or touch) to show where an edit should go.
// The strokes are held by the caller for as long as its popup is open and are never drawn
// into the image: they leave as coordinates only (see marksForRequest).
/* eslint-disable react-refresh/only-export-components */
import { useRef, useState } from "react";
import PropTypes from "prop-types";

export const MAX_STROKES = 20;
export const MAX_POINTS = 300;

const clamp = (value) => Math.min(1, Math.max(0, value));
const round = (value) => Math.round(clamp(value) * 10000) / 10000;

/** `points` cut down evenly to at most `limit`, first and last kept. */
const thin = (points, limit) => {
  if (points.length <= limit) return points;
  const step = (points.length - 1) / (limit - 1);
  return Array.from({ length: limit }, (_, index) => points[Math.round(index * step)]);
};

/**
 * The strokes as they are sent with an edit: at most 20 strokes of at most 300 [x, y] points each,
 * x and y as fractions (0 to 1, four decimals) of the image's shown width and height. Null when nothing was drawn.
 */
export function marksForRequest(strokes) {
  const marks = (strokes || []).filter((stroke) => stroke.length > 1).slice(0, MAX_STROKES)
    .map((stroke) => thin(stroke, MAX_POINTS).map(([x, y]) => [round(x), round(y)]));
  return marks.length ? marks : null;
}

const pathOf = (stroke) => stroke.map(([x, y]) => `${x},${y}`).join(" ");

/**
 * `strokes`: finished strokes, each a list of [x, y] fractions of the image. `onChange(next)` replaces them.
 * The drawing layer sits exactly over the image, so a point's fraction is its place in the image itself.
 */
export default function MarkSurface({ src, alt = "", strokes, onChange, disabled = false }) {
  // The stroke under the pointer: kept in a ref while it grows, mirrored in state to draw it.
  const drawing = useRef(null);
  const [live, setLive] = useState(null);
  const full = strokes.length >= MAX_STROKES;

  const pointOf = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    return [clamp((event.clientX - box.left) / box.width), clamp((event.clientY - box.top) / box.height)];
  };
  const start = (event) => {
    if (disabled || full || drawing.current || (event.pointerType === "mouse" && event.button !== 0)) return;
    const point = pointOf(event);
    if (!point) return;
    event.preventDefault();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* The stroke still follows the pointer while it stays over the image. */ }
    drawing.current = { pointer: event.pointerId, points: [point] };
    setLive([point]);
  };
  const move = (event) => {
    const stroke = drawing.current;
    if (!stroke || stroke.pointer !== event.pointerId) return;
    const point = pointOf(event);
    if (!point) return;
    const last = stroke.points[stroke.points.length - 1];
    // Skip moves too small to see, so a slow stroke does not pile up points.
    if (Math.abs(point[0] - last[0]) < 0.003 && Math.abs(point[1] - last[1]) < 0.003) return;
    stroke.points.push(point);
    setLive(stroke.points.slice());
  };
  const finish = (event) => {
    const stroke = drawing.current;
    if (!stroke || stroke.pointer !== event.pointerId) return;
    drawing.current = null;
    setLive(null);
    // A click without a drag leaves no mark.
    if (stroke.points.length > 1 && strokes.length < MAX_STROKES) onChange([...strokes, thin(stroke.points, MAX_POINTS)]);
  };

  return (
    <div className="csp-gn-marks">
      <img src={src} alt={alt} draggable={false} />
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" role="img" aria-label="Draw here to mark where the change goes"
        className={disabled || full ? "is-off" : undefined}
        onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}>
        {[...strokes, ...(live ? [live] : [])].flatMap((stroke, index) => [
          <polyline key={`halo-${index}`} className="is-halo" points={pathOf(stroke)} vectorEffect="non-scaling-stroke" />,
          <polyline key={index} points={pathOf(stroke)} vectorEffect="non-scaling-stroke" />,
        ])}
      </svg>
    </div>
  );
}
MarkSurface.propTypes = {
  src: PropTypes.string.isRequired, alt: PropTypes.string, strokes: PropTypes.array.isRequired,
  onChange: PropTypes.func.isRequired, disabled: PropTypes.bool,
};
