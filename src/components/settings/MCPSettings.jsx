import { Fragment, useState } from "react"
import PropTypes from "prop-types"
import { BarChart3, Check, Copy, LayoutDashboard, Link2, MessageCircle, Rocket } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

import ClaudeIcon from "@/assets/MCP/claude icon.png"
import ChatGPTIcon from "@/assets/MCP/chat gpt icon.png"
import ClaudeStep1 from "@/assets/MCP/Claude Step 1.webp"
import ClaudeStep2 from "@/assets/MCP/Claude Step 2-1.webp"
import ChatGPTStep1 from "@/assets/MCP/ChatGPT Step 1.webp"
// ChatGPT's "Connect to a custom MCP" screen (the file is named Claude Step 2).
import ChatGPTStep2 from "@/assets/MCP/Claude Step 2.webp"
import GrokIcon from "@/assets/MCP/grok.png"
import GrokStep1 from "@/assets/MCP/GrokStep1.png"
import GrokStep2 from "@/assets/MCP/GrokStep2.png"

const MCP_URL = "https://api.withblip.com/mcp"

const APPS = {
    claude: {
        label: "Claude",
        icon: ClaudeIcon,
        steps: [
            "In Claude, open Settings → Connectors and click Add → Add custom connector.",
            "Name it Blip, paste your MCP URL and click Continue.",
            "Click Connect, sign in to Blip and click Authorize MCP Access to approve the app.",
        ],
        screenshots: [ClaudeStep1, ClaudeStep2],
    },
    chatgpt: {
        label: "ChatGPT",
        icon: ChatGPTIcon,
        steps: [
            "In ChatGPT, open Settings → Plugins → MCPs and click Add.",
            "Name it Blip, choose Streamable HTTP, paste your MCP URL and save.",
            "Click Authenticate next to Blip, sign in to Blip and click Authorize MCP Access to approve the app.",
        ],
        screenshots: [ChatGPTStep1, ChatGPTStep2],
    },
    grok: {
        label: "Grok",
        icon: GrokIcon,
        steps: [
            "In Grok, click the Connect apps icon at the bottom left, then scroll to the bottom and choose Add a custom connector.",
            "Name it Blip, choose Remote HTTPS, paste your MCP URL as the Server URL and click Add plugin.",
            "Sign in to Blip when asked and click Authorize MCP Access to approve the app.",
        ],
        screenshots: [GrokStep1, GrokStep2],
    },
}

const PROMPTS = [
    {
        title: "Launch ads",
        icon: Rocket,
        prompts: [
            "Launch the images in this folder as paused ads in my Prospecting ad set.",
            "Group these files by aspect ratio and launch them as placement-customized ads.",
            "Create a carousel ad from these 4 images with a headline for each card.",
            "Launch ads from this Google Drive folder: <link>",
            "Launch the ads in this CSV.",
            "Launch these as partnership ads with @creator in a new ad set based on Prospecting, scheduled for tomorrow 9am.",
        ],
        tip: "Google Drive files and folders must be shared as \"Anyone with the link\". CSVs use Blip's CSV template.",
    },
    {
        title: "Analytics",
        icon: BarChart3,
        prompts: [
            "Show my account overview for the last 14 days.",
            "Give me budget recommendations and apply the top two.",
            "Which ads are performing poorly? Pause them.",
            "What creatives are trending this week?",
            "How did my campaigns do last week vs the week before? Show the weekly CPA chart.",
            "How are the ad sets in my Prospecting campaign doing this month?",
            "Give me an account summary for this week.",
            "Run an audit and a diagnostic report on my ad account.",
        ],
        tip: "Analytics use your saved CPA/ROAS settings. If they're missing, Blip will ask for them in chat.",
    },
]

// A Claude artifact that calls Blip each time it's opened, so it never needs re-running.
const LIVE_DASHBOARD_PROMPT = `Build me a live Blip dashboard artifact for my [ad account name] ad account. It should call the Blip connector itself every time I open it (don't paste data into it), so it's always current.

Sections:
1. KPI cards from get_account_overview (last 7 days): spend, conversions, CPA or ROAS, CTR and CPM, each with the % change vs the previous 7 days.
2. A line chart of weekly CPA by campaign from get_performance (last 30 days), with a table of each campaign's spend, conversions and CPA vs the previous period.
3. Top ads from get_top_ads and trending creatives from get_trending_creatives, each linked to its Facebook post.
4. Ads to pause from get_poor_performing_ads.

Style it like a clean analytics app: white rounded cards on a light grey background, blue accents, small grey labels. Show when each section last updated, and if one section fails, keep the others working.`

function CopyButton({ text, label, className }) {
    const [copied, setCopied] = useState(false)
    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(text)
            setCopied(true)
            toast.success(`${label} copied`)
            setTimeout(() => setCopied(false), 2000)
        } catch {
            toast.error(`Couldn't copy ${label.toLowerCase()}`)
        }
    }
    return (
        <button
            type="button"
            onClick={handleCopy}
            aria-label={`Copy ${label.toLowerCase()}`}
            className={cn("inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-gray-500 transition hover:bg-gray-100 hover:text-gray-900", className)}
        >
            {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
        </button>
    )
}

CopyButton.propTypes = {
    text: PropTypes.string.isRequired,
    label: PropTypes.string.isRequired,
    className: PropTypes.string,
}

