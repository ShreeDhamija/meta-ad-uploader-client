// API client for the creative-strategy service (separate Railway service from
// the main withblip API). Auth uses the shared `.withblip.com` session cookie
// in production (credentials: "include"); in local dev it sends an X-Dev-Uid
// header from VITE_DEV_UID so you can exercise it without the cross-origin cookie.

const CREATIVE_API_URL =
  import.meta.env.VITE_CREATIVE_API_URL || "http://localhost:3001";

// ── Session cache ────────────────────────────────────────────────────────────
// The last answer to each GET, kept in memory so a tab that was already open
// can draw at once when it is opened again. It is only ever a first paint: the
// tab still asks the service and swaps in the fresh answer. Nothing is stored
// in the browser, so reloading the page starts empty.
const CACHE_LIMIT = 24;
// Answers carry signed media links that expire after an hour.
const CACHE_MAX_AGE = 30 * 60 * 1000;
const responseCache = new Map();
let peeking = false;
let peekedPath = null;

function remember(path, data) {
  responseCache.delete(path);
  responseCache.set(path, { data, at: Date.now() });
  // Oldest out first.
  while (responseCache.size > CACHE_LIMIT) responseCache.delete(responseCache.keys().next().value);
}

/**
 * The last answer this session got for a GET, or null. Pass the call itself:
 * `peekCached(() => creativeApi.getInsights(productId))`. Nothing is sent.
 */
export function peekCached(call) {
  peeking = true;
  peekedPath = null;
  try { Promise.resolve(call()).catch(() => {}); } catch { /* No answer to peek at. */ } finally { peeking = false; }
  const hit = peekedPath ? responseCache.get(peekedPath) : null;
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_MAX_AGE) { responseCache.delete(peekedPath); return null; }
  return hit.data;
}

// `raw`: bytes to send as they are, in place of a JSON body.
async function request(path, { method = "GET", body, binary = false, raw, signal } = {}) {
  // peekCached only wants to know which path the call asks for.
  if (peeking) { peekedPath = method === "GET" && !binary ? path : null; return undefined; }
  const headers = { "Content-Type": raw ? "application/octet-stream" : "application/json" };
  // Dev-only identity stub — hardcoded to the owner's Facebook user id so the
  // worker finds the matching Meta token in Firestore. In production the shared
  // .withblip.com session cookie supplies the user instead (this header is
  // ignored when the creative API runs with NODE_ENV=production).
  if (import.meta.env.DEV) {
    headers["X-Dev-Uid"] = "10236978990363167";
  }
  const res = await fetch(`${CREATIVE_API_URL}/api${path}`, {
    method,
    headers,
    credentials: "include",
    body: raw ?? (body ? JSON.stringify(body) : undefined),
    signal,
  });
  if (binary && res.ok) return res.blob();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = /^client not found$/i.test(data.error || "")
      ? "This account is unavailable. Please select an account again."
      : data.error || `HTTP ${res.status}`;
    throw Object.assign(new Error(message), { status: res.status });
  }
  if (method === "GET") remember(path, data);
  return data;
}

function competitorQuery(clientId, filters) {
  const params = new URLSearchParams({ clientId });
  for (const [key, value] of Object.entries(filters)) {
    const text = Array.isArray(value) ? value.join(",") : value;
    if (text !== undefined && text !== null && text !== "") params.set(key, String(text));
  }
  return params.toString();
}

