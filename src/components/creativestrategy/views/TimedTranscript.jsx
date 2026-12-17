// A video's script with the time each line starts.
//
// Newer analyses write the transcript one line at a time, each starting with
// its start time ("[0:04] So I tried this for a week"). Older ones are plain
// text: `timedLines` returns null for those and the caller shows them as before.
import PropTypes from "prop-types";

const TIMED_LINE = /^\s*[[(]?(\d{1,2}:\d{2}(?::\d{2})?)[\])]?\s*[-–:]?\s*(.+)$/;
const loose = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The transcript as `[{ time, text }]`, or null when it carries no timestamps. */
export function timedLines(transcript) {
  const rows = String(transcript || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!rows.length) return null;
  const lines = [];
  for (const row of rows) {
    const match = row.match(TIMED_LINE);
    if (match) lines.push({ time: match[1].replace(/^0(\d:)/, "$1"), text: match[2].trim() });
    // A line with no time of its own carries on the one before it.
    else if (lines.length) lines[lines.length - 1].text += ` ${row}`;
    else return null;
  }
  return lines.length ? lines : null;
}

/** The transcript's words alone, timestamps removed (for search, copying and hook fallbacks). */
export const plainTranscript = (transcript) => {
  const lines = timedLines(transcript);
  return lines ? lines.map((line) => line.text).join(" ") : String(transcript || "");
};

/**
 * The timed script: one row per line, its start time in a fixed column.
 * `hook` is the opening hook sentence; the line(s) that hold it are marked.
 */
export default function TimedTranscript({ lines, hook, markClassName = "csp-adp__mark" }) {
  const wanted = loose(hook);
  let marked = false;
  return (
    <ol className="cs-timed">
      {lines.map((line, index) => {
        const mine = loose(line.text);
        // The hook is marked once: on the first line that holds it, or that it holds.
        const isHook = !marked && wanted.length > 5 && mine.length > 5 && (mine.includes(wanted) || wanted.includes(mine));
        if (isHook && mine.includes(wanted)) marked = true;
        return (
          <li key={`${line.time}-${index}`} className={isHook ? "is-hook" : undefined}>
            <time>{line.time}</time>
            <span>{isHook ? <mark className={markClassName} title="Opening hook (0–8s)">{line.text}</mark> : line.text}</span>
          </li>
        );
      })}
    </ol>
  );
}
TimedTranscript.propTypes = {
  lines: PropTypes.arrayOf(PropTypes.shape({ time: PropTypes.string.isRequired, text: PropTypes.string.isRequired })).isRequired,
  hook: PropTypes.string,
  markClassName: PropTypes.string,
};
