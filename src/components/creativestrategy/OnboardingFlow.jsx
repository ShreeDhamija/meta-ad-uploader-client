// The welcome screen's picture of how it works: what we read on the left, Blip
// in the middle with what it finds, what the user gets on the right, joined by
// thin curves with dots travelling along them.
//
// The rows have fixed heights, so every curve's ends are worked out from the
// constants below and nothing is measured in the browser. The dots are plain SVG
// motion, so no script runs per frame. On small screens the three parts stack and
// a short line joins them.
import PropTypes from "prop-types";
import rocket from "@/assets/rocket2.webp";
import { Clapperboard, FileSearch, Globe, Image, Lightbulb, Megaphone, MessageCircle, Star, Target, Type, Users } from "./icons";
import "./paper/onboarding.css";

const INPUTS = [
  { label: "Your brand", rows: [
    { icon: Globe, text: "Your product page" },
    { icon: Megaphone, text: "Your Meta ads" },
    { icon: MessageCircle, text: "Ad comments" },
  ] },
  { label: "Your market", rows: [
    { icon: Star, text: "Customer reviews" },
    { icon: Users, text: "Reddit and forums" },
    { icon: FileSearch, text: "Competitor ads" },
  ] },
];
const FINDS = ["Customer personas", "Ad angles", "Hooks that work", "Messaging themes", "Winning patterns", "Customer language"];
const OUTPUTS = [
  { label: "What you get", rows: [
    { icon: Lightbulb, text: "New ad ideas every week" },
    { icon: Image, text: "Static ads" },
    { icon: Clapperboard, text: "Video scripts and briefs" },
    { icon: Type, text: "Ad copy" },
    { icon: Target, text: "Gaps to target" },
  ] },
];

// Pixels; onboarding.css reads the same numbers through the variables set below.
const ROW = 29;
const GAP = 5;
const LABEL = 21;
const GROUP_GAP = 10;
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

/** One curve per row, always drawn in the direction the information flows. */
function curves(groups, towardsHub) {
  const centres = rowCentres(groups);
  return centres.map((row, i) => {
    const port = HEIGHT / 2 + (i - (centres.length - 1) / 2) * PORT;
    const [from, to] = towardsHub ? [row, port] : [port, row];
    return `M0 ${from}C55 ${from} 45 ${to} 100 ${to}`;
  });
}
const IN_CURVES = curves(INPUTS, true);
const OUT_CURVES = curves(OUTPUTS, false);

/**
 * The curves stretch sideways to fill their column. Lines and dots keep their
 * size anyway (non-scaling-stroke); a dot is a round-capped line of no length.
 */
function Wires({ paths, offset }) {
  return (
    <svg className="cs-ob-flow__wires" viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
      {paths.map((d) => <path key={d} d={d} className="cs-ob-flow__wire" vectorEffect="non-scaling-stroke" />)}
      {paths.map((d, i) => (
        <path key={`dot ${d}`} d="M0 0h0.01" className="cs-ob-flow__dot" vectorEffect="non-scaling-stroke">
          {/* A negative start puts each dot part-way along from the first frame. */}
          <animateMotion path={d} dur={`${3.4 + ((i * 7) % 5) * 0.35}s`} begin={`-${offset + ((i * 13) % 9) * 0.45}s`} repeatCount="indefinite" />
        </path>
      ))}
    </svg>
  );
}
Wires.propTypes = { paths: PropTypes.arrayOf(PropTypes.string).isRequired, offset: PropTypes.number.isRequired };

function Column({ groups }) {
  return (
    <div className="cs-ob-flow__col">
      {groups.map((group) => (
        <div key={group.label} className="cs-ob-flow__group">
          <p className="cs-ob-flow__label">{group.label}</p>
          <ul>
            {group.rows.map((row) => (
              <li key={row.text}><span className="cs-ob-flow__icon"><row.icon aria-hidden="true" /></span>{row.text}</li>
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
      <Wires paths={IN_CURVES} offset={0} />
      <span className="cs-ob-flow__down" />
      <div className="cs-ob-flow__hub">
        <span className="cs-ob-flow__tile"><img src={rocket} alt="" /></span>
        <p className="cs-ob-flow__find">What Blip finds</p>
        <ul>{FINDS.map((find) => <li key={find}>{find}</li>)}</ul>
      </div>
      <Wires paths={OUT_CURVES} offset={1.7} />
      <span className="cs-ob-flow__down" />
      <Column groups={OUTPUTS} />
    </div>
  );
}
