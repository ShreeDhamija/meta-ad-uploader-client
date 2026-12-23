// A script or a video brief built on one of the brand's own video ads: the ad
// panel's "Script" and "Brief" buttons and the "Script" button on the Top
// performers cards all start here, so they ask the same questions
// (GenerateInputsDialog) and send the same request.
import { useState } from "react";
import { toast } from "@/components/ui/toast";
import { creativeApi } from "@/lib/creativeApi";
import GenerateInputsDialog from "./GenerateInputsDialog";
import { useJobs } from "./JobsContext";
import { setOnly } from "./brief-inputs";

/** A script or brief needs a video ad the analysis has read; an ad with no voice (no transcript) counts too. */
export const canWriteFromAd = (ad) => Boolean(ad?.id && String(ad.mediaType || "").toLowerCase() === "video" && ad.primaryAngle);

const WORDING = {
  script: { title: "Script from this ad", label: "Script from an ad", started: "Writing a script from this ad. It'll be in Generate → Briefs." },
  video: { title: "Video brief from this ad", label: "Video brief from an ad", started: "Writing a video brief from this ad. It'll be in Generate → Briefs." },
};

/**
 * `ask(ad, "script" | "video")` opens the popup; confirming it starts the job.
 * Render `dialog` once. `busy` is { adId, kind } while a job is being started.
 */
export function useGenerateFromOwnAd(productId) {
  const { track } = useJobs();
  const [busy, setBusy] = useState(null);
  const [asking, setAsking] = useState(null); // { ad, kind }

  const run = async (ad, kind, inputs = {}) => {
    setBusy({ adId: ad.id, kind });
    try {
      const { jobId } = await creativeApi.generateConceptBrief({ productId, format: kind, count: 1, referenceAdId: ad.id, source: "insights", ...setOnly(inputs) });
      track(jobId, { kind: "generate_brief", productId, label: WORDING[kind].label });
      toast.success(WORDING[kind].started);
    } catch (error) {
      toast.error(error.message || "Couldn't start that");
    } finally {
      setBusy(null);
    }
  };

  const ask = (ad, kind = "script") => { if (productId && canWriteFromAd(ad) && !busy) setAsking({ ad, kind }); };
  const dialog = (
    <GenerateInputsDialog
      request={asking ? { title: WORDING[asking.kind].title, kind: asking.kind, referenceAdId: asking.ad.id, basedOn: asking.ad.adName || undefined, sourcePersona: asking.ad.persona || "" } : null}
      productId={productId}
      onClose={() => setAsking(null)}
      onConfirm={(inputs) => { const { ad, kind } = asking; setAsking(null); run(ad, kind, inputs); }}
    />
  );
  return { ask, busy, dialog };
}
