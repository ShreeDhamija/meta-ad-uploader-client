// Audience fit for one persona (Research): how much of the ad spend is aimed
// at this persona, and who Meta actually shows those ads to, set against the
// age and gender the persona describes. Data: GET /research/audience-fit.
import PropTypes from "prop-types";
import { formatMoney, useCurrency } from "../currency";

const STATUS = {
  never_tested: { label: "Never tested", tag: "is-hot", tone: "bg-[#fde8df] text-[#8a2c0a]", title: "No ad on record is mapped to this persona" },
  barely_tested: { label: "Barely tested", tag: "is-warn", tone: "bg-[#fff3e7] text-[#75411d]", title: "Ads reached this persona, but with too little spend to count as a real test" },
  tested: { label: "Tested, not running now", tag: "", tone: "bg-neutral-100 text-neutral-600", title: "Had a real test; no spend in the last 30 days" },
  active: { label: "Running now", tag: "is-good", tone: "bg-[#e8f6ec] text-[#1f6b3a]", title: "Had a real test and has spend in the last 30 days" },
};

const personaKey = (name) => String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const money = (n, currency) => formatMoney(n, currency);
const pct = (n) => `${Math.round((n || 0) * 100)}%`;
const GENDER = { female: "Women", male: "Men", unknown: "Unknown" };

/** The fit row for a persona, matched by name the way the backend matches. */
function personaFitFor(fit, persona) {
  if (!fit?.mapped || !persona) return null;
  const key = personaKey(persona.name ?? persona.label ?? persona.title);
  return key ? fit.personas.find((p) => p.key === key) ?? null : null;
}

/** "(6mo)" or "(30d)": the period the spend covers (the Strategy map's). */
const windowTag = (fit) => (fit?.window === "30d" ? "(30d)" : "(6mo)");
const WINDOW_HINT = { "6mo": "Spend over the last six months, the same total as the Strategy map", "30d": "Spend over the last 30 days: this product has no Monthly Review yet" };

/** A persona's spend as one short fact for its card, e.g. "$7,320 spend (6mo)"; null when no ad is mapped to it. */
// eslint-disable-next-line react-refresh/only-export-components
export function personaSpendFact(fit, persona, currency) {
  const row = personaFitFor(fit, persona);
  return row && row.ads > 0 ? `${money(row.spend, currency)} spend ${windowTag(fit)}` : null;
}

function statedText(stated) {
  if (!stated) return null;
  const parts = [];
  if (stated.gender) parts.push(GENDER[stated.gender]?.toLowerCase() ?? stated.gender);
  if (stated.ageMin != null) parts.push(stated.ageMax >= 100 ? `${stated.ageMin}+` : `${stated.ageMin}–${stated.ageMax}`);
  return parts.join(", ");
}

export function AudienceFitChip({ fit, persona }) {
  const row = personaFitFor(fit, persona);
  if (!row) return null;
  const status = STATUS[row.status] ?? STATUS.tested;
  return (
    <span className="csp-rs-fitchip">
      {/* A persona with a real test and current spend gets no status pill: its share of spend says it. */}
      {row.status !== "active" && <span title={status.title} className={`csp-tag ${status.tag}`}>{status.label}</span>}
      {row.ads > 0 && <span className="csp-tag is-plain" title={WINDOW_HINT[fit.window] || WINDOW_HINT["6mo"]}>{pct(row.spendShare)} of ad spend {windowTag(fit)}</span>}
    </span>
  );
}
AudienceFitChip.propTypes = { fit: PropTypes.object, persona: PropTypes.object };

function Bars({ rows, labelOf }) {
  return (
    <ul className="csp-rs-bars">
      {rows.map((r) => (
        <li key={labelOf(r)}>
          <span>{labelOf(r)}</span>
          <span className="csp-rs-bars__track"><i style={{ width: pct(r.pct) }} /></span>
          <span>{pct(r.pct)}</span>
        </li>
      ))}
    </ul>
  );
}
Bars.propTypes = { rows: PropTypes.array.isRequired, labelOf: PropTypes.func.isRequired };

export function AudienceFitBlock({ fit, persona }) {
  const currency = useCurrency();
  if (!fit) return null;
  if (!fit.mapped) {
    return (
      <section className="csp-rs-fit">
        <h4 className="csp-subhead">Audience fit</h4>
        <p className="csp-muted">No ads are mapped to personas yet. Run the Insights audit to see how much spend each persona gets and who those ads reach.</p>
      </section>
    );
  }
  const row = personaFitFor(fit, persona);
  if (!row) return null;
  const status = STATUS[row.status] ?? STATUS.tested;
  const stated = statedText(row.stated);
  const delivery = row.delivery;
  return (
    <section className="csp-rs-fit">
      <h4 className="csp-subhead">Audience fit</h4>
      <div className="csp-rs-fit__cols">
        <div>
          <h5 className="csp-rs-fit__label">Share of ad spend</h5>
          <p className="csp-rs-fit__value">{pct(row.spendShare)}</p>
          <p className="csp-muted">{row.ads} ad{row.ads === 1 ? "" : "s"} · {money(row.spend, currency)} of {money(fit.totalSpend, currency)} {windowTag(fit)}</p>
          {row.status !== "active" && <p className="csp-rs-fit__status"><span title={status.title} className={`csp-tag ${status.tag}`}>{status.label}</span></p>}
          <p className="csp-hint">A real test is at least {money(fit.floor, currency)} of spend. {WINDOW_HINT[fit.window] || WINDOW_HINT["6mo"]}.</p>
        </div>
        <div>
          <h5 className="csp-rs-fit__label">Who Meta shows these ads to</h5>
          <p className="csp-muted">
            {stated ? <>Persona describes: <strong>{stated}</strong></> : "The persona does not state an age or gender, so there is nothing to compare against."}
          </p>
          {delivery ? (
            <div className="csp-rs-fit__delivery">
              <Bars rows={delivery.ages} labelOf={(r) => r.age} />
              <Bars rows={delivery.genders} labelOf={(r) => GENDER[r.gender] ?? r.gender} />
              {delivery.mismatches.map((m) => <p key={m} className="csp-rs-fit__mismatch">{m}</p>)}
            </div>
          ) : (
            <p className="csp-hint">
              {row.ads > 0 ? "No age and gender delivery is saved for these ads yet. It is saved the next time the ads are imported." : "No ads to measure yet."}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
AudienceFitBlock.propTypes = { fit: PropTypes.object, persona: PropTypes.object };
