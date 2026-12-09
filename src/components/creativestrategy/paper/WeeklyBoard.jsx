// Weekly Strategy in the "paper" look. Same state and actions as the classic
// board (WeeklyView owns them and passes `board`); only the layout differs:
// a summary strip for the week, pill filters, then every concept as its own
// card in a two-column masonry grid (details open inside the card).
import { useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  Check, ChevronDown, ClipboardList, Cpu, ImagePlus, Inbox, Loader2, MousePointerClick, PartyPopper, RotateCcw, SlidersHorizontal, X, Zap,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { FactWarnings } from "../FactWarnings";
import RunBy from "../run-by";
import RunModelControls from "../RunModelControls";
import { RUN_OPERATIONS } from "../run-model-operations";
import { PaperEmpty } from "./parts";
import {
  ANCHOR_LABELS, AnchorAdRow, Brief, ConceptStatics, PRODUCTION_NOTES, STATUSES, UGC_FILTER, formatTier, isAnalysisIdea, productionKey,
} from "../views/weekly-parts";

const STATUS_LABELS = { pending: "To review" };
const FILTERS = [
  ["persona", "Persona"],
  ["angle", "Angle"],
  ["format", "Format"],
  ["awareness", "Awareness"],
  ["production", "Production"],
];
const capitalize = (text) => { const value = String(text); return value.charAt(0).toUpperCase() + value.slice(1); };
const productionLabel = (value) => (value === UGC_FILTER ? "UGC (creator shoot)" : PRODUCTION_NOTES[value]?.label ?? value);

/** Two columns of cards, one when the board is narrow. Follows the board's own width. */
function useColumnCount(ref) {
  const [count, setCount] = useState(2);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const update = () => setCount(element.clientWidth >= 760 ? 2 : 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return count;
}

/** Deal items left to right into `count` columns, so reading order runs across the grid. */
function intoColumns(items, count) {
  const columns = Array.from({ length: count }, () => []);
  items.forEach((item, index) => columns[index % count].push(item));
  return columns;
}

export default function WeeklyBoard({ board }) {
  const {
    selectedBrandId, renderHeaderActions, models,
    ideas, inProduct, shown, weeks, latestWeek, loading, err, jobActive,
    conceptTabs, activeGroup, setGroup, groupTiers,
    status, setStatus, statusCounts, tier, setTier, tierCounts,
    filters, setFilters, options, filtersActive, clearFilters,
    products, showProductFilter, activeProduct, setProductFilter, unassigned,
    run, schedule, lastRunAt, lastRunLabel, nextRunAt, nextRunLabel,
    runStrategy, startingBrief, startingStatic,
  } = board;
  const rootRef = useRef(null);
  const columnCount = useColumnCount(rootRef);
  // Cards start collapsed; any number can be open at once.
  const [openCards, setOpenCards] = useState(() => new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [showModels, setShowModels] = useState(false);
  const toggleCard = (id) => setOpenCards((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const hasIdeas = ideas.length > 0;
  const total = inProduct.length;
  // The summary strip covers the newest week only; older weeks sit further down the board.
  const percent = latestWeek.total ? Math.round((latestWeek.reviewed / latestWeek.total) * 100) : 0;
  const currentTab = conceptTabs.find((item) => item.key === activeGroup);
  const otherTab = conceptTabs.find((item) => item.key !== activeGroup);
  const activeFilterCount = Object.values(filters).filter((value) => value !== "all").length + (activeProduct ? 1 : 0);
  const narrowed = filtersActive || tier !== "all";
  const resetNarrowing = () => { clearFilters(); setTier("all"); };
  const statusLabel = (key) => STATUS_LABELS[key] || STATUSES.find((item) => item.key === key)?.label || key;

  const runButton = (
    <button type="button" onClick={runStrategy} disabled={!selectedBrandId || jobActive} className="cs-primary-button">
      {jobActive && <Loader2 className="h-4 w-4 animate-spin" />}
      {jobActive ? "Running Strategy…" : "Run Strategy"}
    </button>
  );

  const cards = () => {
    if (!hasIdeas) {
      if (loading || jobActive) return <BoardSkeleton label={jobActive ? "Writing this week's concepts…" : "Loading concepts…"} columnCount={columnCount} />;
      return <PaperEmpty icon={Inbox} title="No concepts yet" hint="Run Strategy to write this week's concepts. It needs analyzed ads and completed research for this account." action={runButton} />;
    }
    if (shown.length > 0) {
      return weeks.map((week) => (
        <section key={week.key} className="csp-wweek" aria-label={week.date ? `${week.label}, ${week.date}` : week.label}>
          <div className="csp-wweek__rule">
            <h3>{week.label}</h3>
            {week.date && <span>{week.date}</span>}
            <span className="csp-wweek__count" title={`${week.items.length} concept${week.items.length === 1 ? "" : "s"}`}>{week.items.length}</span>
            <i aria-hidden="true" />
          </div>
          <div className="csp-masonry" style={{ "--csp-cols": columnCount }}>
            {intoColumns(week.items, columnCount).map((column, index) => (
              <div key={index} className="csp-masonry__col">
                {column.map((idea) => (
                  <ConceptCard key={idea.id} idea={idea} open={openCards.has(idea.id)} onToggle={() => toggleCard(idea.id)} board={board} />
                ))}
              </div>
            ))}
          </div>
        </section>
      ));
    }
    if (narrowed) {
      return <PaperEmpty icon={SlidersHorizontal} title="Nothing matches" hint="No concepts match these filters." action={<button type="button" className="csp-btn is-outline" onClick={resetNarrowing}><RotateCcw />Clear filters</button>} />;
    }
    if (otherTab?.count > 0) {
      return <PaperEmpty icon={Inbox} title="Nothing in this tab" hint={`No ${statusLabel(status).toLowerCase()} concepts under ${currentTab?.title.toLowerCase()}.`} action={<button type="button" className="csp-btn is-outline" onClick={() => setGroup(otherTab.key)}>See {otherTab.title.toLowerCase()}</button>} />;
    }
    if (status === "pending" && total > 0) {
      return <PaperEmpty icon={PartyPopper} title="All caught up" hint="Every concept has been reviewed. Approved ones are ready for briefs and statics." action={statusCounts.approved > 0 ? <button type="button" className="csp-btn is-outline" onClick={() => setStatus("approved")}>See approved</button> : null} />;
    }
    return <PaperEmpty icon={Inbox} title="Nothing here" hint={`No ${statusLabel(status).toLowerCase()} concepts yet.`} />;
  };

  return (
    <div className="csp-weekly" ref={rootRef}>
      {renderHeaderActions(runButton)}
      {err && <div className="csp-banner is-error" role="alert">{err}</div>}
      {jobActive && hasIdeas && (
        <div className="csp-banner is-info" role="status">
          <Loader2 className="animate-spin" />
          The strategist is running. This board updates as soon as it finishes.
        </div>
      )}

      {!selectedBrandId ? (
        <PaperEmpty icon={MousePointerClick} title="No account selected" hint="Select an account above to see this week's concepts." />
      ) : (
        <>
          {/* The week at a glance: review progress, last and next run, model choices. */}
          <section className="csp-card csp-week" aria-label="This week">
            <div className="csp-week__progress">
              <p className="csp-eyebrow">{latestWeek.total ? latestWeek.label : "This week"}</p>
              <p className="csp-week__count">{latestWeek.total ? `${latestWeek.reviewed} out of ${latestWeek.total} reviewed` : "No concepts yet"}</p>
              <div className="csp-progress__bar" role="progressbar" aria-label="Concepts reviewed" aria-valuemin={0} aria-valuemax={latestWeek.total} aria-valuenow={latestWeek.reviewed}>
                <span style={{ width: `${percent}%` }} />
              </div>
            </div>
            <dl className="csp-week__facts">
              <div>
                <dt>Last run</dt>
                <dd>
                  {lastRunAt ? <time dateTime={lastRunAt}>{lastRunLabel}</time> : lastRunLabel}
                  {lastRunAt && run?.by && <small><RunBy uid={run.by.uid} auto={run.by.auto} /></small>}
                </dd>
              </div>
              <div>
                <dt>Next run</dt>
                <dd>
                  {nextRunAt ? <><time dateTime={nextRunAt}>{nextRunLabel}</time><small>Sydney time</small></>
                    : loading ? "Loading…" : schedule?.enabled === false ? "Not scheduled" : "Unavailable"}
                </dd>
              </div>
            </dl>
            <button type="button" className={cn("csp-btn is-quiet", showModels && "is-on")} aria-expanded={showModels} onClick={() => setShowModels((value) => !value)}>
              <Cpu />
              AI models
            </button>
            {/* How many concepts this brand's run produced and why (20 to 40, by spend and launch pace). */}
            {run?.summary?.sizing?.reason && (
              <p className="csp-week__note" title="Most brands get 20 concepts a week. Larger accounts that also launch more new ads get up to 40.">{run.summary.sizing.reason}</p>
            )}
          </section>

          {showModels && (
            <div className="csp-card csp-models">
              <RunModelControls models={models} operations={RUN_OPERATIONS.weekly} title="This strategy run" disabled={jobActive} />
              {hasIdeas && <RunModelControls models={models} operations={RUN_OPERATIONS.weeklyBrief} title="Next brief or script" disabled={Boolean(startingBrief)} />}
              {ideas.some((idea) => idea.format === "static") && <RunModelControls models={models} operations={RUN_OPERATIONS.weeklyStatic} title="Next static" disabled={Boolean(startingStatic)} />}
            </div>
          )}

          {hasIdeas && (
            <div className="csp-toolbar">
              <div className="csp-pills" role="group" aria-label="Review status">
                {STATUSES.map((item) => (
                  <button key={item.key} type="button" title={item.hint} className={cn("csp-pill", status === item.key && "is-active")} aria-pressed={status === item.key} onClick={() => setStatus(item.key)}>
                    {statusLabel(item.key)}
                    <span>{statusCounts[item.key] || 0}</span>
                  </button>
                ))}
              </div>
              <button type="button" className={cn("csp-btn is-quiet", showFilters && "is-on")} aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}>
                <SlidersHorizontal />
                Filters
                {activeFilterCount > 0 && <span className="csp-btn__count">{activeFilterCount}</span>}
              </button>
            </div>
          )}

          {hasIdeas && showFilters && (
            <div className="csp-card csp-filters">
              {showProductFilter && (
                <Select value={activeProduct || "all"} onValueChange={setProductFilter}>
                  <SelectTrigger className="csp-select" title={unassigned ? `${unassigned} concept${unassigned === 1 ? "" : "s"} could not be matched to one product and show only under All` : undefined}>
                    <SelectValue placeholder="Product" />
                  </SelectTrigger>
                  <SelectContent className="cs-select-content bg-white">
                    <SelectItem value="all">Product: All</SelectItem>
                    {products.map((product) => <SelectItem key={product.id} value={product.id}>{product.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
              {FILTERS.map(([key, label]) => (
                <Select key={key} value={filters[key]} onValueChange={(value) => setFilters((current) => ({ ...current, [key]: value }))}>
                  <SelectTrigger className="csp-select">
                    <SelectValue placeholder={label} />
                  </SelectTrigger>
                  <SelectContent className="cs-select-content bg-white">
                    <SelectItem value="all">{label}: All</SelectItem>
                    {(options[key] || []).map((value) => <SelectItem key={value} value={value}>{key === "production" ? productionLabel(value) : value}</SelectItem>)}
                  </SelectContent>
                </Select>
              ))}
              <div className="csp-filters__foot">
                <span>{shown.length} concept{shown.length === 1 ? "" : "s"} shown</span>
                {filtersActive && <button type="button" className="csp-btn is-quiet is-small" onClick={clearFilters}><RotateCcw />Clear filters</button>}
              </div>
            </div>
          )}

          {hasIdeas && (
            <div className="csp-wtabs">
              <div className="csp-wtabs__list" role="tablist" aria-label="Concept source">
                {conceptTabs.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={activeGroup === item.key}
                    className={cn("csp-wtabs__tab", activeGroup === item.key && "is-active")}
                    onClick={() => setGroup(item.key)}
                  >
                    {item.title}
                    <span>{item.count}</span>
                  </button>
                ))}
              </div>
              {currentTab?.hint && <p className="csp-wtabs__hint">{currentTab.hint}</p>}
            </div>
          )}

          {hasIdeas && (
            <div className="csp-chips" role="group" aria-label="Concept type">
              {groupTiers.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={cn("csp-chip", `tier-${item.key}`, tier === item.key && "is-active", !tierCounts[item.key] && "is-empty")}
                  aria-pressed={tier === item.key}
                  onClick={() => setTier(item.key)}
                >
                  <i aria-hidden="true" />
                  {item.label}
                  <span>{tierCounts[item.key] || 0}</span>
                </button>
              ))}
            </div>
          )}

          <div className="csp-weekly__board">{cards()}</div>
          {hasIdeas && board.hasMore && (
            <div className="csp-wmore">
              <button type="button" className="csp-btn is-outline" onClick={board.loadOlder} disabled={board.loadingMore}>
                {board.loadingMore && <Loader2 className="animate-spin" />}
                {board.loadingMore ? "Loading…" : "Load older concepts"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * One concept, as its own card. Collapsed it is a title, a few lines of
 * description and a line of facts; the square on the left approves it.
 * Opening it shows the reasoning, the ad it builds on, and the brief or
 * statics it has produced.
 */
function ConceptCard({ idea, open, onToggle, board }) {
  const {
    briefing, generatingStatics, updating, approve, updateStatus, makeBrief, makeStatic, openAnchor, openingAnchor, adAccountId,
  } = board;
  const brief = idea.sourceEvidence?.brief_copy;
  const writing = briefing.has(idea.id);
  const isStatic = idea.format === "static";
  const statics = idea.statics || [];
  const generatingStatic = generatingStatics.has(idea.id);
  const approved = idea.status === "approved" || idea.status === "sent_to_inspo";
  const rejected = idea.status === "rejected";
  const archived = idea.status === "archived";
  const approving = updating === `${idea.id}:approved`;
  const rejecting = updating === `${idea.id}:rejected`;
  const resetting = updating === `${idea.id}:pending`;
  const busy = Boolean(updating);
  const production = PRODUCTION_NOTES[productionKey(idea.productionNote)];
  const anchorName = idea.anchorAdId ? (idea.anchorAd?.adName || idea.anchorAdName || "Unnamed ad") : null;
  const seedName = isAnalysisIdea(idea) ? String(idea.referenceSource).replace(/^seed:\s*/i, "") : null;
  const facts = [idea.format, idea.awarenessStage, idea.targetPersona, production?.label].filter(Boolean).map(capitalize);
  const detailId = `csp-concept-${idea.id}`;
  const checkBusy = approving || (approved && resetting);
  const toggleApproved = () => (approved ? updateStatus(idea.id, "pending") : approve(idea.id));

  return (
    <article className={cn("csp-concept", open && "is-open", approved && "is-approved", (rejected || archived) && "is-dismissed")}>
      <button
        type="button"
        className={cn("csp-check", approved && "is-checked", checkBusy && "is-busy")}
        onClick={toggleApproved}
        disabled={busy}
        aria-pressed={approved}
        aria-label={approved ? `Approved. Move "${idea.title}" back to review` : `Approve "${idea.title}"`}
        title={approved ? "Approved. Click to move it back to review" : "Approve"}
      >
        {checkBusy ? <Loader2 className="animate-spin" /> : <Check strokeWidth={3} />}
      </button>

      <div className="csp-concept__body">
        <button type="button" className="csp-concept__summary" onClick={onToggle} aria-expanded={open} aria-controls={detailId}>
          <span className="csp-concept__title">{idea.title}</span>
          {idea.conceptDescription && <span className="csp-concept__desc">{idea.conceptDescription}</span>}
        </button>

        <div className="csp-concept__meta">
          <span className={`csp-tag tier-${idea.tier}`}>{formatTier(idea.tier)}</span>
          {facts.length > 0 && <span>{facts.join(" · ")}</span>}
          {writing ? <span className="csp-flag is-busy"><Loader2 className="animate-spin" />Writing…</span>
            : brief && <span className="csp-flag"><ClipboardList />{isStatic ? "Brief ready" : "Script ready"}</span>}
          {generatingStatic ? <span className="csp-flag is-busy"><Loader2 className="animate-spin" />Generating static…</span>
            : statics.length > 0 && <span className="csp-flag"><ImagePlus />{statics.length} static{statics.length === 1 ? "" : "s"}</span>}
        </div>

        {!open && (anchorName || seedName) && (
          <p className="csp-concept__tip">
            <Zap />
            <span>{anchorName ? `${ANCHOR_LABELS[idea.tier] || "Built on"} ${anchorName}` : `From an ad analysis gap: ${seedName}`}</span>
          </p>
        )}
      </div>

      <div className="csp-concept__actions">
        {rejected || archived ? (
          <button type="button" className="csp-btn is-quiet is-small" onClick={() => updateStatus(idea.id, "pending")} disabled={busy}>
            {resetting ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            Restore
          </button>
        ) : (
          <button type="button" className="csp-icon-btn" onClick={() => updateStatus(idea.id, "rejected")} disabled={busy} aria-label={`Dismiss "${idea.title}"`} title="Dismiss">
            {rejecting ? <Loader2 className="animate-spin" /> : <X />}
          </button>
        )}
        <button type="button" className={cn("csp-icon-btn csp-concept__chevron", open && "is-open")} onClick={onToggle} aria-expanded={open} aria-controls={detailId} aria-label={open ? "Hide details" : "Show details"}>
          <ChevronDown />
        </button>
      </div>

      {open && (
        <div id={detailId} className="csp-concept__detail">
          <dl className="csp-why">
            {idea.suggestedAngle && <div><dt>Angle</dt><dd>{idea.suggestedAngle}</dd></div>}
            {idea.hypothesis && <div><dt>Hypothesis</dt><dd>{idea.hypothesis}</dd></div>}
            {idea.whyNow && <div><dt>Why now</dt><dd>{idea.whyNow}</dd></div>}
            {production && <div><dt>Production</dt><dd>{production.label}. {production.hint}</dd></div>}
            {seedName && <div><dt>Source</dt><dd>Developed from the ad analysis idea &ldquo;{seedName}&rdquo;.</dd></div>}
          </dl>

          <AnchorAdRow idea={idea} onOpen={openAnchor} opening={openingAnchor === idea.id} disabled={Boolean(openingAnchor)} adAccountId={adAccountId} />

          <div className="csp-concept__cta">
            <button type="button" className="csp-btn is-outline" onClick={() => makeBrief(idea.id)} disabled={writing}>
              {writing ? <Loader2 className="animate-spin" /> : <ClipboardList />}
              {writing ? "Writing…" : isStatic ? (brief ? "Regenerate brief" : "Generate brief") : (brief ? "Regenerate script" : "Generate script")}
            </button>
            {isStatic && (
              <button type="button" className="csp-btn is-outline" onClick={() => makeStatic(idea.id)} disabled={generatingStatic}>
                {generatingStatic ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                {generatingStatic ? "Generating…" : statics.length ? "New static" : "Generate static"}
              </button>
            )}
            <span className="csp-concept__cta-spacer" />
            {!rejected && (
              <button type="button" className="csp-btn is-quiet" onClick={() => updateStatus(idea.id, "rejected")} disabled={busy}>
                {rejecting && <Loader2 className="animate-spin" />}
                Dismiss
              </button>
            )}
            {(approved || rejected || archived) && (
              <button type="button" className="csp-btn is-quiet" onClick={() => updateStatus(idea.id, "pending")} disabled={busy}>
                {resetting && <Loader2 className="animate-spin" />}
                Move back to review
              </button>
            )}
            {!approved && (
              <button type="button" className="csp-btn is-accent" onClick={() => approve(idea.id)} disabled={busy}>
                {approving ? <Loader2 className="animate-spin" /> : <Check />}
                Approve
              </button>
            )}
          </div>

          {isStatic && (generatingStatic || statics.length > 0) && <ConceptStatics statics={statics} generating={generatingStatic} />}
          {brief && <FactWarnings brief={brief} className="csp-concept__warnings" />}
          {brief && <Brief brief={brief} />}
        </div>
      )}
    </article>
  );
}

/** Placeholder cards while concepts load or the strategist is writing them. */
function BoardSkeleton({ label, columnCount }) {
  return (
    <section className="csp-wgroup" aria-busy="true">
      <header className="csp-wgroup__head"><h2>{label}</h2></header>
      <div className="csp-masonry" style={{ "--csp-cols": columnCount }}>
        {intoColumns([0, 1, 2, 3], columnCount).map((column, index) => (
          <div key={index} className="csp-masonry__col">
            {column.map((item) => (
              <div key={item} className="csp-concept is-skeleton">
                <span className="csp-skel" style={{ width: 22, height: 22 }} />
                <div className="csp-concept__body">
                  <span className="csp-skel" style={{ width: `${52 + item * 9}%`, height: 20 }} />
                  <span className="csp-skel" style={{ width: "94%", height: 14 }} />
                  <span className="csp-skel" style={{ width: "68%", height: 14 }} />
                  {item % 2 === 0 && <span className="csp-skel" style={{ width: "40%", height: 14 }} />}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

WeeklyBoard.propTypes = { board: PropTypes.object.isRequired };
ConceptCard.propTypes = { idea: PropTypes.object.isRequired, open: PropTypes.bool.isRequired, onToggle: PropTypes.func.isRequired, board: PropTypes.object.isRequired };
BoardSkeleton.propTypes = { label: PropTypes.string.isRequired, columnCount: PropTypes.number.isRequired };
