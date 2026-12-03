"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import YourCopyIcon from "@/assets/icons/copy3.svg?react"
import { Input } from "@/components/ui/input"
import MailIcon from "@/assets/icons/mail.svg?react"
import TeamIcon from "@/assets/icons/Team/Team.svg?react"
import TeamBlackIcon from "@/assets/icons/Team/TeamBlack.svg?react"
import CancelIcon from "@/assets/icons/Team/Cancel.svg?react"
import JoinIcon from "@/assets/icons/Team/Join.svg?react"
import KeyIcon from "@/assets/icons/Team/Key.svg?react"
import LockIcon from "@/assets/icons/Team/Lock.svg?react"
import NameIcon from "@/assets/icons/Team/Name.svg?react"
import DeleteIcon from "@/assets/icons/Team/Delete.svg?react"
import SendIcon from "@/assets/icons/Team/send.svg?react"
import AddIcon from "@/assets/icons/Team/Add.svg?react"
import TrashIcon from "@/assets/icons/Team/Trash.svg?react"
import { Loader, AlertTriangle, CloudSync } from "lucide-react"
import { toast } from "sonner"
import useSubscription from "@/lib/useSubscriptionSettings"
import useTeamSync from "@/lib/useTeamSync"
import { Switch } from "@/components/ui/switch"
import { MemberAvatar, MemberPermissionsMenu } from "@/components/settings/TeamMemberPermissions"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogOverlay,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://api.withblip.com"
const primaryButtonClass = "h-[45px] rounded-[20px] bg-[#003CFF] px-4 text-white hover:bg-[#002fd1]"
const cancelButtonClass = "h-[45px] rounded-[20px] border-2 border-[#003CFF] bg-white px-4 text-[#003CFF] hover:text-[#003CFF] hover:bg-white"
const iconInputClass = "h-[50px] rounded-2xl border border-gray-300 bg-white pl-12 py-4.5 text-[14px] font-medium text-[#1f1f1f] shadow placeholder:font-medium placeholder:text-[#444444] focus-visible:ring-0 focus-visible:ring-offset-0"

