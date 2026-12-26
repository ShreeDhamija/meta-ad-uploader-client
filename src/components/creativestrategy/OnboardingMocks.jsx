// Small animated stand-ins for the real screens, shown beside the text in the
// onboarding. They carry a screen's layout and the kind of thing it shows, with
// a made-up skincare product, and are decoration only: nothing in them can be
// clicked, and screen readers skip them. All motion is CSS (onboarding-mocks.css);
// `--i` is an item's place in its sequence.
import PropTypes from "prop-types";
import rocket from "@/assets/rocket2.webp";
import { cn } from "@/lib/utils";
import { BookOpen, Box, CalendarRange, Check, FileSearch, Globe, LayoutDashboard, Lightbulb, Loader2, MessageCircle, SearchCheck, Sparkles, Star, ThumbsUp, Zap } from "./icons";
import "./paper/onboarding-mocks.css";

const at = (i) => ({ "--i": i });

// The sidebar's tabs, in its order.
const RAIL = [["summary", LayoutDashboard], ["products", Box], ["intelligence", Zap], ["monthly", CalendarRange], ["research", SearchCheck], ["inspiration", FileSearch], ["library", BookOpen], ["generate", Sparkles], ["weekly", Lightbulb]];

/** The app around every mock: the icon sidebar with one tab lit, a title and a button. */
function Screen({ tab, title, action, children }) {
  return (
    <div className="cs-mock" aria-hidden="true">
      <div className="cs-mock__rail">
        <img src={rocket} alt="" />
        {RAIL.map(([key, Icon]) => <span key={key} className={cn(key === tab && "is-on")}><Icon /></span>)}
      </div>
      <div className="cs-mock__page">
        <div className="cs-mock__head"><strong>{title}</strong>{action && <span className="cs-mock__btn">{action}</span>}</div>
        {children}
      </div>
    </div>
  );
}
Screen.propTypes = { tab: PropTypes.string.isRequired, title: PropTypes.string.isRequired, action: PropTypes.string, children: PropTypes.node };

/** The made-up product, drawn so there is no picture to load. */
function Bottle({ className }) {
  return (
    <svg viewBox="0 0 40 72" className={cn("cs-mock-bottle", className)}>
      <rect x="13" y="1" width="14" height="13" rx="3" fill="#4b5563" />
      <rect x="5" y="14" width="30" height="57" rx="8" fill="#fff" />
      <rect x="5" y="14" width="9" height="57" rx="4.5" fill="#e8edf3" />
      <rect x="12" y="34" width="17" height="3" rx="1.5" fill="#64748b" />
      <rect x="12" y="41" width="12" height="2" rx="1" fill="#b6c0cc" />
      <rect x="12" y="46" width="14" height="2" rx="1" fill="#b6c0cc" />
    </svg>
  );
}
Bottle.propTypes = { className: PropTypes.string };

// ── Products: a link goes in, the brand comes out ────────────────────────────
export function ProductsMock() {
  return (
    <Screen tab="products" title="Products" action="New Product">
      <div className="cs-mock-card">
        <span className="cs-mock-label">Product page</span>
        <span className="cs-mock-input"><Globe /><span className="cs-mock-typed">yourbrand.com/daily-cleanser</span><i className="cs-mock-caret" /></span>
        <div className="cs-mock-found cs-mock-in" style={at(12)}>
          <b>Here&apos;s what we picked up</b>
          <div className="cs-mock-row">
            <span className="cs-mock-logo cs-mock-in" style={at(14)}>Y</span>
            <div className="cs-mock-stack">
              <span className="cs-mock-swatches">
                {["#1f2937", "#60a5fa", "#bfdbfe", "#d6d9d2", "#f3f4f6"].map((color, i) => <i key={color} className="cs-mock-in" style={{ ...at(15 + i), background: color }} />)}
              </span>
              <span className="cs-mock-muted cs-mock-in" style={at(20)}>Inter, Source Serif</span>
            </div>
            <span className="cs-mock-photo cs-mock-in" style={at(21)}><Bottle /></span>
          </div>
        </div>
      </div>
      <div className="cs-mock-card cs-mock-in" style={at(24)}>
        <b>Brand guidelines</b>
        <div className="cs-mock-cols">
          <div className="cs-mock-stack"><span className="cs-mock-label">Tone of voice</span><span className="cs-mock-chips"><em>Warm</em><em>Plain-spoken</em></span></div>
          <div className="cs-mock-stack"><span className="cs-mock-label">Words to avoid</span><span className="cs-mock-chips"><em>Miracle</em><em>Flawless</em></span></div>
        </div>
      </div>
    </Screen>
  );
}

