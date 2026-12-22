// Insights pieces for the "paper" look. IntelligenceView still owns the data
// and decides what each section shows; these only lay it out: expandable rows
// inside one white card, ad tiles, the hook list and loading placeholders.
import { useRef, useState } from "react";
import PropTypes from "prop-types";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from "../icons";
import { cn } from "@/lib/utils";
import PromoPill from "../PromoPill";
import { kpiPill, useKpi } from "../kpi";
import { formatMoney, useCurrency } from "../currency";
import { CreativeThumbnail } from "../views/AdDetailDrawer";
import { PaperFacts, PaperMediaTag, PaperSection } from "./parts";

const money = (n, currency) => formatMoney(n, currency);
// A row shows its share of spend as a figure on the right, so the same fact is left out of its line of facts.
const isShareFact = (fact) => typeof fact === "string" && /^\d+(\.\d+)?% (of spend|spend|share)$/.test(fact);

/** One ad, as a tile that opens its full analysis. */
export function PaperAdTile({ ad, onOpen }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const content = (
    <>
      <CreativeThumbnail ad={ad} />
      <span className="csp-adtile__main">
        <span className="csp-adtile__name">{ad.adName || "Unnamed"}</span>
        <PaperFacts items={[`${money(ad.spend, currency)} spend`, kpiPill(kpi, ad, currency), ad.hookRate > 0 ? `${(ad.hookRate * 100).toFixed(1)}% hook rate` : null]} />
      </span>
      {ad.isPromo && <PromoPill offer={ad.offer} />}
      <PaperMediaTag mediaType={ad.mediaType} />
      {onOpen && <ChevronRight className="csp-adtile__arrow" />}
    </>
  );
  if (!onOpen) return <div className="csp-adtile">{content}</div>;
  return <button type="button" className="csp-adtile is-button" onClick={() => onOpen(ad)} aria-label={`Open details for ${ad.adName || "ad"}`}>{content}</button>;
}
PaperAdTile.propTypes = { ad: PropTypes.object.isRequired, onOpen: PropTypes.func };

/** A row's facts as small pills ("Driver: relief", "4 ads", "Saturation risk: High"). */
function PaperPills({ items }) {
  const visible = items.filter(Boolean);
  if (!visible.length) return null;
  return (
    <span className="csp-item__tags">
      {visible.map((item, index) => <span key={`${item}-${index}`} className={cn("csp-tag", /^saturation risk: high/i.test(item) ? "is-hot" : /^driver:/i.test(item) ? "is-accent" : "is-plain")}>{item}</span>)}
    </span>
  );
}
PaperPills.propTypes = { items: PropTypes.array.isRequired };

/**
 * Expandable rows in one card. Each item: { title, description, tag, thumbAd,
 * pills, sharePct, shareLabel, details, ads, adsTitle }. Opening a row shows
  * its details and every ad behind it. With `limit`, only the first rows show
 * until "Show all" (the same button as the hook list); `noun` names the rows in it.
 */
