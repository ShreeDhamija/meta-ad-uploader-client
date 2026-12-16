// Competitor matrix (Monthly Review). The same grid as the strategy map, with
// the brands you track down the side instead of your personas. Across the top
// is one thing the analysis recorded about each ad: format by default,
// or awareness stage, hook style, media type and so on (the dropdown above the grid). Each
// cell holds that brand's analyzed ads with that value. There is no spend or CPA here: Meta publishes none for other brands'
// ads, so cells show counts and signal tiers only.
// Data: GET /competitors/matrix. Styles: the "Inspiration" block in creative-strategy.css.
import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Heart, Loader2, X } from "../icons";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { creativeApi } from "@/lib/creativeApi";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CsScrollArea, EmptyState, ErrorBanner, ProgressiveSection } from "../ui";
import { humanize } from "../JsonView";
import { STAGE_LABELS } from "../strategy-map";
import { MEDIA_LABEL, adHook } from "../competitor-labels";
import { BrandLogo, CompetitorAdDrawer, TierBadge } from "./CompetitorAds";
import { usePaperLook } from "../theme";
import { PaperSection } from "../paper/parts";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const COLUMN_LABELS = { ...STAGE_LABELS, hifi: "Polished", lofi: "Lo-fi", offer: "Has an offer", no_offer: "No offer" };
/** Free-text columns carry their own label; fixed ones are named here. */
const columnLabel = (column) => column.label || COLUMN_LABELS[column.key] || humanize(column.key);
// Why some analyzed ads are missing from a layout.
// The layout the matrix opens on: Brand × format.
const DEFAULT_BY = "format";
const UNPLACED_NOTE = { awareness: "had no clear stage", hook: "had no hook style (statics have none)" };

/**
 * `scopeSwitch` (the strategy map's Your ads / Competitors switch) is drawn in
 * the paper header beside the picker, and above the loading and empty states,
 * so there is always a way back. `title` replaces the "Brand × …" heading,
 * which then heads the grid instead.
 */
