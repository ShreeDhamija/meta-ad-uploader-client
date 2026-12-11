import PropTypes from "prop-types";

// Marks a discount or sale ad wherever ads are listed. These ads stay visible,
// but strategy leaves them out when it picks ads to iterate on and sets the
// baselines ads are graded against, so the label explains why a top spender
// isn't treated as a winner. Styled inline so it reads the same inside any
// card or tag row. The class carries no light styles; the paper look's dark mode
// (paper/dark.css) uses it to recolour the pill.
const STYLE = {
  display: "inline-flex",
  alignItems: "center",
  padding: "1px 7px",
  border: "1px solid #f0b9a4",
  borderRadius: 999,
  color: "#9a3412",
  background: "#fff1eb",
  fontSize: 10,
  fontWeight: 600,
  lineHeight: 1.5,
  whiteSpace: "nowrap",
};

export default function PromoPill({ offer, className }) {
  const detail = offer && offer !== "sale" ? `Sale ad: ${offer}` : "Sale ad";
  return <span className={className ? `${className} cs-promo-pill` : "cs-promo-pill"} style={STYLE} title={`${detail}. Left out when picking winners to build on.`}>Promo</span>;
}
PromoPill.propTypes = { offer: PropTypes.string, className: PropTypes.string };