// ── Research: personas, then what people say, in turn ────────────────────────
const PERSONAS = [
  { name: "The Sensitive-Skin Skeptic", share: "38% of ad spend", text: "Has tried everything and expects the next one to sting.", angles: ["No sting, no tightness", "Fragrance-free", "Three weeks to calm skin"] },
  { name: "The Two-Minute Minimalist", share: "24% of ad spend", text: "Wants one bottle that does the job before work.", angles: ["One step, done", "Travel-size habit", "Fewer bottles"] },
];
const QUOTES = [
  { text: "First cleanser that didn't leave my face tight.", source: "Customer review", icon: Star },
  { text: "Why does everything gentle still have perfume in it?", source: "Reddit", icon: MessageCircle },
  { text: "Bought it for me, now my whole house uses it.", source: "Ad comment", icon: ThumbsUp },
];
export function ResearchMock() {
  return (
    <Screen tab="research" title="Research" action="Run Research">
      <div className="cs-mock-tabs"><span className="is-a">Personas</span><span className="is-b">Customer quotes</span><span>Competitors</span><span>Brand deep dive</span></div>
      <div className="cs-mock-swap">
        <div className="cs-mock-cols is-a">
          {PERSONAS.map((persona, n) => (
            <div key={persona.name} className="cs-mock-card is-flush cs-mock-in" style={at(2 + n * 2)}>
              <div className={cn("cs-mock-band", n === 1 && "is-light")}><b>{persona.name}</b><span className="cs-mock-chips"><em>{persona.share}</em></span></div>
              <p>{persona.text}</p>
              <div className="cs-mock-box">
                <b>Angles</b>
                {persona.angles.map((angle, i) => <span key={angle} className="cs-mock-point cs-mock-in" style={at(6 + n * 2 + i * 2)}>{angle}</span>)}
              </div>
            </div>
          ))}
        </div>
        <div className="cs-mock-stack is-b">
          {QUOTES.map((quote) => (
            <div key={quote.source} className="cs-mock-card is-quote"><b>“{quote.text}”</b><span className="cs-mock-muted"><quote.icon />{quote.source}</span></div>
          ))}
        </div>
      </div>
    </Screen>
  );
}

// ── Weekly Ideas: a new set lands and gets approved ──────────────────────────
const IDEAS = [
  { title: "Bathroom shelf audit", type: "Big swing", text: "She clears out nine bottles and keeps one.", why: "Routine videos beat your average CPA by 31%.", tags: ["Video", "New shoot"] },
  { title: "“It stung” to “it didn't”", type: "Iteration", text: "The top review becomes the headline.", why: "Review statics are 4 of your 6 winners.", tags: ["Static", "Ready to make"] },
];
export function WeeklyMock() {
  return (
    <Screen tab="weekly" title="Weekly Ideas" action="Run Strategy">
      <div className="cs-mock-card is-tight">
        <span className="cs-mock-label">This week</span>
        <span><b>20 new ideas</b> <span className="cs-mock-muted">13 built on your ads, 7 fresh</span></span>
        <span className="cs-mock-bar"><i /></span>
      </div>
      <div className="cs-mock-tabs is-solid"><span className="is-on">Built on your ads</span><span>Fresh concepts to test</span></div>
      <div className="cs-mock-cols">
        {IDEAS.map((idea, n) => (
          <div key={idea.title} className="cs-mock-card is-flush cs-mock-in" style={at(4 + n * 3)}>
            <div className={cn("cs-mock-band", n === 1 && "is-light")}>
              <b>{idea.title}</b><span className="cs-mock-chips"><em>{idea.type}</em></span>
              <span className="cs-mock-tick cs-mock-pop" style={at(18 + n * 7)}><Check /></span>
            </div>
            <div className="cs-mock-idea"><span className={cn("cs-mock-photo is-tall", n === 1 && "is-sand")}><Bottle /></span><p>{idea.text}</p></div>
            <div className="cs-mock-box"><b>Why this ad</b><span>{idea.why}</span></div>
            <span className="cs-mock-chips">{idea.tags.map((tag) => <em key={tag}>{tag}</em>)}</span>
          </div>
        ))}
      </div>
    </Screen>
  );
}

