// Asked before a Library run (full library or one type): which personas, and
// anything to steer the writers. Every field is optional; left as is, the run
// writes exactly what product ingestion writes. The server turns these into a
// block the hook, headline and primary-text writers read first.
import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronDown, Sparkles, X } from "../icons";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CsScrollArea } from "../ui";
import { usePaperTheme } from "../theme";
import { cn } from "@/lib/utils";
import "../paper/generate.css";

const AWARENESS = [
  { value: "", label: "Auto (a mix of stages)" },
  { value: "unaware", label: "Unaware: doesn't know they have the problem" },
  { value: "problem_aware", label: "Problem-aware: feels the problem" },
  { value: "solution_aware", label: "Solution-aware: knows solutions exist" },
  { value: "product_aware", label: "Product-aware: knows this product" },
  { value: "most_aware", label: "Most-aware: ready to buy" },
];

const LENGTHS = [
  { value: "", label: "Mix" },
  { value: "short", label: "Short" },
  { value: "long", label: "Long" },
];

/**
 * `request` opens the popup: { title, types } where `types` lists what the run
 * writes (null = all three). onConfirm gets { personas?, brief? }.
 */
export default function LibraryGenerateDialog({ request, personas, onClose, onConfirm }) {
  const paper = usePaperTheme();
  const open = Boolean(request);
  const writesPrimaryText = !request?.types || request.types.includes("primary_text");
  const [picked, setPicked] = useState([]);
  const [direction, setDirection] = useState("");
  const [angle, setAngle] = useState("");
  const [awareness, setAwareness] = useState("");
  const [length, setLength] = useState("");

  // Every persona ticked each time it opens; the text fields keep what was typed last.
  useEffect(() => {
    if (open) setPicked(personas);
  }, [open, personas]);

  const allPicked = personas.length > 0 && picked.length === personas.length;
  const toggle = (name) => setPicked((current) => (current.includes(name) ? current.filter((item) => item !== name) : [...current, name]));
  const canRun = personas.length === 0 || picked.length > 0;

  const submit = (event) => {
    event.preventDefault();
    if (!canRun) return;
    const brief = {
      ...(direction.trim() ? { direction: direction.trim() } : {}),
      ...(angle.trim() ? { angle: angle.trim() } : {}),
      ...(awareness ? { awareness } : {}),
      ...(writesPrimaryText && length ? { primaryTextLength: length } : {}),
    };
    onConfirm({
      personas: allPicked || personas.length === 0 ? undefined : picked,
      brief: Object.keys(brief).length ? brief : undefined,
    });
  };

  const field = paper ? "csp-field" : "cs-gen-inputs__field";
  const label = paper ? "csp-label" : "text-sm font-medium text-[#3b170b]";
  const note = paper ? "csp-hint" : "cs-comp-note";

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="cs-ad-drawer-overlay" style={{ zIndex: 60 }} />
        <DialogPrimitive.Content className={cn("cs-comp-addmodal cs-lb-gen", paper && "csp-scope csp-gn-ask")} style={{ zIndex: 61 }} aria-describedby={undefined}>
          <header className={paper ? "csp-gn-ask__head" : "cs-comp-addmodal__head"}>
            <div className="min-w-0">
              <DialogPrimitive.Title className={paper ? undefined : "cs-ad-drawer__title"}>{request?.title || "Generate"}</DialogPrimitive.Title>
              <p className={paper ? "csp-hint" : "cs-comp-note mt-1"}>All optional. Leave them and it writes the usual mix.</p>
            </div>
            <DialogPrimitive.Close className={paper ? "csp-icon-btn" : "cs-ad-drawer__close"} aria-label="Close"><X className="h-4 w-4" /></DialogPrimitive.Close>
          </header>
          <CsScrollArea viewportClassName="cs-lb-gen__scroll">
            <form id="cs-lb-gen-form" onSubmit={submit} className="cs-lb-gen__form">
              {personas.length > 0 && (
                <div className={field} role="group" aria-label="Personas">
                  <span className={label}>Personas</span>
                  {/* A checkbox dropdown, so a long persona list doesn't stretch the popup. */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className={cn("cs-lb-gen__pick", paper ? "csp-pick" : "cs-weekly-filter-select")}>
                        <span className="cs-lb-gen__pick-text">{allPicked ? "All personas" : picked.length === 0 ? "No personas" : picked.length === 1 ? picked[0] : `${picked.length} of ${personas.length} personas`}</span>
                        <ChevronDown className="cs-lb-gen__chevron" aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className={cn("cs-select-content cs-comp-options cs-lb-gen__menu bg-white", paper && "csp-is-menu")} style={{ zIndex: 70 }}>
                      <DropdownMenuItem className="cs-comp-option" onSelect={(e) => { e.preventDefault(); setPicked(allPicked ? [] : personas); }}>
                        <Checkbox checked={allPicked} aria-hidden="true" tabIndex={-1} className="pointer-events-none" />
                        <span className="flex-1">All personas</span>
                      </DropdownMenuItem>
                      <CsScrollArea viewportClassName="max-h-60">
                        {personas.map((name) => (
                          <DropdownMenuItem key={name} className="cs-comp-option" role="menuitemcheckbox" aria-checked={picked.includes(name)} onSelect={(e) => { e.preventDefault(); toggle(name); }}>
                            <Checkbox checked={picked.includes(name)} aria-hidden="true" tabIndex={-1} className="pointer-events-none" />
                            <span className="flex-1">{name}</span>
                          </DropdownMenuItem>
                        ))}
                      </CsScrollArea>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <span className={note}>
                    {picked.length === 0 ? "Pick at least one persona." : allPicked ? "Writes for every persona." : `Writes for ${picked.length} of ${personas.length} personas only.`}
                  </span>
                </div>
              )}

              <label className={field}>
                <span className={label}>Direction</span>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={direction}
                  onChange={(event) => setDirection(event.target.value)}
                  className={paper ? "csp-textarea" : "cs-generate-textarea w-full"}
                  placeholder="e.g. Push the holiday bundle, answer the 'too expensive' objection, keep it playful"
                />
              </label>

              <label className={field}>
                <span className={label}>Angle</span>
                <input
                  value={angle}
                  maxLength={120}
                  onChange={(event) => setAngle(event.target.value)}
                  className={paper ? "csp-input" : "cs-library-template-input"}
                  placeholder="e.g. Saves time in the morning"
                />
                <span className={note}>Every line is written on this one promise. Leave empty to spread across angles.</span>
              </label>

              <div className={field}>
                <span className={label} id="cs-lb-gen-awareness">Awareness stage</span>
                {/* The app's own dropdown; "auto" stands for no stage (Radix Select can't hold ""). */}
                <Select value={awareness || "auto"} onValueChange={(value) => setAwareness(value === "auto" ? "" : value)}>
                  <SelectTrigger aria-labelledby="cs-lb-gen-awareness" className={cn("cs-lb-gen__pick", paper ? "csp-pick" : "cs-weekly-filter-select")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="cs-select-content bg-white" style={{ zIndex: 70 }}>
                    {AWARENESS.map((item) => <SelectItem key={item.value || "auto"} value={item.value || "auto"}>{item.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              {writesPrimaryText && (
                <div className={field}>
                  <span className={label}>Primary text length</span>
                  <div className={paper ? "csp-pills" : "cs-weekly-switcher"} role="group" aria-label="Primary text length">
                    {LENGTHS.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={length === item.value}
                        onClick={() => setLength(item.value)}
                        className={paper ? cn("csp-pill", length === item.value && "is-active") : cn("cs-weekly-switcher__item", length === item.value && "is-active")}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <span className={note}>Short is 30 to 80 words, long is 150 to 400. Mix writes some of each.</span>
                </div>
              )}
            </form>
          </CsScrollArea>
          <div className={cn(paper ? "csp-dialog__actions" : "cs-gen-inputs__actions", "cs-lb-gen__actions")}>
            <button type="button" className={paper ? "csp-btn is-quiet" : "cs-weekly-static-button"} onClick={onClose}>Cancel</button>
            <button type="submit" form="cs-lb-gen-form" className="cs-primary-button" disabled={!canRun}><Sparkles className="h-4 w-4" />Generate</button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

LibraryGenerateDialog.propTypes = {
  request: PropTypes.shape({ title: PropTypes.string, types: PropTypes.arrayOf(PropTypes.string) }),
  personas: PropTypes.arrayOf(PropTypes.string).isRequired,
  onClose: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
};
