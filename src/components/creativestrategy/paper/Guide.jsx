// "Guide" button and popup for the paper look: a short explainer of what the
// buttons on a page do. Used by Weekly Strategy (approve / dismiss / concept
// types) and the Library (approve / dismiss on copy).
import PropTypes from "prop-types";
import { HelpCircle } from "../icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CsScrollArea } from "../ui";
import "./guide.css";

export default function PaperGuide({ label, title, children, className = "" }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={`csp-pick csp-guide-btn ${className}`} aria-label={label}>
          <span><HelpCircle />Guide</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="csp-scope csp-guide">
        <CsScrollArea viewportClassName="csp-guide__scroll">
          <div className="csp-guide__body">
            <p className="csp-subhead">{title}</p>
            {children}
          </div>
        </CsScrollArea>
      </PopoverContent>
    </Popover>
  );
}

PaperGuide.propTypes = {
  label: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
  className: PropTypes.string,
};