export function PaperClusters({ items, onOpenAd, limit = 0, noun = "rows", grid = false }) {
  const [expanded, setExpanded] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const listRef = useRef(null);
  const capped = limit > 0 && items.length > limit;
  const visible = capped && !showAll ? items.slice(0, limit) : items;
  const toggle = () => {
    if (showAll) {
      // Collapsing: close a row that is about to be hidden, and bring the section back into view.
      if (expanded != null && expanded >= limit) setExpanded(null);
      requestAnimationFrame(() => listRef.current?.closest(".csp-section")?.scrollIntoView({ block: "start" }));
    }
    setShowAll((current) => !current);
  };
  return (
    <>
    <div ref={listRef} className={cn("csp-card csp-list", grid && "is-grid")}>
      {visible.map((item, index) => {
        // A row with its own `onOpen` opens a popup instead of unfolding (null: nothing to open).
        const link = "onOpen" in item;
        const open = !link && expanded === index;
        const share = item.sharePct != null ? Math.max(Math.min(item.sharePct, 100), 0) : null;
        return (
          <div key={`${item.title}-${index}`} className={cn("csp-item", open && "is-open", link && "is-link")}>
            <button type="button" className="csp-item__head" disabled={link && !item.onOpen} onClick={() => (link ? item.onOpen() : setExpanded(open ? null : index))} aria-expanded={link ? undefined : open} aria-haspopup={link ? "dialog" : undefined}>
              {item.thumbAd !== undefined && <CreativeThumbnail ad={item.thumbAd} />}
              <span className="csp-item__main">
                <span className="csp-item__title">
                  <span className="csp-item__name">{item.title}</span>
                  {item.tag && <span className={cn("csp-tag", item.tag.tone && `is-${item.tag.tone}`)} title={item.tag.title}>{item.tag.label}</span>}
                </span>
                {item.description && <span className="csp-item__desc">{item.description}</span>}
                <PaperPills items={(item.pills || []).filter((fact) => share == null || !isShareFact(fact))} />
              </span>
              {share != null && (
                <span className="csp-item__share">
                  {/* The week-over-week move sits beside the figure it belongs to. */}
                  <span className="csp-item__figure">
                    <strong>{Math.round(share)}%</strong>
                    {item.shift && <ShiftTag shift={item.shift} />}
                  </span>
                  <small>{item.shareLabel || "of spend"}</small>
                  <span className="csp-meter" aria-hidden="true"><i style={{ width: `${Math.max(share, 2)}%` }} /></span>
                </span>
              )}
              {link ? item.onOpen && <ChevronRight className="csp-item__chevron" /> : <ChevronDown className="csp-item__chevron" />}
            </button>
            {open && (
              <div className="csp-item__detail">
                {item.details}
                <div>
                  <h3 className="csp-subhead">{item.adsTitle || "Ads"}</h3>
                  {item.ads.length ? (
                    <div className="csp-adtiles">{item.ads.map((ad) => <PaperAdTile key={ad.adId} ad={ad} onOpen={onOpenAd} />)}</div>
                  ) : <p className="csp-muted">No saved ads matched. Run Analysis to refresh.</p>}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
    {capped && (
      <button type="button" className={cn("csp-btn csp-more", showAll ? "is-raised is-sticky" : "is-quiet")} aria-expanded={showAll} onClick={toggle}>
        {showAll ? "Show fewer" : `Show all ${items.length} ${noun}`}
        <ChevronDown className={cn(showAll && "rotate-180")} />
      </button>
    )}
    </>
  );
}
PaperClusters.propTypes = { items: PropTypes.array.isRequired, onOpenAd: PropTypes.func, limit: PropTypes.number, noun: PropTypes.string, grid: PropTypes.bool };

/** Week-over-week move in a row's share of spend: newest 7 days of data vs the 7 before. */
export function ShiftTag({ shift }) {
  const up = shift.points > 0;
  const title = `Share of spend in the latest 7 days: ${Math.round(shift.now)}%, ${up ? "up" : "down"} from ${Math.round(shift.before)}% the week before`;
  return (
    <em className={cn("csp-item__shift", up ? "is-up" : "is-down")} title={title} aria-label={title}>
      {up ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />}{Math.abs(shift.points)}%
    </em>
  );
}
ShiftTag.propTypes = { shift: PropTypes.shape({ points: PropTypes.number, now: PropTypes.number, before: PropTypes.number }).isRequired };

/** How many hooks show before "Show all" (also the "top hooks" a new hook has to enter to be marked new). */
export const HOOKS_SHOWN = 8;

/** Top hooks as numbered quotes; each opens the ad panel leading with its hook. */
export function PaperHookList({ hooks, onOpenAd }) {
  const kpi = useKpi();
  const currency = useCurrency();
  const [showAll, setShowAll] = useState(false);
  const listRef = useRef(null);
  const visible = showAll ? hooks : hooks.slice(0, HOOKS_SHOWN);
  const toggle = () => {
    // Collapsing a long list: bring the section back into view instead of landing further down the page.
    if (showAll) requestAnimationFrame(() => listRef.current?.closest(".csp-section")?.scrollIntoView({ block: "start" }));
    setShowAll((current) => !current);
  };
  return (
    <>
      <ol ref={listRef} className="csp-card csp-list csp-hooks">
        {visible.map((hook, index) => (
          <li key={`${hook.adId}-${index}`}>
            <button type="button" className="csp-hook" onClick={() => onOpenAd(hook, "hook")}>
              <span className="csp-hook__index">{index + 1}</span>
              <span className="csp-hook__main">
                <span className="csp-hook__quote">&ldquo;{hook.hookText}&rdquo;</span>
                <PaperFacts items={[`${money(hook.spend, currency)} spend`, kpiPill(kpi, hook, currency), hook.hookRate > 0 ? `${(hook.hookRate * 100).toFixed(1)}% hook rate` : null]} />
              </span>
              {hook.isNew && <span className="csp-tag csp-hook__new" title="Entered the top hooks this week">New this week</span>}
              <PaperMediaTag mediaType={hook.mediaType} />
              <ChevronRight className="csp-hook__arrow" />
            </button>
          </li>
        ))}
      </ol>
      {hooks.length > HOOKS_SHOWN && (
        // Expanded: the button floats at the foot of the page so the list can be collapsed from anywhere in it.
        <button type="button" className={cn("csp-btn csp-more", showAll ? "is-raised is-sticky" : "is-quiet")} aria-expanded={showAll} onClick={toggle}>
          {showAll ? "Show fewer" : `Show all ${hooks.length} hooks`}
          <ChevronDown className={cn(showAll && "rotate-180")} />
        </button>
      )}
    </>
  );
}
PaperHookList.propTypes = { hooks: PropTypes.array.isRequired, onOpenAd: PropTypes.func.isRequired };

/** Placeholder for a section that is still being analysed. Shows nothing when no analysis is running. */
export function SectionSkeleton({ title, description, active = false, cards = 0 }) {
  if (!active) return null;
  const rows = cards > 0 ? cards : 3;
  return (
    <PaperSection title={title} description={description}>
      <div className="csp-card csp-list" aria-busy="true">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="csp-item__skeleton">
            <span className="csp-skel" style={{ width: `${34 + index * 9}%`, height: 20 }} />
            <span className="csp-skel" style={{ width: "88%", height: 14 }} />
            <span className="csp-skel" style={{ width: "42%", height: 14 }} />
          </div>
        ))}
      </div>
    </PaperSection>
  );
}
SectionSkeleton.propTypes = { title: PropTypes.string.isRequired, description: PropTypes.string, active: PropTypes.bool, cards: PropTypes.number };
