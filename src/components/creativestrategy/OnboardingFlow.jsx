// The welcome screen's picture of how it works: what we read on the left, Blip
// in the middle with what it finds, what the user gets on the right, joined by
// thin curves that a pulse of light runs through.
//
// The rows have fixed heights, so every curve's ends are worked out from the
// constants below and nothing is measured in the browser. The pulse is plain CSS
// transforms, so no script runs per frame. On small screens the three parts stack
// and a short line joins them.
import PropTypes from "prop-types";
import rocket from "@/assets/rocket2.webp";
import metaLogo from "@/assets/icons/MetaTag.svg";
import { Clapperboard, FileSearch, Globe, Image, Lightbulb, MessageCircle, Star, Target, Type, Users } from "./icons";
import { cn } from "@/lib/utils";
import "./paper/onboarding.css";

// `tone` is the icon's colour, as RGB parts: onboarding.css also tints its tile with it.
const BLUE = "59, 130, 246", TEAL = "20, 160, 150", GREEN = "34, 160, 90", ROSE = "236, 72, 100", VIOLET = "139, 92, 246", PINK = "225, 75, 155";
const INPUTS = [
  { label: "Your brand", rows: [
    { icon: Globe, tone: VIOLET, text: "Your product page" },
    { logo: metaLogo, tone: BLUE, text: "Your Meta ads" },
    { icon: MessageCircle, tone: TEAL, text: "Ad comments" },
  ] },
  { label: "Your market", rows: [
    { icon: Star, tone: GREEN, text: "Customer reviews" },
    { icon: Users, tone: ROSE, text: "Reddit and forums" },
    { icon: FileSearch, tone: PINK, text: "Competitor ads" },
  ] },
];
const FINDS = ["Customer personas", "Ad angles", "Hooks that work", "Messaging themes", "Winning patterns", "Customer language"];
const OUTPUTS = [
  { label: "What you get", rows: [
    { icon: Lightbulb, tone: PINK, text: "New ad ideas every week" },
    { icon: Image, tone: BLUE, text: "Static ads" },
    { icon: Clapperboard, tone: VIOLET, text: "Video scripts and briefs" },
    { icon: Type, tone: TEAL, text: "Ad copy" },
    { icon: Target, tone: GREEN, text: "Gaps to target" },
  ] },
];

// Pixels; onboarding.css reads the same numbers through the variables set below.
const ROW = 34;
const GAP = 6;
const LABEL = 24;
const GROUP_GAP = 14;
// How far apart the curves are where they meet the middle card.
const PORT = 9;

const columnHeight = (groups) => groups.reduce((sum, group) => sum + LABEL + group.rows.length * ROW + (group.rows.length - 1) * GAP, (groups.length - 1) * GROUP_GAP);
const HEIGHT = Math.max(columnHeight(INPUTS), columnHeight(OUTPUTS));

/** The vertical centre of every row in a column that is centred in HEIGHT. */
function rowCentres(groups) {
  const centres = [];
  let y = (HEIGHT - columnHeight(groups)) / 2;
  for (const group of groups) {
    y += LABEL;
    for (let i = 0; i < group.rows.length; i += 1) centres.push(y + i * (ROW + GAP) + ROW / 2);
    y += group.rows.length * ROW + (group.rows.length - 1) * GAP + GROUP_GAP;
  }
  return centres;
}

/** One curve per row, always drawn in the direction the information flows: its start and end height. */
function curves(groups, towardsHub) {
  const centres = rowCentres(groups);
  return centres.map((row, i) => {
    const port = HEIGHT / 2 + (i - (centres.length - 1) / 2) * PORT;
    return towardsHub ? [row, port] : [port, row];
  });
}
const IN_CURVES = curves(INPUTS, true);
const OUT_CURVES = curves(OUTPUTS, false);

/**
 * The curves, stretched sideways to fill their column, twice: grey ones that stay
 * put, and blue ones seen only through a soft-edged window that slides across. The
 * blue curves slide the other way inside it, so they stay on top of the grey ones
 * and the light is what moves.
 */
function Wires({ lines, out = false }) {
  const drawn = (
    <svg viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
      {lines.map(([from, to]) => <path key={`${from}-${to}`} d={`M0 ${from}C55 ${from} 45 ${to} 100 ${to}`} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
  return (
    <div className={cn("cs-ob-flow__wires", out && "is-out")}>
      {drawn}
      <div className="cs-ob-flow__pulse"><div>{drawn}</div></div>
    </div>
  );
}
Wires.propTypes = { lines: PropTypes.arrayOf(PropTypes.arrayOf(PropTypes.number)).isRequired, out: PropTypes.bool };

function Column({ groups }) {
  return (
    <div className="cs-ob-flow__col">
      {groups.map((group) => (
        <div key={group.label} className="cs-ob-flow__group">
          <p className="cs-ob-flow__label">{group.label}</p>
          <ul>
            {group.rows.map((row) => (
              <li key={row.text}><span className="cs-ob-flow__icon" style={{ "--tone": row.tone }}>{row.logo ? <img src={row.logo} alt="" /> : <row.icon aria-hidden="true" />}</span>{row.text}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
Column.propTypes = { groups: PropTypes.array.isRequired };

export default function OnboardingFlow() {
  return (
    <div
      className="cs-ob-flow"
      style={{ "--ob-row": `${ROW}px`, "--ob-gap": `${GAP}px`, "--ob-label": `${LABEL}px`, "--ob-group": `${GROUP_GAP}px`, "--ob-height": `${HEIGHT}px` }}
      role="img"
      aria-label="We read your product page, Meta ads, ad comments, customer reviews, Reddit and forums, and competitor ads. Blip finds customer personas, ad angles, hooks that work, messaging themes, winning patterns and customer language. You get new ad ideas every week, static ads, video scripts and briefs, ad copy, and gaps to target."
    >
      <Column groups={INPUTS} />
      <Wires lines={IN_CURVES} />
      <span className="cs-ob-flow__down" />
      <div className="cs-ob-flow__hub">
        <span className="cs-ob-flow__tile"><img src={rocket} alt="" /></span>
        <p className="cs-ob-flow__find">What Blip finds</p>
        <ol>{FINDS.map((find, i) => <li key={find}><b>{i + 1}</b>{find}</li>)}</ol>
      </div>
      <Wires lines={OUT_CURVES} out />
      <span className="cs-ob-flow__down" />
      <Column groups={OUTPUTS} />
    </div>
  );
}
