// Shared building blocks for the Creative Strategy module. They encode the
// app's design vocabulary (white cards, rounded-2xl, shadow-xs, neutral
// borders, text-xl/sm/xs hierarchy) so every view is consistent: loading
// states, empty states, section cards, KPI tiles, pills.
import PropTypes from "prop-types";
import { CircleDashed, Loader2 } from "./icons";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PaperEmpty } from "./paper/parts";

// How long a card takes to animate out after a review choice (Library thumbs,
// Weekly star and dismiss). Matches the cs-card-leave animation in creative-strategy.css.
export const CARD_LEAVE_MS = 220;

// ── Loading ──────────────────────────────────────────────────────────────────
// Centered spinner + label for tab initiation / async actions.
export function ViewLoading({ label = "Loading…", className }) {
  return <div className={cn("csp-loading", className)} role="status"><Loader2 className="animate-spin" /><p>{label}</p></div>;
}
ViewLoading.propTypes = { label: PropTypes.string, className: PropTypes.string };

// Inline spinner for buttons / small areas.
export function Spinner({ className }) {
  return <Loader2 className={cn("w-4 h-4 animate-spin", className)} />;
}
Spinner.propTypes = { className: PropTypes.string };

// Skeleton card grid for richer tab-load placeholders.
export function LoadingCards({ count = 4, className }) {
  return (
    <div className={cn("grid grid-cols-2 gap-4 max-lg:grid-cols-1", className)}>
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i} className="rounded-2xl border-neutral-200 shadow-xs">
          <CardContent className="p-4 space-y-3">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-5/6" />
            <Skeleton className="h-3 w-2/3" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
LoadingCards.propTypes = { count: PropTypes.number, className: PropTypes.string };

// A stable page section while long-running server work is still pending. The
// layout remains visible instead of collapsing into one full-page spinner;
// only the section currently being computed receives a spinner.
export function ProgressiveSection({ title, description, active = false, cards = 0, lines = 3, className }) {
  return (
    <section className={cn("csp-card csp-pending", className)} aria-busy={active}>
      <header className="csp-pending__head">
        <div>
          <h3>{title}</h3>
          {description && <p>{description}</p>}
        </div>
        {active ? <Loader2 className="animate-spin" /> : <CircleDashed />}
      </header>
      {cards > 0 ? (
        <div className="csp-pending__rows is-cards">
          {Array.from({ length: cards }).map((_, index) => (
            <div key={index} className="csp-pending__card">
              <span className="csp-skel" style={{ width: "40%", height: 16 }} />
              <span className="csp-skel" style={{ width: "100%", height: 12 }} />
              <span className="csp-skel" style={{ width: "80%", height: 12 }} />
            </div>
          ))}
        </div>
      ) : (
        <div className="csp-pending__rows">
          {Array.from({ length: lines }).map((_, index) => <span key={index} className="csp-skel" style={{ width: index === lines - 1 ? "66%" : "100%", height: 12 }} />)}
        </div>
      )}
    </section>
  );
}
ProgressiveSection.propTypes = {
  title: PropTypes.string.isRequired, description: PropTypes.string,
  active: PropTypes.bool, cards: PropTypes.number, lines: PropTypes.number, className: PropTypes.string,
};

export function PartialResultsNotice({ active, completed = 0, total = 0, label = "sections" }) {
  if (!active) return null;
  return (
    <div className="csp-banner is-info" role="status">
      <Loader2 className="animate-spin" />
      <span><strong>{completed} of {total}</strong> {label} ready. Finished sections are live; the rest fill in as they complete.</span>
    </div>
  );
}
PartialResultsNotice.propTypes = {
  active: PropTypes.bool, completed: PropTypes.number, total: PropTypes.number, label: PropTypes.string,
};

// ── Empty state ──────────────────────────────────────────────────────────────
export function EmptyState({ icon: Icon, title, hint, action }) {
  return <PaperEmpty icon={Icon} title={title} hint={hint} action={action} />;
}
EmptyState.propTypes = {
  icon: PropTypes.elementType, title: PropTypes.node.isRequired,
  hint: PropTypes.string, action: PropTypes.node,
};

// ── Section heading (small uppercase eyebrow) ─────────────────────────────────
export function SectionTitle({ children, count, hint, actions, className }) {
  return (
    <div className={cn("flex items-center justify-between gap-3 mb-2", className)}>
      <div className="flex items-baseline gap-2 min-w-0">
        <h3 className="text-sm font-semibold text-neutral-800 truncate">{children}</h3>
        {count != null && <span className="text-xs text-neutral-400 tabular-nums">{count}</span>}
        {hint && <span className="text-xs text-neutral-400 truncate">{hint}</span>}
      </div>
      {actions}
    </div>
  );
}
SectionTitle.propTypes = {
  children: PropTypes.node, count: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  hint: PropTypes.string, actions: PropTypes.node, className: PropTypes.string,
};

// ── Section card (white card with optional header) ────────────────────────────
export function SectionCard({ title, description, icon: Icon, actions, children, className, bodyClassName }) {
  return (
    <Card className={cn("rounded-2xl border-neutral-200 shadow-xs bg-white", className)}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-3 px-4 pt-4">
          <div className="flex items-start gap-2 min-w-0">
            {Icon && <Icon className="w-4 h-4 text-neutral-400 mt-0.5 shrink-0" />}
            <div className="min-w-0">
              {title && <p className="text-sm font-semibold text-neutral-800">{title}</p>}
              {description && <p className="text-xs text-neutral-400 mt-0.5">{description}</p>}
            </div>
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      )}
      <CardContent className={cn("p-4", bodyClassName)}>{children}</CardContent>
    </Card>
  );
}
SectionCard.propTypes = {
  title: PropTypes.node, description: PropTypes.node, icon: PropTypes.elementType,
  actions: PropTypes.node, children: PropTypes.node, className: PropTypes.string, bodyClassName: PropTypes.string,
};

