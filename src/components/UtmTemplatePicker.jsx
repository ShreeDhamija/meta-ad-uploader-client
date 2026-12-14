import { useState } from "react"
import PropTypes from "prop-types"
import { Check, ChevronDown, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandItem, CommandList } from "@/components/ui/command"
import { cn } from "@/lib/utils"
import { getDefaultUtmTemplate } from "@/lib/utmTemplates"

// UTM template popups open instantly (no fade-in).
const NO_OPEN_ANIMATION = "data-[state=open]:animate-none"
const ROW_ACTION = "shrink-0 rounded-lg px-2 py-0.5 text-xs text-gray-600 opacity-0 transition-opacity hover:bg-gray-200 group-hover:opacity-100"

const templatePropType = PropTypes.shape({
    name: PropTypes.string,
    pairs: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string, value: PropTypes.string })),
    isDefault: PropTypes.bool,
})

function DefaultBadge() {
    return <span className="shrink-0 rounded-lg bg-blue-100 px-2 py-0.5 text-xs text-blue-800">Default</span>
}

export function UtmPairChips({ pairs }) {
    const shown = (pairs || []).filter((pair) => pair?.key)
    if (!shown.length) return <p className="text-xs text-gray-500">No UTMs in this template.</p>
    return (
        <div className="flex flex-wrap gap-1.5">
            {shown.map((pair, i) => (
                <span key={i} className="break-all rounded-md bg-gray-100 px-2 py-1 text-xs text-gray-600">
                    {pair.key}={pair.value}
                </span>
            ))}
        </div>
    )
}
UtmPairChips.propTypes = { pairs: PropTypes.array }

// Settings popup: choose the template being edited, change the default, delete one, or add a new one.
export function UtmTemplateManagerDropdown({ templates, activeIndex, onSelect, onSetDefault, onDelete, onAddNew }) {
    const [open, setOpen] = useState(false)
    const active = templates[activeIndex]

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    aria-label="UTM template"
                    className="h-9 w-full min-w-0 justify-between rounded-2xl border border-gray-300 bg-white px-3 shadow hover:bg-white"
                >
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate">{active?.name?.trim() || "Untitled template"}</span>
                        {active?.isDefault && <DefaultBadge />}
                    </span>
                    <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                align="start"
                sideOffset={5}
                className={cn("z-[10000] w-[var(--radix-popover-trigger-width)] min-w-[280px] max-w-[calc(100vw-2rem)] p-0 shadow-lg", NO_OPEN_ANIMATION)}
            >
                <Command shouldFilter={false} className="rounded-2xl">
                    <CommandList className="max-h-[300px] overflow-y-auto p-1">
                        {templates.map((template, index) => (
                            <CommandItem
                                key={index}
                                value={String(index)}
                                onSelect={() => {
                                    onSelect(index)
                                    setOpen(false)
                                }}
                                className="group m-1 cursor-pointer rounded-xl px-3 py-2 data-[selected=true]:bg-gray-100"
                            >
                                <span className="min-w-0 flex-1 truncate">{template.name?.trim() || "Untitled template"}</span>
                                {template.isDefault ? (
                                    <DefaultBadge />
                                ) : (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 shrink-0 whitespace-nowrap rounded-xl border-gray-200 bg-white px-3 shadow-xs opacity-0 transition-opacity hover:bg-gray-50 group-hover:opacity-100"
                                        onClick={(event) => {
                                            event.stopPropagation()
                                            event.preventDefault()
                                            onSetDefault(index)
                                        }}
                                    >
                                        Set as Default
                                    </Button>
                                )}
                                {templates.length > 1 && (
                                    <button
                                        type="button"
                                        aria-label={`Delete ${template.name || "template"}`}
                                        className="shrink-0 rounded p-1 opacity-0 transition-opacity hover:bg-red-50 group-hover:opacity-100"
                                        onClick={(event) => {
                                            event.stopPropagation()
                                            event.preventDefault()
                                            onDelete(index)
                                        }}
                                    >
                                        <Trash2 className="h-3 w-3 text-gray-400 hover:text-red-500" />
                                    </button>
                                )}
                                {index === activeIndex && <Check className="h-4 w-4 shrink-0 text-blue-500" />}
                            </CommandItem>
                        ))}
                    </CommandList>
                    <div className="border-t border-gray-100 p-2">
                        <Button
                            type="button"
                            onClick={() => {
                                onAddNew()
                                setOpen(false)
                            }}
                            className="h-9 w-full rounded-xl bg-zinc-800 text-white hover:bg-zinc-900"
                        >
                            <Plus className="mr-1 h-4 w-4" />
                            Add new template
                        </Button>
                    </div>
                </Command>
            </PopoverContent>
        </Popover>
    )
}
UtmTemplateManagerDropdown.propTypes = {
    templates: PropTypes.arrayOf(templatePropType).isRequired,
    activeIndex: PropTypes.number.isRequired,
    onSelect: PropTypes.func.isRequired,
    onSetDefault: PropTypes.func.isRequired,
    onDelete: PropTypes.func.isRequired,
    onAddNew: PropTypes.func.isRequired,
}

