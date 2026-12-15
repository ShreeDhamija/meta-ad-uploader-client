// First-run walkthrough for the Creative Strategy area. Shown once per user
// (global settings flag `hasSeenCreativeStrategyOnboarding`, see
// CreativeStrategyLayout). It is intentionally unskippable: no close button,
// no Escape or backdrop dismissal — only Back / Next. A user without any
// product ends on the real Add a product form and finishes by creating one;
// a user who already has a product finishes with "Continue to app".
//
// To add artwork later, set `image` on a screen to an imported asset or URL,
// e.g. `import stagesImg from "@/assets/cs-onboarding-stages.webp"` then
// `image: stagesImg`. The frame is a fixed 4:3 box, so images never shift the
// layout (they are `object-cover`ed into it).
import PropTypes from "prop-types";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, History, Inbox, ScanSearch, Sparkles } from "./icons";
import FacebookReauthDialog from "@/components/FacebookReauthDialog";
import { cn } from "@/lib/utils";
import AddProductForm, { SETUP_NOT_STARTED_TEXT, SETUP_STARTED_TEXT, addProductStepText, setupDoneTitle } from "./AddProductForm";
import { CsScrollArea, ViewLoading } from "./ui";
import { usePaperLook } from "./theme";
import "./paper/onboarding.css";

const RUN_TIME_ZONE = "Australia/Sydney";
const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** The weekly run (Monday 9am Sydney) on the user's own clock, e.g. "Sunday at 4:00 PM". */
function localRunTime() {
  try {
    const now = new Date();
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
      timeZone: RUN_TIME_ZONE, hourCycle: "h23", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(now).map((part) => [part.type, part.value]));
    // Sydney's offset from UTC right now, then next Monday 9:00 Sydney as a real instant.
    const sydneyNowAsUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute);
    const offset = sydneyNowAsUtc - (now.getTime() - (now.getTime() % 60_000));
    const daysAhead = (1 - WEEKDAYS[parts.weekday] + 7) % 7;
    const run = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day + daysAhead, 9, 0) - offset);
    const day = run.toLocaleDateString(undefined, { weekday: "long" });
    const time = run.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    return `${day} at ${time}`;
  } catch {
    return "Monday morning";
  }
}

function buildScreens(runTime) {
  return [
    {
      id: "welcome",
      title: "Your creative strategist, on autopilot",
      intro: "Generate ad ideas, video scripts and static ads. Get creative insights. All in one place.",
      footnote: "This quick tour takes about two minutes, and you'll only see it once.",
      // Centered title and text, then the flowchart across the full width (no image frame).
      flow: true,
    },
    {
      id: "start",
      title: "Two things to set up first",
      intro: "Everything else is built from these, so start here.",
      items: [
        {
          label: "Add your product with its URL",
          text: "In the Products tab, click New Product and paste the product page link. Add as many products as you sell: each one gets its own Research, Insights and Summary. Weekly concepts cover the whole account, and you can filter them by product.",
          tabs: ["products"],
        },
        { label: "Upload your brand guidelines", text: "Add your messaging guidelines and brand assets so everything we make sounds and looks like you.", tabs: ["products"] },
        { label: "More ads, better insights", text: "Ads with real spend behind them give us much more to learn from." },
      ],
      image: null,
    },
    {
      id: "stages",
      title: "What happens after you add a product",
      intro: "It all runs on its own in about 20 minutes, and you can leave the page while it works. Here's what we generate for you:",
      items: [
        { label: "Research", text: "Market analysis, customer personas, real reviews, Reddit and forum threads, and a look at your competitors.", tabs: ["research"] },
        { label: "Insights", text: "Your top Meta ads broken down one by one, then reviewed together as a strategy audit.", tabs: ["intelligence"] },
        { label: "Copy and concepts", text: "Your copy Library and your first Weekly Ideas concepts, written side by side.", tabs: ["library", "weekly"] },
      ],
      image: null,
    },
    {
      id: "weekly-refresh",
      title: "Fresh work lands each week",
      intro: `Every ${runTime} (your time), things update on their own:`,
      items: [
        { text: "Your ads are analyzed again.", tabs: ["intelligence"] },
        { text: "Insights is refreshed.", tabs: ["intelligence"] },
        { text: "A new set of Weekly Ideas concepts is generated.", tabs: ["weekly"] },
        { text: "Your Monthly Review is rebuilt: each month's new concepts, the winners, and what the winners had in common.", tabs: ["monthly"] },
      ],
      footnote: "Research does not refresh on its own. Run it again when your product, positioning or reviews change.",
      image: null,
    },
    {
      id: "data",
      title: "What you get",
      items: [
        { label: "Your customers and market", text: "Personas, real customer quotes and the phrases they actually use, plus your competitors and how you compare.", tabs: ["research"] },
        { label: "Executive-level creative insights", text: "Every ad graded and broken down by hook, angle and persona, then a strategy audit across all of them: top hooks, winning patterns and where your spend goes.", tabs: ["intelligence"] },
        { label: "New ideas", text: "Weekly concepts in five types: Iterations, Format Flips, Inspired, Big Swings and Net-new.", tabs: ["weekly"] },
        { label: "Ready to use", text: "Static ads, video scripts, ad copy, and full creative briefs.", tabs: ["library", "generate"] },
      ],
      image: null,
    },
    {
      // No tab is highlighted here: this one is about the tool as a whole.
      id: "compound",
      title: "It gets smarter over time",
      items: [
        {
          label: "Brand learnings build up",
          text: "Once you have about 8 or more ads with $250+ spend that have run for 7+ days, we start learning what works for your brand. Results keep improving from there.",
        },
        { label: "Keep research current", text: "Run Research again whenever your product, positioning or reviews change." },
      ],
      image: null,
    },
  ];
}

