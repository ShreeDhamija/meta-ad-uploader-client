// Saved UTM templates: [{ name, pairs: [{ key, value }], isDefault }].
// defaultUTMs is still saved as the default template's pairs, so the server and older
// readers keep working; accounts saved before templates existed read as one "Default" template.
export const DEFAULT_UTM_TEMPLATE_NAME = "Default";

export function normalizeUtmTemplates(settings) {
  const legacy = Array.isArray(settings?.defaultUTMs) ? settings.defaultUTMs : [];
  const saved = (Array.isArray(settings?.utmTemplates) ? settings.utmTemplates : [])
    .filter((template) => template && typeof template.name === "string" && template.name.trim() && Array.isArray(template.pairs));
  if (!saved.length) return legacy.length ? [{ name: DEFAULT_UTM_TEMPLATE_NAME, pairs: legacy, isDefault: true }] : [];
  const defaultIndex = Math.max(0, saved.findIndex((template) => template.isDefault));
  return saved.map((template, i) => ({ name: template.name.trim(), pairs: template.pairs, isDefault: i === defaultIndex }));
}

export function getDefaultUtmTemplate(templates) {
  return (templates || []).find((template) => template.isDefault) || templates?.[0] || null;
}

export function getDefaultUtmPairs(templates) {
  return getDefaultUtmTemplate(templates)?.pairs || [];
}

export function formatUtmPairs(pairs) {
  return (pairs || []).filter((pair) => pair?.key && pair?.value).map((pair) => `${pair.key}=${pair.value}`).join("&");
}
