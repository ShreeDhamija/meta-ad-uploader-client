// The Weekly Ideas board. WeeklyView owns the state and actions and passes
// them as `board`; this draws them: a summary strip for the week, one row of tabs and dropdowns, then every
// concept as its own card, shown in full, in a two-column masonry grid.
import { useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  Inbox, Loader2, MousePointerClick, PartyPopper, RotateCcw, SlidersHorizontal, Star,
} from "../icons";
import { XCircleSolid } from "@mynaui/icons-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import RunBy from "../run-by";
import { runProblemText } from "../weekly-run-status";
import { FilterChips, PaperEmpty } from "./parts";
import { FilterDropdown } from "../views/CompetitorAds";
import "./inspiration.css";
import PaperConceptCard from "./ConceptCard";
import PaperGuide from "./Guide";
import { IDEA_TAGS, PRODUCTION_NOTES, STATUSES, UGC_FILTER, tagLabel, weekDigest, whyTheseAdsOf } from "../views/weekly-parts";
import "./weekly.css";

const STATUS_LABELS = { pending: "To review" };
const FILTERS = [
  ["persona", "Persona"],
  ["angle", "Angle"],
  ["format", "Format"],
  ["awareness", "Awareness"],
  ["production", "Production"],
  // The tags concepts share with ads. Each shows only once a concept on the page has it.
  ...IDEA_TAGS.map((tag) => [tag.key, tag.label]),
];
const TAG_FILTERS = new Set(IDEA_TAGS.map((tag) => tag.key));
const readable = (value) => String(value).replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());
// Not shown: the run's sizing note when it only says the account's currency is unknown.
const CURRENCY_NOTE = /currency is not known/i;
const pickedOf = (value) => (Array.isArray(value) ? value : value === "all" || value == null ? [] : [value]);
const filterLabel = (key, value) => (key === "production" ? productionLabel(value) : key === "format" || key === "awareness" ? readable(value) : TAG_FILTERS.has(key) ? tagLabel(value) : value);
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
    selectedBrandId, renderHeaderActions,
    ideas, inProduct, shown, weeks, latestWeek, latestWeekIdeas, loading, err, jobActive,
    conceptTabs, activeGroup, setGroup, groupTiers,
    status, setStatus, statusCounts, tier, setTier, tierCounts,
    filters, setFilters, pageOptions, pageProducts, filtersActive, clearFilters,
    showProductFilter, activeProduct, setProductFilter, unassigned,
    run, schedule, lastRunAt, lastRunLabel, nextRunAt, nextRunLabel,
    runStrategy,
  } = board;
  const rootRef = useRef(null);
  const columnCount = useColumnCount(rootRef);
  // The week's card opens small (progress, runs and a one-line summary); the button opens the rest.

  const hasIdeas = ideas.length > 0;
  const total = inProduct.length;
  // The summary strip covers the newest week only; older weeks sit further down the board.
  const percent = latestWeek.total ? Math.round((latestWeek.reviewed / latestWeek.total) * 100) : 0;
  const currentTab = conceptTabs.find((item) => item.key === activeGroup);
  const otherTab = conceptTabs.find((item) => item.key !== activeGroup);
  const activeFilterCount = Object.values(filters).reduce((count, value) => count + pickedOf(value).length, 0) + (activeProduct ? 1 : 0);
  // Every filter that is on, as a removable pill under the toolbar.
  const filterChips = [
    ...(activeProduct ? [{ key: "product", label: `Product: ${(board.products || []).find((product) => product.id === activeProduct)?.name || "Selected"}`, onRemove: () => setProductFilter("all") }] : []),
    ...FILTERS.flatMap(([key, label]) => pickedOf(filters[key]).map((value) => ({
      key: `${key}:${value}`, label: `${label}: ${filterLabel(key, value)}`,
      onRemove: () => setFilters((current) => { const left = pickedOf(current[key]).filter((item) => item !== value); return { ...current, [key]: left.length ? left : "all" }; }),
    }))),
  ];
  const narrowed = filtersActive || tier !== "all";
  const resetNarrowing = () => { clearFilters(); setTier("all"); };
  // Types with no concepts on the page are left out of the dropdown.
  const typeOptions = groupTiers.filter((item) => item.key === "all" || item.key === tier || tierCounts[item.key] > 0);
  const sizingNote = run?.summary?.sizing?.reason;
  // What the newest week's concepts hold (for the product picked, when one is).
  const digest = weekDigest(latestWeekIdeas || []);
  // Why the week's concepts lean the way they do: a few sentences from the account's last-14-days read (in Idea Overview).
  const why = whyTheseAdsOf(run);
  const runProblem = runProblemText(run);
  const shownSizingNote = sizingNote && !CURRENCY_NOTE.test(sizingNote) ? sizingNote : "";
  // "11 built on your ads (…) and 9 fresh (…). 7 video and 13 static": the digest's lead without its "20 concepts:" opening.
  const weekMix = digest ? digest.lead.join(" ").replace(/^\d+ concepts?:\s*/i, "").replace(/\.$/, "") : "";
  // The week's breakdown popup: opens on hover, stays while the pointer is on it or its button.
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const breakdownTimer = useRef(null);
  const hoverBreakdown = (over) => {
    window.clearTimeout(breakdownTimer.current);
    breakdownTimer.current = window.setTimeout(() => setBreakdownOpen(over), over ? 80 : 180);
  };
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
            <h3 className="csp-head-font">{week.label}</h3>
            {week.date && <span>{week.date}</span>}
            <span className="csp-wweek__count" title={`${week.items.length} concept${week.items.length === 1 ? "" : "s"}`}>{week.items.length}</span>
            <i aria-hidden="true" />
            <DismissAll week={week} onDismiss={board.dismissAll} />
          </div>
          <div className="csp-masonry" style={{ "--csp-cols": columnCount }}>
            {intoColumns(week.items, columnCount).map((column, index) => (
              <div key={index} className="csp-masonry__col">
                {column.map((idea) => (
                  <PaperConceptCard
                    key={idea.id}
                    idea={idea}
                    brief={idea.sourceEvidence?.brief_copy}
                    briefing={board.briefing}
                    generatingStatics={board.generatingStatics}
                    leaving={Boolean(board.leaving?.has(idea.id))}
                    focused={board.focusedId === idea.id}
                    approve={board.approve}
                    updateStatus={board.updateStatus}
                    makeBrief={board.makeBrief}
                    makeStatic={board.makeStatic}
                    openAnchor={board.openAnchor}
                    openingAnchor={board.openingAnchor}
                    adAccountId={board.adAccountId}
                  />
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
      return <PaperEmpty icon={PartyPopper} title="All caught up" hint="Every concept has been reviewed. Starred ones are ready for briefs and statics." action={statusCounts.approved > 0 ? <button type="button" className="csp-btn is-outline" onClick={() => setStatus("approved")}>See approved</button> : null} />;
    }
    return <PaperEmpty icon={Inbox} title="Nothing here" hint={`No ${statusLabel(status).toLowerCase()} concepts yet.`} />;
  };

  return (
    <div className="csp-weekly" ref={rootRef}>
      {/* Last and next run sit under the button, as Insights shows when it was updated. */}
      {renderHeaderActions(
        <div className="flex flex-col items-end gap-2">
          {runButton}
          {selectedBrandId && (
            <p className="text-[11px] text-neutral-500">
              Last run: {lastRunAt ? <time dateTime={lastRunAt}>{lastRunLabel}</time> : lastRunLabel}
              {lastRunAt && run?.by && <>{" "}<RunBy uid={run.by.uid} auto={run.by.auto} /></>}
              {" · "}Next run: {nextRunAt ? <><time dateTime={nextRunAt}>{nextRunLabel}</time>, Sydney time</>
                : loading ? "Loading…" : schedule?.enabled === false ? "not scheduled" : "unavailable"}
            </p>
          )}
        </div>,
      )}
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
          {/* The week at a glance, all of it in one short strip: review progress, what the concepts hold, where to start. */}
          <section className="csp-card csp-week is-compact" aria-label="This week">
            <div className="csp-week__progress">
              <p className="csp-eyebrow csp-head-font">{latestWeek.total ? latestWeek.label : "This week"}</p>
              <p className="csp-week__count">
                {latestWeek.total ? `${latestWeek.reviewed} out of ${latestWeek.total} reviewed` : loading ? "Loading…" : "No concepts yet"}
                {/* What the concepts are, in brackets: the total is already in the count. */}
                {latestWeek.total > 0 && weekMix && <span className="csp-week__mix"> ({weekMix})</span>}
              </p>
              <div className="csp-progress__bar" role="progressbar" aria-label="Concepts reviewed" aria-valuemin={0} aria-valuemax={latestWeek.total} aria-valuenow={latestWeek.reviewed}>
                <span style={{ width: `${percent}%` }} />
              </div>
              {/* How many concepts this brand's run produced and why (20 to 40, by spend and launch pace). */}
              {shownSizingNote && <p className="csp-week__note" title="Most brands get 20 concepts a week. Larger accounts that also launch more new ads get up to 40.">{shownSizingNote}</p>}
            </div>
            {/* What this week's concepts hold, counted from the concepts themselves: opens on hover (or a click). */}
            {(digest?.rows.length > 0 || why) && (
              <Popover open={breakdownOpen} onOpenChange={setBreakdownOpen}>
                <PopoverTrigger asChild>
                  <button type="button" className="csp-btn is-quiet csp-wk-breakdown" onMouseEnter={() => hoverBreakdown(true)} onMouseLeave={() => hoverBreakdown(false)}>
                    Idea Overview
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" sideOffset={8} className="csp-scope csp-wk-all" onMouseEnter={() => hoverBreakdown(true)} onMouseLeave={() => hoverBreakdown(false)}
                  onOpenAutoFocus={(e) => e.preventDefault()} onWheel={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()}>
                  <ScrollArea className="csp-wk-all__scroll">
                    <div className="csp-wk-all__body">
                      {why && (
                        <div className="csp-wk-all__group is-why" title={`From how the account did over the last ${why.days} days`}>
                          <p className="csp-wk-all__title">Why these ads</p>
                          {why.summary.map((line) => <p key={line.text} className="csp-wk-all__bet">{line.label && <strong>{line.label}: </strong>}{line.text}</p>)}
                        </div>
                      )}
                      {digest?.rows.map((row) => (
                        <div key={row.key} className={`csp-wk-all__group is-${row.key}`}>
                          <p className="csp-wk-all__title">{row.label}</p>
                          <ul>
                            {/* A count only where more than one concept shares the value, right after the name. */}
                            {row.values.map((value) => <li key={value.label}><span>{value.label}{value.count > 1 && <i title={`In ${value.count} concepts`}>×{value.count}</i>}</span></li>)}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </PopoverContent>
              </Popover>
            )}
            {runProblem && <p className="csp-week__note is-problem" role="status" style={{ color: "#b42318" }}>{runProblem}</p>}
          </section>

          {/* One pinned row: the two concept tabs, then status, type and the filter popup. */}
          {hasIdeas && (
            <div className="csp-toolbar csp-wk-bar">
              <div className="csp-pills csp-switch" role="tablist" aria-label="Concept source">
                {conceptTabs.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={activeGroup === item.key}
                    className={cn("csp-pill", activeGroup === item.key && "is-active")}
                    onClick={() => setGroup(item.key)}
                  >
                    {item.title}
                    <span>{item.count}</span>
                  </button>
                ))}
              </div>
              <div className="csp-wk-bar__end">
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger className="csp-pick csp-wk-pick" aria-label="Review status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end" className="cs-select-content bg-white">
                    {/* Archived is filled by the server (concepts nobody reviewed for 4 weeks), so it shows only when it holds some. */}
                    {STATUSES.filter((item) => item.key !== "archived" || status === "archived" || statusCounts.archived > 0).map((item) => (
                      <SelectItem key={item.key} value={item.key} title={item.hint}>
                        {statusLabel(item.key)}<span className="csp-wk-num">{statusCounts[item.key] || 0}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={tier} onValueChange={setTier}>
                  <SelectTrigger className="csp-pick csp-wk-pick" aria-label="Concept type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end" className="cs-select-content bg-white">
                    {typeOptions.map((item) => (
                      <SelectItem key={item.key} value={item.key}>
                        {item.key === "all" ? "All types" : item.label}<span className="csp-wk-num">{tierCounts[item.key] || 0}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Popover>
                  <PopoverTrigger asChild>
                    <button type="button" className="csp-pick csp-wk-pick is-filters">
                      <span><SlidersHorizontal />Filters</span>
                      {activeFilterCount > 0 && <span className="csp-btn__count">{activeFilterCount}</span>}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" sideOffset={8} className="csp-scope csp-wk-pop" onWheel={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()}>
                    <div className="csp-wk-pop__head">
                      <p className="csp-subhead">Filters</p>
                      <button type="button" className="csp-wk-pop__clear" onClick={clearFilters} disabled={!filtersActive}>Clear</button>
                    </div>
                    <ScrollArea className="csp-wk-pop__scroll cs-scroll-block">
                    {showProductFilter && pageProducts.length > 0 && (
                      <div className="csp-wk-field" title={unassigned ? `${unassigned} concept${unassigned === 1 ? "" : "s"} could not be matched to one product and show only under All` : undefined}>
                        <span>Product</span>
                        <Select value={activeProduct || "all"} onValueChange={setProductFilter}>
                          <SelectTrigger className="csp-pick" aria-label="Product"><SelectValue /></SelectTrigger>
                          <SelectContent className="cs-select-content bg-white">
                            <SelectItem value="all">All</SelectItem>
                            {pageProducts.map((product) => <SelectItem key={product.id} value={product.id}>{product.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    {/* A filter with nothing to pick on this page is left out. */}
                    {FILTERS.filter(([key]) => (pageOptions[key] || []).length > 0).map(([key, label]) => (
                      <div key={key} className="csp-wk-field">
                        <FilterDropdown label={label} options={pageOptions[key].map((value) => ({ value, label: filterLabel(key, value) }))}
                          selected={pickedOf(filters[key])} onChange={(list) => setFilters((current) => ({ ...current, [key]: list.length ? list : "all" }))} />
                      </div>
                    ))}
                    </ScrollArea>
                    <p className="csp-wk-pop__foot">{shown.length} concept{shown.length === 1 ? "" : "s"} shown</p>
                  </PopoverContent>
                </Popover>
                <ReviewGuide />
              </div>
            </div>
          )}
          {hasIdeas && <FilterChips chips={filterChips} onClear={clearFilters} />}
          {hasIdeas && currentTab?.hint && <p className="csp-wtabs__hint csp-wk-hint">{currentTab.hint}</p>}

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
/**
 * What approving, dismissing and leaving a concept do. The strategist reads the
 * last 4 weeks of concepts with their status before each run (the server's
 * recent-concepts block), so a review is feedback, not just sorting.
 */
/** At the end of a past week's line: dismisses every concept of that week that is still to review. */
function DismissAll({ week, onDismiss }) {
  const [busy, setBusy] = useState(false);
  const pending = week.items.filter((idea) => (idea.status ?? "pending") === "pending");
  if (week.label === "This week" || pending.length === 0 || !onDismiss) return null;
  const run = async () => {
    setBusy(true);
    try { await onDismiss(pending.map((idea) => idea.id)); } finally { setBusy(false); }
  };
  return (
    <button type="button" className="csp-btn is-quiet csp-wweek__dismiss" disabled={busy} onClick={run}
      title={`Dismiss the ${pending.length} concept${pending.length === 1 ? "" : "s"} still to review from this week. You can restore them from Dismissed.`}>
      Dismiss all
    </button>
  );
}

function ReviewGuide() {
  return (
    <PaperGuide label="How reviewing concepts works" title="How reviewing works" className="csp-wk-pick">
      <dl>
        <div><dt><Star className="cs-guide-star" aria-hidden="true" />Star</dt><dd>Approves it: marks it as going into production, so it won&apos;t be suggested again. Starring doesn&apos;t ask for more concepts like it; it only stops repeats. Click the filled star to take it back.</dd></div>
        <div><dt><XCircleSolid className="cs-guide-cross" aria-hidden="true" />Dismiss</dt><dd>Tells the strategist not to return to that direction.</dd></div>
        <div><dt>Leave it</dt><dd>It stays in To review. After 4 weeks it moves to Archived on its own, which the strategist reads as passed on, not rejected.</dd></div>
      </dl>

      <p className="csp-guide__section">Concepts built on your ads</p>
      <p>Each of these starts from one of your ads that is already running, and names it.</p>
      <dl>
        <div><dt>Iteration</dt><dd>Changes one thing on a strong ad, such as the hook, the opening shot or the offer, and keeps the rest. The safest bet, and usually an edit of footage you already have.</dd></div>
        <div><dt>Format flip</dt><dd>Remakes a winning ad in another format with the same angle and audience: a video becomes a static, or a static becomes a video.</dd></div>
        <div><dt>Big swing</dt><dd>Rewrites most of a winning ad that has stopped improving, keeping only the one thing that made it work, such as its story arc or hook shape. Riskier, with more upside.</dd></div>
      </dl>

      <p className="csp-guide__section">Fresh concepts to test</p>
      <p>These have no ad of yours behind them, so they are less certain and have more upside.</p>
      <dl>
        <div><dt>Inspired</dt><dd>Borrows something that works elsewhere, such as a competitor&apos;s ad, a saved reference or a format your ads haven&apos;t used, and remakes it for your product.</dd></div>
        <div><dt>Net-new</dt><dd>A new idea built from your research and the gaps in your ads: a persona, angle or awareness stage you haven&apos;t tested yet.</dd></div>
      </dl>
    </PaperGuide>
  );
}

/** Placeholder cards while concepts load or the strategist is writing them. */
function BoardSkeleton({ label, columnCount }) {
  return (
    <section className="csp-wgroup" aria-busy="true">
      <header className="csp-wgroup__head"><h2 className="csp-head-font">{label}</h2></header>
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
DismissAll.propTypes = { week: PropTypes.object.isRequired, onDismiss: PropTypes.func };
BoardSkeleton.propTypes = { label: PropTypes.string.isRequired, columnCount: PropTypes.number.isRequired };