export default function TeamSettings() {
    const {
        subscriptionData,
        refreshSubscriptionData,
        loading,
    } = useSubscription()

    const [teamMode, setTeamMode] = useState(null)
    const [teamName, setTeamName] = useState("")
    const [inviteCode, setInviteCode] = useState("")
    const [teamData, setTeamData] = useState(null)
    const [isLoading, setIsLoading] = useState(false)

    const [showDeleteTeamDialog, setShowDeleteTeamDialog] = useState(false)
    const [isDeletingTeam, setIsDeletingTeam] = useState(false)

    const [inviteEmails, setInviteEmails] = useState([])
    const [currentEmail, setCurrentEmail] = useState("")
    const [isSendingInvites, setIsSendingInvites] = useState(false)
    const [deletingMemberId, setDeletingMemberId] = useState(null)
    const [savingPermissionsFor, setSavingPermissionsFor] = useState(null)
    const [syncConfirmAction, setSyncConfirmAction] = useState(null) // "enable" | "disable" | null
    const [transferTarget, setTransferTarget] = useState(null) // member row being made owner
    const [isTransferring, setIsTransferring] = useState(false)

    const {
        syncEnabled,
        toggling: syncToggling,
        enableSync,
        disableSync,
        refetch: refetchSyncStatus,
    } = useTeamSync()

    const fetchTeamInfo = () =>
        fetch(`${API_BASE_URL}/api/teams/info`, { credentials: "include" })
            .then((res) => res.json())
            .then((data) => {
                setTeamData(data)
                // The server's flag is current even right after an ownership transfer
                const isOwner = typeof data?.isOwner === "boolean" ? data.isOwner : subscriptionData.isTeamOwner
                setTeamMode(isOwner ? "owner" : "member")
            })
            .catch((err) => console.error("Failed to fetch team info:", err))

    useEffect(() => {
        if (subscriptionData.teamId) {
            fetchTeamInfo()
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [subscriptionData.teamId, subscriptionData.isTeamOwner])

    if (loading || (subscriptionData.teamId && !teamData)) {
        return (
            <div className="space-y-6">
                <div className="animate-pulse space-y-3">
                    <div className="h-12 w-52 rounded-[20px] bg-gray-200" />
                    <div className="h-12 rounded-[20px] bg-gray-200" />
                    <div className="h-24 rounded-[20px] bg-gray-200" />
                </div>
            </div>
        )
    }

    const handleCreateTeam = async () => {
        setIsLoading(true)
        try {
            const res = await fetch(`${API_BASE_URL}/api/teams/create`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ teamName }),
            })

            if (res.ok) {
                const data = await res.json()
                toast.success("Team created successfully!")
                setTeamData(data)
                setTeamMode("owner")
                setTeamName("")
            } else {
                toast.error("Failed to create team")
            }
        } catch {
            toast.error("Failed to create team")
        } finally {
            setIsLoading(false)
        }
    }

    const handleAddEmail = () => {
        const email = currentEmail.trim()
        if (!email) return

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
        if (!emailRegex.test(email)) {
            toast.error("Please enter a valid email address")
            return
        }

        if (inviteEmails.includes(email)) {
            toast.error("Email already added")
            return
        }

        setInviteEmails((prev) => [...prev, email])
        setCurrentEmail("")
    }

    const handleRemoveEmail = (emailToRemove) => {
        setInviteEmails((prev) => prev.filter((email) => email !== emailToRemove))
    }

    const handleSendInvites = async () => {
        if (inviteEmails.length === 0) {
            toast.error("Please add at least one email")
            return
        }

        setIsSendingInvites(true)
        try {
            const res = await fetch(`${API_BASE_URL}/api/teams/send-invites`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ emails: inviteEmails }),
            })

            const data = await res.json()

            if (res.ok) {
                toast.success(data.message)
                setInviteEmails([])
                setCurrentEmail("")
            } else {
                toast.error(data.error || "Failed to send invites")
            }
        } catch {
            toast.error("Failed to send invites")
        } finally {
            setIsSendingInvites(false)
        }
    }

    const handleDeleteTeam = async () => {
        setIsDeletingTeam(true)
        try {
            const res = await fetch(`${API_BASE_URL}/api/teams/delete`, {
                method: "POST",
                credentials: "include",
            })

            if (res.ok) {
                const data = await res.json()
                toast.success(data.message || "Team deleted successfully")
                setTeamData(null)
                setTeamMode(null)
                setShowDeleteTeamDialog(false)
                refreshSubscriptionData()
            } else {
                const error = await res.json()
                toast.error(error.error || "Failed to delete team")
            }
        } catch {
            toast.error("Failed to delete team")
        } finally {
            setIsDeletingTeam(false)
        }
    }

    const handleJoinTeam = async () => {
        setIsLoading(true)
        try {
            const res = await fetch(`${API_BASE_URL}/api/teams/join`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ inviteCode }),
            })

            if (res.ok) {
                const data = await res.json()
                toast.success("Successfully joined team!")
                setTeamData(data)
                setTeamMode("member")
                setInviteCode("")
                refreshSubscriptionData()
                window.location.reload()
            } else {
                toast.error("Invalid invite code")
            }
        } catch {
            toast.error("Failed to join team")
        } finally {
            setIsLoading(false)
        }
    }

    const handleRemoveMember = async (memberId) => {
        setDeletingMemberId(memberId)
        try {
            const res = await fetch(`${API_BASE_URL}/api/teams/remove-member`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ memberId }),
            })

            if (res.ok) {
                toast.success("Member removed")
                setTeamData((prev) => ({
                    ...prev,
                    members: prev.members.filter((member) => member.id !== memberId),
                }))
            } else {
                const error = await res.json().catch(() => ({}))
                toast.error(error.error || "Failed to remove member")
            }
        } catch {
            toast.error("Failed to remove member")
        } finally {
            setDeletingMemberId(null)
        }
    }

    const handlePermissionChange = async (memberId, change) => {
        // Which row and which option is saving, so the spinner sits next to that option
        setSavingPermissionsFor({ memberId, key: Object.keys(change)[0] })
        try {
            const res = await fetch(`${API_BASE_URL}/api/teams/permissions`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ memberId, ...change }),
            })
            const data = await res.json().catch(() => ({}))

            if (!res.ok) {
                toast.error(data.error || "Failed to update permissions")
                return
            }

            if (change.syncSource) {
                toast.success(
                    syncEnabled
                        ? "Sync source updated. The team keeps its current settings and their drafts are now shared."
                        : "Sync source updated. Their settings and drafts will be shared when team sync is turned on."
                )
            } else {
                toast.success("Permissions updated")
            }
            await fetchTeamInfo()
        } catch {
            toast.error("Failed to update permissions")
        } finally {
            setSavingPermissionsFor(null)
        }
    }

    const handleTransferOwnership = async () => {
        if (!transferTarget) return
        setIsTransferring(true)
        try {
            const res = await fetch(`${API_BASE_URL}/api/teams/transfer-ownership`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ memberId: transferTarget.id }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) {
                toast.error(data.error || "Failed to transfer ownership")
                return
            }
            toast.success(`${transferTarget.name || "They"} now own${transferTarget.name ? "s" : ""} the team`)
            setTransferTarget(null)
            await fetchTeamInfo()
            refreshSubscriptionData()
            refetchSyncStatus()
        } catch {
            toast.error("Failed to transfer ownership")
        } finally {
            setIsTransferring(false)
        }
    }

    const handleSyncConfirm = async () => {
        const action = syncConfirmAction
        setSyncConfirmAction(null)
        const result = action === "enable" ? await enableSync() : await disableSync()
        if (result.success) {
            toast.success(
                action === "enable"
                    ? result.message || "Team sync turned on"
                    : "Team sync turned off. Each member will use their personal settings."
            )
        } else {
            toast.error(result.error || "Failed to update team sync")
        }
        refetchSyncStatus()
    }

    const isTeamCreator = teamMode === "owner"
    const canInviteMembers = isTeamCreator || !!teamData?.viewerPermissions?.canInviteMembers
    const syncSourceId = teamData?.syncSourceId || teamData?.ownerId
    const ownerRow = teamData
        ? {
            id: teamData.ownerId,
            name: teamData.ownerName,
            picture: teamData.ownerPicture,
            isOwner: true,
            permissions: {
                canInviteMembers: true,
                canManageBilling: true,
                isSyncSource: syncSourceId === teamData.ownerId,
                isBillingOwner: teamData.billingOwnerId === teamData.ownerId,
            },
        }
        : null
    const memberRows = teamData
        ? [ownerRow, ...(teamData.members || [])].filter((row) => row && row.id)
        : []

    const wrapperClass = (isTeamCreator || canInviteMembers) && teamData
        ? "bg-[#f7f7f7] rounded-3xl p-4 space-y-4"
        : "p-0"

    return (
        <div className="space-y-6">
            <div className={wrapperClass}>
                {!teamMode && (
                    <div className="flex flex-row gap-3">
                        <Button onClick={() => setTeamMode("creating")} className={`w-full ${primaryButtonClass}`}>
                            <TeamIcon className="h-4 w-4" />
                            Start a Team
                        </Button>
                        <Button onClick={() => setTeamMode("joining")} variant="outline" className={`w-full ${cancelButtonClass}`}  >
                            <JoinIcon className="w-4 h-4" />
                            Join a Team
                        </Button>
                    </div>
                )}

                {teamMode === "joining" && (
                    <div className="space-y-3">
                        <div className="relative">
                            <LockIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1f1f1f]" />
                            <Input
                                placeholder="Enter team invite code"
                                className={iconInputClass}
                                value={inviteCode}
                                onChange={(e) => setInviteCode(e.target.value)}
                            />
                        </div>
                        <div className="flex flex-row gap-3">
                            <Button disabled={!inviteCode || isLoading} onClick={handleJoinTeam} className={`w-full ${primaryButtonClass}`}>
                                {isLoading ? <Loader className="mr-2 h-4 w-4 animate-spin" /> : <KeyIcon className="h-4 w-4" />}
                                Join Team
                            </Button>
                            <Button variant="outline" className={`w-full ${cancelButtonClass}`} onClick={() => { setTeamMode(null); setInviteCode("") }}>
                                <CancelIcon className="h-4 w-4" />
                                Cancel
                            </Button>
                        </div>
                    </div>
                )}

                {teamMode === "creating" && (
                    <div className="space-y-3">
                        <div className="relative">
                            <NameIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1f1f1f]" />
                            <Input
                                placeholder="Enter team name"
                                value={teamName}
                                onChange={(e) => setTeamName(e.target.value)}
                                className={iconInputClass}
                            />
                        </div>
                        <div className="flex flex-row gap-3">
                            <Button disabled={!teamName || isLoading} onClick={handleCreateTeam} className={`w-full ${primaryButtonClass}`}>
                                {isLoading ? <Loader className="mr-2 h-4 w-4 animate-spin" /> : <TeamIcon className="h-4 w-4" />}
                                Create Team
                            </Button>
                            <Button variant="outline" className={`w-full ${cancelButtonClass}`} onClick={() => { setTeamMode(null); setTeamName("") }}>
                                <CancelIcon className="h-4 w-4" />
                                Cancel
                            </Button>
                        </div>
                    </div>
                )}

                {teamMode === "member" && teamData && (
                    <div className="rounded-[24px] border border-[#CFEFBF] bg-[#E2FFC8] px-5 py-4 pb-5">
                        <div className="space-y-2">
                            <div className="flex items-center gap-2">
                                <TeamBlackIcon className="h-5 w-5 flex-shrink-0 text-[#0F5132]" />
                                <p className="text-[16px] font-semibold text-[#2A6B43]">
                                    You&apos;re now a part of <span className="font-extrabold text-[#0F5132]">{teamData.teamName || teamData.name}</span>
                                </p>
                            </div>
                            <p className="text-sm text-[#2A6B43]">
                                Team created by {teamData.ownerName || "your team owner"}
                            </p>
                        </div>
                    </div>
                )}

                {(isTeamCreator || canInviteMembers) && teamData && (
                    <div className="space-y-5">
                        {isTeamCreator && (
                        <div className="flex items-center justify-between gap-4">
                            <div>
                                <div className="flex items-center gap-2 text-[22px] font-semibold text-black">
                                    <TeamBlackIcon className="h-5 w-5" />
                                    <span>{teamData.teamName || teamData.name}</span>
                                </div>
                                <p className="mt-1 text-sm text-gray-500">
                                    Total members: {teamData.members?.length || 0}
                                </p>
                            </div>
                            <Button
                                onClick={() => setShowDeleteTeamDialog(true)}
                                className="h-[45px] rounded-[20px] bg-[#F00D55] px-4 text-white hover:bg-[#cf0b48]"
                            >
                                <DeleteIcon className="h-4 w-4" />
                                Delete Team
                            </Button>
                        </div>
                        )}

                        <div className="flex flex-wrap items-center justify-start gap-3 rounded-2xl bg-[#FFD1AD] px-3 py-1">
                            <span className="text-sm font-medium text-[#BC4500]">
                                Here is your Team ID
                            </span>
                            <div
                                className="flex cursor-pointer items-center gap-2 rounded-[16px] bg-[#FFB47B] px-3 py-2 pr-2"
                                onClick={() => {
                                    navigator.clipboard.writeText(teamData.inviteCode)
                                    toast.success("Copied to clipboard!")
                                }}
                            >
                                <span className="text-sm font-semibold text-[#AB5800]">
                                    {teamData.inviteCode}
                                </span>
                                <YourCopyIcon className="h-4 w-4 text-[#AB5800]" />
                            </div>
                            <span className="text-sm font-medium text-[#BC4500]">
                                Your team will need this to join.
                            </span>
                        </div>

                        <div className="space-y-3 rounded-[24px] bg-white p-4">
                            <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
                                <SendIcon className="h-4 w-4" />
                                <span>Send Email Invites</span>
                            </div>
                            <p className="text-xs leading-5 text-gray-500">
                                Invited members will also get sent the team code and instructions to join. After signing up, they will have to come to the team page and enter the ID to join the team.
                            </p>

                            <div className="flex items-center gap-2">
                                <div className="relative flex-1">
                                    <MailIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1f1f1f]" />
                                    <Input
                                        placeholder="Enter email ID"
                                        value={currentEmail}
                                        onChange={(e) => setCurrentEmail(e.target.value)}
                                        onKeyDown={(e) => e.key === "Enter" && handleAddEmail()}
                                        className="h-[45px] rounded-2xl border border-gray-300 bg-white pl-12 py-4.5 text-[14px] font-medium text-[#1f1f1f] shadow placeholder:font-medium placeholder:text-[#444444] focus-visible:ring-0 focus-visible:ring-offset-0"
                                    />
                                </div>
                                <Button
                                    onClick={handleAddEmail}
                                    variant="outline"
                                    className="h-[45px] rounded-[20px] border-2 border-black bg-white px-6 font-semibold text-black hover:bg-white"
                                >
                                    <AddIcon className="h-4 w-4 text-black" />
                                    Add
                                </Button>
                            </div>

                            {inviteEmails.length > 0 && (
                                <div className="space-y-2">
                                    {inviteEmails.map((email, index) => (
                                        <div key={index} className="flex items-center gap-2">
                                            <div className="flex-1 rounded-[20px] border border-black/10 bg-white px-4 py-3">
                                                <span className="text-sm font-medium text-[#1f1f1f]">{email}</span>
                                            </div>
                                            <Button
                                                onClick={() => handleRemoveEmail(email)}
                                                className="h-[45px] w-[45px] rounded-[20px] bg-[#F00D55] p-0 text-white hover:bg-[#cf0b48]"
                                            >
                                                <TrashIcon className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <Button
                                onClick={handleSendInvites}
                                disabled={inviteEmails.length === 0 || isSendingInvites}
                                className="h-[50px] w-full rounded-[20px] bg-[#003CFF] text-white hover:bg-[#002fd1]"
                            >
                                {isSendingInvites ? (
                                    <>
                                        <Loader className="mr-2 h-4 w-4 animate-spin" />
                                        Sending Invites...
                                    </>
                                ) : (
                                    <>
                                        <SendIcon className="h-4 w-4" />
                                        {`Send Invites (${inviteEmails.length})`}
                                    </>
                                )}
                            </Button>
                        </div>

                        {isTeamCreator && (
                            <div className="flex items-start justify-between gap-4 rounded-[24px] bg-white p-4">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
                                        <CloudSync className="h-4 w-4" />
                                        <span>Team Sync</span>
                                    </div>
                                    <p className="text-xs leading-5 text-gray-500">
                                        Everyone on the team inherits the ad account settings of the member marked as
                                        {" "}<span className="font-medium text-gray-700">Ad Account Sync Source</span>
                                        {memberRows.find((row) => row.permissions?.isSyncSource)?.name
                                            ? ` (currently ${memberRows.find((row) => row.permissions?.isSyncSource).name})`
                                            : ""}
                                        . Change it from the Permissions menu below.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2 pt-0.5">
                                    {syncToggling && <Loader className="h-4 w-4 animate-spin text-gray-400" />}
                                    <Switch
                                        checked={!!syncEnabled}
                                        disabled={syncToggling}
                                        onCheckedChange={(checked) => setSyncConfirmAction(checked ? "enable" : "disable")}
                                    />
                                </div>
                            </div>
                        )}

                        {memberRows.length > 0 && (
                            <div className="space-y-2">
                                {memberRows.map((member) => (
                                    <div key={member.id} className="flex items-center gap-2">
                                        <div className="flex flex-1 items-center justify-between gap-3 rounded-[20px] bg-white px-4 py-3">
                                            <div className="flex min-w-0 items-center gap-3">
                                                <MemberAvatar src={member.picture} name={member.name} />
                                                <span className="truncate text-sm font-medium text-[#1f1f1f]">{member.name}</span>
                                                {member.isOwner && (
                                                    <span className="flex-shrink-0 rounded-full bg-[#E5ECFF] px-2 py-0.5 text-[11px] font-semibold text-[#003CFF]">
                                                        Owner
                                                    </span>
                                                )}
                                                {syncEnabled && member.permissions?.isSyncSource && (
                                                    <span className="flex-shrink-0 rounded-full bg-[#E2FFC8] px-2 py-0.5 text-[11px] font-semibold text-[#2A6B43]">
                                                        Sync Source
                                                    </span>
                                                )}
                                            </div>
                                            {isTeamCreator && (
                                                <MemberPermissionsMenu
                                                    permissions={member.permissions}
                                                    isOwnerRow={!!member.isOwner}
                                                    savingKey={savingPermissionsFor?.memberId === member.id ? savingPermissionsFor.key : null}
                                                    onChange={(change) => handlePermissionChange(member.id, change)}
                                                    onTransferOwnership={() => setTransferTarget(member)}
                                                />
                                            )}
                                        </div>
                                        {isTeamCreator && !member.isOwner && (
                                            <Button
                                                onClick={() => handleRemoveMember(member.id)}
                                                size="icon"
                                                className="h-[45px] w-[45px] rounded-[20px] bg-[#F00D55] p-0 text-white hover:bg-[#cf0b48]"
                                                disabled={deletingMemberId === member.id}
                                            >
                                                {deletingMemberId === member.id ? (
                                                    <Loader className="h-4 w-4 animate-spin" />
                                                ) : (
                                                    <TrashIcon className="h-4 w-4" />
                                                )}
                                            </Button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}

                        <Dialog open={!!syncConfirmAction} onOpenChange={(open) => !open && setSyncConfirmAction(null)}>
                            <DialogOverlay className="bg-black/50 !-mt-[20px]" />
                            <DialogContent disableSlide className="sm:max-w-[425px] !rounded-[30px]">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2">
                                        <CloudSync className="h-5 w-5 text-[#003CFF]" />
                                        {syncConfirmAction === "enable" ? "Turn on Team Sync" : "Turn off Team Sync"}
                                    </DialogTitle>
                                    <DialogDescription asChild>
                                        {syncConfirmAction === "enable" ? (
                                            <ul className="list-disc space-y-2 pl-5 pt-3 text-sm leading-5 text-gray-600">
                                                <li>Every team member will share one set of ad account settings and drafts for common ad accounts.</li>
                                                <li>The default source of ad account settings will be the team admin. Any saved ad account settings you have will overwrite other members&apos; ad account settings for common ad accounts. You can change the person to inherit ad account settings from under Permissions on the team page.</li>
                                                <li>Changes to ad account settings and drafts anyone makes will apply to the whole team.</li>
                                            </ul>
                                        ) : (
                                            <p className="pt-3 text-sm text-gray-600">
                                                The shared team settings will be copied to each member&apos;s personal settings, and every shared draft goes back to the member who created it. From then on everyone edits their own settings separately.
                                            </p>
                                        )}
                                    </DialogDescription>
                                </DialogHeader>
                                <DialogFooter className="flex gap-2">
                                    <Button
                                        onClick={() => setSyncConfirmAction(null)}
                                        className="flex-1 rounded-[20px] bg-[#F00D55] text-white hover:bg-[#cf0b48]"
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        onClick={handleSyncConfirm}
                                        className="flex-1 rounded-[20px] bg-[#003CFF] text-white hover:bg-[#002fd1]"
                                    >
                                        {syncConfirmAction === "enable" ? "Turn On" : "Turn Off"}
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>

                        <Dialog open={!!transferTarget} onOpenChange={(open) => !open && !isTransferring && setTransferTarget(null)}>
                            <DialogOverlay className="bg-black/50 !-mt-[20px]" />
                            <DialogContent disableSlide className="sm:max-w-[425px] !rounded-[30px]">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2">
                                        <AlertTriangle className="h-5 w-5 text-red-500" />
                                        Transfer Team Ownership
                                    </DialogTitle>
                                    <DialogDescription asChild>
                                        <ul className="list-disc space-y-2 pl-5 pt-3 text-sm leading-5 text-gray-600">
                                            <li>
                                                {transferTarget?.name || "This member"} will become the team owner, with full control over permissions, team sync, billing and deleting the team.
                                            </li>
                                            <li>You&apos;ll become a regular team member. Only the new owner can make you owner again.</li>
                                            {!syncEnabled && teamData?.syncSourceIsDefault && (
                                                <li>
                                                    Team sync is off, so {transferTarget?.name || "they"} will become the default Ad Account Sync Source when it&apos;s turned on.
                                                </li>
                                            )}
                                            {teamData?.billingOwnerId === teamData?.ownerId &&
                                                ["active", "past_due"].includes(subscriptionData.subscriptionStatus) && (
                                                <li>
                                                    The team&apos;s subscription moves to {transferTarget?.name || "them"} and you&apos;ll lose access to billing. The current card stays on file until it&apos;s changed in Billing.
                                                </li>
                                            )}
                                        </ul>
                                    </DialogDescription>
                                </DialogHeader>
                                <DialogFooter className="flex gap-2">
                                    <Button
                                        onClick={() => setTransferTarget(null)}
                                        disabled={isTransferring}
                                        className="h-[50px] flex-1 rounded-[20px] bg-[#F00D55] text-base text-white hover:bg-[#cf0b48]"
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        onClick={handleTransferOwnership}
                                        disabled={isTransferring}
                                        className="h-[50px] flex-1 rounded-[20px] bg-[#003CFF] text-base text-white hover:bg-[#002fd1]"
                                    >
                                        {isTransferring ? <Loader className="h-4 w-4 animate-spin" /> : "Transfer"}
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>

                        <Dialog open={showDeleteTeamDialog} onOpenChange={setShowDeleteTeamDialog}>
                            <DialogOverlay className="bg-black/50 !-mt-[20px]" />
                            <DialogContent className="sm:max-w-[425px] !rounded-[30px]">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2">
                                        <AlertTriangle className="h-5 w-5 text-red-500" />
                                        Delete Team
                                    </DialogTitle>
                                    <DialogDescription className="space-y-3 pt-3">
                                        <p>Are you sure you want to delete this team?</p>
                                        <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3">
                                            <p className="text-sm font-medium text-red-800">This action will:</p>
                                            <ul className="ml-4 list-disc text-sm text-red-700">
                                                <li>Remove all {teamData?.members?.length || 0} team members</li>
                                                <li>Cancel their access immediately</li>
                                            </ul>
                                        </div>
                                        <p className="text-sm text-gray-600">
                                            Your personal subscription will remain active
                                        </p>
                                    </DialogDescription>
                                </DialogHeader>
                                <DialogFooter className="flex gap-2">
                                    <Button
                                        variant="outline"
                                        onClick={() => setShowDeleteTeamDialog(false)}
                                        disabled={isDeletingTeam}
                                        className="flex-1 rounded-[20px] border-2 border-[#003CFF] bg-white text-[#003CFF] hover:bg-[#003CFF]/5"
                                    >
                                        <CancelIcon className="h-4 w-4" />
                                        Cancel
                                    </Button>
                                    <Button
                                        onClick={handleDeleteTeam}
                                        disabled={isDeletingTeam}
                                        className="flex-1 rounded-[20px] bg-[#F00D55] text-white hover:bg-[#cf0b48]"
                                    >
                                        {isDeletingTeam ? (
                                            <>
                                                <Loader className="mr-2 h-4 w-4 animate-spin" />
                                                Deleting...
                                            </>
                                        ) : (
                                            <>
                                                <DeleteIcon className="h-4 w-4" />
                                                Delete Team
                                            </>
                                        )}
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    </div>
                )}
            </div>
        </div>
    )
}
