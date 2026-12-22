// Building blocks shared by tabs laid out for the "paper" look: a section
// (heading on the canvas, content under it), stat tiles, a jump row that
// follows the scroll position, a one-line list of facts, and the empty state.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { cn } from "@/lib/utils";
import { X } from "../icons";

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

/** The filters that are on, as small pills with an × each: [{ key, label, onRemove }]. */
export function FilterChips({ chips, onClear }) {
  if (!chips.length) return null;
  return (
    <div className="csp-fchips" role="group" aria-label="Active filters">
      {chips.map((chip) => (
        <button key={chip.key} type="button" className="csp-fchip" onClick={chip.onRemove} title="Remove this filter" aria-label={`Remove filter: ${chip.label}`}>
          <span>{chip.label}</span><i aria-hidden="true"><X /></i>
        </button>
      ))}
      {onClear && chips.length > 1 && <button type="button" className="csp-fchips__clear" onClick={onClear}>Clear all</button>}
    </div>
  );
}
FilterChips.propTypes = { chips: PropTypes.array.isRequired, onClear: PropTypes.func };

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

/** Short facts on one line, separated by dots ("$4.2K spend · 12 ads"). Falsy items are skipped. */
export function PaperFacts({ items, className }) {
  const visible = items.filter(Boolean);
  if (!visible.length) return null;
  return <span className={cn("csp-factline", className)}>{visible.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}</span>;
}
PaperFacts.propTypes = { items: PropTypes.array.isRequired, className: PropTypes.string };

export function PaperMediaTag({ mediaType }) {
  const video = String(mediaType || "").toLowerCase() === "video";
  return <span className={cn("csp-tag", video ? "is-video" : "is-static")}>{video ? "Video" : "Static"}</span>;
}
PaperMediaTag.propTypes = { mediaType: PropTypes.string };

/**
 * [ref, bleed]: how far the page's right edge is from the right side of the
 * element, for a row that runs past the page's padding to the window's edge.
 */
export function usePageBleed() {
  const ref = useRef(null);
  const [bleed, setBleed] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      // The edge of what scrolls the page (its scrollbar left out), else the window's.
      let scroller = el.parentElement;
      while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
      const edge = scroller ? scroller.getBoundingClientRect().left + scroller.clientLeft + scroller.clientWidth : document.documentElement.clientWidth;
      setBleed(Math.max(0, Math.round(edge - el.getBoundingClientRect().right)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  return [ref, bleed];
}

/**
 * Jump links to the sections of a long page: [{ id, label }]. The link for the
 * section currently at the top of the page is highlighted as you scroll.
 */
export function SectionNav({ items, label = "Sections" }) {
  const [bleedRef, bleed] = usePageBleed();
  const ref = useRef(null);
  const [active, setActive] = useState(items[0]?.id ?? null);
  // Each section's dot colour (dark mode), so its chip can show the same one.
  const [dots, setDots] = useState("");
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
      const found = [];
      let current = sectionIds[0];
      for (const id of sectionIds) {
        const element = document.getElementById(id);
        found.push(element ? getComputedStyle(element).getPropertyValue("--csp-dot").trim() : "");
        if (element && element.getBoundingClientRect().top <= line) current = id;
      }
      setActive(current);
      setDots(found.join("|"));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    viewport.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      viewport.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ids]);

  // Keep the highlighted link in view when the row of links is wider than the page.
  useEffect(() => {
    const nav = ref.current;
    const chip = nav?.querySelector(".csp-chip.is-active");
    if (!chip) return;
    // The row itself scrolls sideways, or a wrapper close above it does.
    let scroller = nav;
    for (let hops = 0; scroller && hops < 3 && scroller.scrollWidth <= scroller.clientWidth + 1; hops += 1) scroller = scroller.parentElement;
    if (!scroller || scroller.scrollWidth <= scroller.clientWidth + 1) return;
    const box = scroller.getBoundingClientRect();
    const at = chip.getBoundingClientRect();
    const pad = 24;
    if (at.left < box.left + pad) scroller.scrollBy({ left: at.left - box.left - pad, behavior: "smooth" });
    else if (at.right > box.right - pad) scroller.scrollBy({ left: at.right - box.right + pad, behavior: "smooth" });
  }, [active, ids]);

  const jump = (id) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const dotList = dots.split("|");
  return (
    <div ref={bleedRef} className="csp-navrow">
    {/* The links run to the edge of the window, under the page's scrollbar; the last one stops in line with the page. */}
    <nav ref={ref} className="csp-chips is-nav" style={{ marginRight: -bleed, paddingRight: bleed + 4 }} aria-label={label}>
      {items.map((item) => (
        <button key={item.id} type="button" className={cn("csp-chip", active === item.id && "is-active")} style={dotList[items.indexOf(item)] ? { "--csp-dot": dotList[items.indexOf(item)] } : undefined} aria-current={active === item.id ? "true" : undefined} onClick={() => jump(item.id)}>
          {item.label}
        </button>
      ))}
    </nav>
    </div>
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