// Ad creation form: pick which saved UTM template this launch uses; each row can show its UTMs.
export function UtmTemplateSelector({ templates, value, onValueChange, disabled, className = "", id }) {
    const [open, setOpen] = useState(false)
    const [viewing, setViewing] = useState(null)
    const selected = templates.find((template) => template.name === value) || getDefaultUtmTemplate(templates)

    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                setOpen(next)
                if (!next) setViewing(null)
            }}
        >
            <PopoverTrigger asChild>
                <Button
                    id={id}
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    aria-label="UTM template"
                    disabled={disabled}
                    className={cn("w-full min-w-0 justify-between rounded-2xl border-gray-300 bg-white shadow hover:bg-white", className)}
                >
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-normal">{selected?.name || "Select UTMs"}</span>
                        {selected?.isDefault && <DefaultBadge />}
                    </span>
                    <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                align="start"
                className={cn("z-[60] w-[var(--radix-popover-trigger-width)] min-w-[250px] max-w-[calc(100vw-2rem)] p-0 shadow-lg", NO_OPEN_ANIMATION)}
            >
                <Command shouldFilter={false} className="rounded-2xl">
                    <CommandList className="max-h-[300px] overflow-y-auto p-1">
                        {templates.map((template) => (
                            <CommandItem
                                key={template.name}
                                value={template.name}
                                onSelect={() => {
                                    onValueChange(template.name)
                                    setOpen(false)
                                }}
                                className="group m-1 cursor-pointer rounded-xl px-3 py-2 data-[selected=true]:bg-gray-100"
                            >
                                <span className="min-w-0 flex-1 truncate">{template.name}</span>
                                {template.isDefault && <DefaultBadge />}
                                <Popover
                                    open={viewing === template.name}
                                    onOpenChange={(next) => setViewing(next ? template.name : null)}
                                >
                                    <PopoverAnchor asChild>
                                        <button
                                            type="button"
                                            className={cn(ROW_ACTION, viewing === template.name && "opacity-100")}
                                            onClick={(event) => {
                                                event.stopPropagation()
                                                event.preventDefault()
                                                setViewing((current) => (current === template.name ? null : template.name))
                                            }}
                                        >
                                            View UTMs
                                        </button>
                                    </PopoverAnchor>
                                    <PopoverContent
                                        side="right"
                                        align="start"
                                        sideOffset={8}
                                        onOpenAutoFocus={(event) => event.preventDefault()}
                                        // Keep clicks here from selecting the row underneath (React bubbles through portals)
                                        onClick={(event) => event.stopPropagation()}
                                        className={cn("z-[70] w-72 p-3 shadow-lg", NO_OPEN_ANIMATION)}
                                    >
                                        <p className="mb-2 truncate text-xs font-semibold text-zinc-700">{template.name}</p>
                                        <UtmPairChips pairs={template.pairs} />
                                    </PopoverContent>
                                </Popover>
                                {selected?.name === template.name && <Check className="h-4 w-4 shrink-0 text-blue-500" />}
                            </CommandItem>
                        ))}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    )
}
UtmTemplateSelector.propTypes = {
    templates: PropTypes.arrayOf(templatePropType).isRequired,
    value: PropTypes.string,
    onValueChange: PropTypes.func.isRequired,
    disabled: PropTypes.bool,
    className: PropTypes.string,
    id: PropTypes.string,
}
