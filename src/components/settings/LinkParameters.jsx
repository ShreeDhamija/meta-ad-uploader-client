import { useState, useCallback, useMemo, memo, useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Trash2, Plus, ChevronDown, X, ArrowUpDown, Check } from "lucide-react"
import { Popover, PopoverTrigger, PopoverContent, PopoverAnchor } from "@/components/ui/popover"
import {
    Command,
    CommandInput,
    CommandItem,
    CommandList,
    CommandEmpty,
} from "@/components/ui/command"
import { toast } from "sonner";
import { Download, CirclePlus, Settings2, Loader } from "lucide-react";
import { RotateLoader } from "react-spinners";
import { Checkbox } from "@/components/ui/checkbox"
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import LinkIcon from '@/assets/icons/link.svg?react';
import { DEFAULT_UTM_TEMPLATE_NAME, getDefaultUtmPairs } from "@/lib/utmTemplates";
import { UtmTemplateManagerDropdown } from "@/components/UtmTemplatePicker";

// Move constants outside component
const VALUE_SUGGESTIONS = ["facebook", "paid", "{{campaign.id}}", "{{adset.id}}", "{{ad.id}}", "{{campaign.name}}", "{{adset.name}}", "{{ad.name}}", "{{placement}}", "{{site_source_name}}"];
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://api.withblip.com';

const DEFAULT_PREFILL_PAIRS = [
    { key: "utm_source", value: "facebook" },
    { key: "utm_medium", value: "paid" },
    { key: "utm_campaign", value: "{{campaign.name}}" },
    { key: "utm_content", value: "{{ad.name}}" },
    { key: "utm_term", value: "{{adset.name}}" }
];

const normalizeLink = (link) => link.trim().toLowerCase();

const mergeUniqueLinks = (...groups) => {
    const seen = new Set();
    const merged = [];

    groups.flat().forEach((link) => {
        const trimmed = link?.trim();
        if (!trimmed) return;
        const key = normalizeLink(trimmed);
        if (seen.has(key)) return;
        seen.add(key);
        merged.push(trimmed);
    });

    return merged;
};

