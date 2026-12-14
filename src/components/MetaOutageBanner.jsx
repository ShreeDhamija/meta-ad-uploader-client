// Meta API outage notice. Set to false once Meta has recovered.
export const SHOW_META_OUTAGE_BANNER = true;

export default function MetaOutageBanner() {
  if (!SHOW_META_OUTAGE_BANNER) return null;
  return (
    <div
      role="alert"
      className="w-full shrink-0 bg-red-600 px-4 py-2 text-center text-sm font-medium text-white"
    >
      Meta is currently facing an outage, so campaigns and ad sets aren’t loading right now.
      Ads Manager, Instagram, WhatsApp etc. are down as well. The app will start working
      automatically as soon as Meta pushes a fix.
    </div>
  );
}
