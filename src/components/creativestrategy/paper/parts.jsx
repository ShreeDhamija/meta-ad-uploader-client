// Building blocks shared by tabs laid out for the "paper" look: a section
// (heading on the canvas, content under it), stat tiles, a jump row that
// follows the scroll position, a one-line list of facts, and the empty state.
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { cn } from "@/lib/utils";

/** A titled block of the page. `card` puts the content in a white card. */
export function PaperSection({ id, title, description, actions, children, card = false }) {
  return (
    <section id={id} className="csp-section">
      <header className="csp-section__head">
        <div className="min-w-0">
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="csp-section__actions">{actions}</div>}
      </header>
      {card ? <div className="csp-card csp-section__card">{children}</div> : children}
    </section>
  );
}
PaperSection.propTypes = { id: PropTypes.string, title: PropTypes.string.isRequired, description: PropTypes.node, actions: PropTypes.node, children: PropTypes.node, card: PropTypes.bool };

/** Headline numbers, one white tile each: [[label, value], …]. */
export function StatTiles({ items }) {
  return (
    <dl className="csp-stats">
      {items.map(([label, value]) => (
        <div key={label} className="csp-card csp-stat">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
StatTiles.propTypes = { items: PropTypes.array.isRequired };

/**
 * Short facts ("$4.2K spend", "12 ads"). On one line separated by dots, or with
 * `pills` as a row of pills; a pill is tinted by what it says (a driver, a
 * saturation risk, a hook rate). Falsy items are skipped.
 */
export function PaperFacts({ items, className, pills = false }) {
  const visible = items.filter(Boolean);
  if (!visible.length) return null;
  if (pills) {
    return (
      <span className={cn("csp-factpills", className)}>
        {visible.map((item, index) => <span key={`${item}-${index}`} className={cn("csp-fpill", factTone(item))}>{item}</span>)}
      </span>
    );
  }
  return <span className={cn("csp-factline", className)}>{visible.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}</span>;
}
PaperFacts.propTypes = { items: PropTypes.array.isRequired, className: PropTypes.string, pills: PropTypes.bool };

/** A pill's colour from its text. Plain facts (spend, ad counts) stay neutral. */
function factTone(text) {
  const value = typeof text === "string" ? text.toLowerCase() : "";
  if (/saturation risk/.test(value)) return /^high/.test(value) ? "is-hot" : /^(medium|moderate)/.test(value) ? "is-warn" : "is-good";
  if (/^driver:/.test(value)) return "is-peach";
  if (/\bcpa\b|\broas\b/.test(value)) return "is-accent";
  return null;
}

export function PaperMediaTag({ mediaType }) {
  const video = String(mediaType || "").toLowerCase() === "video";
  return <span className={cn("csp-tag", video ? "is-video" : "is-static")}>{video ? "Video" : "Static"}</span>;
}
PaperMediaTag.propTypes = { mediaType: PropTypes.string };

/**
 * Jump links to the sections of a long page: [{ id, label }]. The link for the
 * section currently at the top of the page is highlighted as you scroll.
 */
export function SectionNav({ items, label = "Sections" }) {
  const ref = useRef(null);
  const [active, setActive] = useState(items[0]?.id ?? null);
  const ids = items.map((item) => item.id).join("|");

  useEffect(() => {
    // The page scrolls inside the layout's scroll area, not the window.
    const viewport = ref.current?.closest("[data-radix-scroll-area-viewport]");
    const sectionIds = ids ? ids.split("|") : [];
    if (!viewport || !sectionIds.length) return undefined;
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = viewport.getBoundingClientRect().top + 140;
      let current = sectionIds[0];
      for (const id of sectionIds) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= line) current = id;
      }
      setActive(current);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    viewport.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      viewport.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ids]);

  const jump = (id) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <nav ref={ref} className="csp-chips is-nav" aria-label={label}>
      {items.map((item) => (
        <button key={item.id} type="button" className={cn("csp-chip", active === item.id && "is-active")} aria-current={active === item.id ? "true" : undefined} onClick={() => jump(item.id)}>
          {item.label}
        </button>
      ))}
    </nav>
  );
}
SectionNav.propTypes = { items: PropTypes.arrayOf(PropTypes.shape({ id: PropTypes.string.isRequired, label: PropTypes.string.isRequired })).isRequired, label: PropTypes.string };

/** A soft tinted block with a large, plain message. */
export function PaperEmpty({ icon: Icon, title, hint, action }) {
  return (
    <div className="csp-empty">
      {Icon && <Icon strokeWidth={1.5} />}
      <h3>{title}</h3>
      {hint && <p>{hint}</p>}
      {action && <div className="csp-empty__action">{action}</div>}
    </div>
  );
}
PaperEmpty.propTypes = { icon: PropTypes.elementType, title: PropTypes.node.isRequired, hint: PropTypes.string, action: PropTypes.node };
