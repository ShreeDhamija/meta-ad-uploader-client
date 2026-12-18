import { useEffect, useState } from "react"
import { Loader } from "lucide-react"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { writeCache } from "@/lib/dataCache"
import InstagramIcon from "@/assets/icons/ig.svg?react"

const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://api.withblip.com';

// True when a Page has no Instagram identity Blip can use for it.
export const pageHasNoInstagram = (page) =>
  Boolean(page) && !page.instagramAccount && !page.additionalInstagramAccounts?.length

// Returns pages with the new Page-backed IG account set on its Page, and caches it.
export const attachInstagramToPage = (pages, pageId, instagramAccount) => {
  const updated = pages.map((page) => (page.id === pageId ? { ...page, instagramAccount } : page))
  writeCache('pages', updated)
  return updated
}

// Asks whether to create a Page-backed Instagram account (PBIA) for a Page with
// no Instagram, then creates it.
export default function PageBackedInstagramDialog({ open, onOpenChange, page, onCreated, className = "" }) {
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (open) setError("")
  }, [open])

  const handleCreate = async () => {
    if (!page?.id || isCreating) return
    setIsCreating(true)
    setError("")
    try {
      const res = await fetch(`${API_BASE_URL}/auth/create-page-backed-instagram`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId: page.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success && data.instagramAccount) {
        onCreated?.(data.instagramAccount)
        toast.success(`Instagram account created for ${page.name}`)
        onOpenChange(false)
        return
      }
      setError(data.error || "Couldn't create the Instagram account. Please try again.")
    } catch (err) {
      setError(err.message || "Couldn't create the Instagram account. Please try again.")
    } finally {
      setIsCreating(false)
    }
  }

  const pageName = page?.name || "This Page"

  return (
    <Dialog open={open} onOpenChange={(next) => !isCreating && onOpenChange(next)}>
      <DialogContent overlayClassName="bg-black/50" className={`sm:max-w-[440px] !rounded-[30px] p-8 ${className}`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <InstagramIcon className="h-5 w-5 shrink-0" />
            Create Page Backed Instagram Account
          </DialogTitle>
          <DialogDescription asChild>
            <ul className="list-disc space-y-2 pl-5 pt-3 text-sm leading-5 text-gray-600">
              <li>{pageName} has no Instagram account, so your ads can't show an Instagram profile.</li>
              <li>Meta will create a page-backed Instagram account that uses {pageName}'s name and picture.</li>
              <li>It only runs ads: no one can log in to it or post from it.</li>
            </ul>
          </DialogDescription>
        </DialogHeader>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <DialogFooter className="flex gap-2 pt-2">
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={isCreating}
            className="h-[50px] flex-1 rounded-[20px] bg-[#F00D55] text-base text-white hover:bg-[#cf0b48]"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleCreate}
            disabled={isCreating || !page?.id}
            className="h-[50px] flex-1 rounded-[20px] bg-[#003CFF] text-base text-white hover:bg-[#002fd1]"
          >
            {isCreating ? <Loader className="h-4 w-4 animate-spin" /> : "Create Account"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
