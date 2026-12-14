"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import GiftIcon from "@/assets/gift.webp"
import ProPlanImage from "@/assets/Pro.webp"
import LightPlanImage from "@/assets/icons/zap.webp"
import StarterPlanImage from "@/assets/icons/star.webp"
import CheckCircleIcon from "@/assets/icons/check-circle.svg?react"
import BillingCheckIcon from "@/assets/icons/Billing/Check.svg?react"
import BillingCalendarIcon from "@/assets/icons/Billing/Calendar.svg?react"
import BillingAlertIcon from "@/assets/icons/Billing/Alert.svg?react"
import BillingSwitchIcon from "@/assets/icons/Billing/Switch.svg?react"
import BillingCancelIcon from "@/assets/icons/Billing/Cancel.svg?react"
import BillingInvoiceIcon from "@/assets/icons/Billing/Frame.svg?react"
import MailIcon from "@/assets/icons/mail.svg?react"
import { Copy, CreditCard } from "lucide-react"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogOverlay,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import useSubscription from "@/lib/useSubscriptionSettings"
import PropTypes from "prop-types"
import { getPlanAccountLimit, normalizeCheckoutPlanType, RESELECT_ACCOUNTS_STORAGE_KEY } from "@/lib/accountSelection"

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://api.withblip.com"
const PLANS = [
    {
        key: "agency",
        matchKeys: ["agency", "pro"],
        shortLabel: "PRO",
        name: "Blip Pro",
        planPhrase: "pro",
        accountLine: "Unlimited Ad Accounts",
        price: 370,
        image: ProPlanImage,
        buttonClass: "bg-[#02EE39] text-[#005814] hover:bg-[#19F64A]",
    },
    {
        key: "brand",
        matchKeys: ["brand"],
        shortLabel: "LIGHT",
        name: "Blip Light",
        planPhrase: "light",
        accountLine: "Up to 5 Ad Accounts",
        price: 199,
        image: LightPlanImage,
        buttonClass: "bg-[#5B55FF] text-white hover:bg-[#645BFF]",
    },
    {
        key: "starter",
        matchKeys: ["starter"],
        shortLabel: "STARTER",
        name: "Blip Starter",
        planPhrase: "starter",
        accountLine: "1 Ad Account",
        price: 49,
        image: StarterPlanImage,
        buttonClass: "bg-[#FFD21F] text-[#644F00] hover:bg-[#FFD21F]",
    },
]

const CANCEL_REASONS = [
    { id: "no_longer_need", label: "I no longer need to launch ads for my brand" },
    { id: "not_media_buyer", label: "I am no longer the media buyer for the brand/agency" },
    { id: "price", label: "Price" },
    { id: "buggy", label: "Buggy experience" },
    { id: "competitor", label: "Switching to a competitor" },
    { id: "other", label: "Other" },
]

const COMPETITORS = ["AdManage", "AdNova", "RapidAds", "AdsUploader", "Pipeboard/MCP", "Other"]

// Server copies details into Stripe metadata, which rejects values over 500 characters
const CANCEL_DETAILS_MAX_LENGTH = 500

const cancelTextareaClass = "w-full resize-none rounded-2xl border border-gray-300 bg-white p-3 text-sm shadow focus:border-zinc-800 focus:outline-none"

// Smoothly expands/collapses its children via a grid-rows transition. Stays mounted so it can animate closed.
// eslint-disable-next-line react/prop-types
function ExpandablePanel({ open, children }) {
    return (
        <div
            className={`grid transition-[grid-template-rows,opacity,visibility] duration-300 ease-out ${open
                ? "visible grid-rows-[1fr] opacity-100"
                : "invisible grid-rows-[0fr] opacity-0"
                }`}
            onTransitionEnd={(e) => {
                if (open && e.target === e.currentTarget && e.propertyName === "grid-template-rows") {
                    e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" })
                }
            }}
        >
            <div className="min-h-0 overflow-hidden">
                <div className="space-y-2 px-1 pb-1 pt-2">{children}</div>
            </div>
        </div>
    )
}

const commonFeatureLines = [
    "Unlimited Ads",
    "Instant Setting Sync",
    "Access to Analytics",
    "Unlimited Team Seats",
]

const planActionButtonClass = "border border-[#6C3403] bg-[#FFBE85] text-[#6C3403] shadow-[0_2px_2px_rgba(0,0,0,0.2)] hover:bg-[#FFBE85] hover:text-[#6C3403]"

function formatPlanPrice(price) {
    return `$${price}/month`
}

function getPlanMeta(planType) {
    return PLANS.find((plan) => plan.matchKeys.includes(planType))
}

