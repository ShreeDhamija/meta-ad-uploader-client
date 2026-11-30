// Labels shared by the Inspiration page and the Monthly Review competitor matrix.
// Tiers are signals read from Meta's Ad Library (rank by impressions, days
// running, variants). Meta publishes no spend or results for other brands' ads.

export const TIER_LABEL = { proven: "Proven", scaling: "Scaling", steady: "Steady", testing: "Testing", unranked: "Unranked" };

export const TIER_HINT = {
  proven: "Running 30+ days and either in the brand's top 10 by impressions or run as 3+ variants.",
  scaling: "Under 3 weeks old and already in the top 10 by impressions or run as 2+ variants.",
  steady: "Running 30+ days, outside the top 10.",
  testing: "Under 2 weeks old with no other signal yet.",
  unranked: "No signal yet, or a catalog ad.",
};

export const MEDIA_LABEL = { video: "Video", image: "Image", carousel: "Carousel", catalog: "Catalog", other: "Restricted or other" };

/** Meta shows some advertisers' creative (age-restricted categories) only to logged-in viewers.
 *  The Ad Library is read logged out, so those ads arrive as copy with no image, video, headline or link. */
export const isRestricted = (ad) => ad?.displayFormat === "GATED";
export const RESTRICTED_NOTE = "Meta shows this ad's creative only to logged-in adults, so there is no preview here. Open it in the Ad Library while signed in to Facebook to see it.";

export const STATUS_LABEL = { active: "Running", stopped: "Stopped", unknown: "Status unknown" };

export const adHook = (ad) => ad.firstSpokenSentence || ad.firstOverlayHeadline || ad.hook || ad.title || ad.bodyText || "";

export const adLibraryPageUrl = (pageId) =>
  `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&search_type=page&view_all_page_id=${pageId}`;