export const creativeApi = {
  getModels: () => request("/models"),
  saveModelProfile: (selections, expectedRevision) => request("/models/profile", { method: "PUT", body: { selections, expectedRevision } }),
  getModelRevisions: () => request("/models/revisions"),
  listModelTests: () => request("/models/experiments"),
  quoteModelTest: (body) => request("/models/experiments/quote", { method: "POST", body }),
  startModelTest: (id) => request(`/models/experiments/${encodeURIComponent(id)}/start`, { method: "POST" }),
  getModelTest: (id) => request(`/models/experiments/${encodeURIComponent(id)}`),
  cancelModelTest: (id) => request(`/models/experiments/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
  acceptModelTest: (id, variantId) => request(`/models/experiments/${encodeURIComponent(id)}/accept`, { method: "POST", body: { variantId } }),
  rateModelTest: (id, variantId, rating, notes) => request(`/models/experiments/${encodeURIComponent(id)}/rating`, { method: "POST", body: { variantId, rating, notes } }),
  me: () => request("/me"),
  listClients: () => request("/clients"),
  syncBrands: (accounts) => request("/clients/sync", {
    method: "POST",
    body: Array.isArray(accounts) ? { accounts } : undefined,
  }),
  createClient: (body) => request("/clients", { method: "POST", body }),
  getClient: (id) => request(`/clients/${id}`),
  // Account setup (asked once per account): the optimization goal as the service
  // sees it, HIPAA mode and the owner's brand notes. The goal itself is saved
  // through lib/optimizationGoal.js (the settings Analytics uses); saveClientSetup
  // then makes the service pick it up.
  getClientSetup: (clientId) => request(`/clients/${encodeURIComponent(clientId)}/setup`),
  saveClientSetup: (clientId, body) => request(`/clients/${encodeURIComponent(clientId)}/setup`, { method: "PUT", body }),
  listProducts: (clientId) => request(`/products?clientId=${encodeURIComponent(clientId)}`),
  createProduct: (body) => request("/products", { method: "POST", body }),
  getProduct: (id) => request(`/products/${id}`),
  deleteProduct: (id) => request(`/products/${encodeURIComponent(id)}`, { method: "DELETE" }),
  getContext: (productId) => request(`/context?productId=${encodeURIComponent(productId)}`),
  saveContext: (productId, intelType, contentText) => request("/context", { method: "PUT", body: { productId, intelType, contentText } }),
  runIngest: (productId, aiSelections) => request("/context/ingest", { method: "POST", body: { productId, aiSelections } }),
  // With a product, the colors are that product's own; the rest is shared by the account.
  getBranding: (clientId, productId) => request(`/branding?clientId=${encodeURIComponent(clientId)}${productId ? `&productId=${encodeURIComponent(productId)}` : ""}`),
  saveBranding: (body) => request("/branding", { method: "PUT", body }),
  // A quick read of a product page, nothing saved: { name, logoUrl, colors: [hex], fonts: [name], imageUrl }.
  previewBrand: (clientId, url) => request("/branding/preview", { method: "POST", body: { clientId, url } }),
  // Upload a logo file: { logoUrl (storage key, saved with the guidelines), logoPreviewUrl }.
  uploadBrandLogo: (clientId, dataBase64) => request("/branding/logo", { method: "POST", body: { clientId, dataBase64 } }),
  // Brand font: { name, hasFile, specimenPreviewUrl, role }. The font file (fontBase64) is sent only with licence consent.
  // body.role / role: "headline" (the default), "subhead" or "body".
  uploadBrandFont: (body) => request("/branding/font", { method: "POST", body }),
  deleteBrandFont: (clientId, role) => request(`/branding/font?clientId=${encodeURIComponent(clientId)}${role ? `&role=${encodeURIComponent(role)}` : ""}`, { method: "DELETE" }),
  // Customer language snippets only: [{ quote, source }].
  saveCustomerLanguage: (clientId, reviewLanguageSnippets) => request("/branding/language", { method: "PATCH", body: { clientId, reviewLanguageSnippets } }),
  getAssets: (productId) => request(`/products/${encodeURIComponent(productId)}/assets`),
  // The Visual inspiration picks kept per product: { picks: { brandExampleAdIds, productAssetIds } | null }.
  getVisualPicks: (productId) => request(`/products/${encodeURIComponent(productId)}/visual-picks`),
  saveVisualPicks: (productId, picks) => request(`/products/${encodeURIComponent(productId)}/visual-picks`, { method: "PUT", body: { brandExampleAdIds: picks.brandExampleAdIds, productAssetIds: picks.productAssetIds } }),
  addAsset: (productId, body) => request(`/products/${encodeURIComponent(productId)}/assets`, { method: "POST", body }),
  uploadAsset: (productId, body) => request(`/products/${encodeURIComponent(productId)}/assets/upload`, { method: "POST", body }),
  // Images of the account's other products, and copying some onto this one.
  getBrandAssets: (clientId, excludeProductId) => request(`/products/brand-assets?clientId=${encodeURIComponent(clientId)}${excludeProductId ? `&excludeProductId=${encodeURIComponent(excludeProductId)}` : ""}`),
  copyAssets: (productId, assetIds) => request(`/products/${encodeURIComponent(productId)}/assets/copy`, { method: "POST", body: { assetIds } }),
  scrapeAssets: (productId, url) => request(`/products/${encodeURIComponent(productId)}/assets/scrape`, { method: "POST", body: { url } }),
  saveScrapedAssets: (productId, images, assetType) => request(`/products/${encodeURIComponent(productId)}/assets/save-scraped`, { method: "POST", body: { images, assetType } }),
  importBrandAssets: (productId, url, aiSelections) => request(`/products/${encodeURIComponent(productId)}/assets/import`, { method: "POST", body: { url, aiSelections } }),
  // Change an image's type tag or description: body { assetType?, description? } → { asset }.
  updateAsset: (productId, assetId, body) => request(`/products/${encodeURIComponent(productId)}/assets/${encodeURIComponent(assetId)}`, { method: "PATCH", body }),
  deleteAsset: (productId, assetId) => request(`/products/${encodeURIComponent(productId)}/assets/${encodeURIComponent(assetId)}`, { method: "DELETE" }),
  runInsights: (productId, aiSelections) => request("/insights/run", { method: "POST", body: { productId, aiSelections } }),
  getInsights: (productId) => request(`/insights?productId=${encodeURIComponent(productId)}`),
  getInsightAd: (productId, adId) => request(`/insights/ad?productId=${encodeURIComponent(productId)}&adId=${encodeURIComponent(adId)}`),
  /** The same record, found by the saved row's id (what a brief's reference ad carries). */
  getInsightAdByRow: (productId, rowId) => request(`/insights/ad?productId=${encodeURIComponent(productId)}&rowId=${encodeURIComponent(rowId)}`),
  getAngles: (productId) => request(`/insights/angles?productId=${encodeURIComponent(productId)}`),
  refreshAdThumbnails: (productId, adIds) => request("/insights/thumbnails", { method: "POST", body: { productId, adIds } }),
  getAdVideo: (productId, adId, fresh = false) => request("/insights/video", { method: "POST", body: { productId, adId, fresh } }),
  runTrending: (productId) => request("/insights/trending/run", { method: "POST", body: { productId } }),
  getMonthlyReview: (productId) => request(`/monthly-review?productId=${encodeURIComponent(productId)}`),
  getStrategyMap: (productId) => request(`/monthly-review/map?productId=${encodeURIComponent(productId)}`),
  runMonthlyReview: (productId) => request("/monthly-review/run", { method: "POST", body: { productId } }),
  saveMonthlyReviewNameFilter: (productId, value) => request("/monthly-review/name-filter", { method: "PUT", body: { productId, value } }),
  saveAdNameFilter: (productId, filter) => request("/insights/ad-name-filter", { method: "PATCH", body: { productId, filter } }),
  // Which of the account's ads belong to a product: { include: [], exclude: [], minSpend }.
  savePackaging: (productId, packagingDescription) => request(`/products/${encodeURIComponent(productId)}/packaging`, { method: "PATCH", body: { packagingDescription } }),
  // Customer reviews the brand imported: { count, withNames, averageRating, fileName, importedAt, sample }.
  getReviews: (productId) => request(`/products/${encodeURIComponent(productId)}/reviews`),
  importReviews: (productId, body) => request(`/products/${encodeURIComponent(productId)}/reviews`, { method: "PUT", body }),
  deleteReviews: (productId) => request(`/products/${encodeURIComponent(productId)}/reviews`, { method: "DELETE" }),
  saveAdScope: (productId, scope) => request(`/products/${encodeURIComponent(productId)}/ad-scope`, { method: "PATCH", body: scope }),
  // Ads Meta itself flags for creative fatigue: { available, ads: [{ adId, message, url }] }.
  getFatigue: (productId) => request(`/insights/fatigue?productId=${encodeURIComponent(productId)}`),
  // Ads that are not running now and clearly beat the account while they ran: { kpi, cpaOnly, items: [...] }.
  getPausedWinners: (productId) => request(`/insights/paused-winners?productId=${encodeURIComponent(productId)}`),
  getLearnings: (clientId) => request(`/learnings?clientId=${encodeURIComponent(clientId)}`),
  createLearning: (body) => request("/learnings", { method: "POST", body }),
  updateLearning: (id, body) => request(`/learnings/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteLearning: (id) => request(`/learnings/${encodeURIComponent(id)}`, { method: "DELETE" }),
  runResearch: (productId, aiSelections) => request("/research/run", { method: "POST", body: { productId, aiSelections } }),
  getResearch: (productId) => request(`/research?productId=${encodeURIComponent(productId)}`),
  // Per persona: share of spend, test status, and who Meta delivers its ads to.
  getAudienceFit: (productId) => request(`/research/audience-fit?productId=${encodeURIComponent(productId)}`),
  expandPersona: (body) => request("/research/persona/expand", { method: "POST", body }),
  // Comments under the brand's own ads (Research → Ad comments).
  getAdComments: (productId) => request(`/ad-comments?productId=${encodeURIComponent(productId)}`),
  getAdCommentThread: (productId, adId) => request(`/ad-comments/ads/${encodeURIComponent(adId)}?productId=${encodeURIComponent(productId)}`),
  runAdComments: (productId) => request("/ad-comments/run", { method: "POST", body: { productId } }),
  // itemTypes: optional subset of ["hook", "headline", "primary_text"]; omitted = full library.
  // options (all optional, from the Generate popup): { personas: [name], brief: { direction, angle, awareness, primaryTextLength } }.
  runLibrary: (productId, aiSelections, itemTypes, options = {}) => request("/library/run", { method: "POST", body: { productId, aiSelections, ...(itemTypes ? { itemTypes } : {}), ...(options.personas?.length ? { personas: options.personas } : {}), ...(options.brief ? { brief: options.brief } : {}) } }),
  // "More like this" on a library card: a few new items of the same type, written from that one.
  runLibraryMoreLikeThis: (id, aiSelections) => request(`/library/${encodeURIComponent(id)}/more-like-this`, { method: "POST", body: { aiSelections } }),
  getLibrary: (productId) => request(`/library?productId=${encodeURIComponent(productId)}`),
  setLibraryStatus: (id, status) => request(`/library/${encodeURIComponent(id)}/status`, { method: "POST", body: { status } }),
  getVisualSources: (productId) => request(`/generate/visual-sources?productId=${encodeURIComponent(productId)}`),
  uploadBrandExample: (productId, body) => request("/generate/brand-examples", { method: "POST", body: { productId, ...body } }),
  deleteBrandExample: (id) => request(`/generate/brand-examples/${encodeURIComponent(id)}`, { method: "DELETE" }),
  runGenerate: (body) => request("/generate/run", { method: "POST", body }),
  // A mix: one batch of statics spread across a brand's products, shown as one tile.
  // body: { productIds, count, notes?, visualStyle?, aspectRatio?, includePortrait? } → { mixId, jobIds, shares } (or { mixId, jobIds, partial, error }).
  runMix: (body) => request("/generate/mix", { method: "POST", body }),
  // { mixes: [{ id, createdAt, requestedCount, adCount, running, failed, jobIds, products, covers }] }: every mix that includes the product.
  listMixes: (productId) => request(`/generate/mixes?productId=${encodeURIComponent(productId)}`),
  // { mix, items }: the mix's ads in the gallery's item shape, each with its productId.
  getMix: (mixId) => request(`/generate/mixes/${encodeURIComponent(mixId)}`),
  // Moves these ads out of the mix into their product's own gallery → { released }.
  releaseMixAds: (mixId, adIds) => request(`/generate/mixes/${encodeURIComponent(mixId)}/release`, { method: "POST", body: { adIds } }),
  // Angles to offer under the Angle box → { suggestions: [{ text, kind: "working" | "research" | "untapped" }] }. `persona` is a persona's name, or left out.
  angleSuggestions: (productId, persona) => request(`/generate/angle-suggestions?productId=${encodeURIComponent(productId)}${persona ? `&persona=${encodeURIComponent(persona)}` : ""}`),
  generateVideoScripts: (body) => request("/generate/scripts", { method: "POST", body }),
  generateConceptBrief: (body) => request("/generate/brief", { method: "POST", body }),
  // { ads, uploads, competitors }: this product's analyzed video ads, earlier uploads, and the top video ads of the brands the account tracks.
  getReferenceAds: (productId) => request(`/generate/reference-ads?productId=${encodeURIComponent(productId)}`),
  // What a script or brief starts from: { basedOn, persona, lengthSeconds, style, offer, goals, goal, remakeModes, performance }.
  // params: { productId, and at most one of referenceAdId | referenceFileId | competitorAdId }.
  getBriefDefaults: (params = {}) => {
    const query = new URLSearchParams();
    for (const key of ["productId", "referenceAdId", "referenceFileId", "competitorAdId"]) if (params[key]) query.set(key, String(params[key]));
    return request(`/generate/brief-defaults?${query.toString()}`);
  },
  getGenerated: (productId, offset = 0) => request(`/generate?productId=${encodeURIComponent(productId)}&offset=${offset}`),
  getGenerationHistory: (productId, kind, offset = 0) => request(`/generate/history?productId=${encodeURIComponent(productId)}&kind=${encodeURIComponent(kind)}&offset=${offset}`),
  getGeneratedOne: (productId, id) => request(`/generate?productId=${encodeURIComponent(productId)}&id=${encodeURIComponent(id)}`),
  // `marks` (optional): what the user drew on the image, as strokes of [x, y] points in fractions of its width and height.
  editGenerated: (id, note, includePair = false, marks = null) => request(`/generate/${encodeURIComponent(id)}/edit`, { method: "POST", body: { note, includePair, ...(marks?.length ? { marks } : {}) } }),
  rateGenerated: (id, rating, note) => request(`/generate/${encodeURIComponent(id)}/feedback`, { method: "POST", body: { rating, ...(note !== undefined ? { note } : {}) } }),
  unrateGenerated: (id) => request(`/generate/${encodeURIComponent(id)}/feedback`, { method: "DELETE" }),
  // Thumbs on one script or brief of a saved batch (itemIndex = its place in the batch, 0 for a single brief).
  rateText: (batchId, itemIndex, rating, note) => request(`/text-feedback/${encodeURIComponent(batchId)}/${Number(itemIndex) || 0}`, { method: "POST", body: { rating, ...(note !== undefined ? { note } : {}) } }),
  unrateText: (batchId, itemIndex) => request(`/text-feedback/${encodeURIComponent(batchId)}/${Number(itemIndex) || 0}`, { method: "DELETE" }),
  // Your saved thumbs on these batches: { feedback: { [batchId]: { [itemIndex]: { rating, note } } } }.
  getTextFeedback: (batchIds) => request(`/text-feedback?batchIds=${batchIds.map(encodeURIComponent).join(",")}`),
  downloadGenerated: (id) => request(`/generate/${encodeURIComponent(id)}/download`, { binary: true }),
  deleteGenerated: (id) => request(`/generate/${encodeURIComponent(id)}`, { method: "DELETE" }),
  getFormats: () => request("/generate/formats"),
  fillCopy: (body) => request("/generate/fill-copy", { method: "POST", body }),
  // Reference files. An image goes in one request, a video in parts: both through lib/referenceUpload.js.
  uploadInspo: (body, signal) => request("/inspo/upload", { method: "POST", body, signal }),
  startInspoUpload: (body, signal) => request("/inspo/uploads", { method: "POST", body, signal }),
  signInspoParts: (body, signal) => request("/inspo/uploads/parts", { method: "POST", body, signal }),
  putInspoPart: (params, raw, signal) => request(`/inspo/uploads/part?${new URLSearchParams(params)}`, { method: "PUT", raw, signal }),
  completeInspoUpload: (body) => request("/inspo/uploads/complete", { method: "POST", body }),
  abortInspoUpload: (body) => request("/inspo/uploads/abort", { method: "POST", body }),
  getInspoFile: (clientId, id) => request(`/inspo/${encodeURIComponent(id)}?clientId=${encodeURIComponent(clientId)}`),
  analyzeInspoFile: (clientId, id) => request(`/inspo/${encodeURIComponent(id)}/analyze`, { method: "POST", body: { clientId } }),
  runInspo: (clientId) => request("/inspo/run", { method: "POST", body: { clientId } }),
  getInspo: (clientId, productId) =>
    request(`/inspo?clientId=${encodeURIComponent(clientId)}${productId ? `&productId=${encodeURIComponent(productId)}` : ""}`),
  // Competitor tracker (Meta Ad Library). `filters` values are arrays or strings.
  getCompetitors: (clientId) => request(`/competitors?clientId=${encodeURIComponent(clientId)}`),
  searchCompetitors: (clientId, q) => request(`/competitors/search?clientId=${encodeURIComponent(clientId)}&q=${encodeURIComponent(q)}`),
  getCompetitorSearchCounts: (clientId, q) => request(`/competitors/search/counts?clientId=${encodeURIComponent(clientId)}&q=${encodeURIComponent(q)}`),
  addCompetitor: (body) => request("/competitors", { method: "POST", body }),
  updateCompetitor: (linkId, body) => request(`/competitors/${encodeURIComponent(linkId)}`, { method: "PATCH", body }),
  removeCompetitor: (linkId) => request(`/competitors/${encodeURIComponent(linkId)}`, { method: "DELETE" }),
  syncCompetitor: (linkId) => request(`/competitors/${encodeURIComponent(linkId)}/sync`, { method: "POST" }),
  getCompetitorOverview: (linkId, productId) => request(`/competitors/${encodeURIComponent(linkId)}/overview${productId ? `?productId=${encodeURIComponent(productId)}` : ""}`),
  researchCompetitor: (linkId, productId) => request(`/competitors/${encodeURIComponent(linkId)}/research`, { method: "POST", body: { productId } }),
  getCompetitorAllTime: (linkId) => request(`/competitors/${encodeURIComponent(linkId)}/all-time`),
  getCompetitorReport: (linkId) => request(`/competitors/${encodeURIComponent(linkId)}/report`),
  getCompetitorSuggestions: (clientId, productId) => request(`/competitors/suggestions?clientId=${encodeURIComponent(clientId)}&productId=${encodeURIComponent(productId)}`),
  getCompetitorAds: (clientId, filters = {}) => request(`/competitors/ads?${competitorQuery(clientId, filters)}`),
  getCompetitorAdFacets: (clientId, filters = {}) => request(`/competitors/ads/facets?${competitorQuery(clientId, filters)}`),
  getCompetitorAd: (id, clientId) => request(`/competitors/ads/${encodeURIComponent(id)}?clientId=${encodeURIComponent(clientId)}`),
  // cachedOnly: answer only from the link the server already has (url is null when it has none), so buffering ahead never costs a lookup.
  getCompetitorAdVideo: (id, clientId, { cachedOnly = false } = {}) => request(`/competitors/ads/${encodeURIComponent(id)}/video?clientId=${encodeURIComponent(clientId)}${cachedOnly ? "&cachedOnly=1" : ""}`),
  prepareCompetitorReference: (id, clientId) => request(`/competitors/ads/${encodeURIComponent(id)}/reference`, { method: "POST", body: { clientId } }),
  getCompetitorMatrix: (clientId, by) => request(`/competitors/matrix?clientId=${encodeURIComponent(clientId)}${by ? `&by=${encodeURIComponent(by)}` : ""}`),
  starCompetitorAd: (id, clientId) => request(`/competitors/ads/${encodeURIComponent(id)}/star`, { method: "POST", body: { clientId } }),
  unstarCompetitorAd: (id, clientId) => request(`/competitors/ads/${encodeURIComponent(id)}/star?clientId=${encodeURIComponent(clientId)}`, { method: "DELETE" }),
  analyzeCompetitorAd: (id, clientId) => request(`/competitors/ads/${encodeURIComponent(id)}/analyze`, { method: "POST", body: { clientId } }),
  runWeekly: (clientId, aiSelections) => request("/weekly/run", { method: "POST", body: { clientId, aiSelections } }),
  getWeekly: (clientId, limit) => request(`/weekly?clientId=${encodeURIComponent(clientId)}${limit ? `&limit=${limit}` : ""}`),
  approveIdea: (ideaId) => request(`/weekly/ideas/${encodeURIComponent(ideaId)}/approve`, { method: "POST" }),
  setIdeaStatus: (ideaId, status) => request(`/weekly/ideas/${encodeURIComponent(ideaId)}/status`, { method: "POST", body: { status } }),
  // inputs (all optional, from the Generate popup): { lengthSeconds, style, mustSay: [], neverSay: [], notes }.
  generateBrief: (ideaId, productId, aiSelections, inputs = {}) => {
    const extra = {};
    for (const key of ["lengthSeconds", "style", "mustSay", "neverSay", "notes"]) {
      const value = inputs?.[key];
      if (value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0)) extra[key] = value;
    }
    return request(`/weekly/ideas/${encodeURIComponent(ideaId)}/brief`, { method: "POST", body: { productId, aiSelections, ...extra } });
  },
  generateIdeaStatic: (ideaId, productId, aiSelections) =>
    request(`/weekly/ideas/${encodeURIComponent(ideaId)}/static`, { method: "POST", body: { productId, aiSelections } }),
  getJobHistory: (offset = 0) => request(`/jobs?offset=${offset}`),
  getJob: (id) => request(`/jobs/${id}`),
  cancelJob: (id) => request(`/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
  getUserProfiles: (uids) => request(`/users/profiles?uids=${encodeURIComponent(uids.join(","))}`),
  getUsage: ({ window = "7d", groupBy = "provider", clientId } = {}) =>
    request(`/usage?window=${encodeURIComponent(window)}&groupBy=${encodeURIComponent(groupBy)}${clientId ? `&clientId=${encodeURIComponent(clientId)}` : ""}`),
};

export { CREATIVE_API_URL };