export default function BillingSettings({ platform = "meta" }) {
    const [showCancelDialog, setShowCancelDialog] = useState(false)
    const {
        loading,
        subscriptionData,
        refreshSubscriptionData,
        isTrialExpired,
        isPaidSubscriber,
        isPastDue,
    } = useSubscription()

    const [cancelReason, setCancelReason] = useState(null)
    const [cancelOtherText, setCancelOtherText] = useState("")
    const [cancelPriceText, setCancelPriceText] = useState("")
    const [cancelCompetitors, setCancelCompetitors] = useState([])
    const [cancelCompetitorText, setCancelCompetitorText] = useState("")
    // Height of the reasons list locked on open, so expanding details scrolls inside it instead of growing the popup
    const [reasonsListHeight, setReasonsListHeight] = useState(null)
    const reasonsListRef = useRef(null)
    const [submittingCancel, setSubmittingCancel] = useState(false)
    const [showPlanSelector, setShowPlanSelector] = useState(false)
    const [showChangePlanDialog, setShowChangePlanDialog] = useState(false)
    const [pendingPlanChange, setPendingPlanChange] = useState(null)
    const [changingPlanType, setChangingPlanType] = useState(null)
    const [checkoutLoadingPlan, setCheckoutLoadingPlan] = useState(null)
    const [portalLoading, setPortalLoading] = useState(false)
    const [reactivating, setReactivating] = useState(false)
    const [updatingPayment, setUpdatingPayment] = useState(false)

    const hasUsedRetentionDiscount = subscriptionData?.hasUsedRetentionDiscount || false
    // Members the team owner gave "Handle Billing" get the full billing page.
    // Older API responses without the flag fall back to the owner check.
    const canManageBilling = subscriptionData.canManageBilling ?? (!subscriptionData.teamId || subscriptionData.isTeamOwner)
    const isTeamMember = subscriptionData.teamId && !canManageBilling
    const hasPaidPlan = isPaidSubscriber() || isPastDue()
    const currentPlan = hasPaidPlan
        ? (getPlanMeta(subscriptionData.planType) || PLANS[0])
        : null

    const handleCopySupportEmail = async () => {
        try {
            await navigator.clipboard.writeText("shree@withblip.com")
            toast.success("Email copied")
        } catch {
            toast.error("Couldn't copy email")
        }
    }

    useEffect(() => {
        const urlParams = new URLSearchParams(window.location.search)
        const sessionId = urlParams.get("session_id")
        if (!sessionId) return

        fetch(`${API_BASE_URL}/api/stripe/session/${encodeURIComponent(sessionId)}`, {
            credentials: "include",
        })
            .then(async (res) => {
                if (!res.ok) {
                    const text = await res.text()
                    throw new Error(text || `Session fetch failed: ${res.status}`)
                }

                const data = await res.json()
                window.dispatchEvent(new CustomEvent("subscriptionUpdated", {
                    detail: { planType: normalizeCheckoutPlanType(data.planType) },
                }))
                if (data.amount_total) {
                    window.dataLayer = window.dataLayer || []
                    window.dataLayer.push({
                        event: "purchase",
                        value: data.amount_total,
                        customer_name: data.customer_name,
                        customer_email: data.customer_email,
                    })
                }

                const url = new URL(window.location.href)
                if (url.searchParams.has("session_id")) {
                    url.searchParams.delete("session_id")
                    window.history.replaceState({}, "", url)
                }
            })
            .catch((err) => {
                console.error("[Billing] Error fetching Stripe session:", err)
            })
    }, [])

    const handleCheckout = async (planKey) => {
        setCheckoutLoadingPlan(planKey)
        try {
            const referral = window.Rewardful?.referral
            const response = await fetch(`${API_BASE_URL}/api/stripe/create-checkout-session`, {
                method: "POST",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    planType: planKey,
                    referral,
                    returnPlatform: platform,
                }),
            })

            const { url, error } = await response.json()
            if (!response.ok || !url) {
                toast.error(error || "Failed to start upgrade process")
                setCheckoutLoadingPlan(null)
                return
            }
            window.location.href = url
        } catch {
            toast.error("Failed to start upgrade process")
            setCheckoutLoadingPlan(null)
        }
    }

    const handleViewInvoices = async () => {
        setPortalLoading(true)
        try {
            const response = await fetch(`${API_BASE_URL}/api/stripe/customer-portal`, {
                method: "POST",
                credentials: "include",
            })

            if (response.ok) {
                const { url } = await response.json()
                window.open(url, "_blank")
            } else {
                const error = await response.json()
                toast.error(error.message || "Failed to access customer portal")
            }
        } catch {
            toast.error("Failed to access customer portal")
        } finally {
            setPortalLoading(false)
        }
    }

    const handleUpdatePayment = async () => {
        setUpdatingPayment(true)
        try {
            const response = await fetch(`${API_BASE_URL}/api/stripe/customer-portal`, {
                method: "POST",
                credentials: "include",
            })
            if (response.ok) {
                const { url } = await response.json()
                window.open(url, "_blank")
            } else {
                const error = await response.json()
                toast.error(error.message || "Failed to open payment update")
            }
        } catch {
            toast.error("Failed to open payment update")
        } finally {
            setUpdatingPayment(false)
        }
    }

    const handleReactivate = async () => {
        setReactivating(true)
        try {
            const response = await fetch(`${API_BASE_URL}/api/stripe/reactivate-subscription`, {
                method: "POST",
                credentials: "include",
            })

            if (response.ok) {
                toast.success("Subscription reactivated successfully!")
                refreshSubscriptionData()
            } else {
                const error = await response.json()
                toast.error(error.message || "Failed to reactivate subscription")
            }
        } catch {
            toast.error("Failed to reactivate subscription")
        } finally {
            setReactivating(false)
        }
    }

    const handleChangePlanClick = (newPlanType) => {
        const currentPlanKey = currentPlan.key
        if (newPlanType === currentPlanKey) return
        setPendingPlanChange(newPlanType)
        setShowChangePlanDialog(true)
    }

    const confirmChangePlan = async () => {
        if (!pendingPlanChange) return

        setShowChangePlanDialog(false)
        setChangingPlanType(pendingPlanChange)

        try {
            const response = await fetch(`${API_BASE_URL}/api/stripe/change-plan`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ newPlanType: pendingPlanChange }),
            })

            const data = await response.json()
            if (data.success) {
                if (Number.isFinite(getPlanAccountLimit(normalizeCheckoutPlanType(data.newPlanType || pendingPlanChange)))) {
                    try {
                        sessionStorage.setItem(RESELECT_ACCOUNTS_STORAGE_KEY, "1")
                    } catch {
                        // Storage unavailable: the popup just won't reopen automatically.
                    }
                }
                toast.success(`Plan changed to ${getPlanMeta(pendingPlanChange).name}. Reloading...`)
                setTimeout(() => {
                    window.location.reload()
                }, 1200)
            } else {
                toast.error(data.error || "Failed to change plan")
            }
        } catch (error) {
            console.error("Error changing plan:", error)
            toast.error("Failed to change plan")
        } finally {
            setChangingPlanType(null)
            setPendingPlanChange(null)
        }
    }

    const resetCancelForm = () => {
        setCancelReason(null)
        setCancelOtherText("")
        setCancelPriceText("")
        setCancelCompetitors([])
        setCancelCompetitorText("")
    }

    // Re-measure on every open from the reason rows alone, so an answer box left open (or still closing)
    // can't inflate the lock. Waits a frame because the dialog portal mounts its content after this effect.
    useEffect(() => {
        if (!showCancelDialog) return
        const frame = requestAnimationFrame(() => {
            const rows = [...(reasonsListRef.current?.children || [])]
            if (!rows.length) return
            const gap = rows.length > 1 ? parseFloat(getComputedStyle(rows[1]).marginTop) || 0 : 0
            setReasonsListHeight(rows.reduce((sum, row) => sum + (row.firstElementChild?.offsetHeight || 0), 0) + gap * (rows.length - 1))
        })
        return () => cancelAnimationFrame(frame)
    }, [showCancelDialog])

    const toggleCancelCompetitor = (competitor) => {
        setCancelCompetitors((prev) => (
            prev.includes(competitor) ? prev.filter((c) => c !== competitor) : [...prev, competitor]
        ))
    }

    // Competitors go into details too, since the server only stores reason + details
    const competitorsPrefix = cancelCompetitors.length ? `Switching to: ${cancelCompetitors.join(", ")}\n` : ""

    // Only what the user typed; the reason id itself says which option they picked
    const getReasonDetails = () => {
        if (cancelReason === "other") return cancelOtherText.trim()
        if (cancelReason === "price") return cancelPriceText.trim()
        if (cancelReason === "competitor") return `${competitorsPrefix}${cancelCompetitorText.trim()}`.trim()
        return ""
    }

    const getReasonPayload = () => ({
        reason: cancelReason,
        details: getReasonDetails().slice(0, CANCEL_DETAILS_MAX_LENGTH),
    })

    // Other and competitor need a written answer before the cancel button unlocks
    const cancelBlockedMessage = !cancelReason
        ? "Pick a reason to cancel"
        : cancelReason === "other" && !cancelOtherText.trim()
            ? "Tell us why to cancel"
            : cancelReason === "competitor" && !cancelCompetitorText.trim()
                ? "Tell us why you're switching to cancel"
                : null

    const confirmCancel = async () => {
        if (cancelBlockedMessage) {
            toast.error(cancelBlockedMessage)
            return
        }

        setSubmittingCancel(true)
        try {
            const response = await fetch(`${API_BASE_URL}/api/stripe/cancel-subscription`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(getReasonPayload()),
            })

            if (response.ok) {
                toast.success("Subscription will cancel at the end of your billing period")
                refreshSubscriptionData()
                setShowCancelDialog(false)
                resetCancelForm()
            } else {
                toast.error("Failed to cancel subscription")
            }
        } catch {
            toast.error("Failed to cancel subscription")
        } finally {
            setSubmittingCancel(false)
        }
    }

    const claimRetentionDiscount = async () => {
        setSubmittingCancel(true)
        try {
            const response = await fetch(`${API_BASE_URL}/api/stripe/apply-retention-discount`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(getReasonPayload()),
            })

            if (response.ok) {
                toast.success("75% off applied to your next invoice!")
                refreshSubscriptionData()
                setShowCancelDialog(false)
                resetCancelForm()
            } else {
                const err = await response.json()
                toast.error(err.error || "Failed to apply discount")
            }
        } catch {
            toast.error("Failed to apply discount")
        } finally {
            setSubmittingCancel(false)
        }
    }

    if (loading) {
        return (
            <div className="space-y-6">
                <div className="animate-pulse space-y-4">
                    <div className="h-16 rounded-[24px] bg-gray-200" />
                    <div className="h-12 rounded-[20px] bg-gray-200" />
                    <div className="h-12 rounded-[20px] bg-gray-200" />
                    <div className="h-12 rounded-[20px] bg-gray-200" />
                </div>
            </div>
        )
    }

    const cancelDate = subscriptionData?.willCancelAt ? new Date(subscriptionData.willCancelAt) : null
    const hasScheduledCancellation = Boolean(cancelDate && cancelDate > new Date())

    const statusConfig = isPastDue()
        ? {
            containerClass: "border border-[#F5BE9A] bg-[#FFD1AD]",
            titleClass: "text-[#B42318]",
            messageClass: "text-[#D92D20]",
            chipClass: "text-[#C1121F]",
            dotClass: "bg-[#D00000]",
            icon: BillingAlertIcon,
            label: "PAYMENT FAILED",
            message: "Your last payment didn't go through. Update your payment details below to restore access.",
        }
        : isPaidSubscriber()
        ? {
            containerClass: "border border-[#CFEFBF] bg-[#E2FFC8]",
            titleClass: "text-[#0F5132]",
            messageClass: "text-[#2A6B43]",
            chipClass: "text-[#15803D]",
            dotClass: "bg-[#15803D]",
            icon: BillingCheckIcon,
            label: currentPlan.shortLabel,
            message: hasScheduledCancellation
                ? `Your subscription stays active until ${cancelDate.toLocaleDateString()}.`
                : `You're currently subscribed to the ${currentPlan.planPhrase} plan!`,
        }
        : isTrialExpired()
            ? {
                containerClass: "border border-[#F5BE9A] bg-[#FFD1AD]",
                titleClass: "text-[#B42318]",
                messageClass: "text-[#D92D20]",
                chipClass: "text-[#C1121F]",
                dotClass: "bg-[#D00000]",
                icon: BillingAlertIcon,
                label: "TRIAL EXPIRED",
                message: "Your trial has expired! Subscribe below to continue launching Ads",
            }
            : {
                containerClass: "border border-[#C5DFFF] bg-[#D8EDFF]",
                titleClass: "text-[#1D4ED8]",
                messageClass: "text-[#295BDE]",
                chipClass: "text-[#1D4ED8]",
                dotClass: "bg-[#2155FF]",
                icon: BillingCalendarIcon,
                label: "FREE TRIAL",
                message: `You're currently on the free trial. You have ${subscriptionData.trialDaysLeft} day${subscriptionData.trialDaysLeft === 1 ? "" : "s"} remaining`,
            }

    const StatusIcon = statusConfig.icon

    return (
        <div className="space-y-6">
            {!isTeamMember && (
                <>
                    <div className={`rounded-[24px] px-5 py-4 pb-5 ${statusConfig.containerClass}`}>
                        <div className="flex items-start justify-between gap-4">
                            <div className="space-y-2">
                                <p className={`text-[16px] font-semibold ${statusConfig.titleClass}`}>Your Current Plan</p>
                                <div className="flex items-center gap-2">
                                    <StatusIcon className="h-5 w-5 flex-shrink-0" />
                                    <p className={`text-sm font-medium ${statusConfig.messageClass}`}>{statusConfig.message}</p>
                                </div>
                            </div>
                            <div className={`flex items-center gap-2 pt-0.5 text-sm font-semibold ${statusConfig.chipClass}`}>
                                <span className={`h-2.5 w-2.5 rounded-full ${statusConfig.dotClass}`} />
                                <span>{statusConfig.label}</span>
                            </div>
                        </div>
                    </div>

                    {isPastDue() && (
                        <div className="flex flex-col gap-3">
                            <Button
                                onClick={handleUpdatePayment}
                                disabled={updatingPayment}
                                className="h-[52px] w-full rounded-[20px] bg-[#F00D55] text-white shadow-none hover:bg-[#F00D55] hover:text-white"
                            >
                                <CreditCard className="h-5 w-5" />
                                {updatingPayment ? "Opening..." : "Update Payment Details"}
                            </Button>
                            <Button
                                onClick={handleViewInvoices}
                                disabled={portalLoading}
                                variant="outline"
                                className="h-[52px] w-full rounded-[20px] border border-black bg-white text-black shadow-none hover:bg-white hover:text-black"
                            >
                                <BillingInvoiceIcon className="h-5 w-5" />
                                {portalLoading ? "Opening Invoices..." : "View Invoices"}
                            </Button>
                            <Button
                                onClick={() => setShowPlanSelector((current) => !current)}
                                className="h-[52px] w-full rounded-[20px] bg-[#27272A] text-white shadow-none hover:bg-[#27272A] hover:text-white"
                            >
                                <BillingSwitchIcon className="h-5 w-5" />
                                {showPlanSelector ? "Hide Plans" : "Switch Plans"}
                            </Button>

                            <div
                                className={`overflow-hidden grid transition-all duration-500 ease-in-out ${showPlanSelector
                                    ? "grid-rows-[1fr] opacity-100"
                                    : "grid-rows-[0fr] opacity-0"
                                    }`}
                            >
                                <div className="overflow-hidden">
                                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                        {PLANS.map((plan) => {
                                            const isCurrentPlan = currentPlan?.key === plan.key
                                            const isCardLoading = checkoutLoadingPlan === plan.key || changingPlanType === plan.key
                                            const buttonLabel = isCurrentPlan
                                                ? "Current Plan"
                                                : isCardLoading
                                                    ? "Switching..."
                                                    : "Switch Plan"

                                            return (
                                                <div
                                                    key={plan.key}
                                                    className="flex min-h-[438px] flex-col overflow-hidden rounded-[22px] border border-black/50 bg-[#FFFBF5]"
                                                >
                                                    <div className="bg-[#250900] px-4 pb-4 pt-3 text-white">
                                                        <div className="flex items-center gap-2">
                                                            <img src={plan.image} alt={plan.name} className="h-7 w-7 object-contain" />
                                                            <p className="billing-plan-display text-[18px] font-semibold">{plan.name}</p>
                                                        </div>
                                                        <div className="mt-2 flex items-end gap-1">
                                                            <p className="billing-price-display text-[32px] leading-none">
                                                                ${plan.price}
                                                            </p>
                                                            <span className="billing-plan-display pb-[1px] text-[14px] font-medium text-white/85">
                                                                / month
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div className="flex flex-1 flex-col bg-[#FFFBF5] px-4 py-3">
                                                        <div className="space-y-5">
                                                            {[plan.accountLine, ...commonFeatureLines].map((feature, index) => (
                                                                <div key={feature} className="flex items-start gap-1.5">
                                                                    <CheckCircleIcon className="mt-0.5 h-[18px] w-[18px] flex-shrink-0 text-[#330C00]" />
                                                                    <span className={`text-[14px] text-[#330C00] ${index === 0 ? "font-semibold" : "font-normal"}`}>
                                                                        {feature}
                                                                    </span>
                                                                </div>
                                                            ))}
                                                        </div>

                                                        <Button
                                                            onClick={() => {
                                                                if (!isCurrentPlan) handleChangePlanClick(plan.key)
                                                            }}
                                                            disabled={isCurrentPlan || isCardLoading}
                                                            className={`mt-auto h-[46px] rounded-full px-3 text-[16px] font-bold ${isCurrentPlan
                                                                ? "bg-[#E8E8EA] text-[#6A6A70] shadow-none hover:bg-[#E8E8EA] hover:text-[#6A6A70]"
                                                                : planActionButtonClass
                                                                }`}
                                                        >
                                                            <span>{buttonLabel}</span>
                                                        </Button>
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {isPaidSubscriber() && (
                        <div className="flex flex-col gap-3">
                            {hasScheduledCancellation ? (
                                <Button
                                    onClick={handleReactivate}
                                    disabled={reactivating}
                                    className="h-[52px] w-full rounded-[20px] bg-[#27272A] text-white shadow-none hover:bg-[#27272A] hover:text-white"
                                >
                                    {reactivating ? "Reactivating..." : "Reactivate Subscription"}
                                </Button>
                            ) : (
                                <>
                                    <Button
                                        onClick={() => setShowCancelDialog(true)}
                                        className="h-[52px] w-full rounded-[20px] bg-[#F00D55] text-white shadow-none hover:bg-[#F00D55] hover:text-white"
                                    >
                                        <BillingCancelIcon className="h-5 w-5" />
                                        Cancel Subscription
                                    </Button>
                                </>
                            )}
                            <Button
                                onClick={handleViewInvoices}
                                disabled={portalLoading}
                                variant="outline"
                                className="h-[52px] w-full rounded-[20px] border border-black bg-white text-black shadow-none hover:bg-white hover:text-black"
                            >
                                <BillingInvoiceIcon className="h-5 w-5" />
                                {portalLoading ? "Opening Invoices..." : "View Invoices"}
                            </Button>
                            <Button
                                onClick={handleUpdatePayment}
                                disabled={updatingPayment}
                                className="h-[52px] w-full rounded-[20px] bg-blue-600 text-white shadow-none hover:bg-blue-700 hover:text-white"
                            >
                                <CreditCard className="h-5 w-5" />
                                {updatingPayment ? "Opening..." : "Update Payment Details"}
                            </Button>
                            {!hasScheduledCancellation && (
                                <>
                                    <Button
                                        onClick={() => setShowPlanSelector((current) => !current)}
                                        className="h-[52px] w-full rounded-[20px] bg-[#27272A] text-white shadow-none hover:bg-[#27272A] hover:text-white"
                                    >
                                        <BillingSwitchIcon className="h-5 w-5" />
                                        {showPlanSelector ? "Hide Plans" : "Change Plan"}
                                    </Button>

                                    <div
                                        className={`overflow-hidden grid transition-all duration-500 ease-in-out ${showPlanSelector
                                            ? "grid-rows-[1fr] opacity-100"
                                            : "grid-rows-[0fr] opacity-0"
                                            }`}
                                    >
                                        <div className="overflow-hidden">
                                            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                                {PLANS.map((plan) => {
                                                    const isCurrentPlan = currentPlan?.key === plan.key
                                                    const isCardLoading = checkoutLoadingPlan === plan.key || changingPlanType === plan.key
                                                    const buttonLabel = isCurrentPlan
                                                        ? "Current Plan"
                                                        : isCardLoading
                                                            ? "Switching..."
                                                            : "Switch Plan"

                                                    return (
                                                        <div
                                                            key={plan.key}
                                                            className="flex min-h-[438px] flex-col overflow-hidden rounded-[22px] border border-black/50 bg-[#FFFBF5]"
                                                        >
                                                            <div className="bg-[#250900] px-4 pb-4 pt-3 text-white">
                                                                <div className="flex items-center gap-2">
                                                                    <img src={plan.image} alt={plan.name} className="h-7 w-7 object-contain" />
                                                                    <p className="billing-plan-display text-[18px] font-semibold">{plan.name}</p>
                                                                </div>
                                                                <div className="mt-2 flex items-end gap-1">
                                                                    <p className="billing-price-display text-[32px] leading-none">
                                                                        ${plan.price}
                                                                    </p>
                                                                    <span className="billing-plan-display pb-[1px] text-[14px] font-medium text-white/85">
                                                                        / month
                                                                    </span>
                                                                </div>
                                                            </div>

                                                            <div className="flex flex-1 flex-col bg-[#FFFBF5] px-4 py-3">
                                                                <div className="space-y-5">
                                                                    {[plan.accountLine, ...commonFeatureLines].map((feature, index) => (
                                                                        <div key={feature} className="flex items-start gap-1.5">
                                                                            <CheckCircleIcon className="mt-0.5 h-[18px] w-[18px] flex-shrink-0 text-[#330C00]" />
                                                                            <span className={`text-[14px] text-[#330C00] ${index === 0 ? "font-semibold" : "font-normal"}`}>
                                                                                {feature}
                                                                            </span>
                                                                        </div>
                                                                    ))}
                                                                </div>

                                                                <Button
                                                                    onClick={() => {
                                                                        if (!isCurrentPlan) handleChangePlanClick(plan.key)
                                                                    }}
                                                                    disabled={isCurrentPlan || isCardLoading}
                                                                    className={`mt-auto h-[46px] rounded-full px-3 text-[16px] font-bold ${isCurrentPlan
                                                                        ? "bg-[#E8E8EA] text-[#6A6A70] shadow-none hover:bg-[#E8E8EA] hover:text-[#6A6A70]"
                                                                        : planActionButtonClass
                                                                        }`}
                                                                >
                                                                    <span>{buttonLabel}</span>
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {!hasPaidPlan && (
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                            {PLANS.map((plan) => {
                                const isCardLoading = checkoutLoadingPlan === plan.key || changingPlanType === plan.key
                                const buttonLabel = isCardLoading ? "Loading..." : "Subscribe"

                                return (
                                    <div
                                        key={plan.key}
                                        className="flex min-h-[438px] flex-col overflow-hidden rounded-[22px] border border-black/50 bg-[#FFFBF5]"
                                    >
                                        <div className="bg-[#250900] px-4 pb-4 pt-3 text-white">
                                            <div className="flex items-center gap-2">
                                                <img src={plan.image} alt={plan.name} className="h-7 w-7 object-contain" />
                                                <p className="billing-plan-display text-[18px] font-extrabold">{plan.name}</p>
                                            </div>
                                            <div className="mt-2 flex items-end gap-1">
                                                <p className="billing-price-display text-[32px] leading-none">
                                                    ${plan.price}
                                                </p>
                                                <span className="billing-plan-display pb-[1px] text-[14px] font-medium text-white/85">
                                                    / month
                                                </span>
                                            </div>
                                        </div>

                                        <div className="flex flex-1 flex-col bg-[#FFFBF5] px-4 py-3">
                                            <div className="space-y-5">
                                                {[plan.accountLine, ...commonFeatureLines].map((feature, index) => (
                                                    <div key={feature} className="flex items-start gap-1.5">
                                                        <CheckCircleIcon className="mt-0.5 h-[18px] w-[18px] flex-shrink-0 text-[#330C00]" />
                                                        <span className={`text-[14px] text-[#330C00] ${index === 0 ? "font-semibold" : "font-normal"}`}>
                                                            {feature}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>

                                            <Button
                                                onClick={() => handleCheckout(plan.key)}
                                                disabled={isCardLoading}
                                                className={`mt-auto h-[46px] rounded-full px-3 text-[16px] font-bold ${planActionButtonClass}`}
                                            >
                                                <span>{buttonLabel}</span>
                                            </Button>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </>
            )}

            <div className="bg-white py-2 text-left">
                <h3 className="text-[20px] font-bold leading-tight text-black">
                    Pricing doesn't fit you right?
                </h3>
                <p className="mt-2 max-w-[620px] text-[14px] leading-6 text-[#5F5F63]">
                    If you enjoy using Blip but your ad account needs don't fit any tier, reach out via chat or email{" "}
                    <span className="inline-flex items-center gap-1 font-semibold text-black">
                        shree@withblip.com
                        <button
                            type="button"
                            onClick={handleCopySupportEmail}
                            aria-label="Copy support email"
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#5F5F63] transition hover:bg-black/5 hover:text-black"
                        >
                            <Copy className="h-3.5 w-3.5" />
                        </button>
                    </span>{" "}
                    and we'll create a custom plan for you.
                </p>
            </div>

            <Button
                asChild
                className="h-[52px] w-full rounded-[20px] border border-black/10 bg-white text-black shadow-none shadow-xs hover:bg-white hover:text-black"
            >
                <a
                    href="mailto:shree@withblip.com"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <MailIcon className="h-5 w-5" />
                    Contact Us For Help
                </a>
            </Button>

            {isTeamMember && (
                <div className="rounded-[24px] border border-black/10 bg-white px-6 py-8 text-center">
                    <p className="text-base font-semibold text-black">You're part of a team plan</p>
                    <p className="mt-1 text-sm text-gray-500">Billing is managed by your team owner</p>
                </div>
            )}

            <Dialog
                open={showCancelDialog}
                onOpenChange={(open) => {
                    setShowCancelDialog(open)
                    if (!open) resetCancelForm()
                }}
            >
                <DialogOverlay className="bg-black/50 !-mt-[20px]" />
                <DialogContent disableSlide className="space-y-4 p-6 sm:max-w-[480px] !rounded-[30px]">
                    <DialogHeader className="space-y-1">
                        <DialogTitle className="text-xl">You're breaking my heart</DialogTitle>
                        <DialogDescription className="text-sm leading-relaxed">
                            I guess it&apos;s me, not you. At least tell me why.
                        </DialogDescription>
                    </DialogHeader>

                    <ScrollArea
                        style={reasonsListHeight ? { height: reasonsListHeight } : undefined}
                        className="-mx-1"
                    >
                        <div ref={reasonsListRef} className="space-y-1.5 px-1">
                            {CANCEL_REASONS.map((reason) => (
                                <div key={reason.id}>
                                    <label
                                        className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 transition ${cancelReason === reason.id
                                            ? "border-zinc-800 bg-zinc-50"
                                            : "border-gray-200 hover:border-gray-300"
                                            }`}
                                    >
                                        <input
                                            type="radio"
                                            name="cancelReason"
                                            value={reason.id}
                                            checked={cancelReason === reason.id}
                                            onChange={() => setCancelReason(reason.id)}
                                            className="accent-zinc-800"
                                        />
                                        <span className="text-sm text-gray-700">{reason.label}</span>
                                    </label>

                                    {reason.id === "price" && (
                                        <ExpandablePanel open={cancelReason === "price"}>
                                            <p className="px-1 text-xs text-gray-500">Optional</p>
                                            <textarea
                                                value={cancelPriceText}
                                                onChange={(e) => setCancelPriceText(e.target.value)}
                                                maxLength={CANCEL_DETAILS_MAX_LENGTH}
                                                placeholder="What's the maximum you are willing to pay? You can reach out to the team to work out a custom price if needed"
                                                className={cancelTextareaClass}
                                                rows={3}
                                            />
                                        </ExpandablePanel>
                                    )}

                                    {reason.id === "competitor" && (
                                        <ExpandablePanel open={cancelReason === "competitor"}>
                                            <p className="px-1 text-xs text-gray-500">Which one are you switching to? (optional)</p>
                                            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                                                {COMPETITORS.map((competitor) => (
                                                    <label
                                                        key={competitor}
                                                        className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 transition ${cancelCompetitors.includes(competitor)
                                                            ? "border-zinc-800 bg-zinc-50"
                                                            : "border-gray-200 hover:border-gray-300"
                                                            }`}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={cancelCompetitors.includes(competitor)}
                                                            onChange={() => toggleCancelCompetitor(competitor)}
                                                            className="accent-zinc-800"
                                                        />
                                                        <span className="text-sm text-gray-700">{competitor}</span>
                                                    </label>
                                                ))}
                                            </div>
                                            <p className="px-1 pt-1 text-xs text-gray-500">What are we missing? (required)</p>
                                            <textarea
                                                value={cancelCompetitorText}
                                                onChange={(e) => setCancelCompetitorText(e.target.value)}
                                                maxLength={CANCEL_DETAILS_MAX_LENGTH - competitorsPrefix.length}
                                                placeholder="Nothing has broken my heart more than this moment 💔💔💔. If Blip has ever helped you save time from the drudgery of ads manager, I would love to know what features we're lacking that caused you to switch. Won't try to keep you back but it will help us improve the product"
                                                className={cancelTextareaClass}
                                                rows={5}
                                            />
                                        </ExpandablePanel>
                                    )}

                                    {reason.id === "other" && (
                                        <ExpandablePanel open={cancelReason === "other"}>
                                            <textarea
                                                value={cancelOtherText}
                                                onChange={(e) => setCancelOtherText(e.target.value)}
                                                maxLength={CANCEL_DETAILS_MAX_LENGTH}
                                                placeholder="Tell us why you're leaving (required)"
                                                className={cancelTextareaClass}
                                                rows={2}
                                            />
                                        </ExpandablePanel>
                                    )}
                                </div>
                            ))}
                        </div>
                    </ScrollArea>

                    {!hasUsedRetentionDiscount && (
                        <div className="flex items-center gap-3 rounded-2xl bg-zinc-900 p-4">
                            <img src={GiftIcon} className="h-10 w-10 flex-shrink-0" alt="" />
                            <div className="space-y-0.5">
                                <p className="text-base font-bold leading-tight text-white">
                                    Wait! Get 75% off your next month
                                </p>
                                <p className="text-xs leading-snug text-gray-300">
                                    Stay with us and we&apos;ll automatically apply a 75% discount to your next invoice. One-time offer.
                                </p>
                            </div>
                        </div>
                    )}

                    <div className="flex flex-col gap-2 pt-1">
                        {!hasUsedRetentionDiscount && (
                            <Button
                                onClick={claimRetentionDiscount}
                                disabled={submittingCancel}
                                className="h-12 w-full rounded-2xl bg-blue-600 text-white hover:bg-blue-700"
                            >
                                Claim 75% off and keep subscription
                            </Button>
                        )}
                        <div className="flex w-full gap-2">
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setShowCancelDialog(false)
                                    resetCancelForm()
                                }}
                                disabled={submittingCancel}
                                className="h-11 flex-1 rounded-2xl"
                            >
                                Keep subscription
                            </Button>
                            <TooltipProvider delayDuration={0}>
                                <Tooltip open={cancelBlockedMessage ? undefined : false}>
                                    {/* Disabled buttons swallow hover, so the tooltip hangs off a wrapper */}
                                    <TooltipTrigger asChild>
                                        <span className="flex flex-1" tabIndex={cancelBlockedMessage ? 0 : -1}>
                                            <Button
                                                onClick={confirmCancel}
                                                disabled={submittingCancel || Boolean(cancelBlockedMessage)}
                                                className={`h-11 flex-1 rounded-2xl ${cancelBlockedMessage
                                                    ? "bg-gray-200 text-gray-500 disabled:opacity-100"
                                                    : "bg-red-600 hover:bg-red-700"
                                                    }`}
                                            >
                                                Confirm cancel
                                            </Button>
                                        </span>
                                    </TooltipTrigger>
                                    <TooltipContent side="top" className="max-w-xs text-xs">
                                        {cancelBlockedMessage}
                                    </TooltipContent>
                                </Tooltip>
                            </TooltipProvider>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={showChangePlanDialog} onOpenChange={setShowChangePlanDialog}>
                <DialogOverlay className="bg-black/50 !-mt-[20px]" />
                <DialogContent disableSlide className="space-y-5 px-8 pt-8 pb-6 sm:max-w-[425px] !rounded-[30px]">
                    <DialogHeader className="space-y-4">
                        <DialogTitle className="text-xl">Change Plan</DialogTitle>
                        <DialogDescription className="text-base leading-relaxed">
                            Are you sure you want to switch to the {PLANS.find((plan) => plan.key === pendingPlanChange)?.name} plan?
                            You and your team members will all be switched to this plan immediately.
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter className="flex flex-col gap-3 pt-1 sm:flex-row">
                        <Button
                            onClick={() => {
                                setShowChangePlanDialog(false)
                                setPendingPlanChange(null)
                            }}
                            className="h-[50px] flex-1 rounded-[20px] bg-[#F00D55] text-base text-white hover:bg-[#cf0b48]"
                        >
                            Cancel
                        </Button>
                        <Button
                            onClick={confirmChangePlan}
                            className="h-[50px] flex-1 rounded-[20px] bg-[#003CFF] text-base text-white hover:bg-[#002fd1]"
                        >
                            Yes, Switch Plan
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}

BillingSettings.propTypes = {
    platform: PropTypes.oneOf(["meta", "tiktok"]),
}
