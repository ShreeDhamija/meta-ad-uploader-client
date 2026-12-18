import { useState, useCallback, useMemo, memo } from "react"
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover"
import {
  Command,
  CommandInput,
  CommandList,
  CommandItem,
  CommandGroup,
} from "@/components/ui/command"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ChevronsUpDown, RefreshCcw, Loader } from "lucide-react"
import { useAppData } from "@/lib/AppContext"
import { toast } from "sonner";
import { cn } from "@/lib/utils"
import MetaIcon from '@/assets/icons/meta.svg?react';
import PageBackedInstagramDialog, { attachInstagramToPage, pageHasNoInstagram } from "@/components/PageBackedInstagramDialog"
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://api.withblip.com';

function PageSelectors({
  selectedPage,
  setSelectedPage,
  selectedInstagram,
  setSelectedInstagram,
  onLinkMorePages,
}) {
  const { pages, setPages, pagesLoading } = useAppData()

  const [openPageDropdown, setOpenPageDropdown] = useState(false)
  const [openInstagramDropdown, setOpenInstagramDropdown] = useState(false)
  const [pageSearch, setPageSearch] = useState("")
  const [instagramSearch, setInstagramSearch] = useState("")
  const [isPagesLoading, setIsPagesLoading] = useState(false);
  const [isPageBackedIgOpen, setIsPageBackedIgOpen] = useState(false);

  // Memoized filtered pages
  const filteredPages = useMemo(() =>
    pages.filter((page) =>
      (page.name?.toLowerCase() || "").includes(pageSearch.toLowerCase())
    ),
    [pages, pageSearch]
  );

  // Memoized filtered Instagram accounts
  // Primary accounts are listed exactly as before; hardcoded extras
  // (additionalInstagramAccounts) are appended, wrapped as { instagramAccount }
  // so the render loop below can keep reading `item.instagramAccount`.
  const filteredInstagramAccounts = useMemo(() => {
    const matchesSearch = (acct) =>
      acct?.username?.toLowerCase().includes(instagramSearch.toLowerCase());
    const primary = pages.filter((p) => matchesSearch(p.instagramAccount));
    const seen = new Set(pages.map((p) => p.instagramAccount?.id).filter(Boolean));
    const extras = pages
      .flatMap((p) => p.additionalInstagramAccounts || [])
      .filter((acct) => {
        if (!acct?.id || seen.has(acct.id)) return false;
        seen.add(acct.id);
        return matchesSearch(acct);
      })
      .map((instagramAccount) => ({ instagramAccount }));
    return [...primary, ...extras];
  }, [pages, instagramSearch]);
  const hasPages = pages.length > 0;
  const hasInstagramAccounts = pages.some((p) => p.instagramAccount || p.additionalInstagramAccounts?.length);
  // Read the Page from the live list (the saved default may be a stale copy).
  const currentPage = pages.find((p) => p.id === selectedPage?.id);
  const selectedPageNeedsInstagram = pageHasNoInstagram(currentPage);

  // Memoized refresh function
  const refreshPages = useCallback(async () => {
    setIsPagesLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/fetch-pages`, {
        credentials: "include"
      });

      const data = await res.json();

      if (data.pages) {
        setPages(data.pages);

        const updatedPage = data.pages.find(p => p.id === selectedPage?.id);
        const updatedInstagram =
          data.pages.find(p => p.instagramAccount?.id === selectedInstagram?.id)?.instagramAccount ||
          data.pages
            .flatMap(p => p.additionalInstagramAccounts || [])
            .find(acct => acct.id === selectedInstagram?.id);

        if (updatedPage) setSelectedPage(updatedPage);
        else setSelectedPage(null);

        if (updatedInstagram) setSelectedInstagram(updatedInstagram);
        else setSelectedInstagram(null);

        toast.success("Pages refreshed successfully!");
      } else {
        toast.error("No pages returned.");
      }
    } catch (err) {
      toast.error(`Failed to fetch pages: ${err.message || "Unknown error"}`);
      console.error("Failed to fetch pages:", err);
    } finally {
      setIsPagesLoading(false);
    }
  }, [selectedPage?.id, selectedInstagram?.id, setPages, setSelectedPage, setSelectedInstagram]);

  // Memoized page selection handler
  const handlePageSelect = useCallback((page) => {
    setSelectedPage(page);
    setOpenPageDropdown(false);
    if (page.instagramAccount?.id) {
      setSelectedInstagram(page.instagramAccount);
    } else {
      setSelectedInstagram(null);
    }
  }, [setSelectedPage, setSelectedInstagram]);

  // Memoized Instagram selection handler
  const handleInstagramSelect = useCallback((instagramAccount) => {
    setSelectedInstagram(instagramAccount);
    setOpenInstagramDropdown(false);
  }, [setSelectedInstagram]);

  const handleOpenPageBackedIg = useCallback(() => {
    setOpenInstagramDropdown(false);
    setIsPageBackedIgOpen(true);
  }, []);

  const handlePageBackedIgCreated = useCallback((instagramAccount) => {
    if (!currentPage) return;
    setPages((prev) => attachInstagramToPage(prev, currentPage.id, instagramAccount));
    setSelectedPage({ ...currentPage, instagramAccount });
    setSelectedInstagram(instagramAccount);
  }, [currentPage, setPages, setSelectedPage, setSelectedInstagram]);

  const handleLinkMorePages = useCallback(() => {
    setOpenPageDropdown(false);
    setOpenInstagramDropdown(false);
    onLinkMorePages?.();
  }, [onLinkMorePages]);

  return (
    <div className="bg-[#f5f5f5] rounded-2xl p-4 space-y-4">
      <PageBackedInstagramDialog
        open={isPageBackedIgOpen}
        onOpenChange={setIsPageBackedIgOpen}
        page={currentPage}
        onCreated={handlePageBackedIgCreated}
      />
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <MetaIcon
            alt="Default FB Page Icon"
            className="w-5 h-5 grayscale brightness-75 contrast-75 opacity-60"
          />
          <label className="text-sm text-zinc-950 block font-medium">
            Default Linked Facebook and Instagram page
          </label>
        </div>
        <RefreshCcw
          className={cn(
            "h-4 w-4 cursor-pointer transition-all duration-200",
            isPagesLoading
              ? "h-3.5 w-3.5 text-gray-300 animate-[spin_3s_linear_infinite]"
              : "text-gray-500 hover:text-gray-700"
          )}
          onClick={refreshPages}
        />
      </div>

      <div className="space-y-4">
        {/* Facebook Page Dropdown */}
        <div>
          <label className="text-sm text-gray-500 mb-1 block">Facebook Page</label>
          <Popover open={openPageDropdown} onOpenChange={setOpenPageDropdown}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                disabled={pagesLoading || isPagesLoading} // 👈 Disable while loading
                className="w-full justify-between border border-gray-300 rounded-2xl bg-white shadow flex items-center hover:bg-white px-3 py-4.5"
              >
                {(pagesLoading || isPagesLoading) ? ( // 👈 Show loading state
                  <div className="flex items-center gap-2">
                    <Loader className="h-4 w-4 animate-spin" />
                    <span>Loading pages...</span>
                  </div>
                ) : selectedPage?.name ? (
                  <div className="flex items-center gap-2">
                    <img
                      src={
                        selectedPage.profilePicture ||
                        "https://api.withblip.com/backup_page_image.png"
                      }
                      alt="Page"
                      className="w-5 h-5 rounded-full object-cover border border-gray-300"
                    />
                    <span>{selectedPage.name}</span>
                  </div>
                ) : !hasPages ? (
                  <span className="truncate text-gray-500">
                    No pages found.{" "}
                    <span className="text-xs font-medium text-black underline underline-offset-2">
                      Click to link more pages
                    </span>
                  </span>
                ) : (
                  <span>Select Facebook Page</span>
                )}
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              className="min-w-[--radix-popover-trigger-width] w-auto !max-w-none p-0 rounded-xl bg-white"
              align="start"
              style={{
                minWidth: "var(--radix-popover-trigger-width)",
                width: "auto",
              }}
            >
              <Command filter={() => 1} loop={false}>
                <CommandInput
                  placeholder="Search pages..."
                  value={pageSearch}
                  onValueChange={setPageSearch}
                  wrapperClassName="bg-gray-50 border-gray-200"
                />
                <CommandList className="max-h-none overflow-hidden rounded-xl">
                  <ScrollArea viewportClassName="max-h-[300px]">
                    {filteredPages.length > 0 ? (
                      <CommandGroup>
                        {filteredPages.map((page) => (
                          <CommandItem
                            key={page.id}
                            value={page.id}
                            onSelect={() => handlePageSelect(page)}
                            className="px-3 py-2 cursor-pointer m-1 rounded-xl transition-colors duration-150 hover:bg-gray-100"
                          >
                            <div className="flex items-center gap-2">
                              <img
                                src={page.profilePicture}
                                alt={page.name}
                                className="w-5 h-5 rounded-full object-cover"
                              />
                              <span>{page.name}</span>
                              <span className="text-xs text-gray-400 ml-2">{page.id}</span> {/* 👈 Gray ID on same line */}

                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    ) : (
                      <div className="px-4 py-5 text-center">
                        <p className="mb-2 text-sm text-gray-500">No pages found.</p>
                        <Button
                          type="button"
                          variant="link"
                          onClick={handleLinkMorePages}
                          className="h-auto p-0 text-xs font-medium text-black underline underline-offset-2 hover:text-gray-700"
                        >
                          Confirm Blip has access to pages to make ads
                        </Button>
                      </div>
                    )}
                  </ScrollArea>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>

        {/* Instagram Dropdown */}
        <div>
          <label className="text-sm text-gray-500 mb-1 block">Instagram Account</label>
          <Popover open={openInstagramDropdown} onOpenChange={setOpenInstagramDropdown}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="w-full justify-between border border-gray-300 rounded-2xl bg-white shadow flex items-center hover:bg-white px-3 py-4.5"
              >
                <div className="flex items-center gap-2">
                  {selectedInstagram?.profilePictureUrl && (
                    <img
                      src={
                        selectedInstagram.profilePictureUrl ||
                        "https://api.withblip.com/backup_page_image.png"
                      }
                      alt={`${selectedInstagram?.username || "Instagram"} profile`}
                      className="w-6 h-6 rounded-full object-cover border border-gray-300"
                    />
                  )}
                  {selectedInstagram?.username ? (
                    <span>{selectedInstagram.username}</span>
                  ) : selectedPageNeedsInstagram ? (
                    <span className="truncate text-gray-500">
                      No IG account for this page.{" "}
                      <span
                        className="text-xs font-medium text-black underline underline-offset-2 cursor-pointer"
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          handleOpenPageBackedIg();
                        }}
                      >
                        Click to create one
                      </span>
                    </span>
                  ) : !hasInstagramAccounts ? (
                    <span className="truncate text-gray-500">
                      No IG accounts found.{" "}
                      <span className="text-xs font-medium text-black underline underline-offset-2">
                        Click to link more pages
                      </span>
                    </span>
                  ) : (
                    <span>Select Instagram Account</span>
                  )}
                </div>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              className="min-w-[--radix-popover-trigger-width] w-auto !max-w-none p-0 rounded-xl bg-white"
              align="start"
              style={{
                minWidth: "var(--radix-popover-trigger-width)",
                width: "auto",
              }}
            >
              <Command filter={() => 1} loop={false}>
                <CommandInput
                  placeholder="Search IG accounts..."
                  value={instagramSearch}
                  onValueChange={setInstagramSearch}
                  wrapperClassName="bg-gray-50 border-gray-200"
                />
                <CommandList className="max-h-none overflow-hidden rounded-xl">
                  <ScrollArea viewportClassName="max-h-[300px]">
                    {selectedPageNeedsInstagram && (
                      <div className="px-4 py-4 text-center border-b border-gray-100">
                        <p className="mb-2 text-sm text-gray-500">{currentPage?.name} has no Instagram account.</p>
                        <Button
                          type="button"
                          variant="link"
                          onClick={handleOpenPageBackedIg}
                          className="h-auto p-0 text-xs font-medium text-black underline underline-offset-2 hover:text-gray-700"
                        >
                          Create a page-backed Instagram account
                        </Button>
                      </div>
                    )}
                    {filteredInstagramAccounts.length > 0 ? (
                      <CommandGroup>
                        {filteredInstagramAccounts.map((page) => (
                          <CommandItem
                            key={page.instagramAccount.id}
                            value={page.instagramAccount.id}
                            onSelect={() => handleInstagramSelect(page.instagramAccount)}
                            className="px-3 py-2 cursor-pointer m-1 rounded-xl transition-colors duration-150 hover:bg-gray-100"
                          >
                            <div className="flex items-center gap-2">
                              <img
                                src={
                                  page.instagramAccount.profilePictureUrl ||
                                  "https://api.withblip.com/backup_page_image.png"
                                }
                                alt={page.instagramAccount.username}
                                className="w-5 h-5 rounded-full object-cover"
                              />
                              <span>{page.instagramAccount.username}</span>
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    ) : selectedPageNeedsInstagram ? null : (
                      <div className="px-4 py-5 text-center">
                        <p className="mb-2 text-sm text-gray-500">No IG accounts found.</p>
                        <Button
                          type="button"
                          variant="link"
                          onClick={handleLinkMorePages}
                          className="h-auto p-0 text-xs font-medium text-black underline underline-offset-2 hover:text-gray-700"
                        >
                          Confirm Blip has access to pages to make ads
                        </Button>
                      </div>
                    )}
                  </ScrollArea>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </div>
  )
}

export default memo(PageSelectors);