// ── Generate: statics appear in the gallery one after another ────────────────
const stars = <span className="cs-mock-stars">{[0, 1, 2, 3, 4].map((i) => <Star key={i} />)}</span>;
const STATICS = [
  { name: "Headline", look: "is-blue", art: <><b>Soft skin.<br />No sting.</b><Bottle /></> },
  { name: "Review", look: "is-sand", art: <>{stars}<b className="is-serif">“Calm in a week.”</b><Bottle /></> },
  { name: "Notes", look: "is-paper", art: <><b>Things I stopped buying</b><span>- toner</span><span>- the other toner</span><span>- anything “fresh”</span></> },
  { name: "Comparison", look: "is-sage", art: <><b>Us and them</b><span className="cs-mock-vs"><i>Gentle</i><Check /><i>-</i><i>No scent</i><Check /><i>-</i><i>One step</i><Check /><i>-</i></span></> },
  { name: "Big number", look: "is-ink", art: <><b className="is-huge">94%</b><span>felt calmer skin<br />in two weeks</span></> },
  { name: "Offer", look: "is-lilac", art: <><b>First bottle<br />20% off</b><span className="cs-mock-cta">Try it</span><Bottle /></> },
];
export function GenerateMock() {
  return (
    <Screen tab="generate" title="Generate" action="Start new static">
      <div className="cs-mock-tabs is-solid"><span className="is-on">Statics</span><span>Briefs</span></div>
      <div className="cs-mock-card cs-mock-gallery">
        {STATICS.map((item, i) => (
          <div key={item.name}>
            <div className="cs-mock-tile"><div className={cn("cs-mock-art", item.look)} style={at(i)}>{item.art}</div></div>
            <span>{item.name}</span>
          </div>
        ))}
      </div>
    </Screen>
  );
}

// ── Insights: the strategy map fills in as results come back ─────────────────
const HOOKS = ["Personal story", "Bold claim", "Problem callout", "Curiosity gap"];
const MAP = [
  { persona: "Sensitive-Skin Skeptic", cells: [["good", "$19K", 0], ["warn", "$11K", 2], ["good", "$24K", 4], null] },
  { persona: "Two-Minute Minimalist", cells: [["bad", "$6K", 3], ["good", "$21K", 1], null, ["warn", "$9K", 6]] },
  { persona: "Ingredient Reader", cells: [["warn", "$8K", 7], null, ["good", "$15K", 5], ["bad", "$3K", 8]] },
];
const STATUS = { good: "Working", warn: "Mixed", bad: "Not working" };
export function InsightsMock() {
  return (
    <Screen tab="intelligence" title="Insights" action="Run Analysis">
      <div className="cs-mock-stats">
        {[["Ads analyzed", "86"], ["Total spend", "$116K"], ["Avg hook rate", "38%"], ["Winners", "21"]].map(([label, value], i) => (
          <div key={label} className="cs-mock-card is-tight cs-mock-in" style={at(i)}><span className="cs-mock-label">{label}</span><b>{value}</b></div>
        ))}
      </div>
      <div className="cs-mock-card">
        <b>Strategy map</b>
        <div className="cs-mock-map">
          <span />
          {HOOKS.map((hook) => <span key={hook} className="cs-mock-map__col">{hook}</span>)}
          {MAP.map((row, r) => [
            <span key={row.persona} className="cs-mock-map__row">{row.persona}</span>,
            ...row.cells.map((cell, c) => (
              <div key={`${row.persona} ${HOOKS[c]}`} className="cs-mock-cell">
                <span>{cell ? "Testing" : "Never touched"}</span>
                {cell
                  ? <div className={`is-${cell[0]}`} style={at(cell[2])}><em>{STATUS[cell[0]]}</em><b>{cell[1]}</b></div>
                  : <div className="is-idea" style={at(9 + r)}><em>Idea queued</em></div>}
              </div>
            )),
          ])}
        </div>
      </div>
    </Screen>
  );
}

// ── Setup: what runs after a product is added ────────────────────────────────
const SETUP = [
  ["Reading your website", "Features, pricing, reviews and brand style"],
  ["Product research", "Personas, competitors, Reddit"],
  ["Ad analysis", "Your top Meta ads, one by one"],
  ["Copy library", "Hooks, headlines and primary text"],
  ["Weekly ideas", "Your first set of concepts"],
];
export function SetupMock() {
  return (
    <Screen tab="summary" title="Daily Cleanser">
      <div className="cs-mock-card cs-mock-setup">
        <span><b>Product setup</b> <span className="cs-mock-muted">about 20 minutes</span></span>
        {SETUP.map(([name, detail], i) => (
          <div key={name} className="cs-mock-step" style={at(i)}>
            <span className="cs-mock-step__state"><Loader2 /><i><Check /></i></span>
            <span className="cs-mock-stack"><b>{name}</b><span className="cs-mock-muted">{detail}</span></span>
          </div>
        ))}
      </div>
    </Screen>
  );
}
