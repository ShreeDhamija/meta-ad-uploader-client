// The stored ads behind the "top ads" a competitor's research describes.
// Research saves each top ad's Ad Library id and picture (the server's
// competitors/top-ad-links.ts), so the picture needs nothing from here; the
// stored ad is still looked up so the picture can open the ad in the app.
// Research run before ids were saved has neither: there each described ad is
// matched to a stored ad by its own words (the copy excerpt or the text hook,
// both quoted verbatim). No confident match means no picture: a wrong
// thumbnail would be worse than none.
// The stored ads come from the brand report (GET /competitors/:linkId/report),
// found by the competitor's domain among the account's tracked brands.
import { createContext, useContext, useEffect, useState } from "react";
import { creativeApi } from "@/lib/creativeApi";

/** The account whose tracked brands the Research page's competitor cards look their ads up in. */
export const CompetitorAdsContext = createContext(null);

// Thumbnail links are signed, so cached answers are kept only for a while.
const TTL_MS = 10 * 60_000;
const brandsCache = new Map();
const reportCache = new Map();

function cached(cache, key, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
  const promise = load().catch((error) => { cache.delete(key); throw error; });
  cache.set(key, { at: Date.now(), promise });
  return promise;
}

const host = (value) => String(value || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
const normalize = (value) => String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function reportAds(report) {
  const seen = new Set();
  return [...(report?.topAds || []), ...(report?.longestRunning || []), ...(report?.newest || [])]
    .filter((ad) => ad?.id && !seen.has(ad.id) && seen.add(ad.id));
}

/** Every ad a brand report lists, once each. */
export const adsOfReport = reportAds;

/** The stored ads of the tracked brand on this domain, or [] when it is not tracked (or not opened yet). */
export function useCompetitorAds(domain, enabled) {
  const clientId = useContext(CompetitorAdsContext);
  const [ads, setAds] = useState([]);
  const wanted = host(domain);

  useEffect(() => {
    if (!enabled || !clientId || !wanted) return undefined;
    let current = true;
    cached(brandsCache, clientId, () => creativeApi.getCompetitors(clientId))
      .then((result) => {
        const brand = (result?.brands || []).find((row) => host(row.domain) === wanted);
        return brand ? cached(reportCache, brand.linkId, () => creativeApi.getCompetitorReport(brand.linkId)) : null;
      })
      .then((report) => { if (current) setAds(reportAds(report)); })
      .catch(() => { /* No pictures; the descriptions still read on their own. */ });
    return () => { current = false; };
  }, [clientId, wanted, enabled]);

  return ads;
}

/** For each described ad, the stored ad it is (by its saved id, else by the words it quotes), or null. A stored ad is used once. */
export function matchTopAds(topAds, ads) {
  if (!ads?.length) return topAds.map(() => null);
  const byArchiveId = new Map(ads.map((ad) => [String(ad.adArchiveId), ad]));
  const pool = ads.map((ad) => ({
    ad,
    words: normalize([ad.bodyText, ad.title, ad.firstSpokenSentence, ad.firstOverlayHeadline].filter(Boolean).join(" ")),
  }));
  const used = new Set();
  return topAds.map((top) => {
    // A saved id settles it: no guessing from the words, even when the ad is not among the stored ones here.
    if (top?.ad_archive_id) {
      const known = byArchiveId.get(String(top.ad_archive_id)) || null;
      if (known) used.add(known.id);
      return known;
    }
    const copy = normalize(top?.copy_excerpt).slice(0, 60);
    const hook = normalize(top?.text_hook);
    const found = pool.find(({ ad, words }) => !used.has(ad.id) && words
      && ((copy.length >= 24 && words.includes(copy)) || (hook.length >= 14 && words.includes(hook))));
    if (!found) return null;
    used.add(found.ad.id);
    return found.ad;
  });
}
