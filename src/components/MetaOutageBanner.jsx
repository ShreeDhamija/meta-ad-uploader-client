// Meta API outage notice. Set to false once Meta has recovered.
export const SHOW_META_OUTAGE_BANNER = true;

export default function MetaOutageBanner() {
  if (!SHOW_META_OUTAGE_BANNER) return null;
  return (
    <div
      role="alert"
      className="w-full shrink-0 bg-red-600 px-4 py-2 text-center text-sm font-medium text-white"
    >
      Meta’s API is currently experiencing an outage, so campaigns and ad sets won’t load right now.
      We’re constantly checking for updates and will restore everything as soon as Meta is back.
    </div>
  );
}
