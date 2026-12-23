// A video script as a shot table: one row per shot, with what is seen, what is
// said and any on-screen text. The read-aloud script is the spoken column on
// its own (brief.script). Used by the opened brief in Generate (table) and by a
// weekly concept's brief (list, because the card is narrow).
import PropTypes from "prop-types";
import "../paper/generate.css";

const oneLine = (value) => String(value ?? "").replace(/[\t\n]+/g, " ").trim();

/** The table as tab-separated text, for pasting into a sheet or doc. */
export function shotsAsTsv(shots, voice) {
  const noVoice = voice === "text_only";
  const head = ["Shot", "Time", "Beat", "Visual", ...(noVoice ? [] : ["Spoken"]), "On screen"];
  const rows = (shots || []).map((shot, index) => [
    String(index + 1), shot.time, shot.beat, shot.visual, ...(noVoice ? [] : [shot.spoken]), shot.on_screen,
  ].map(oneLine));
  return [head, ...rows].map((row) => row.join("\t")).join("\n");
}

/** "30 seconds · 82 spoken words", or "" when the brief does not say. */
export function scriptLengthLine(brief) {
  const parts = [];
  if (brief?.length_seconds) parts.push(`${brief.length_seconds} seconds`);
  if (brief?.word_count) parts.push(`${brief.word_count} ${brief.voice === "text_only" ? "on-screen words" : "spoken words"}`);
  if (brief?.voice === "text_only") parts.push("no voice");
  // Best of 3: several scripts were written and a reviewer model kept this one.
  if (Number(brief?.best_of?.written) > 1) parts.push(`best of ${brief.best_of.written}${brief.best_of.score ? `, scored ${brief.best_of.score} of 5` : ""}`);
  return parts.join(" · ");
}

export default function ShotTable({ shots, voice = "spoken", layout = "table" }) {
  if (!Array.isArray(shots) || shots.length === 0) return null;
  const noVoice = voice === "text_only";
  if (layout === "list") {
    return (
      <ol className="csp-shotlist">
        {shots.map((shot, index) => (
          <li key={index}>
            <p className="csp-shotlist__head">{[`Shot ${index + 1}`, shot.time, shot.beat].filter(Boolean).join(" · ")}</p>
            {shot.visual && <p><span>Visual</span>{shot.visual}</p>}
            {!noVoice && shot.spoken && <p><span>Spoken</span>{shot.spoken}</p>}
            {shot.on_screen && <p><span>On screen</span>{shot.on_screen}</p>}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <div className="csp-shots__scroll">
      <table className="csp-shots">
        <thead>
          <tr>
            <th scope="col">Shot</th>
            <th scope="col">Time</th>
            <th scope="col">Beat</th>
            <th scope="col">Visual</th>
            {!noVoice && <th scope="col">Spoken</th>}
            <th scope="col">On screen</th>
          </tr>
        </thead>
        <tbody>
          {shots.map((shot, index) => (
            <tr key={index}>
              <td className="csp-shots__num">{index + 1}</td>
              <td className="csp-shots__time">{shot.time}</td>
              <td className="csp-shots__beat">{shot.beat}</td>
              <td>{shot.visual}</td>
              {!noVoice && <td className="csp-shots__spoken">{shot.spoken}</td>}
              <td className="csp-shots__screen">{shot.on_screen}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

ShotTable.propTypes = {
  shots: PropTypes.arrayOf(PropTypes.shape({
    time: PropTypes.string, beat: PropTypes.string, visual: PropTypes.string, spoken: PropTypes.string, on_screen: PropTypes.string,
  })),
  voice: PropTypes.string,
  layout: PropTypes.oneOf(["table", "list"]),
};