// ── KPI tile ──────────────────────────────────────────────────────────────────
export function StatTile({ label, value, sub, tone = "default", className }) {
  const tones = {
    default: "text-neutral-900",
    good: "text-emerald-600",
    warn: "text-amber-600",
    bad: "text-red-600",
  };
  return (
    <div className={cn("rounded-2xl border border-neutral-200 bg-white shadow-xs px-4 py-3", className)}>
      <p className="text-xs text-neutral-400">{label}</p>
      <p className={cn("text-xl font-semibold tabular-nums mt-0.5", tones[tone])}>{value}</p>
      {sub && <p className="text-xs text-neutral-400 mt-0.5">{sub}</p>}
    </div>
  );
}
StatTile.propTypes = {
  label: PropTypes.node, value: PropTypes.node, sub: PropTypes.node,
  tone: PropTypes.oneOf(["default", "good", "warn", "bad"]), className: PropTypes.string,
};

// ── Inline error banner ───────────────────────────────────────────────────────
export function ErrorBanner({ message, className }) {
  if (!message) return null;
  return <div className={cn("csp-banner is-error", className)} role="alert">{message}</div>;
}
ErrorBanner.propTypes = { message: PropTypes.string, className: PropTypes.string };

// ── Scrolling ────────────────────────────────────────────────────────────────
// shadcn ScrollArea with the module's warm brown thumb. `axis="y"` keeps
// Radix's inner wrapper block-level so long text wraps instead of widening
// the content; `axis="x"` leaves it sized to the row of cards.
export function CsScrollArea({ axis = "y", className, viewportClassName, ...props }) {
  return (
    <ScrollArea
      type="hover"
      className={cn("cs-scroll", className)}
      viewportClassName={cn(axis === "y" && "[&>div]:!block", viewportClassName)}
      thumbClassName="bg-[#6c3403]/25 hover:bg-[#6c3403]/45"
      {...props}
    />
  );
}
CsScrollArea.propTypes = { axis: PropTypes.oneOf(["x", "y"]), className: PropTypes.string, viewportClassName: PropTypes.string };

/**
 * Scrolling body for a `cs-modal cs-modal--scroll` dialog: a shadcn scroll area
 * whose bar sits inside the rounded popup instead of being clipped by it.
 */
export function ModalScroll({ children }) {
  return (
    <ScrollArea className="cs-modal-scroll" viewportClassName="max-h-[90dvh]">
      <div className="cs-modal-scroll__body">{children}</div>
    </ScrollArea>
  );
}
ModalScroll.propTypes = { children: PropTypes.node };