export default function CompetitorMatrix({ ctx, title = null, scopeSwitch = null }) {
  const { selectedBrandId, selectedProductId, goTo } = ctx;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);
  const [by, setBy] = useState(DEFAULT_BY);
  const [selected, setSelected] = useState(null); // { brandId, stage } — stage is the column key
  const [openAdId, setOpenAdId] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const paper = usePaperLook();
  const current = useRef(selectedBrandId);
  current.current = selectedBrandId;

  const wanted = useRef(by);
  wanted.current = by;
  const load = useCallback(async (clientId, dimension = wanted.current) => {
    if (!clientId) return;
    setLoading(true); setErr(null);
    try { const r = await creativeApi.getCompetitorMatrix(clientId, dimension); if (current.current === clientId && wanted.current === dimension) setData(r); }
    catch (e) { if (current.current === clientId) setErr(e.message); }
    finally { if (current.current === clientId) setLoading(false); }
  }, []);
  useEffect(() => { setData(null); setSelected(null); setOpenAdId(null); setBy(DEFAULT_BY); load(selectedBrandId, DEFAULT_BY); }, [load, selectedBrandId]);
  // The grid stays up while the next layout loads.
  const compareBy = (dimension) => { if (dimension === by) return; setBy(dimension); setSelected(null); load(selectedBrandId, dimension); };

  // States with no header of their own still carry the switch.
  const withSwitch = (node) => (scopeSwitch ? <><div className="csp-ov-switchrow">{scopeSwitch}</div>{node}</> : node);
  if (!selectedBrandId) return withSwitch(<EmptyState icon={Heart} title="No account selected" hint="Select an account to see the brands it tracks." className="min-h-[420px]" />);
  if (loading && !data) return withSwitch(<ProgressiveSection title="Competitor matrix" description="Reading the brands you track…" active cards={4} />);
  if (err && !data) return withSwitch(<ErrorBanner message={err} />);
  if (!data) return withSwitch(null);
  if (data.brands.length === 0) {
    return withSwitch(
      <EmptyState icon={Heart} title="No brands tracked yet" hint="Track a competitor in Competitors. Its top ads are analyzed and laid out here by format." className="min-h-[420px]"
        action={<button type="button" className="cs-primary-button mt-2" onClick={() => goTo("inspiration")}>Go to Competitors</button>} />,
    );
  }

  // A server that predates `columns` sends only the awareness stage keys.
  const columns = data.columns || data.stages.map((key) => ({ key, label: null }));
  const stages = columns.map((column) => column.key);
  const labelOf = Object.fromEntries(columns.map((column) => [column.key, columnLabel(column)]));
  const dimensions = data.dimensions || [];
  const shownBy = data.by || "awareness";
  const dimensionLabel = dimensions.find((d) => d.key === shownBy)?.label || "Awareness stage";
  const brand = selected ? data.brands.find((b) => b.brandId === selected.brandId) : null;
  const cell = brand ? brand.cells[selected.stage] || null : null;
  const columnTotals = Object.fromEntries(stages.map((stage) => [stage, data.brands.reduce((n, b) => n + (b.cells[stage]?.count || 0), 0)]));
  const adDrawer = <CompetitorAdDrawer adId={openAdId} clientId={selectedBrandId} productId={selectedProductId || null} onClose={() => setOpenAdId(null)} onChanged={() => load(selectedBrandId)} />;

  // Paper: the grid on one white card; a cell opens the same panel shell as an ad.
  if (paper) {
    return (
      <>
        <ErrorBanner message={err} />
        <div className="csp-sections">
          <PaperSection
            id="cs-ov-brands" title={title || `Brand × ${dimensionLabel.toLowerCase()}`}
            description={<>
              {plural(data.totals.analyzed, "analyzed ad")} from {plural(data.brands.length, "tracked brand")}, {shownBy === "awareness" ? "by the awareness stage each ad speaks to" : `by ${dimensionLabel.toLowerCase()}`}.
              {" "}Only a brand&apos;s top ads are analyzed, so an empty tile means none of its top ads sit there, not that the brand runs nothing there.
              {" "}Tiers are signals from Meta&apos;s Ad Library; there is no spend or CPA for other brands&apos; ads.
              {data.totals.unplaced > 0 && ` ${plural(data.totals.unplaced, "ad")} ${UNPLACED_NOTE[shownBy] || "had no value for this"} and ${data.totals.unplaced === 1 ? "is" : "are"} left out.`}
            </>}
            actions={dimensions.length > 1 || scopeSwitch ? (
              <div className="csp-ov-controls">
                {scopeSwitch}
                {loading && <Loader2 className="csp-ov-spin animate-spin" />}
                {dimensions.length > 1 && (
                  <Select value={by} onValueChange={compareBy}>
                    <SelectTrigger className="csp-pick" aria-label="Compare brands by">{title ? <SelectValue /> : <span><span className="csp-pick__prefix">Brand ×</span><SelectValue /></span>}</SelectTrigger>
                    <SelectContent className="cs-select-content bg-white">
                      {dimensions.map((d) => <SelectItem key={d.key} value={d.key}>{d.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </div>
            ) : undefined}
          >
            <div className="csp-card csp-ov-board">
              {title && <h3 className="csp-subhead csp-ov-board__title">Brand × {dimensionLabel.toLowerCase()}</h3>}
              {columns.length === 0 && <p className="csp-muted">None of the analyzed ads has a {dimensionLabel.toLowerCase()} recorded.</p>}
              <CsScrollArea axis="x" type="always" className="csp-ov-scroll" viewportProps={{ onScroll: (event) => setScrolled(event.currentTarget.scrollLeft > 0) }}>
                <div className={`csp-ov-grid ${scrolled ? "is-scrolled" : ""}`} style={{ "--sm-cols": stages.length, "--sm-split": -1 }}>
                  <div className="csp-ov-row is-head" aria-hidden="true">
                    <div className="csp-ov-colhead csp-ov-pin"><span>Brand</span></div>
                    {stages.map((stage) => (
                      <div key={stage} className="csp-ov-colhead" title={labelOf[stage]}>
                        <strong>{labelOf[stage]}</strong>
                        <span>{plural(columnTotals[stage], "ad")}</span>
                      </div>
                    ))}
                  </div>
                  {data.brands.map((b) => (
                    <div key={b.brandId} className="csp-ov-row">
                      <div className="csp-ov-rowhead csp-ov-pin">
                        <BrandLogo url={b.logoUrl} name={b.name} size={36} />
                        <h3>{b.name}</h3>
                        <p>
                          {b.analyzedAds > 0 ? `${plural(b.analyzedAds, "analyzed ad")}` : "No analyzed ads yet"}
                          {b.activeAdCount != null && <><br />{b.activeAdCount.toLocaleString()} running</>}
                        </p>
                      </div>
                      {stages.map((stage) => {
                        const c = b.cells[stage] || { count: 0, proven: 0, scaling: 0, ads: [] };
                        const isSelected = selected?.brandId === b.brandId && selected?.stage === stage;
                        if (c.count === 0) return <div key={stage} className="csp-ov-cell is-empty" data-verdict="none" aria-label={`${b.name}, ${labelOf[stage]}: no analyzed ads`} />;
                        return (
                          <button key={stage} type="button" className={`csp-ov-cell ${isSelected ? "is-selected" : ""}`} onClick={() => setSelected({ brandId: b.brandId, stage })}
                            aria-label={`${b.name}, ${labelOf[stage]}: ${plural(c.count, "ad")}`}>
                            <span className="csp-ov-cell__num">{plural(c.count, "ad")}</span>
                            {c.proven > 0 || c.scaling > 0 ? (
                              <span className="csp-ov-cell__top">
                                {c.proven > 0 && <span className="csp-tag is-good">{c.proven} proven</span>}
                                {c.scaling > 0 && <span className="csp-tag is-video">{c.scaling} {c.scaling === 1 ? "winner" : "winners"}</span>}
                              </span>
                            ) : <span className="csp-ov-cell__hint">No strong signal yet</span>}
                            <span className="csp-ov-cell__foot">
                              <span className="csp-ov-thumbs">
                                {c.ads.slice(0, 4).map((ad) => <span key={ad.id}>{ad.thumbnailUrl && <img src={ad.thumbnailUrl} alt="" loading="lazy" />}</span>)}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </CsScrollArea>
            </div>
          </PaperSection>
        </div>

        <DialogPrimitive.Root open={Boolean(cell)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="csp-adp-overlay" />
            <DialogPrimitive.Content className="csp-scope csp-adp csp-ov-panel" aria-describedby={undefined}>
              {cell && brand && (
                <div className="csp-ov-detail">
                  <header className="csp-adp__header">
                    <div className="csp-adp__bar">
                      <div className="csp-tagrow"><span className="csp-muted">Brand × {dimensionLabel.toLowerCase()}</span></div>
                      <DialogPrimitive.Close className="csp-icon-btn" aria-label="Close"><X /></DialogPrimitive.Close>
                    </div>
                    <DialogPrimitive.Title className="csp-adp__title">{brand.name} × {labelOf[selected.stage]}</DialogPrimitive.Title>
                    <span className="csp-factline"><span>{plural(cell.count, "analyzed ad")}{cell.count > cell.ads.length ? `, strongest ${cell.ads.length} shown` : ""}</span></span>
                  </header>
                  <CsScrollArea className="min-h-0 flex-1" viewportClassName="h-full">
                    <div className="csp-adp__body">
                      <div className="csp-ov-cmlist">
                        {cell.ads.map((ad) => (
                          <button key={ad.id} type="button" className="csp-ov-cmitem" onClick={() => setOpenAdId(ad.id)}>
                            <span className="csp-ov-cmitem__thumb">{ad.thumbnailUrl && <img src={ad.thumbnailUrl} alt="" loading="lazy" />}</span>
                            <span className="csp-ov-cmitem__main">
                              <span className="csp-tagrow">
                                <TierBadge tier={ad.winnerTier} />
                                <span className="csp-tag">{MEDIA_LABEL[ad.mediaType] || ad.mediaType}</span>
                                {ad.daysRunning != null && <span className="csp-tag">{ad.daysRunning}d</span>}
                              </span>
                              {adHook(ad) && <span className="csp-ov-cmitem__hook">{adHook(ad)}</span>}
                              <span className="csp-ov-cmitem__meta">{[ad.primaryAngle, ad.conceptClassification, ad.hookStyle && humanize(ad.hookStyle)].filter(Boolean).join(" · ")}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                      {cell.count > cell.ads.length && (
                        <div><button type="button" className="csp-btn is-outline" onClick={() => goTo("inspiration")}>See all of them in Competitors</button></div>
                      )}
                    </div>
                  </CsScrollArea>
                </div>
              )}
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>

        {adDrawer}
      </>
    );
  }

  return (
    <>
      <ErrorBanner message={err} />
      <p className="cs-comp-note">
        {plural(data.totals.analyzed, "analyzed ad")} from {plural(data.brands.length, "tracked brand")}, {shownBy === "awareness" ? "by the awareness stage each ad speaks to" : `by ${dimensionLabel.toLowerCase()}`}.
        {" "}Only a brand&apos;s top ads are analyzed, so an empty cell means none of its top ads sit there, not that the brand runs nothing there.
        {" "}Tiers are signals from Meta&apos;s Ad Library; there is no spend or CPA for other brands&apos; ads.
        {data.totals.unplaced > 0 && ` ${plural(data.totals.unplaced, "ad")} ${UNPLACED_NOTE[shownBy] || "had no value for this"} and ${data.totals.unplaced === 1 ? "is" : "are"} left out.`}
      </p>
      {dimensions.length > 1 && (
        <div className="cs-cm-by">
          <Select value={by} onValueChange={compareBy}>
            <SelectTrigger className="cs-weekly-filter-select cs-panel-select" aria-label="Compare brands by"><SelectValue /></SelectTrigger>
            <SelectContent className="cs-select-content bg-white">
              {dimensions.map((d) => <SelectItem key={d.key} value={d.key}>Brand × {d.label.toLowerCase()}</SelectItem>)}
            </SelectContent>
          </Select>
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-neutral-400" />}
        </div>
      )}
      {columns.length === 0 && <p className="cs-comp-note">None of the analyzed ads has a {dimensionLabel.toLowerCase()} recorded.</p>}
      <CsScrollArea axis="x" className="cs-sm-scroll" viewportProps={{ onScroll: (event) => setScrolled(event.currentTarget.scrollLeft > 0) }}>
        <div className={`cs-sm-grid ${scrolled ? "is-scrolled" : ""}`} style={{ "--sm-cols": stages.length, "--sm-split": -1 }}>
          <div className="cs-sm-row" aria-hidden="true">
            <div className="cs-sm-colhead"><span>Brand</span></div>
            {stages.map((stage) => (
              <div key={stage} className="cs-sm-colhead" title={labelOf[stage]}>
                <strong>{labelOf[stage]}</strong>
                <span>{plural(columnTotals[stage], "ad")}</span>
              </div>
            ))}
          </div>
          {data.brands.map((b) => (
            <div key={b.brandId} className="cs-sm-row">
              <div className="cs-sm-pin">
                <div className="cs-sm-rowhead">
                  <BrandLogo url={b.logoUrl} name={b.name} size={30} />
                  <h3>{b.name}</h3>
                  <div className="cs-sm-rowhead__stats">
                    {b.analyzedAds > 0 ? `${plural(b.analyzedAds, "analyzed ad")}` : "No analyzed ads yet"}
                    {b.activeAdCount != null && <><br />{b.activeAdCount.toLocaleString()} running</>}
                  </div>
                </div>
              </div>
              {stages.map((stage) => {
                const c = b.cells[stage] || { count: 0, proven: 0, scaling: 0, ads: [] };
                const isSelected = selected?.brandId === b.brandId && selected?.stage === stage;
                if (c.count === 0) return <div key={stage} className="cs-cm-cell is-empty" aria-label={`${b.name}, ${labelOf[stage]}: no analyzed ads`} />;
                return (
                  <button key={stage} type="button" className={`cs-cm-cell ${isSelected ? "is-selected" : ""}`} onClick={() => setSelected({ brandId: b.brandId, stage })}
                    aria-label={`${b.name}, ${labelOf[stage]}: ${plural(c.count, "ad")}`}>
                    <span className="cs-cm-cell__count">{plural(c.count, "ad")}</span>
                    <span className="cs-cm-cell__stat">
                      {[c.proven > 0 && `${c.proven} proven`, c.scaling > 0 && `${c.scaling} ${c.scaling === 1 ? "winner" : "winners"}`].filter(Boolean).join(" · ") || "No strong signal yet"}
                    </span>
                    <span className="cs-cm-cell__foot">
                      <span className="cs-cm-thumbs">
                        {c.ads.slice(0, 4).map((ad) => <span key={ad.id}>{ad.thumbnailUrl && <img src={ad.thumbnailUrl} alt="" loading="lazy" />}</span>)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </CsScrollArea>

      <DialogPrimitive.Root open={Boolean(cell)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="cs-ad-drawer-overlay" />
          <DialogPrimitive.Content className="cs-ad-drawer is-narrow" aria-describedby={undefined}>
            {cell && brand && (
              <>
                <header className="cs-ad-drawer__header">
                  <div className="min-w-0">
                    <p className="cs-sm-detail__eyebrow">Brand × {dimensionLabel.toLowerCase()}</p>
                    <DialogPrimitive.Title className="cs-ad-drawer__title">{brand.name} × {labelOf[selected.stage]}</DialogPrimitive.Title>
                    <p className="cs-comp-note mt-1">{plural(cell.count, "analyzed ad")}{cell.count > cell.ads.length ? `, strongest ${cell.ads.length} shown` : ""}</p>
                  </div>
                  <DialogPrimitive.Close className="cs-ad-drawer__close" aria-label="Close"><X className="h-4 w-4" /></DialogPrimitive.Close>
                </header>
                <CsScrollArea className="min-h-0 flex-1" viewportClassName="h-full">
                  <div className="cs-ad-drawer__body">
                    <div className="cs-cm-list">
                      {cell.ads.map((ad) => (
                        <button key={ad.id} type="button" className="cs-cm-item" onClick={() => setOpenAdId(ad.id)}>
                          <span className="cs-cm-item__thumb">{ad.thumbnailUrl && <img src={ad.thumbnailUrl} alt="" loading="lazy" />}</span>
                          <span className="grid min-w-0 gap-1">
                            <span className="cs-comp-card__tags">
                              <TierBadge tier={ad.winnerTier} />
                              <span className="cs-comp-tag">{MEDIA_LABEL[ad.mediaType] || ad.mediaType}</span>
                              {ad.daysRunning != null && <span className="cs-comp-tag">{ad.daysRunning}d</span>}
                            </span>
                            {adHook(ad) && <span className="cs-comp-card__hook">{adHook(ad)}</span>}
                            <span className="cs-comp-card__meta">{[ad.primaryAngle, ad.conceptClassification, ad.hookStyle && humanize(ad.hookStyle)].filter(Boolean).join(" · ")}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                    {cell.count > cell.ads.length && (
                      <button type="button" className="cs-weekly-static-button mt-4" onClick={() => goTo("inspiration")}>See all of them in Competitors</button>
                    )}
                  </div>
                </CsScrollArea>
              </>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {adDrawer}
    </>
  );
}
CompetitorMatrix.propTypes = { ctx: PropTypes.object.isRequired, title: PropTypes.string, scopeSwitch: PropTypes.node };
