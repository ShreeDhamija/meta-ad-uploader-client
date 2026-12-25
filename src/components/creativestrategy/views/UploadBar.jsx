// The bar above the ads while reference files upload: overall progress, then a
// line per file with its own progress and a button to cancel it.
import PropTypes from "prop-types";
import { AlertTriangle, Loader2, X } from "../icons";
import { CsScrollArea } from "../ui";
import { cancelUpload, isActive } from "../upload-queue";
import "../paper/inspiration.css";

const sizeText = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const percent = (share) => Math.floor((share || 0) * 100);

/** `entries`: the upload queue's files for this account and product. */
export default function UploadBar({ entries }) {
  if (!entries.length) return null;
  const active = entries.filter(isActive);
  const usable = entries.filter((entry) => entry.status !== "failed");
  const bytes = usable.reduce((sum, entry) => sum + entry.size, 0);
  const share = bytes ? usable.reduce((sum, entry) => sum + entry.size * (entry.share || 0), 0) / bytes : 0;
  const cancellable = active.filter((entry) => entry.status !== "saving");
  const title = active.length
    ? `Uploading ${usable.length > 1 ? `${usable.length - active.length + 1} of ${usable.length}` : "1 file"}`
    : `${entries.length} ${entries.length === 1 ? "upload" : "uploads"} had a problem`;
  const clearAll = () => (active.length ? cancellable : entries).forEach((entry) => cancelUpload(entry.id));
  return (
    <section className="csp-card csp-is-upbar" aria-label="Uploads">
      <header className="csp-is-upbar__head">
        <h3 role="status">{active.length > 0 ? <Loader2 className="animate-spin" /> : <AlertTriangle />}{title}</h3>
        {active.length > 0 && <span className="csp-is-upbar__pct">{percent(share)}%</span>}
        {entries.length > 1 && (!active.length || cancellable.length > 0) && (
          <button type="button" className="csp-btn is-quiet is-small" onClick={clearAll}>{active.length ? "Cancel all" : "Dismiss all"}</button>
        )}
      </header>
      {active.length > 0 && usable.length > 1 && <Track share={share} label="All uploads" />}
      <CsScrollArea viewportClassName="max-h-[232px]">
        <ul className="csp-is-upbar__list">
          {entries.map((entry) => (
            <li key={entry.id} className={entry.status === "failed" ? "is-failed" : undefined}>
              <div className="csp-is-upbar__row">
                <span className="csp-is-upbar__name" title={entry.name}>{entry.name}</span>
                <span className="csp-is-upbar__state">
                  {entry.status === "failed" ? entry.error
                    : entry.status === "waiting" ? `Waiting · ${sizeText(entry.size)}`
                    : entry.status === "saving" ? "Saving…"
                    : entry.status === "done" ? "Uploaded"
                    : entry.share == null ? `Uploading… · ${sizeText(entry.size)}` : `${percent(entry.share)}% of ${sizeText(entry.size)}`}
                </span>
                {!["saving", "done"].includes(entry.status) && (
                  <button type="button" className="csp-icon-btn" onClick={() => cancelUpload(entry.id)}
                    aria-label={`${entry.status === "failed" ? "Dismiss" : "Cancel uploading"} ${entry.name}`} title={entry.status === "failed" ? "Dismiss" : "Cancel upload"}>
                    <X />
                  </button>
                )}
              </div>
              {entry.status !== "failed" && <Track share={entry.share} label={entry.name} />}
            </li>
          ))}
        </ul>
      </CsScrollArea>
    </section>
  );
}
UploadBar.propTypes = { entries: PropTypes.array.isRequired };

/** `share` null: under way, with no telling how far. */
function Track({ share, label }) {
  const known = share != null;
  return (
    <div className={`csp-is-upbar__track ${known ? "" : "is-unknown"}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={known ? percent(share) : undefined}>
      <span style={known ? { width: `${share * 100}%` } : undefined} />
    </div>
  );
}
Track.propTypes = { share: PropTypes.number, label: PropTypes.string.isRequired };
