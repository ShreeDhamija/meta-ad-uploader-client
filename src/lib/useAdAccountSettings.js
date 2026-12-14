import { useEffect, useState } from "react";
import { normalizeUtmTemplates } from "@/lib/utmTemplates";
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://api.withblip.com';

export default function useAdAccountSettings(adAccountId) {
    const [loading, setLoading] = useState(true);
    const [documentExists, setDocumentExists] = useState(true);
    const [isFirstEverSave, setIsFirstEverSave] = useState(false);
    const [settings, setSettings] = useState({
        defaultPage: null,
        defaultInstagram: null,
        defaultAdName: "",
        displayLinks: [],
        multiAdvertiserAds: false,
        placementPreferences: null,
        defaultAdStatus: "ACTIVE",
    });

    const [prevId, setPrevId] = useState(adAccountId);

    if (adAccountId !== prevId) {
        setPrevId(adAccountId);
        setLoading(true);
        setSettings({
            defaultPage: null,
            defaultInstagram: null,
            defaultAdName: "",
            displayLinks: [],
            multiAdvertiserAds: false,
            placementPreferences: null,
            defaultAdStatus: "ACTIVE",
            analyticsMode: null,
            conversionEvent: null,
            targetCPA: null,
            targetROAS: null,
            anomalyThresholds: null,
            slackAlertsEnabled: false,
            eventsManagerAlertsEnabled: false,
            adCopyAlertsEnabled: false,
            adPerformanceAlertsEnabled: false,
            customDataSource: null,
            customMetrics: [],
            analyticsThresholds: null,
        });
    }

    const refetchCopyTemplates = async () => {
        if (!adAccountId) return;
        try {
            const res = await fetch(`${API_BASE_URL}/settings/ad-account?adAccountId=${adAccountId}`, {
                credentials: "include",
            });
            const data = await res.json();
            if (data.settings) {
                setSettings(prev => ({
                    ...prev,
                    copyTemplates: data.settings.copyTemplates || {},
                    templateLinkSync: data.settings.templateLinkSync || { enabled: false, pairs: [] },
                    defaultTemplateName: data.settings.defaultTemplateName || "",
                }));
            }
        } catch (err) {
            console.error("Failed to refetch copy templates:", err);
        }
    };


    useEffect(() => {
        if (!adAccountId) return;
        setLoading(true);
        const controller = new AbortController();
        const fetchAdAccountSettings = async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/settings/ad-account?adAccountId=${adAccountId}`, {
                    signal: controller.signal,
                    credentials: "include",
                });
                const data = await res.json();



                if (res.status === 404 || !data.settings || data.error === 'Document not found') {
                    setDocumentExists(false);
                    setIsFirstEverSave(data.isFirstEverSave || false);

                    setSettings({
                        defaultPage: null,
                        defaultInstagram: null,
                        defaultAdName: "",
                        defaultLinkName: "",
                        links: [],
                        templateLinkSync: { enabled: false, pairs: [] },
                        defaultCTA: "LEARN_MORE",
                        displayLinks: [],
                        defaultUTMs: [],
                        utmTemplates: [],
                        copyTemplates: {},
                        defaultTemplateName: "",
                        creativeEnhancements: { siteExtensions: false, siteLinks: [] },
                        placementPreferences: null,
                        adNameFormulaV2: { rawInput: "" },
                        // Analytics settings (defaults)
                        anomalyThresholds: { cpaSpike: 50, overspend: 150 },
                        targetCPA: null,
                        targetROAS: null,
                        slackAlertsEnabled: false,
                        eventsManagerAlertsEnabled: false,
                        adCopyAlertsEnabled: false,
                        adPerformanceAlertsEnabled: false,
                        analyticsMode: null,
                        conversionEvent: null,
                        // Analytics custom data (Optimization Focus popup)
                        customDataSource: null,
                        customMetrics: [],
                        analyticsThresholds: null,
                        multiAdvertiserAds: false,
                        defaultAdStatus: "ACTIVE",
                        customVariables: [],
                        pixelTracking: { websitePixelId: null, offlineDatasetId: null },
                    });
                } else {
                    setDocumentExists(true);
                    setIsFirstEverSave(false);

                    const s = data.settings || {};
                    // Migration logic: convert old defaultLink to new links array
                    let links = [];

                    if (s.links && Array.isArray(s.links)) {
                        links = s.links;
                    } else if (s.defaultLink) {
                        links = [{
                            url: s.defaultLink,
                            isDefault: true
                        }];
                    }
                    setSettings({
                        defaultPage: s.defaultPage || null,
                        defaultInstagram: s.defaultInstagram || null,
                        defaultAdName: s.defaultAdName || "",
                        links: links,
                        templateLinkSync: s.templateLinkSync || { enabled: false, pairs: [] },
                        defaultCTA: s.defaultCTA || "LEARN_MORE",
                        defaultUTMs: Array.isArray(s.defaultUTMs) ? s.defaultUTMs : [],
                        utmTemplates: normalizeUtmTemplates(s),
                        displayLinks: Array.isArray(s.displayLinks)
                            ? s.displayLinks
                            : s.displayLink ? [s.displayLink] : [],
                        copyTemplates: s.copyTemplates,
                        defaultTemplateName: s.defaultTemplateName || "" || {},
                        creativeEnhancements: {
                            ...(s.creativeEnhancements || {}),
                            siteExtensions: s.creativeEnhancements?.siteExtensions === true,
                            siteLinks: Array.isArray(s.creativeEnhancements?.siteLinks)
                                ? s.creativeEnhancements.siteLinks
                                : [],
                        },
                        adNameFormulaV2: s.adNameFormulaV2 || { rawInput: "" },
                        placementPreferences: s.placementPreferences || null,
                        adsCreatedCount: s.adsCreatedCount || 0,
                        // Analytics settings (from Firestore)
                        anomalyThresholds: s.anomalyThresholds || { cpaSpike: 50, overspend: 150 },
                        targetCPA: s.targetCPA || null,
                        targetROAS: s.targetROAS || null,
                        slackAlertsEnabled: s.slackAlertsEnabled || false,
                        // Slack Alerts popup: the three daily alerts besides anomalies
                        eventsManagerAlertsEnabled: s.eventsManagerAlertsEnabled || false,
                        adCopyAlertsEnabled: s.adCopyAlertsEnabled || false,
                        adPerformanceAlertsEnabled: s.adPerformanceAlertsEnabled || false,
                        analyticsMode: s.analyticsMode || null,
                        conversionEvent: s.conversionEvent || null,
                        // Analytics custom data (Optimization Focus popup)
                        customDataSource: s.customDataSource?.sheetUrl ? s.customDataSource : null,
                        customMetrics: Array.isArray(s.customMetrics) ? s.customMetrics : [],
                        // Editable chart thresholds (Trending Creatives growth %, Hit Rate winner multiple)
                        analyticsThresholds: s.analyticsThresholds || null,
                        multiAdvertiserAds: s.multiAdvertiserAds ?? false,
                        defaultAdStatus: s.defaultAdStatus === "PAUSED" ? "PAUSED" : "ACTIVE",
                        customVariables: Array.isArray(s.customVariables) ? s.customVariables : [],
                        pixelTracking: s.pixelTracking || { websitePixelId: null, offlineDatasetId: null },

                    });
                }
            } catch (err) {
                if (controller.signal.aborted) return;
                console.error("Failed to fetch ad account settings:", err);
                setDocumentExists(false);
                setIsFirstEverSave(false);

            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        };

        fetchAdAccountSettings();
        return () => controller.abort();
    }, [adAccountId]);

    return {
        loading,
        settings,
        setSettings,
        documentExists,
        isFirstEverSave,
        refetchCopyTemplates,
    };
}
