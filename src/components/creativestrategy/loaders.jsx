// The module's two loaders, after the "halo" spinner and "diffusion" image
// placeholder of generative-loaders (MIT, github.com/kasturikhanke/generative-loaders).
// The published npm build (0.1.1) does not include these two variants yet, so
// they are drawn here; swap to the package's own once it ships them.
import PropTypes from "prop-types";
import { cn } from "@/lib/utils";
import "./loaders.css";

const HALO_DOTS = Array.from({ length: 8 }, (_, index) => index);

/**
 * Halo spinner: eight dots breathing around a ring. An <svg>, so it sizes like
 * the icon it replaces (h-4 w-4, or a parent's `svg { width }` rule) and takes
 * the text colour. `speed` 0.75 is the module default.
 */
export function HaloSpinner({ className, speed = 0.75, label, style, size, ...props }) {
  // Callers used to spin a static icon; the halo animates itself.
  const classes = String(className || "").split(/\s+/).filter((name) => name && name !== "animate-spin").join(" ");
  return (
    <svg
      viewBox="0 0 24 24"
      width={size ?? "1em"}
      height={size ?? "1em"}
      fill="currentColor"
      stroke="none"
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : "true"}
      {...props}
      className={cn("cs-halo", classes)}
      style={{ "--cs-halo-duration": `${1.2 / (speed > 0 ? speed : 1)}s`, ...style }}
    >
      <g className="cs-halo__ring">
        {HALO_DOTS.map((index) => <circle key={index} cx="12" cy="3.6" r="2" style={{ "--cs-halo-angle": `${index * 45}deg`, "--cs-halo-i": index }} />)}
      </g>
    </svg>
  );
}
HaloSpinner.propTypes = { size: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), className: PropTypes.string, speed: PropTypes.number, label: PropTypes.string, style: PropTypes.object };

const round = (value) => Math.round(value * 1000) / 1000;
const DIFFUSION_DOTS = Array.from({ length: 28 }, (_, index) => ({
  index,
  x: 8 + ((index * 37) % 84),
  y: 8 + ((index * 53) % 84),
  size: round(1.8 + ((index * 7) % 5) * 0.7),
  delay: round(-((index * 13) % 28) / 28),
}));

/**
 * Diffusion placeholder for an image that is being generated. Fills its parent
 * (give the parent the image's aspect ratio); the dot field stays square and centred.
 */
export function DiffusionLoader({ className, speed = 1, label = "Generating image", style }) {
  return (
    <span className={cn("cs-diffusion", className)} role="status" aria-label={label} style={{ "--cs-diffusion-duration": `${2.35 / (speed > 0 ? speed : 1)}s`, ...style }}>
      <span className="cs-diffusion__field" aria-hidden="true">
        {DIFFUSION_DOTS.map(({ index, x, y, size, delay }) => (
          <i key={index} style={{ left: `${x}%`, top: `${y}%`, width: `${size}%`, animationDelay: `calc(var(--cs-diffusion-duration) * ${delay})` }} />
        ))}
      </span>
    </span>
  );
}
DiffusionLoader.propTypes = { className: PropTypes.string, speed: PropTypes.number, label: PropTypes.string, style: PropTypes.object };
