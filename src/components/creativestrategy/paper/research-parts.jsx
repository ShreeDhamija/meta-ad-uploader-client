// Research pieces for the "paper" look, shared by the research sections and
// the ad comments section (both also appear on the Summary tab).
import PropTypes from "prop-types";
import { ChevronDown } from "../icons";
import { cn } from "@/lib/utils";

/**
 * One research section: a white card whose heading opens the long-form body.
 * `mark` sits beside the title, `facts` is the short line under it.
 */
export function ResearchRow({ id, open, onToggle, icon, title, mark, description, facts, children }) {
  return (
    <article id={id} className={cn("csp-card csp-rs-row", open && "is-open")}>
      <button type="button" className="csp-rs-row__head" aria-expanded={open} onClick={onToggle}>
        {icon && <span className="csp-rs-row__icon" aria-hidden="true">{icon}</span>}
        <span className="csp-rs-row__main">
          <span className="csp-rs-row__title csp-head-font">{title}{mark}</span>
          {description && <span className="csp-rs-row__desc">{description}</span>}
          {facts}
        </span>
        <ChevronDown className="csp-rs-row__chevron" aria-hidden="true" />
      </button>
      {open && <div className="csp-rs-row__body">{children}</div>}
    </article>
  );
}
ResearchRow.propTypes = {
  id: PropTypes.string, open: PropTypes.bool.isRequired, onToggle: PropTypes.func.isRequired, icon: PropTypes.node,
  title: PropTypes.node.isRequired, mark: PropTypes.node, description: PropTypes.node, facts: PropTypes.node, children: PropTypes.node,
};