function SectionHeader({ icon: Icon, title, description }) {
    return (
        <div className="space-y-2">
            <div className="flex items-center gap-2">
                <Icon className="w-4 h-4 text-gray-500" />
                <span className="text-sm font-medium">{title}</span>
            </div>
            <p className="text-gray-500 text-[12px]">{description}</p>
        </div>
    )
}

SectionHeader.propTypes = {
    icon: PropTypes.elementType.isRequired,
    title: PropTypes.string.isRequired,
    description: PropTypes.string.isRequired,
}

// Live dashboard: a Claude artifact that calls Blip on every open. Dark so it stands out on the tab.
function LiveDashboardSection() {
    return (
        <div className="p-4 bg-neutral-900 rounded-2xl space-y-4 text-white">
            <div className="space-y-2">
                <div className="flex items-center gap-2">
                    <LayoutDashboard className="w-4 h-4 text-orange-500" />
                    <span className="text-sm font-medium">Live dashboard</span>
                </div>
                <p className="text-neutral-400 text-[12px]">
                    In Claude, ask for an artifact that calls Blip each time you open it. It stays current without re-running the chat, and you can pin it to your sidebar.
                </p>
            </div>
            <div className="relative rounded-2xl border border-neutral-700 bg-neutral-800">
                <div className="absolute right-1.5 top-1.5">
                    <CopyButton text={LIVE_DASHBOARD_PROMPT} label="Prompt" className="text-neutral-400 hover:bg-neutral-700 hover:text-white" />
                </div>
                <p className="whitespace-pre-line py-3 pl-4 pr-12 text-sm leading-6 text-neutral-200">{LIVE_DASHBOARD_PROMPT}</p>
            </div>
            <p className="text-neutral-400 text-[12px]">
                Replace [ad account name] with your account. Any Blip report can be its own section: add audience breakdown, budget recommendations, account structure or rejected ads, or drop the ones you don&apos;t need. Claude asks once to let the artifact use Blip.
            </p>
        </div>
    )
}

export default function MCPSettings() {
    const [app, setApp] = useState("claude")
    const selected = APPS[app]

    return (
        <div className="space-y-6 w-full max-w-3xl">
            {/* MCP URL */}
            <div className="p-4 bg-[#f5f5f5] rounded-2xl space-y-4">
                <SectionHeader
                    icon={Link2}
                    title="Your Blip MCP URL"
                    description="Add this URL to Claude, ChatGPT or Grok to launch ads and view analytics from chat."
                />
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-gray-300 bg-white shadow pl-4 pr-1.5 py-1.5">
                    <span className="truncate font-mono text-sm text-gray-900">{MCP_URL}</span>
                    <CopyButton text={MCP_URL} label="MCP URL" />
                </div>
            </div>

            {/* Connect */}
            <div className="p-4 bg-[#f5f5f5] rounded-2xl space-y-4">
                <SectionHeader
                    icon={MessageCircle}
                    title="Connect your chat app"
                    description="It takes a minute. You'll approve Blip's access once, then Blip only creates ads or changes budgets after you confirm in chat."
                />
                <div className="flex gap-2">
                    {Object.entries(APPS).map(([key, option]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setApp(key)}
                            className={cn(
                                "flex items-center gap-2 rounded-2xl px-4 h-10 text-sm transition-all",
                                app === key
                                    ? "bg-white border border-gray-300 shadow font-semibold text-neutral-900"
                                    : "border border-transparent text-neutral-700 hover:bg-neutral-200"
                            )}
                        >
                            <img src={option.icon} alt="" className="h-5 w-5 rounded-md object-contain" />
                            {option.label}
                        </button>
                    ))}
                </div>

                <ol className="space-y-3">
                    {selected.steps.map((step, index) => (
                        <li key={step} className="flex items-start gap-3 text-sm leading-6 text-gray-700">
                            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-500 text-xs font-semibold text-white">
                                {index + 1}
                            </span>
                            <span>{step}</span>
                        </li>
                    ))}
                </ol>

                <div className="space-y-3">
                    {selected.screenshots.map((image, index) => (
                        <a
                            key={image}
                            href={image}
                            target="_blank"
                            rel="noreferrer"
                            className="group block overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition hover:border-orange-300"
                        >
                            <img
                                src={image}
                                alt={`${selected.label} step ${index + 1}`}
                                className="h-auto w-full"
                            />
                            <span className="block px-3 py-2 text-xs font-medium text-gray-600">Step {index + 1}</span>
                        </a>
                    ))}
                </div>

                <p className="text-gray-500 text-[12px]">
                    Your chat app may ask before Blip runs a tool. Choose Always allow so it doesn&apos;t ask every time.
                </p>
            </div>

            {/* Example prompts */}
            {PROMPTS.map((group) => (
                <Fragment key={group.title}>
                    {group.title === "Analytics" && <LiveDashboardSection />}
                    <div className="p-4 bg-[#f5f5f5] rounded-2xl space-y-4">
                        <SectionHeader icon={group.icon} title={group.title} description={group.tip} />
                        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6 text-gray-700">
                            {group.prompts.map((prompt) => (
                                <li key={prompt}>&ldquo;{prompt}&rdquo;</li>
                            ))}
                        </ul>
                    </div>
                </Fragment>
            ))}
        </div>
    )
}
