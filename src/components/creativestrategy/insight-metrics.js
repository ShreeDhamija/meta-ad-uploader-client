/** IDs are authoritative. Name matching only supports pre-ID audit snapshots. */
export function matchInsightAds(cluster, ads) {
  if (Array.isArray(cluster.ad_ids)) {
    const ids = new Set(cluster.ad_ids);
    return ads.filter(ad => ids.has(ad.adId));
  }
  const names = new Set(cluster.ad_names || []);
  return ads.filter(ad => names.has(ad.adName));
}

/** Same as the source app's Funnel Balance: only ads with a TOF/MOF/BOF stage
 * (set by their analysis) count; ads without one are left out, not "Unclassified". */
export function funnelBuckets(ads) {
  const buckets = Object.fromEntries(["TOF", "MOF", "BOF"].map(stage => [stage, { spend: 0, count: 0, purchases: 0, value: 0 }]));
  for (const ad of ads) {
    if (!(ad.spend > 0)) continue;
    const stage = String(ad.funnelPosition || "").trim().toUpperCase();
    if (!buckets[stage]) continue;
    buckets[stage].spend += ad.spend;
    buckets[stage].count += 1;
    buckets[stage].purchases += ad.purchases || 0;
    buckets[stage].value += ad.purchaseValue || 0;
  }
  return buckets;
}

/** The spending ads counted in one funnel stage (same rule as funnelBuckets), highest spend first. */
export function funnelStageAds(ads, stage) {
  return ads
    .filter(ad => ad.spend > 0 && String(ad.funnelPosition || "").trim().toUpperCase() === stage)
    .sort((x, y) => (y.spend || 0) - (x.spend || 0));
}

/**
 * Week-over-week shift in a group's share of spend, from the per-ad
 * `spendWeek` (newest 7 days of data) and `spendPrevWeek` (the 7 before) the
 * Insights API returns. `pool` is what the share is of (every ad, or for
 * personas the mapped ones). Returns a function of the group's ads giving
 * { points, now, before } (shares in %, points rounded), or null when either
 * week had no spend or the move is under 1 point.
 */
export function shareShift(pool) {
  const sum = (list, key) => list.reduce((total, ad) => total + (Number(ad[key]) || 0), 0);
  const totalNow = sum(pool, "spendWeek");
  const totalBefore = sum(pool, "spendPrevWeek");
  return (groupAds) => {
    if (!(totalNow > 0) || !(totalBefore > 0)) return null;
    const now = (sum(groupAds, "spendWeek") / totalNow) * 100;
    const before = (sum(groupAds, "spendPrevWeek") / totalBefore) * 100;
    const points = Math.round(now - before);
    return points === 0 ? null : { points, now, before };
  };
}
