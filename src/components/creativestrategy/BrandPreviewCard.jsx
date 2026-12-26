// "Here's what we picked up": the brand's logo, colours, fonts and a product
// image, read from the product page while the user fills in the rest of the
// form. Shown on the last screen of adding a product. It is a bonus: a skeleton
// while the answer is on its way, and nothing at all if it failed or was empty.
import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { creativeApi } from "@/lib/creativeApi";
import "./paper/products.css";

const GIVE_UP_MS = 45_000;

/** Starts reading the page. Resolves to the preview, or null: it never rejects. */
export function startBrandPreview(clientId, url) {
  return Promise.race([
    creativeApi.previewBrand(clientId, url).catch(() => null),
    new Promise((resolve) => { setTimeout(() => resolve(null), GIVE_UP_MS); }),
  ]);
}

export default function BrandPreviewCard({ preview }) {
  const [brand, setBrand] = useState(undefined); // undefined: still reading, null: nothing to show
  const [broken, setBroken] = useState({});
  useEffect(() => {
    let stale = false;
    setBrand(undefined);
    setBroken({});
    Promise.resolve(preview ?? null).then((result) => { if (!stale) setBrand(result || null); }, () => { if (!stale) setBrand(null); });
    return () => { stale = true; };
  }, [preview]);

  if (!preview || brand === null) return null;
  if (brand === undefined) {
    return (
      <div className="csp-pr-brand" role="status" aria-label="Reading your brand from the product page">
        <p className="csp-pr-brand__title">Picking up your brand…</p>
        <div className="csp-pr-brand__row">
          <Skeleton className="h-14 w-14 shrink-0 rounded-[14px]" />
          <div className="csp-pr-brand__facts">
            <Skeleton className="h-6 w-36 rounded-full" />
            <Skeleton className="h-3.5 w-28" />
          </div>
          <Skeleton className="h-14 w-14 shrink-0 rounded-[14px]" />
        </div>
      </div>
    );
  }
  const logo = !broken.logo && brand.logoUrl;
  const image = !broken.image && brand.imageUrl;
  const colors = Array.isArray(brand.colors) ? brand.colors.slice(0, 6) : [];
  const fonts = Array.isArray(brand.fonts) ? brand.fonts.slice(0, 3) : [];
  if (!logo && !image && !colors.length && !fonts.length) return null;
  const picture = (key, src, alt, style) => (
    <span className={`csp-pr-brand__pic is-${key}`} style={style}>
      <img src={src} alt={alt} referrerPolicy="no-referrer" onError={() => setBroken((current) => ({ ...current, [key]: true }))} />
    </span>
  );
  return (
    <div className="csp-pr-brand is-ready">
      <p className="csp-pr-brand__title">Here&apos;s what we picked up{brand.name ? ` from ${brand.name}` : ""}</p>
      <div className="csp-pr-brand__row">
        {/* On the site's own background, so a white logo from a dark site still shows. */}
        {logo && picture("logo", logo, "Logo", brand.background ? { background: brand.background } : undefined)}
        <div className="csp-pr-brand__facts">
          {colors.length > 0 && (
            <span className="csp-pr-brand__colors">
              {colors.map((color) => <span key={color} title={color} role="img" aria-label={`Brand color ${color}`} style={{ background: color }} />)}
            </span>
          )}
          {fonts.length > 0 && <span className="csp-pr-brand__fonts">{fonts.join(", ")}</span>}
        </div>
        {image && picture("image", image, "Product")}
      </div>
      <p className="csp-hint">You can change any of this later in your brand guidelines on the Products page.</p>
    </div>
  );
}
BrandPreviewCard.propTypes = { preview: PropTypes.object };