function LinkParameters({ links, setLinks, utmTemplates, setUtmTemplates, selectedAdAccount, displayLinks, setDisplayLinks }) {
    const [inputValue, setInputValue] = useState("")
    const [openIndex, setOpenIndex] = useState(null)
    // Anchor rect for the suggestions dropdown. Rendered in a portal (position: fixed)
    // so it escapes the modal's overflow clipping and stacks above it.
    const [anchorRect, setAnchorRect] = useState(null)
    const anchorElRef = useRef(null)

    // Modal States
    const [showLinkImportModal, setShowLinkImportModal] = useState(false)
    const [showUtmSetupModal, setShowUtmSetupModal] = useState(false)

    // Data/Fetching States
    const [linkImportPreview, setLinkImportPreview] = useState([])
    const [linkPaginationCursor, setLinkPaginationCursor] = useState(null)
    const [isFetchingLinks, setIsFetchingLinks] = useState(false)
    const [isLoadingMoreLinks, setIsLoadingMoreLinks] = useState(false)
    const [isFetchingUtms, setIsFetchingUtms] = useState(false)
    const [utmFetchError, setUtmFetchError] = useState(false)
    const [showUtmFetchNotice, setShowUtmFetchNotice] = useState(false)

    // Link Management States
    const [showAddForm, setShowAddForm] = useState(false)
    const [newLinkUrl, setNewLinkUrl] = useState("")
    const [newLinkTitle, setNewLinkTitle] = useState("")
    const [linkSearch, setLinkSearch] = useState("")
    const [linkSortMode, setLinkSortMode] = useSortPreference("linkSortMode", "created")
    const filteredLinks = sortLinks(links, linkSortMode).filter(link => `${link.title || ""} ${link.url}`.toLowerCase().includes(linkSearch.toLowerCase().trim()))
    const [linkDropdownOpen, setLinkDropdownOpen] = useState(false)
    const [rawUtmString, setRawUtmString] = useState("");
    const [selectedLinkIndex, setSelectedLinkIndex] = useState(null)
    // Draft of every UTM template while the setup popup is open; the active one is being edited.
    const [draftUtmTemplates, setDraftUtmTemplates] = useState([]);
    const [activeUtmTemplateIndex, setActiveUtmTemplateIndex] = useState(0);
    const tempUtmPairs = draftUtmTemplates[activeUtmTemplateIndex]?.pairs || [];
    const setTempUtmPairs = useCallback((next) => {
        setDraftUtmTemplates(prev => prev.map((template, i) => i === activeUtmTemplateIndex
            ? { ...template, pairs: typeof next === "function" ? next(template.pairs) : next }
            : template));
    }, [activeUtmTemplateIndex]);
    const utmPairs = getDefaultUtmPairs(utmTemplates);
    const hasUtmTemplates = draftUtmTemplates.length > 1;
    const enableDisplayLink = displayLinks.length > 0;
    // 2. TEMP HANDLERS
    const handleTempPairChange = useCallback((index, field, value) => {
        setTempUtmPairs(prev => prev.map((pair, i) => i === index ? { ...pair, [field]: value } : pair))
    }, [setTempUtmPairs]);
    const handleAddTempPair = useCallback(() => setTempUtmPairs(prev => [...prev, { key: "", value: "" }]), [setTempUtmPairs]);
    const handleDeleteTempPair = useCallback((index) => setTempUtmPairs(prev => prev.filter((_, i) => i !== index)), [setTempUtmPairs]);


    // Show add form when no links exist
    useEffect(() => {
        setShowAddForm(links.length === 0);
    }, [links.length]);


    const selectedLink = useMemo(() => {
        if (links.length === 0) return null;
        if (selectedLinkIndex === null) {
            const defaultLink = links.find(link => link.isDefault);
            if (defaultLink) {
                const defaultIndex = links.indexOf(defaultLink);
                setSelectedLinkIndex(defaultIndex);
                return defaultLink;
            }
            setSelectedLinkIndex(0);
            return links[0];
        }
        if (selectedLinkIndex >= 0 && selectedLinkIndex < links.length) {
            return links[selectedLinkIndex];
        }
        setSelectedLinkIndex(0);
        return links[0];
    }, [links, selectedLinkIndex]);


    // --- Handlers: UTM Templates ---
    const handleAddUtmTemplate = useCallback(() => {
        const names = new Set(draftUtmTemplates.map(template => template.name.trim().toLowerCase()));
        let number = draftUtmTemplates.length + 1;
        while (names.has(`template ${number}`)) number += 1;
        setDraftUtmTemplates([...draftUtmTemplates, { name: `Template ${number}`, pairs: DEFAULT_PREFILL_PAIRS, isDefault: false }]);
        setActiveUtmTemplateIndex(draftUtmTemplates.length);
        setRawUtmString("");
        setShowUtmFetchNotice(false);
    }, [draftUtmTemplates]);

    const handleRenameUtmTemplate = useCallback((name) => {
        setDraftUtmTemplates(prev => prev.map((template, i) => i === activeUtmTemplateIndex ? { ...template, name } : template));
    }, [activeUtmTemplateIndex]);

    // The default applies to the account settings right away (no Save in this popup); the page's Save still persists it.
    // savedIndex links a draft to its saved template; a new template made default is added to the settings as it is.
    const handleSetDefaultUtmTemplate = useCallback((index) => {
        const target = draftUtmTemplates[index];
        if (!target) return;
        const name = target.name.trim();
        let savedIndex = target.savedIndex;
        if (savedIndex === undefined) {
            if (!name) {
                toast.error("Name this template before making it the default");
                return;
            }
            if (utmTemplates.some(template => template.name.toLowerCase() === name.toLowerCase())) {
                toast.error("A UTM template with this name already exists");
                return;
            }
            savedIndex = utmTemplates.length;
            setUtmTemplates([...utmTemplates.map(template => ({ ...template, isDefault: false })), { name, pairs: target.pairs, isDefault: true }]);
        } else {
            setUtmTemplates(utmTemplates.map((template, i) => ({ ...template, isDefault: i === savedIndex })));
        }
        setDraftUtmTemplates(prev => prev.map((template, i) => ({ ...template, isDefault: i === index, ...(i === index ? { savedIndex } : {}) })));
    }, [draftUtmTemplates, utmTemplates, setUtmTemplates]);

    const handleDeleteUtmTemplate = useCallback((index) => {
        setDraftUtmTemplates(prev => {
            if (prev.length <= 1) return prev;
            const next = prev.filter((_, i) => i !== index);
            if (prev[index].isDefault) next[0] = { ...next[0], isDefault: true };
            return next;
        });
        setActiveUtmTemplateIndex(current => (current === index ? 0 : current > index ? current - 1 : current));
    }, []);


    // --- Handlers: Link Management ---
    const handleLinkSelect = useCallback((linkIndex) => {
        setSelectedLinkIndex(linkIndex);
        setLinkDropdownOpen(false);
    }, []);

    const handleImportLink = useCallback((linkUrl) => {
        if (links.some(link => link.url === linkUrl)) {
            toast.error("This link already exists");
            return;
        }
        const newLink = {
            url: linkUrl,
            createdAt: new Date().toISOString(),
            isDefault: links.length === 0
        };
        setLinks(prev => [...prev, newLink]);
    }, [links, setLinks]);

    const handleImportAllLinks = useCallback((event) => {
        if (event) { event.stopPropagation(); event.preventDefault(); }

        const newLinks = [];
        for (const linkUrl of linkImportPreview) {
            if (!links.some(link => link.url === linkUrl)) {
                newLinks.push({
                    url: linkUrl,
                    createdAt: new Date().toISOString(),
                    isDefault: links.length === 0 && newLinks.length === 0
                });
            }
        }

        if (newLinks.length > 0) {
            setLinks(prev => [...prev, ...newLinks]);
        } else {
            toast.info("All links already exist");
        }
    }, [linkImportPreview, links, setLinks]);



    const handleAddNewLink = useCallback(() => {
        if (!newLinkUrl.trim()) {
            toast.error("Please enter a link URL");
            return;
        }
        if (links.some(link => link.url === newLinkUrl.trim())) {
            toast.error("This link already exists");
            return;
        }
        const newLink = {
            url: newLinkUrl.trim(),
            title: newLinkTitle.trim(),
            createdAt: new Date().toISOString(),
            isDefault: links.length === 0
        };
        setLinks(prev => [...prev, newLink]);
        setSelectedLinkIndex(links.length);
        setNewLinkUrl("");
        setNewLinkTitle("");
        setShowAddForm(false);
    }, [newLinkUrl, newLinkTitle, links, setLinks]);



    const handleSetAsDefault = useCallback(() => {
        if (!selectedLink || selectedLink.isDefault) return;
        setLinks(prev => prev.map((link, index) => ({
            ...link,
            isDefault: index === selectedLinkIndex
        })));
    }, [selectedLink, selectedLinkIndex, setLinks]);

    const handleDeleteLink = useCallback((linkUrl) => {
        const linkIndex = links.findIndex(l => l.url === linkUrl);
        if (linkIndex === -1) return;

        const linkToDelete = links[linkIndex];
        const updatedLinks = links.filter((_, index) => index !== linkIndex);

        if (linkToDelete.isDefault && updatedLinks.length > 0) {
            updatedLinks[0].isDefault = true;
        }
        setLinks(updatedLinks);
        if (selectedLinkIndex >= updatedLinks.length) {
            setSelectedLinkIndex(updatedLinks.length - 1);
        } else if (selectedLinkIndex > linkIndex) {
            setSelectedLinkIndex(selectedLinkIndex - 1);
        }
        setLinkDropdownOpen(false);
    }, [links, selectedLinkIndex, setLinks]);




    // --- API: Import Links Only ---
    const fetchRecentLinks = useCallback(async ({ after = null, excludeLinks = [] } = {}) => {
        const res = await fetch(`${API_BASE_URL}/auth/fetch-recent-links`, {
            method: "POST",
            credentials: "include",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                adAccountId: selectedAdAccount,
                after,
                excludeLinks
            })
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || "Failed to fetch recent links");
        }

        return {
            links: mergeUniqueLinks(data.links || []),
            nextCursor: data.nextCursor || null
        };
    }, [selectedAdAccount]);

    const handleOpenLinkImport = useCallback(async () => {
        if (!selectedAdAccount) {
            toast.error("No ad account selected");
            return;
        }
        setIsFetchingLinks(true);
        setShowLinkImportModal(true);
        setLinkImportPreview([]);
        setLinkPaginationCursor(null);
        try {
            const data = await fetchRecentLinks();
            setLinkImportPreview(data.links);
            setLinkPaginationCursor(data.nextCursor);
        } catch (err) {
            toast.error("Failed to fetch recent links");
            console.error("Link import error:", err);
        } finally {
            setIsFetchingLinks(false);
        }
    }, [fetchRecentLinks, selectedAdAccount]);

    const handleLoadMoreLinks = useCallback(async () => {
        if (!linkPaginationCursor) {
            toast.info("No more links available");
            return;
        }

        setIsLoadingMoreLinks(true);
        try {
            const data = await fetchRecentLinks({
                after: linkPaginationCursor,
                excludeLinks: linkImportPreview
            });
            setLinkPaginationCursor(data.nextCursor);

            const mergedLinks = mergeUniqueLinks(linkImportPreview, data.links);
            if (mergedLinks.length === linkImportPreview.length) {
                toast.info("No more unique links found");
            }
            setLinkImportPreview(mergedLinks);
        } catch (err) {
            toast.error("Failed to load more links");
            console.error("Load more links error:", err);
        } finally {
            setIsLoadingMoreLinks(false);
        }
    }, [fetchRecentLinks, linkImportPreview, linkPaginationCursor]);



    // --- API: Setup UTMs (Fetch & Modal) ---
    const handleOpenUtmSetup = useCallback(async () => {
        if (!selectedAdAccount) return;

        setShowUtmSetupModal(true);
        setUtmFetchError(false); // Reset error state on open
        setRawUtmString("");

        // Copy current real settings to draft, starting on the default template
        const drafts = utmTemplates.length > 0
            ? utmTemplates.map((template, savedIndex) => ({ ...template, pairs: [...template.pairs], savedIndex }))
            : [{ name: DEFAULT_UTM_TEMPLATE_NAME, pairs: [], isDefault: true }];
        const defaultIndex = Math.max(0, drafts.findIndex(template => template.isDefault));
        const currentPairs = drafts[defaultIndex].pairs;
        setDraftUtmTemplates(drafts);
        setActiveUtmTemplateIndex(defaultIndex);
        const setDefaultDraftPairs = (pairs) => setDraftUtmTemplates(prev => prev.map((template, i) => i === defaultIndex ? { ...template, pairs } : template));

        // With several templates the user's saved ones stay as they are; recent-ad UTMs only seed a single set.
        if (drafts.length > 1) {
            setShowUtmFetchNotice(false);
            return;
        }
        setShowUtmFetchNotice(true);
        setIsFetchingUtms(true);

        try {
            const res = await fetch(`${API_BASE_URL}/auth/fetch-recent-utms?adAccountId=${selectedAdAccount}`, { credentials: "include" });
            const data = await res.json();

            if (data.pairs && data.pairs.length > 0) {
                setDefaultDraftPairs(data.pairs); // Update Draft
            } else if (currentPairs.length === 0) {
                setDefaultDraftPairs(DEFAULT_PREFILL_PAIRS); // Suggest Defaults in Draft
                setUtmFetchError(true);
            }
        } catch (err) {
            if (currentPairs.length === 0) setDefaultDraftPairs(DEFAULT_PREFILL_PAIRS);
        } finally {
            setIsFetchingUtms(false);
        }
    }, [selectedAdAccount, utmTemplates]);

    const handleExtractUtms = useCallback(() => {
        if (!rawUtmString.trim()) return;
        const queryString = rawUtmString.includes('?') ? rawUtmString.split('?')[1] : rawUtmString;

        const newPairs = queryString.split('&')
            .filter(part => part.includes('='))
            .map(part => {
                const [key, ...valueParts] = part.split('=');
                return {
                    key: key.trim(),
                    value: valueParts.join('=').trim()
                };
            });

        if (newPairs.length > 0) {
            setTempUtmPairs(newPairs);
            setRawUtmString("");
            toast.success("UTMs extracted successfully");
        } else {
            toast.error("No valid UTM parameters found");
        }
    }, [rawUtmString, setTempUtmPairs]); // Update dependency here as well

    const handleSaveUtms = useCallback(() => {
        const named = draftUtmTemplates.map(template => ({ ...template, name: template.name.trim() }));
        if (named.length > 1) {
            if (named.some(template => !template.name)) {
                toast.error("Give every UTM template a name");
                return;
            }
            const names = named.map(template => template.name.toLowerCase());
            if (new Set(names).size !== names.length) {
                toast.error("UTM template names must be different");
                return;
            }
        }
        // A single set with no parameters means no UTMs, as before templates existed
        const isEmpty = named.length === 1 && !named[0].pairs.some(pair => pair.key?.trim());
        setUtmTemplates(isEmpty ? [] : named.map(template => ({ name: template.name || DEFAULT_UTM_TEMPLATE_NAME, pairs: template.pairs, isDefault: template.isDefault })));
        setShowUtmSetupModal(false);
    }, [draftUtmTemplates, setUtmTemplates]);



    // Memoized filtered suggestions
    const filteredSuggestions = useMemo(() =>
        VALUE_SUGGESTIONS.filter(suggestion =>
            inputValue === "" || suggestion.toLowerCase().includes(inputValue.toLowerCase())
        ),
        [inputValue]
    )

    // Keep the portalled suggestions dropdown aligned to its input while open.
    useEffect(() => {
        if (openIndex === null) return
        const update = () => {
            if (anchorElRef.current) setAnchorRect(anchorElRef.current.getBoundingClientRect())
        }
        window.addEventListener("scroll", update, true)
        window.addEventListener("resize", update)
        return () => {
            window.removeEventListener("scroll", update, true)
            window.removeEventListener("resize", update)
        }
    }, [openIndex])

    return (
        <div className="p-4 bg-[#f5f5f5] rounded-2xl space-y-3 w-full max-w-3xl">
            {/* Section Header */}
            <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                    <LinkIcon
                        alt="link icon"
                        className="w-4 h-4 grayscale brightness-75 contrast-75 opacity-60"
                    />
                    <span className="text-sm font-medium">Link Parameters</span>
                </div>
                {/* Requirement 1: Only Import Links */}
                <Button
                    variant="outline"
                    className="text-xs gap-1 px-3.5 pl-2.5 border-gray-300 rounded-2xl py-4.5 bg-zinc-800 text-white shadow hover:text-white hover:bg-zinc-900"
                    onClick={handleOpenLinkImport}
                >
                    <Download className="w-4 h-4 text-white" />
                    Import Links from Recent Ads
                </Button>
            </div>

            {/* Link Selection and Management (Unchanged) */}
            <div className="space-y-2">
                <div className="space-y-1">
                    <label className="text-sm font-semibold">Landing Page Links</label>
                    <p className="text-xs text-gray-500">
                        Add and set default links for your ads.
                    </p>
                </div>

                {links.length > 0 && (
                    <Popover open={linkDropdownOpen} onOpenChange={open => { setLinkDropdownOpen(open); setLinkSearch(""); }}>
                        <PopoverAnchor asChild>
                            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,140px)_auto] gap-2 items-center">
                                <PopoverTrigger asChild>
                                    <Button
                                        variant="outline"
                                        role="combobox"
                                        className="h-9 min-w-0 justify-between rounded-2xl border border-gray-300 bg-white shadow hover:bg-white px-3 py-2"
                                        disabled={links.length === 0}
                                    >
                                        {selectedLink ? (
                                            <div className="flex min-w-0 items-center justify-between w-full">
                                                <LinkLabel link={selectedLink} showTitle={false} />
                                                {selectedLink.isDefault && (
                                                    <span className="ml-2 text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded-lg">
                                                        Default
                                                    </span>
                                                )}
                                            </div>
                                        ) : (
                                            "No links available"
                                        )}
                                        <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                    </Button>
                                </PopoverTrigger>

                                <LinkTitleInput
                                    aria-label="Selected link title (optional)"
                                    placeholder="Title (Optional)"
                                    value={selectedLink?.title || ""}
                                    onChange={event => {
                                        const title = event.target.value;
                                        setLinks(previous => previous.map(item => item.url === selectedLink?.url ? { ...item, title } : item));
                                    }}
                                    className="h-9 min-w-0 rounded-2xl border-gray-300 py-2 bg-white shadow"
                                />

                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="rounded-xl px-3 whitespace-nowrap"
                                    disabled={!selectedLink || selectedLink.isDefault}
                                    onClick={handleSetAsDefault}
                                >
                                    Set as Default
                                </Button>
                            </div>
                        </PopoverAnchor>
                        <PopoverContent
                            className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-2rem)] p-0 bg-white shadow-lg rounded-2xl"
                            align="start"
                            sideOffset={5}
                            style={{
                                minWidth: "var(--radix-popover-trigger-width)",
                                width: "var(--radix-popover-trigger-width)",
                            }}
                        >
                            <Command shouldFilter={false}>
                                <div className="flex items-center pr-2"><CommandInput wrapperClassName="min-w-0 flex-1 border-gray-200 bg-gray-50" placeholder="Search links or titles..." value={linkSearch} onValueChange={setLinkSearch} /><LinkSortMenu mode={linkSortMode} onChange={setLinkSortMode} /></div>
                                <CommandList className="max-h-[500px] overflow-y-auto p-1">
                                    {filteredLinks.length === 0 && <p className="p-4 text-center text-sm text-gray-500">No links found.</p>}
                                    {filteredLinks.map((link) => (
                                        <CommandItem
                                            key={link.url}
                                            value={link.url}
                                            onSelect={() => handleLinkSelect(links.indexOf(link))}
                                            className="cursor-pointer px-3 py-2 hover:bg-gray-100 rounded-xl m-1 group relative"
                                        >
                                            <div className="flex items-center justify-between w-full pr-6">
                                                <div className="flex items-center min-w-0 flex-1">
                                                    <LinkLabel link={link} />
                                                    {link.isDefault && (
                                                        <span className="ml-2 text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded-lg whitespace-nowrap flex-shrink-0">
                                                            Default
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                className="absolute right-2 p-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200 hover:bg-red-50 rounded flex-shrink-0"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    e.preventDefault();
                                                    handleDeleteLink(link.url);
                                                }}
                                            >
                                                <Trash2 className="w-3 h-3 text-gray-400 hover:text-red-500" />
                                            </button>
                                        </CommandItem>
                                    ))}
                                </CommandList>
                            </Command>
                        </PopoverContent>
                    </Popover>
                )}

                {showAddForm ? (
                    <div className="border border-gray-200 rounded-2xl p-3 bg-white space-y-3">
                        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,140px)] gap-2">
                            <Input
                                placeholder="Enter Link URL"
                                value={newLinkUrl}
                                onChange={(e) => setNewLinkUrl(e.target.value)}
                                className="h-9 min-w-0 rounded-2xl border-gray-300 py-2 bg-white shadow"
                            />
                            <LinkTitleInput aria-label="Link title (optional)" placeholder="Title (Optional)" value={newLinkTitle} onChange={event => setNewLinkTitle(event.target.value)} className="h-9 min-w-0 rounded-2xl border-gray-300 py-2 bg-white shadow" />
                        </div>
                        <div className="flex gap-2">
                            <Button
                                onClick={handleAddNewLink}
                                className="bg-blue-500 text-white rounded-[14px] hover:bg-blue-600"
                                size="sm"
                            >
                                Add Link
                            </Button>
                            <Button
                                onClick={() => {
                                    setShowAddForm(false);
                                    setNewLinkUrl("");
                                    setNewLinkTitle("");
                                }}
                                variant="outline"
                                className="rounded-[14px]"
                                size="sm"
                            >
                                Cancel
                            </Button>
                        </div>
                    </div>
                ) : (
                    <Button
                        onClick={() => setShowAddForm(true)}
                        className="bg-zinc-600 text-white w-full rounded-[14px] hover:zinc-800 mt-2 h-[40px]"
                    >
                        <Plus className="w-4 h-4 mr-2" />
                        Add New Link
                    </Button>
                )}
            </div>

            {/* Requirement 2: Set Up UTMs Button */}
            <div className="pt-4 border-t border-gray-200">
                <div className="space-y-1 mb-2">
                    <label className="text-sm font-semibold">UTM Parameters</label>
                    <p className="text-xs text-gray-500">
                        Configure tracking parameters for your links.
                    </p>
                </div>

                {/* Show summary if pairs exist, otherwise just button */}
                {utmPairs.length > 0 && (
                    <div className="mb-3">
                        <p className="text-xs font-semibold mb-1 text-zinc-700">{utmTemplates.length > 1 ? "Default UTMs" : "Saved UTMs"}</p>
                        <div className="flex flex-wrap gap-2">
                            {utmPairs.map((pair, i) => (
                                pair.key && <span key={i} className="text-xs bg-gray-200 px-2 py-1 rounded-md text-gray-600">
                                    {pair.key}={pair.value}
                                </span>
                            ))}
                        </div>

                    </div>
                )}



                <Button
                    onClick={handleOpenUtmSetup}
                    className="bg-zinc-600 text-white w-full rounded-[14px] hover:bg-zinc-800 mt-2 h-[40px]"
                >
                    <Settings2 className="w-4 h-4 mr-2" />
                    Set Up UTMs
                </Button>
            </div>

            {/* Display Link */}
            <div className="pt-4 border-t border-gray-200">
                <div className="flex items-center gap-2 mb-2">
                    <Checkbox
                        id="enableDisplayLink"
                        checked={enableDisplayLink}
                        className="border-gray-300 w-4 h-4 rounded-md"
                        onCheckedChange={(checked) => {
                            setDisplayLinks(checked ? [""] : []);
                        }}
                    />
                    <label htmlFor="enableDisplayLink" className="text-sm font-semibold cursor-pointer">
                        Add Display Link
                    </label>
                </div>

                {enableDisplayLink && (
                    <div className="space-y-2">
                        {displayLinks.map((url, index) => (
                            <div key={index} className="flex items-center gap-2">
                                <Input
                                    aria-label={`Display link ${index + 1}`}
                                    placeholder="e.g. yourbrand.com"
                                    value={url}
                                    onChange={(e) => setDisplayLinks(previous => previous.map((value, i) => i === index ? e.target.value : value))}
                                    className="rounded-2xl border-gray-300 py-4.5 bg-white shadow"
                                />
                                {displayLinks.length > 1 && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`Remove display link ${index + 1}`}
                                        onClick={() => setDisplayLinks(previous => previous.filter((_, i) => i !== index))}
                                    >
                                        <Trash2 className="w-4 h-4 text-gray-600 hover:text-red-500" />
                                    </Button>
                                )}
                            </div>
                        ))}
                        {displayLinks.every(url => url.trim()) && (
                            <Button
                                type="button"
                                variant="outline"
                                className="w-full rounded-xl"
                                onClick={() => setDisplayLinks(previous => [...previous, ""])}
                            >
                                <Plus className="w-4 h-4 mr-2" />
                                Add Display Link
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {/* --- MODAL 1: IMPORT LINKS (Modified to remove Tabs) --- */}
            {showLinkImportModal && (
                <div className="fixed inset-0 z-[9999] bg-black/30 flex justify-center items-center"
                    style={{ top: -20, left: 0, right: 0, bottom: 0, position: 'fixed' }}
                    onClick={() => setShowLinkImportModal(false)}
                >
                    <div className="bg-white rounded-[32px] max-h-[80vh] overflow-y-auto w-[600px] shadow-xl relative border border-gray-200"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="sticky top-0 bg-white z-10 px-6 pt-5 pb-2 flex justify-between items-center">
                            <h3 className="text-lg font-semibold">Import Recent Links</h3>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="rounded-2xl hover:bg-gray-100"
                                onClick={() => setShowLinkImportModal(false)}
                            >
                                <X className="w-5 h-5" />
                            </Button>
                        </div>

                        <div className="px-6 pb-6 pt-2">
                            {isFetchingLinks ? (
                                <div className="flex flex-col items-center justify-center py-10 space-y-4">
                                    <RotateLoader size={6} margin={-16} color="#adadad" />
                                    <span className="text-sm text-gray-600">Fetching links…</span>
                                </div>
                            ) : linkImportPreview.length > 0 ? (
                                <>
                                    <div className="flex items-center justify-between mb-3">
                                        <p className="text-sm text-gray-500">
                                            Found {linkImportPreview.length} unique recent link{linkImportPreview.length > 1 ? 's' : ''}.
                                        </p>
                                        <Button
                                            className="rounded-2xl bg-zinc-800 px-4 text-white hover:bg-black"
                                            onClick={handleImportAllLinks}
                                        >
                                            <Download className="h-4 w-4 text-white" />
                                            Import All
                                        </Button>
                                    </div>

                                    <div className="space-y-2 rounded-[24px] border border-gray-200 bg-gray-50 p-2">
                                        {linkImportPreview.map((linkUrl, idx) => {
                                            const alreadyExists = links.some(link => link.url === linkUrl);
                                            return (
                                                <div key={idx} className="flex gap-3 items-center">
                                                    <div className={`flex-1 rounded-2xl border border-gray-300 bg-white px-3 py-2 text-sm shadow-xs truncate ${alreadyExists ? 'opacity-50' : 'text-zinc-800'}`}>
                                                        {linkUrl}
                                                    </div>
                                                    <Button
                                                        size="sm"
                                                        className="h-7 rounded-xl px-4 py-0.5"
                                                        variant={alreadyExists ? "outline" : "default"}
                                                        disabled={alreadyExists}
                                                        onClick={() => handleImportLink(linkUrl)}
                                                    >
                                                        {alreadyExists ? "Exists" : "Import"}
                                                    </Button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                    <Button
                                        type="button"
                                        className="mt-4 h-11 w-full rounded-2xl bg-zinc-700 text-white hover:bg-black"
                                        onClick={handleLoadMoreLinks}
                                        disabled={isFetchingLinks || isLoadingMoreLinks}
                                    >
                                        {isLoadingMoreLinks ? (
                                            <>
                                                <Loader className="w-4 h-4 animate-spin mr-2" />
                                                Fetching More Links...
                                            </>
                                        ) : (
                                            "Fetch More Links"
                                        )}
                                    </Button>
                                </>
                            ) : (
                                <div className="py-10 text-center">
                                    <p className="text-sm text-gray-500">No recent links found in your ads.</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* --- MODAL 2: UTM SETUP (New Requirement) --- */}
            {showUtmSetupModal && (
                <div className="fixed inset-0 z-[9999] bg-black/30 flex justify-center items-center"
                    style={{ top: -20, left: 0, right: 0, bottom: 0, position: 'fixed' }}
                    onClick={() => setShowUtmSetupModal(false)}
                >
                    <div className="bg-white rounded-2xl max-h-[85vh] w-[600px] shadow-xl relative border border-gray-200 flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="px-6 py-5 border-b border-gray-200 flex justify-between items-center bg-white rounded-t-2xl">
                            <div>
                                <h3 className="text-lg font-semibold">Configure UTMs</h3>
                                <p className="text-xs text-gray-500 mt-1">Manage your URL tracking parameters.</p>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    onClick={handleAddUtmTemplate}
                                    className="h-9 rounded-xl bg-zinc-800 px-3 text-xs text-white hover:bg-zinc-900"
                                >
                                    <Plus className="h-4 w-4" />
                                    New Template
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="rounded-full hover:bg-gray-100"
                                    onClick={() => setShowUtmSetupModal(false)}
                                >
                                    <X className="w-5 h-5" />
                                </Button>
                            </div>
                        </div>

                        {/* Content */}
                        <div className="p-6 overflow-y-auto">
                            {/* Template picker + name, once there is more than one UTM template */}
                            {hasUtmTemplates && (
                                <div className="mb-4 space-y-3">
                                    <div className="space-y-1 flex flex-col">
                                        <label className="text-xs font-semibold text-gray-600 block">UTM Template</label>
                                        <UtmTemplateManagerDropdown
                                            templates={draftUtmTemplates}
                                            activeIndex={activeUtmTemplateIndex}
                                            onSelect={(index) => { setActiveUtmTemplateIndex(index); setRawUtmString(""); }}
                                            onSetDefault={handleSetDefaultUtmTemplate}
                                            onDelete={handleDeleteUtmTemplate}
                                            onAddNew={handleAddUtmTemplate}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label htmlFor="utm-template-name" className="text-xs font-semibold text-gray-600 block">Template Name</label>
                                        <Input
                                            id="utm-template-name"
                                            placeholder="e.g. Default"
                                            maxLength={100}
                                            value={draftUtmTemplates[activeUtmTemplateIndex]?.name || ""}
                                            onChange={(e) => handleRenameUtmTemplate(e.target.value)}
                                            className="h-9 rounded-2xl border-gray-300 bg-white shadow"
                                        />
                                    </div>
                                </div>
                            )}

                            {/* Extract Section */}
                            <div className="mb-6 bg-gray-50 p-4 rounded-xl border border-gray-100">
                                <label className="text-xs font-semibold text-gray-600 block mb-2">Extract from String</label>
                                <div className="flex gap-2 items-center">
                                    <Input
                                        placeholder="Paste UTM string here eg: utm_source=facebook&utm_campaign={{campaign.name}}&utm_medium=paid&utm_content={{ad.name}}&utm_term={{adset.name}}"
                                        value={rawUtmString}
                                        onChange={(e) => setRawUtmString(e.target.value)}
                                        className="rounded-2xl border-gray-300 bg-white shadow placeholder:text-xs h-9"
                                    />
                                    <Button
                                        onClick={handleExtractUtms}
                                        disabled={!rawUtmString}
                                        className="bg-blue-600 text-white text-xs rounded-xl hover:bg-blue-700 whitespace-nowrap h-9"
                                    >
                                        Extract
                                    </Button>
                                </div>
                            </div>

                            {/* Requirement 6: Loading Spinner / Main Grid */}
                            {isFetchingUtms ? (
                                <div className="flex flex-col items-center justify-center py-12 space-y-4">
                                    <RotateLoader size={6} margin={-16} color="#adadad" />
                                    <span className="text-sm text-gray-600">Looking for recent UTMs...</span>
                                </div>
                            ) : (
                                <>
                                    {/* Requirement 5: No UTMs found label */}
                                    {showUtmFetchNotice && !utmFetchError && (
                                        <div className="mb-4 p-3 bg-green-50 text-green-800 text-xs rounded-xl border border-green-100">
                                            We found these UTMs from your recent ads.
                                        </div>
                                    )}

                                    {/* Error/Default Label */}
                                    {showUtmFetchNotice && utmFetchError && (
                                        <div className="mb-4 p-3 bg-blue-50 text-blue-800 text-xs rounded-xl border border-blue-100">
                                            No recent UTMs found on Ad Account. Showing suggested default values.
                                        </div>
                                    )}


                                    <div className="flex flex-col space-y-3">
                                        {/* 1. Iterate over tempUtmPairs */}
                                        {tempUtmPairs.map((pair, i) => (
                                            <div key={i} className="flex gap-2 items-center">
                                                {/* KEY INPUT */}
                                                <Input
                                                    placeholder="Key"
                                                    value={pair.key}
                                                    // 2. Use handleTempPairChange
                                                    onChange={(e) => handleTempPairChange(i, "key", e.target.value)}
                                                    className="rounded-2xl flex-1 border-gray-300 bg-white shadow h-10"
                                                />

                                                {/* VALUE INPUT */}
                                                <div className="relative flex-1">
                                                    <Input
                                                        placeholder={`Value`}
                                                        value={pair.value}
                                                        // 3. Use handleTempPairChange
                                                        onChange={(e) => {
                                                            setInputValue(e.target.value)
                                                            handleTempPairChange(i, "value", e.target.value)
                                                        }}
                                                        onFocus={(e) => {
                                                            setInputValue("")
                                                            anchorElRef.current = e.currentTarget
                                                            setAnchorRect(e.currentTarget.getBoundingClientRect())
                                                            setOpenIndex(i)
                                                        }}
                                                        onBlur={() => {
                                                            // Guard against a stale blur (e.g. after picking a
                                                            // suggestion, focus stays put, then the user clicks
                                                            // another field) closing a different field's dropdown.
                                                            setTimeout(() => setOpenIndex(prev => (prev === i ? null : prev)), 150)
                                                        }}
                                                        className="rounded-2xl w-full border-gray-300 bg-white shadow h-10"
                                                    />
                                                </div>

                                                {/* DELETE BUTTON */}
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    // 5. Use handleDeleteTempPair
                                                    onClick={() => handleDeleteTempPair(i)}
                                                    className="hover:bg-red-50 rounded-full h-8 w-8 shrink-0"
                                                >
                                                    <Trash2 className="w-4 h-4 text-gray-400 hover:text-red-500" />
                                                </Button>
                                            </div>
                                        ))}
                                    </div>

                                    {/* ADD BUTTON */}
                                    <Button
                                        // 6. Use handleAddTempPair
                                        onClick={handleAddTempPair}
                                        className="w-full rounded-2xl mt-4 bg-zinc-800 text-white hover:bg-zinc-900 border-none shadow-none"
                                    >
                                        <Plus className="w-4 h-4 mr-2" />
                                        Add New Parameter
                                    </Button>

                                    {/* VALUE SUGGESTIONS DROPDOWN — portalled to body so it
                                        renders above the modal and isn't clipped by its scroll box */}
                                    {openIndex !== null && anchorRect && filteredSuggestions.length > 0 && createPortal(
                                        <div
                                            style={{
                                                position: "fixed",
                                                top: anchorRect.bottom + 4,
                                                left: anchorRect.left,
                                                width: anchorRect.width,
                                                zIndex: 10000,
                                            }}
                                            className="bg-white border border-gray-200 rounded-2xl shadow-lg p-2 max-h-[200px] overflow-hidden"
                                        >
                                            <Command className="h-full">
                                                <CommandList className="max-h-[180px] overflow-y-auto">
                                                    {filteredSuggestions.map((suggestion, index) => (
                                                        <CommandItem
                                                            key={index}
                                                            value={suggestion}
                                                            onMouseDown={(e) => {
                                                                e.preventDefault();
                                                                handleTempPairChange(openIndex, "value", suggestion)
                                                                setOpenIndex(null)
                                                            }}
                                                            className="cursor-pointer px-3 py-2 hover:bg-gray-100 rounded-lg text-sm"
                                                        >
                                                            {suggestion}
                                                        </CommandItem>
                                                    ))}
                                                </CommandList>
                                            </Command>
                                        </div>,
                                        document.body
                                    )}
                                </>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="p-4 bg-white rounded-b-2xl border-t border-gray-200">
                            <Button
                                className="w-full bg-blue-600 text-white rounded-2xl hover:bg-blue-700 h-12"
                                onClick={handleSaveUtms}
                            >
                                Save & Close
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

export default memo(LinkParameters)


// Shared saved-link dropdowns and sort preferences used in settings and the ad form.
export const compareNames = (a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });

export function sortLinks(links, mode = "created") {
  // Legacy links have no timestamp; their saved array order is their creation order.
  const entries = [...(links || [])];
  if (mode === "alphabetical") return entries.sort((a, b) => compareNames(a.title?.trim() || a.url, b.title?.trim() || b.url) || compareNames(a.url, b.url));
  const createdTime = link => {
    const raw = link.createdAt;
    if (typeof raw === "number") return raw;
    if (raw?.seconds || raw?._seconds) return (raw.seconds || raw._seconds) * 1000;
    return Date.parse(raw) || 0;
  };
  entries.sort((a, b) => createdTime(a) - createdTime(b));
  return mode === "newest" ? entries.reverse() : entries;
}

export function useSortPreference(key, fallback) {
  const read = useCallback(() => {
    try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
  }, [key, fallback]);
  const [value, setValue] = useState(read);
  useEffect(() => {
    const refresh = () => setValue(read());
    window.addEventListener("storage", refresh);
    window.addEventListener("settings-sort-changed", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("settings-sort-changed", refresh);
    };
  }, [read]);
  const update = useCallback(next => {
    setValue(next);
    try { localStorage.setItem(key, next); } catch { /* Preference still works for this session. */ }
    window.dispatchEvent(new Event("settings-sort-changed"));
  }, [key]);
  return [value, update];
}

export function LinkLabel({ link, showTitle = true }) {
  return <TooltipProvider delayDuration={250}><Tooltip>
    <TooltipTrigger asChild>
      <span className="flex min-w-0 flex-1 items-center gap-2 text-left">
        {showTitle && link.title?.trim() && <span className="max-w-[50%] shrink-0 truncate font-semibold text-zinc-900">{link.title.trim()}</span>}
        <span className="truncate font-normal text-black">{link.url}</span>
      </span>
    </TooltipTrigger>
    <TooltipContent className="z-[100] max-w-sm break-all rounded-xl bg-zinc-800 px-3 py-2 text-white">{link.title?.trim() ? `[${link.title.trim()} - ${link.url}]` : link.url}</TooltipContent>
  </Tooltip></TooltipProvider>;
}

export function LinkSortMenu({ mode, onChange }) {
  return <DropdownMenu><DropdownMenuTrigger asChild>
    <Button type="button" variant="ghost" size="icon" aria-label="Sort links" className="h-8 w-8 shrink-0 rounded-xl"><ArrowUpDown className="h-3.5 w-3.5 text-gray-500" /></Button>
  </DropdownMenuTrigger><DropdownMenuContent align="end" className="z-[100] rounded-xl bg-white">
    {[['alphabetical', 'Alphabetical (A–Z)'], ['created', 'Date created (oldest first)'], ['newest', 'Date created (newest first)']].map(([value, label]) =>
      <DropdownMenuItem key={value} onSelect={() => onChange(value)} className="gap-3 rounded-lg">{label}{mode === value && <Check className="ml-auto h-3.5 w-3.5 text-blue-500" />}</DropdownMenuItem>)}
  </DropdownMenuContent></DropdownMenu>;
}

export function SavedLinkSelector({ links, value, onValueChange, disabled, className = "", label = "Select a link" }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useSortPreference("linkSortMode", "created");
  const selected = links.find(link => link.url === value);
  const filtered = sortLinks(links, mode).filter(link => `${link.title || ""} ${link.url}`.toLowerCase().includes(query.toLowerCase().trim()));
  return <Popover open={open} onOpenChange={next => { setOpen(next); setQuery(""); }}>
    <PopoverTrigger asChild><Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-label={label} disabled={disabled} className={`w-full min-w-0 justify-between rounded-2xl border-gray-300 bg-white shadow hover:bg-white ${className}`}>
      {selected ? <LinkLabel link={selected} /> : <span className="truncate font-normal">{value || label}</span>}
      <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
    </Button></PopoverTrigger>
    <PopoverContent align="start" className="z-[60] w-[var(--radix-popover-trigger-width)] min-w-[250px] max-w-[calc(100vw-2rem)] rounded-2xl bg-white p-0 shadow-lg">
      <Command shouldFilter={false} className="rounded-2xl">
        <div className="flex items-center pr-2"><CommandInput wrapperClassName="min-w-0 flex-1 border-gray-200 bg-gray-50" placeholder="Search links or titles..." value={query} onValueChange={setQuery} /><LinkSortMenu mode={mode} onChange={setMode} /></div>
        <CommandList className="p-1"><CommandEmpty>No links found.</CommandEmpty>
          {filtered.map(link => <CommandItem key={link.url} value={link.url} onSelect={() => { onValueChange(link.url); setOpen(false); }} className="m-1 cursor-pointer rounded-xl px-3 py-2 data-[selected=true]:bg-gray-100">
            <LinkLabel link={link} />
            {link.isDefault && <span className="shrink-0 rounded-lg bg-blue-100 px-2 py-0.5 text-xs text-blue-800">Default</span>}
            {value === link.url && <Check className="h-4 w-4 shrink-0 text-blue-500" />}
          </CommandItem>)}
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>;
}

function LinkTitleInput({ value, ...props }) {
  return <TooltipProvider delayDuration={250}><Tooltip>
    <TooltipTrigger asChild><Input {...props} value={value} /></TooltipTrigger>
    {value?.trim() && <TooltipContent className="z-[100] max-w-sm break-words rounded-xl bg-zinc-800 px-3 py-2 text-white">{value}</TooltipContent>}
  </Tooltip></TooltipProvider>;
}