// Welcome screen flowchart: what we read, what we find in it, what you get.
const FLOW = [
  { key: "in", title: "What we read", icon: Inbox, items: ["Your product page", "Your Meta ads", "Ad comments", "Customer reviews", "Reddit and forums", "Competitor ads"] },
  { key: "find", title: "What we find", icon: ScanSearch, items: ["Customer personas", "Ad angles", "Hooks that work", "Messaging themes", "Winning patterns", "Customer language"] },
  { key: "out", title: "What you get", icon: Sparkles, items: ["New ad ideas every week", "Static ads", "Video scripts and briefs", "Ad copy", "Gaps to target, from the audit"] },
];

/** Three boxes left to right (stacked on small screens), joined by arrows. */
function FlowChart() {
  return (
    <div className="cs-onboarding-flow" role="img" aria-label="We read your product page, Meta ads, ad comments, reviews, Reddit and competitor ads; find personas, angles, hooks, messaging themes, patterns and customer language; and give you weekly ad ideas, statics, scripts, briefs, ad copy and gaps to target.">
      {FLOW.map((column, index) => (
        <Fragment key={column.key}>
          {index > 0 && <span className="cs-onboarding-flow__arrow" aria-hidden="true"><ArrowRight className="h-5 w-5" strokeWidth={2.5} /></span>}
          <div className={`cs-onboarding-flow__box is-${column.key}`}>
            <h3><column.icon className="h-4 w-4" aria-hidden="true" />{column.title}</h3>
            <ul>{column.items.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>
        </Fragment>
      ))}
    </div>
  );
}

// Last screen for users without a product: the real Add a product form.
const PRODUCT_SCREEN = { id: "product", title: "Add your first product", product: true };

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
// Popups opened from the onboarding (dropdowns, the account search, the Meta
// dialog) render outside it; keyboard focus there is left alone.
const PORTALED = "[data-radix-popper-content-wrapper], [role=\"dialog\"], [role=\"listbox\"]";
const SPOTLIGHT_PAD = 5;

/** Sidebar tabs a screen talks about: every tab its bullets link to, in nav order. */
function screenTabs(screen) {
  return [...new Set((screen?.items || []).flatMap((item) => item.tabs || []))];
}

/**
 * Screen-space boxes of the sidebar nav buttons (CreativeStrategyLayout marks
 * them with data-cs-nav), re-measured on resize so the spotlight stays on them.
 */
function useNavRects(tabs) {
  const key = tabs.join(",");
  const [rects, setRects] = useState([]);
  useEffect(() => {
    const measure = () => {
      setRects(key ? key.split(",").map((tab) => {
        const element = document.querySelector(`[data-cs-nav="${tab}"]`);
        const box = element?.getBoundingClientRect();
        return box && box.width > 0 ? { tab, x: box.left, y: box.top, w: box.width, h: box.height } : null;
      }).filter(Boolean) : []);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [key]);
  return rects;
}

/**
 * Tabs that sit next to each other in the sidebar share one cut-out and one
 * outline, so their padded outlines never overlap.
 */
function groupRects(rects) {
  const groups = [];
  for (const rect of [...rects].sort((a, b) => a.y - b.y)) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(last.x - rect.x) < 4 && rect.y - (last.y + last.h) <= SPOTLIGHT_PAD * 2 + 6) {
      last.w = Math.max(last.w, rect.w);
      last.h = rect.y + rect.h - last.y;
      last.members.push(rect);
    } else {
      groups.push({ x: rect.x, y: rect.y, w: rect.w, h: rect.h, members: [rect] });
    }
  }
  return groups.map((group) => ({ ...group, key: group.members.map((rect) => rect.tab).join("+") }));
}

/** Dark overlay with lit cut-outs around the highlighted tabs and an arrow pointing at them. */
function Spotlight({ rects, focusTabs }) {
  const hovering = focusTabs.length > 0;
  const focused = hovering ? rects.filter((rect) => focusTabs.includes(rect.tab)) : rects;
  const target = focused.length ? focused : rects;
  const groups = groupRects(rects);
  // One arrow per highlighted group, level with the targeted tabs in it. (A single
  // arrow between far-apart groups would point at whatever sits between them.)
  const arrows = groups.map((group) => {
    const aimed = group.members.filter((rect) => target.includes(rect));
    if (!aimed.length) return null;
    return {
      key: group.key,
      x: group.x + group.w + 14,
      y: (Math.min(...aimed.map((rect) => rect.y)) + Math.max(...aimed.map((rect) => rect.y + rect.h))) / 2,
    };
  }).filter(Boolean);
  const box = (rect, pad) => ({ x: rect.x - pad, y: rect.y - pad, width: rect.w + pad * 2, height: rect.h + pad * 2 });
  return (
    <>
      <svg className="cs-onboarding-spotlight" aria-hidden="true" width="100%" height="100%">
        <defs>
          <mask id="cs-onboarding-mask">
            <rect width="100%" height="100%" fill="white" />
            {groups.map((group) => (
              <rect key={group.key} {...box(group, SPOTLIGHT_PAD)} rx="18" fill="black" className="cs-onboarding-spotlight__hole" />
            ))}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(12, 10, 9, 0.62)" mask="url(#cs-onboarding-mask)" />
        {groups.map((group) => {
          const inGroup = group.members.filter((rect) => target.includes(rect));
          // A lone tab, or nothing hovered: the group's own outline lights up.
          // Hovering one tab of a group outlines just that tab, inside the group.
          const whole = !hovering || inGroup.length === group.members.length;
          return (
            <g key={group.key}>
              <rect {...box(group, SPOTLIGHT_PAD)} rx="18" fill="none" className={cn("cs-onboarding-spotlight__ring", whole && inGroup.length > 0 && "is-focused")} />
              {!whole && inGroup.map((rect) => (
                <rect key={rect.tab} {...box(rect, 1)} rx="14" fill="none" className="cs-onboarding-spotlight__ring is-focused" />
              ))}
            </g>
          );
        })}
      </svg>
      {arrows.map((arrow) => (
        <div key={arrow.key} className="cs-onboarding-arrow" style={{ left: arrow.x, top: arrow.y }} aria-hidden="true">
          <ArrowLeft className="h-5 w-5" strokeWidth={2.5} />
        </div>
      ))}
    </>
  );
}
Spotlight.propTypes = { rects: PropTypes.array.isRequired, focusTabs: PropTypes.array.isRequired };

export default function CreativeStrategyOnboarding({ onFinish, productSetup }) {
  const runTime = useMemo(localRunTime, []);
  // Whether the tour ends on Add a product: decided once the accounts have
  // loaded, then kept (creating the product must not remove the screen).
  const hasProduct = productSetup.brands.some((brand) => Number(brand.productCount) > 0);
  const [askProduct, setAskProduct] = useState(null);
  useEffect(() => {
    if (askProduct === null && productSetup.brandsReady) setAskProduct(!hasProduct);
  }, [askProduct, productSetup.brandsReady, hasProduct]);
  const screens = useMemo(() => [...buildScreens(runTime), ...(askProduct === false ? [] : [PRODUCT_SCREEN])], [runTime, askProduct]);

  const [index, setIndex] = useState(0);
  const [hoveredItem, setHoveredItem] = useState(null);
  const [created, setCreated] = useState(null);
  const [linkAccountsOpen, setLinkAccountsOpen] = useState(false);
  const dialogRef = useRef(null);
  const nextRef = useRef(null);
  const paper = usePaperLook();
  const total = screens.length;
  const current = Math.min(index, total - 1);
  const screen = screens[current];
  const isFirst = current === 0;
  const isLast = current === total - 1;
  const rects = useNavRects(screenTabs(screen));
  useEffect(() => setHoveredItem(null), [current]);

  const goNext = useCallback(() => {
    if (isLast) onFinish();
    else setIndex(Math.min(current + 1, total - 1));
  }, [current, isLast, onFinish, total]);
  const goBack = useCallback(() => setIndex(Math.max(current - 1, 0)), [current]);

  // Keep keyboard focus on the primary action as screens change.
  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
  }, [current]);

  // Unskippable: swallow Escape (so nothing underneath reacts to it) and trap
  // Tab inside the dialog so the page behind can't be reached. Popups opened
  // from the last screen keep their own keyboard handling.
  useEffect(() => {
    const handleKeyDown = (event) => {
      const active = document.activeElement;
      const inside = dialogRef.current?.contains(active);
      if (!inside && active?.closest?.(PORTALED)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, []);

  if (!screen) return null;

  return (
    <div className="cs-onboarding-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
      <Spotlight rects={rects} focusTabs={hoveredItem?.tabs || []} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cs-onboarding-title"
        className="cs-onboarding relative flex max-h-[calc(100vh-32px)] w-[920px] max-w-full flex-col overflow-hidden"
      >
        {/* Step count + progress */}
        <div className="cs-onboarding__top flex items-center justify-between gap-4 px-8 pt-7 max-md:px-5 max-md:pt-5">
          <span className="cs-onboarding__step" aria-live="polite">
            Step {current + 1} of {total}
          </span>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {screens.map((s, i) => (
              <span
                key={s.id}
                className={cn("cs-onboarding__dot", i === current && "is-active", i < current && "is-done")}
              />
            ))}
          </div>
        </div>

        {/* The shadcn scroll area, capped to what the popup leaves between its top bar and footer. */}
        <CsScrollArea className="min-h-0 flex-1" viewportClassName="max-h-[calc(100dvh-200px)]">
        <div className="cs-onboarding__body px-8 py-6 max-md:px-5">
          {screen.product ? (
            <div key={screen.id} className="cs-onboarding__swap mx-auto flex w-full max-w-[480px] flex-col md:min-h-[420px]">
              {created ? (
                <SetupStarted created={created} />
              ) : askProduct === null ? (
                <ViewLoading label="Loading your accounts…" />
              ) : (
                <>
                  <AddProductForm
                    ctx={productSetup}
                    initialBrandId={productSetup.selectedBrandId || null}
                    onCreated={setCreated}
                    renderHeader={({ stepKey, step, stepCount, brand }) => (
                      <div className="text-center">
                        {stepCount > 1 && <p className="cs-onboarding__step mb-1">Part {step} of {stepCount}</p>}
                        <h2 id="cs-onboarding-title" className="cs-onboarding__title text-[26px] font-bold leading-tight tracking-[-0.03em] text-[var(--cs-ink)] max-md:text-[22px]">
                          {stepKey === "product" ? screen.title : addProductStepText(stepKey, brand).title}
                        </h2>
                        <p className="cs-onboarding__intro mt-2 text-[15px] leading-relaxed text-neutral-600">
                          {stepKey !== "product"
                            ? addProductStepText(stepKey, brand).description
                            : "Pick the ad account it runs in and paste the product page. We'll build its research, insights and first concepts from it."}
                        </p>
                      </div>
                    )}
                  />
                  <button type="button" onClick={() => setLinkAccountsOpen(true)} className="cs-onboarding__link mt-auto self-center pt-6">
                    Don&apos;t see your account? Connect more accounts
                  </button>
                </>
              )}
            </div>
          ) : screen.flow ? (
            <div key={screen.id} className="cs-onboarding__swap flex flex-col items-center gap-7 md:min-h-[420px] md:justify-center">
              <div className="max-w-[620px] text-center">
                <h2 id="cs-onboarding-title" className="cs-onboarding__title is-hero text-[28px] font-bold leading-tight tracking-[-0.03em] text-[var(--cs-ink)] max-md:text-[22px]">
                  {screen.title}
                </h2>
                {screen.intro && <p className="cs-onboarding__intro mt-3 text-[15px] leading-relaxed text-neutral-600">{screen.intro}</p>}
              </div>
              <FlowChart />
              {screen.footnote && <p className="cs-onboarding__note">{screen.footnote}</p>}
            </div>
          ) : (
            /* Body: text left, image right (stacked on small screens) */
            <div key={screen.id} className={cn("cs-onboarding__swap grid items-center gap-8 md:min-h-[420px]", paper && !screen.image ? "cs-onboarding__text-only" : "md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]")}>
              <div className="min-w-0 max-md:order-2">
                <h2 id="cs-onboarding-title" className="cs-onboarding__title text-[26px] font-bold leading-tight tracking-[-0.03em] text-[var(--cs-ink)] max-md:text-[22px]">
                  {screen.title}
                </h2>
                {screen.intro && <p className="cs-onboarding__intro mt-3 text-[15px] leading-relaxed text-neutral-600">{screen.intro}</p>}
                {screen.items?.length > 0 && (
                  <ul className={cn("cs-onboarding__items mt-4 space-y-2.5", screen.items.length > 3 && "is-many")}>
                    {screen.items.map((item, i) => (
                      <li
                        key={i}
                        onMouseEnter={() => item.tabs && setHoveredItem(item)}
                        onMouseLeave={() => setHoveredItem(null)}
                        className={cn("cs-onboarding__item flex gap-2.5 text-[14px] leading-snug text-neutral-700", item.tabs && "cs-onboarding__linked-item")}
                      >
                        <span className="cs-onboarding__bullet mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[var(--cs-orange-ink)]" aria-hidden="true">{paper ? i + 1 : null}</span>
                        <span>
                          {item.label && <span className="cs-onboarding__label font-semibold text-[var(--cs-ink)]">{item.label}. </span>}
                          {item.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {screen.footnote && <p className="cs-onboarding__note mt-5">{screen.footnote}</p>}
              </div>

              {/* Fixed 4:3 image frame — set `image` on the screen to fill it. Paper shows it only when there is an image. */}
              {(!paper || screen.image) && (
                <div className="cs-onboarding__media aspect-[4/3] w-full max-md:order-1" data-screen={screen.id}>
                  {screen.image && <img src={screen.image} alt="" className="h-full w-full object-cover" />}
                </div>
              )}
            </div>
          )}
        </div>
        </CsScrollArea>

        {/* Navigation. On Add a product, creating it is the way forward. */}
        <div className="cs-onboarding__foot flex items-center justify-between gap-3 border-t border-[rgba(108,52,3,0.16)] px-8 py-5 max-md:px-5">
          <button
            type="button"
            onClick={goBack}
            disabled={isFirst || Boolean(created)}
            className={cn("cs-onboarding__back", (isFirst || created) && "invisible")}
          >
            Back
          </button>
          {(!screen.product || created) && (
            <button ref={nextRef} type="button" onClick={goNext} className="cs-primary-button min-w-[140px]">
              {screen.product ? "Finish" : isLast ? "Continue to app" : "Next"}
            </button>
          )}
        </div>
      </div>
      <FacebookReauthDialog open={linkAccountsOpen} onOpenChange={setLinkAccountsOpen} redirectState="settings" />
    </div>
  );
}

/** After the product is created: where its setup runs (same message as Products → Add New Product). */
function SetupStarted({ created }) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <span className="cs-onboarding__done flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><Check className="h-6 w-6" /></span>
      <h2 id="cs-onboarding-title" className="cs-onboarding__title text-[26px] font-bold leading-tight tracking-[-0.03em] text-[var(--cs-ink)]">{setupDoneTitle(created)}</h2>
      <p className="cs-onboarding__intro max-w-sm text-sm text-neutral-500">
        {created.started ? SETUP_STARTED_TEXT : SETUP_NOT_STARTED_TEXT}
      </p>
      {created.started && (
        <div className="cs-setup-tracker-note text-left">
          <History className="h-5 w-5 shrink-0 text-[#854413]" />
          <p>
            <strong>Follow along in the job tracker at the top right.</strong> Every step shows up there as it runs. When a step finishes, click <strong>View results</strong> on it to jump straight to what it made.
          </p>
        </div>
      )}
    </div>
  );
}
SetupStarted.propTypes = { created: PropTypes.shape({ name: PropTypes.string.isRequired, started: PropTypes.bool }).isRequired };

CreativeStrategyOnboarding.propTypes = {
  onFinish: PropTypes.func.isRequired,
  productSetup: PropTypes.shape({
    brands: PropTypes.array.isRequired,
    brandsLoading: PropTypes.bool,
    brandsReady: PropTypes.bool,
    selectedBrandId: PropTypes.string,
    setSelectedBrandId: PropTypes.func.isRequired,
    setSelectedProductId: PropTypes.func.isRequired,
    reloadBrands: PropTypes.func.isRequired,
    reloadProducts: PropTypes.func.isRequired,
    showSetupPopup: PropTypes.bool,
    markSetupPopupSeen: PropTypes.func,
  }).isRequired,
};
