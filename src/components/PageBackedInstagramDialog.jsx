import { useEffect, useState } from "react"
import { Loader } from "lucide-react"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { writeCache } from "@/lib/dataCache"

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
      <DialogContent className={`max-w-md ${className}`}>
        <DialogHeader>
          <DialogTitle>Create an Instagram account for {pageName}?</DialogTitle>
          <DialogDescription>
            {pageName} has no Instagram account, so your ads can't show an Instagram profile.
          </DialogDescription>
        </DialogHeader>

        <p className="text-sm text-gray-600">
          Meta can create a page-backed Instagram account that uses your Page's name and picture. It only runs ads: no one can log in or post from it.
        </p>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isCreating}>
            Cancel
          </Button>
          <Button type="button" onClick={handleCreate} disabled={isCreating || !page?.id}>
            {isCreating ? (
              <>
                <Loader className="w-4 h-4 animate-spin" />
                Creating…
              </>
            ) : (
              "Create Instagram account"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
