// Fact-check warnings from the backend: generated copy that makes a claim (a
// number, "clinically proven", "free shipping") the brand's known facts don't
// back. Shown so someone verifies or cuts the claim before the copy is used.
import PropTypes from "prop-types";
import { AlertTriangle } from "./icons";

const FACT_PREFIXES = ["Unverified claim:", "Stat needed:"];
// Things the script checks could not fix on their own: too long for its length,
// a required line missing, a banned phrase left in.
const CHECK_PREFIXES = [
  "Runs long:", "Shot times add up", "Missing required line", "Still contains a phrase", "Contains a phrase marked never say",
  "Contains wording the brand", "On-screen text is long", "This ad was asked for with no voice", "The script does not open",
];
const isFact = (line) => FACT_PREFIXES.some((prefix) => line.startsWith(prefix));

// A brief's `warnings` also carry writer diagnostics (rewrite passes, failed
// stages); only the lines above are for the reader.
const factLines = (lines) => [...new Set((Array.isArray(lines) ? lines : [])
  .filter((line) => typeof line === "string" && [...FACT_PREFIXES, ...CHECK_PREFIXES].some((prefix) => line.startsWith(prefix))))];

const briefLines = (brief) => factLines([...(brief?.warnings || []), ...(brief?.ugc_meta?.fact_warnings || [])]);

/** The warning lines, for a brief (`brief`) or a library item (`flags`). */
export function FactWarnings({ brief, flags, className = "" }) {
  const lines = brief ? briefLines(brief) : factLines(flags);
  if (lines.length === 0) return null;
  return (
    <div className={`flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900 ${className}`} role="note">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <ul className="min-w-0 space-y-0.5">
        {lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </div>
  );
}

/** Compact count for a brief card; the full lines are in the opened brief. */
export function FactWarningChip({ brief }) {
  const lines = briefLines(brief);
  const count = lines.length;
  if (count === 0) return null;
  const onlyFacts = lines.every(isFact);
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900">
      <AlertTriangle className="h-3 w-3" /> {count} {onlyFacts ? `claim${count === 1 ? "" : "s"} to verify` : `thing${count === 1 ? "" : "s"} to check`}
    </span>
  );
}

FactWarnings.propTypes = { brief: PropTypes.object, flags: PropTypes.array, className: PropTypes.string };
FactWarningChip.propTypes = { brief: PropTypes.object };
