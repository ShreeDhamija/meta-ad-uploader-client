// Audience fit for one persona (Research): how much of the ad spend is aimed
// at this persona, and who Meta actually shows those ads to, set against the
// age and gender the persona describes. Data: GET /research/audience-fit.
import PropTypes from "prop-types";
import { usePaperLook } from "../theme";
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

function statedText(stated) {
  if (!stated) return null;
  const parts = [];
  if (stated.gender) parts.push(GENDER[stated.gender]?.toLowerCase() ?? stated.gender);
  if (stated.ageMin != null) parts.push(stated.ageMax >= 100 ? `${stated.ageMin}+` : `${stated.ageMin}–${stated.ageMax}`);
  return parts.join(", ");
}

export function AudienceFitChip({ fit, persona }) {
  const paper = usePaperLook();
  const row = personaFitFor(fit, persona);
  if (!row) return null;
  const status = STATUS[row.status] ?? STATUS.tested;
  if (paper) {
    return (
      <span className="csp-rs-fitchip">
        <span title={status.title} className={`csp-tag ${status.tag}`}>{status.label}</span>
        {row.ads > 0 && <span className="csp-tag is-plain">{pct(row.spendShare)} of ad spend</span>}
      </span>
    );
  }
  return (
    <small className="mt-1 flex flex-wrap items-center gap-1.5">
      <span title={status.title} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${status.tone}`}>{status.label}</span>
      {row.ads > 0 && <span>{pct(row.spendShare)} of ad spend</span>}
    </small>
  );
}
AudienceFitChip.propTypes = { fit: PropTypes.object, persona: PropTypes.object };

function Bars({ rows, labelOf }) {
  const paper = usePaperLook();
  if (paper) {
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
  return (
    <ul className="space-y-1">
      {rows.map((r) => (
        <li key={labelOf(r)} className="flex items-center gap-2 text-xs text-neutral-700">
          <span className="w-16 shrink-0">{labelOf(r)}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100">
            <span className="block h-full rounded-full bg-[#315d7e]" style={{ width: pct(r.pct) }} />
          </span>
          <span className="w-9 shrink-0 text-right tabular-nums">{pct(r.pct)}</span>
        </li>
      ))}
    </ul>
  );
}
Bars.propTypes = { rows: PropTypes.array.isRequired, labelOf: PropTypes.func.isRequired };

export function AudienceFitBlock({ fit, persona }) {
  const paper = usePaperLook();
  const currency = useCurrency();
  if (!fit) return null;
  if (!fit.mapped) {
    if (paper) {
      return (
        <section className="csp-rs-fit">
          <h4 className="csp-subhead">Audience fit</h4>
          <p className="csp-muted">No ads are mapped to personas yet. Run the Insights audit to see how much spend each persona gets and who those ads reach.</p>
        </section>
      );
    }
    return (
      <section className="mb-4 rounded-2xl border border-neutral-200 p-4 text-xs text-neutral-500">
        <h4 className="mb-1 text-sm font-semibold text-neutral-800">Audience fit</h4>
        No ads are mapped to personas yet. Run the Insights audit to see how much spend each persona gets and who those ads reach.
      </section>
    );
  }
  const row = personaFitFor(fit, persona);
  if (!row) return null;
  const status = STATUS[row.status] ?? STATUS.tested;
  const stated = statedText(row.stated);
  const delivery = row.delivery;
  if (paper) {
    return (
      <section className="csp-rs-fit">
        <h4 className="csp-subhead">Audience fit</h4>
        <div className="csp-rs-fit__cols">
          <div>
            <h5 className="csp-rs-fit__label">Share of ad spend</h5>
            <p className="csp-rs-fit__value">{pct(row.spendShare)}</p>
            <p className="csp-muted">{row.ads} ad{row.ads === 1 ? "" : "s"} · {money(row.spend, currency)} of {money(fit.totalSpend, currency)}</p>
            <p className="csp-rs-fit__status"><span title={status.title} className={`csp-tag ${status.tag}`}>{status.label}</span></p>
            <p className="csp-hint">A real test is at least {money(fit.floor, currency)} of spend. History starts from when the Insights audit began saving the persona on each ad.</p>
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
  return (
    <section className="mb-4 rounded-2xl border border-neutral-200 p-4">
      <h4 className="mb-3 text-sm font-semibold text-neutral-800">Audience fit</h4>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <h5 className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">Share of ad spend</h5>
          <p className="text-2xl font-semibold text-neutral-900">{pct(row.spendShare)}</p>
          <p className="text-xs text-neutral-600">
            {row.ads} ad{row.ads === 1 ? "" : "s"} · {money(row.spend, currency)} of {money(fit.totalSpend, currency)}
          </p>
          <p className="mt-2">
            <span title={status.title} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.tone}`}>{status.label}</span>
          </p>
          <p className="mt-2 text-[11px] text-neutral-500">A real test is at least {money(fit.floor, currency)} of spend. History starts from when the Insights audit began saving the persona on each ad.</p>
        </div>
        <div>
          <h5 className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">Who Meta shows these ads to</h5>
          <p className="mb-2 text-xs text-neutral-600">
            {stated ? <>Persona describes: <strong>{stated}</strong></> : "The persona does not state an age or gender, so there is nothing to compare against."}
          </p>
          {delivery ? (
            <div className="space-y-3">
              <Bars rows={delivery.ages} labelOf={(r) => r.age} />
              <Bars rows={delivery.genders} labelOf={(r) => GENDER[r.gender] ?? r.gender} />
              {delivery.mismatches.map((m) => (
                <p key={m} className="rounded-lg bg-[#fff3e7] px-2 py-1 text-xs text-[#75411d]">{m}</p>
              ))}
            </div>
          ) : (
            <p className="text-xs text-neutral-500">
              {row.ads > 0 ? "No age and gender delivery is saved for these ads yet. It is saved the next time the ads are imported." : "No ads to measure yet."}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
AudienceFitBlock.propTypes = { fit: PropTypes.object, persona: PropTypes.object };
