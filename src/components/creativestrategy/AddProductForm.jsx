// The "Add a new product" form, in up to three screens:
//   1. account, name, product URL, type, optional ad filter and, for an
//      account's first product, its brand type (plus the HIPAA switch when the
//      type is one it can apply to);
//   2. for an account's first product, the rest of the one-time account setup;
//   3. for a physical product, optional packaging photos (or images reused from the
//      account's other products), packaging description and headline font.
// Creating the product starts its setup cascade in the job tracker.
// Used by Products → Add New Product and by the onboarding's last screen.
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { creativeApi } from "@/lib/creativeApi";
import { ArrowLeft, Check, ChevronDown, Filter } from "./icons";
import PropTypes from "prop-types";
import { useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { useJobs } from "./JobsContext";
import ProductUrlField, { isValidProductUrl, normalizeProductUrl } from "./ProductUrlField";
import { ErrorBanner } from "./ui";
import { AccountSetupFields, BrandTypeField, HIPAA_BRAND_TYPES, HipaaField, useAccountSetupForm } from "./AccountSetup";
import { AdScopeFields, EMPTY_AD_SCOPE, adScopePayload } from "./AdScopeFields";
import ProductVisualsFields, { EMPTY_VISUALS, hasVisuals, saveProductVisuals } from "./ProductVisualsFields";
import { usePaperLook } from "./theme";
import "./paper/products.css";

// "info" and "service" were handled the same everywhere except one line of UGC
// footage advice, so they are one choice now. Products saved as "info" still work.
const TYPES = [
  { value: "physical", label: "Physical product" },
  { value: "saas", label: "Software or app" },
  { value: "service", label: "Info/Service" },
];
const EMPTY_FORM = { name: "", url: "", productType: "physical" };
// A product type that already says what kind of brand this is fills the brand
// type in, so it needn't be chosen. It stays editable: an app can be "Apps and
// games", and a service can be "Regulated health and finance".
const IMPLIED_BRAND_TYPE = { saas: "saas_b2b", service: "local_services", info: "local_services" };

// Shared by the two places that show this form (Products and the onboarding).
/** Title and description for each screen. */
export function addProductStepText(stepKey, brand) {
  if (stepKey === "account") {
    return {
      title: "One-time account setup",
      description: <>We ask this once. It applies to every product in {brand?.name || "this account"}, and you can change it any time with <strong>Edit account setup</strong> on the Products page.</>,
    };
  }
  if (stepKey === "visuals") {
    return {
      title: <>Product photos and packaging <span className="cs-step-optional">(Optional)</span></>,
      description: <span className="cs-step-small">You can add these later on the product page, but they give the best results for generating static ads.</span>,
    };
  }
  return { title: "Add a new product", description: "Add the product details and we’ll use them to build its research, insights, and creative strategy." };
}
/** The last screen, once the product exists. */
export const setupDoneTitle = (created) => (created?.started ? `${created.name} is being set up` : `${created?.name || "The product"} was added`);
export const SETUP_STARTED_TEXT = "We're reading the product page, analyzing your ads, running research, and writing your copy library and first weekly strategy. It all runs on its own and can take about 20 minutes, so you can close this. We'll email you when it's done.";
export const SETUP_NOT_STARTED_TEXT = "The product was created, but its automatic setup couldn't start. Run each step from its tab when you're ready.";

/**
 * `ctx` needs: brands, brandsLoading, selectedBrandId, setSelectedBrandId,
 * setSelectedProductId, reloadBrands, reloadProducts, showSetupPopup, markSetupPopupSeen.
 * `lockedBrandId` creates in that account (no picker); otherwise the user picks one,
 * starting from `initialBrandId`. `renderHeader({ stepKey, step, stepCount, onSetupStep, needsAccountSetup, brand })`
 * draws the title above the form; `stepKey` is "product", "account" or "visuals".
 * `onCreated({ name, started, firstProduct })` runs once it exists.
 */
export default function AddProductForm({ ctx, lockedBrandId = null, initialBrandId = null, renderHeader = null, onCreated }) {
  const { brands, brandsLoading, selectedBrandId } = ctx;
  const [formBrandId, setFormBrandId] = useState(initialBrandId);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountQuery, setAccountQuery] = useState("");
  const createBrandId = lockedBrandId || formBrandId;
  const createBrand = brands.find((brand) => brand.id === createBrandId);
  const [form, setForm] = useState(EMPTY_FORM);
  // Which of the account's ads belong to the new product (name phrases, minimum spend).
  const [adScope, setAdScope] = useState(EMPTY_AD_SCOPE);
  // Packaging photos, reused images and packaging description: kept here until the product exists.
  const [visuals, setVisuals] = useState(EMPTY_VISUALS);
  const [stepIndex, setStepIndex] = useState(0);
  const [err, setErr] = useState(null);
  const [creating, setCreating] = useState(false);
  const { track } = useJobs();
  const urlValid = isValidProductUrl(form.url);
  // Account setup (brand type, optimization goal, HIPAA, brand notes) is asked
  // once, with the account's very first product. Every later product skips it;
  // it is then changed from "Edit account setup".
  const needsAccountSetup = Boolean(createBrand) && !createBrand.setupCompletedAt && !(Number(createBrand.productCount) > 0);
  const setupForm = useAccountSetupForm(createBrand, needsAccountSetup);
  // A health-type brand gets the HIPAA switch on the first screen, under its brand type; the setup screen then leaves it out.
  const hipaaUpFront = needsAccountSetup && HIPAA_BRAND_TYPES.includes(setupForm.value.brandType);
  const isPhysical = form.productType === "physical";
  const steps = ["product", needsAccountSetup && "account", isPhysical && "visuals"].filter(Boolean);
  const stepKey = steps[Math.min(stepIndex, steps.length - 1)];
  const step = steps.indexOf(stepKey) + 1;
  const isLastStep = step === steps.length;
  const onSetupStep = stepKey === "account";
  const goBack = () => { setErr(null); setStepIndex(Math.max(0, step - 2)); };

  const add = async (e) => {
    e.preventDefault();
    if (!createBrand || !form.name.trim() || !urlValid) return;
    if (!isLastStep) { setErr(null); setStepIndex(step); return; }
    setErr(null);
    setCreating(true);
    // The setup popup is a one-time explainer for the user's very first product
    // (flag in global settings, see useGlobalSettings).
    const firstProduct = ctx.showSetupPopup && !brands.some((brand) => Number(brand.productCount) > 0);
    try {
      // Saved before the product exists, so its first analysis already uses the
      // chosen goal. A failure here must not block the product: the setup can
      // be completed afterwards from "Edit account setup".
      if (needsAccountSetup) {
        await setupForm.save().catch((setupError) => {
          toast.error(`Account setup wasn't saved (${setupError.message}). Set it from "Edit account setup" on the Products page.`);
        });
      }
      const scope = adScopePayload(adScope);
      const response = await creativeApi.createProduct({
        ...form, name: form.name.trim(), url: normalizeProductUrl(form.url),
        adNameInclude: scope.include, adNameExclude: scope.exclude, minAdSpend: scope.minSpend,
        clientId: createBrandId, aiSelections: {}, // saved model defaults
      });
      if (response.product?.id) {
        // The photos screen, now that there is a product to put it on. A failure
        // never blocks the product: everything can be added on its page.
        if (isPhysical && hasVisuals(visuals)) {
          const failed = await saveProductVisuals(response.product.id, visuals);
          if (failed.length) toast.error(`Couldn't save ${failed.join(", ")}. Add them on the product page.`);
        }
        ctx.setSelectedProductId(response.product.id);
        if (response.cascade?.jobId) {
          track(response.cascade.jobId, {
            kind: response.cascade.root || "ingest_context",
            brandId: createBrandId,
            productId: response.product.id,
          });
        }
      }
      const started = Boolean(response.cascade?.jobId);
      if (firstProduct && started) ctx.markSetupPopupSeen?.();
      onCreated({ name: response.product?.name || form.name.trim(), started, firstProduct });
      // Point at the job tracker in the top bar, where setup now runs.
      window.dispatchEvent(new CustomEvent("cs-jobs-attention"));
      setForm(EMPTY_FORM);
      setAdScope(EMPTY_AD_SCOPE);
      setVisuals(EMPTY_VISUALS);
      setStepIndex(0);
      await ctx.reloadBrands();
      if (selectedBrandId === createBrandId) await ctx.reloadProducts();
      else ctx.setSelectedBrandId(createBrandId);
    } catch (error) {
      setErr(error.message);
    } finally {
      setCreating(false);
    }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const paper = usePaperLook();
  const visibleBrands = brands.filter((brand) => `${brand.name} ${brand.metaAdAccountId}`.toLowerCase().includes(accountQuery.trim().toLowerCase()));
  const pickBrand = (brand) => { setFormBrandId(brand.id); setAccountOpen(false); setAccountQuery(""); setStepIndex(0); };
  const accountLabel = createBrand?.name || (brandsLoading ? "Loading accounts…" : "Select account");
  const submitLabel = !isLastStep ? "Next" : creating ? "Creating & starting setup…" : "Create product and start setup";
  const scopeNote = <>Use this when the ad account runs more than one product, or to ignore small tests. It is applied to every run, so other products&apos; ads are never mixed in. Leave it empty to use every ad.</>;
  const typeOptions = TYPES.map((type) => <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>);
  // The brand type the product type last filled in: only that one (or an empty field) is replaced, never the user's own pick.
  const impliedBrandType = useRef("");
  const setType = (productType) => {
    setForm((f) => ({ ...f, productType }));
    if (!needsAccountSetup) return;
    const implied = IMPLIED_BRAND_TYPE[productType] || "";
    const previous = impliedBrandType.current;
    impliedBrandType.current = implied;
    setupForm.setValue((current) => (!current.brandType || current.brandType === previous ? { ...current, brandType: implied } : current));
  };
  const headerArgs = { stepKey, step, stepCount: steps.length, onSetupStep, needsAccountSetup, brand: createBrand };
  const visualsFields = <ProductVisualsFields brandId={createBrandId} value={visuals} onChange={setVisuals} disabled={creating} />;

  // Paper look: labelled fields with room between them. Same state and handlers.
  if (paper) {
    return (
      <>
        {renderHeader?.(headerArgs)}
        <form onSubmit={add} className="csp-pr-form">
          {stepKey === "product" && !lockedBrandId && (
            <div className="csp-field">
              <span className="csp-label" id="cs-pr-account-label">Account</span>
              <Popover open={accountOpen} onOpenChange={setAccountOpen}>
                <PopoverTrigger asChild>
                  <button type="button" role="combobox" aria-expanded={accountOpen} aria-labelledby="cs-pr-account-label" disabled={creating || brandsLoading} className="csp-input csp-pr-combo">
                    <span className={createBrand ? "" : "is-placeholder"}>{accountLabel}</span><ChevronDown aria-hidden="true" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="csp-scope csp-pr-pop is-menu z-[60] w-[var(--radix-popover-trigger-width)]">
                  <Command shouldFilter={false} className="csp-pr-command">
                    <CommandInput wrapperClassName="csp-pr-command__search" placeholder="Search accounts…" value={accountQuery} onValueChange={setAccountQuery} />
                    <CommandList className="csp-pr-command__list"><CommandEmpty>No accounts found.</CommandEmpty>
                      {visibleBrands.map((brand) => (
                        <CommandItem key={brand.id} value={brand.id} onSelect={() => pickBrand(brand)} className="csp-pr-command__item">
                          <span className="min-w-0 flex-1 truncate">{brand.name}</span>{createBrandId === brand.id && <Check aria-hidden="true" />}
                        </CommandItem>
                      ))}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {!createBrand && <span className="csp-hint">Pick the ad account this product belongs to. The rest of the form opens once it&apos;s chosen.</span>}
            </div>
          )}
          {createBrand && <>
            {stepKey === "product" && <>
              <label className="csp-field">
                <span className="csp-label">Product name</span>
                <Input placeholder="e.g. Daily Barrier Cream" value={form.name} onChange={set("name")} className="csp-input" autoFocus />
              </label>
              <div className="csp-field">
                <label className="csp-label" htmlFor="cs-pr-product-url">Product page</label>
                <ProductUrlField
                  value={form.url}
                  onChange={(url) => setForm((f) => ({ ...f, url }))}
                  adAccountId={createBrand.metaAdAccountId}
                  disabled={creating}
                />
              </div>
              <div className="csp-field">
                <span className="csp-label" id="cs-pr-type-label">Product type</span>
                <Select value={form.productType} onValueChange={setType}>
                  <SelectTrigger className="csp-select" aria-labelledby="cs-pr-type-label">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="cs-select-content bg-white">{typeOptions}</SelectContent>
                </Select>
              </div>
              {needsAccountSetup && <BrandTypeField form={setupForm} disabled={creating} />}
              {hipaaUpFront && <HipaaField form={setupForm} disabled={creating} />}
              <details className="csp-pr-more">
                <summary>
                  <Filter aria-hidden="true" />
                  <span>Filter ads <em>optional</em></span>
                  <ChevronDown aria-hidden="true" className="csp-pr-more__chevron" />
                </summary>
                <div className="csp-pr-more__body">
                  <p className="csp-hint">{scopeNote}</p>
                  <AdScopeFields value={adScope} onChange={setAdScope} disabled={creating} />
                </div>
              </details>
            </>}
            {onSetupStep && <AccountSetupFields form={setupForm} disabled={creating} hideBrandType hideHipaa={hipaaUpFront} />}
            {stepKey === "visuals" && visualsFields}
            <ErrorBanner message={err} />
            <div className="csp-pr-form__actions">
              {step > 1 && (
                <button type="button" disabled={creating} onClick={goBack} className="csp-btn is-raised is-large">
                  <ArrowLeft aria-hidden="true" /> Back
                </button>
              )}
              <button type="submit" disabled={!form.name.trim() || !urlValid || creating} className="cs-primary-button cs-modal-submit w-full">
                {submitLabel}
              </button>
            </div>
          </>}
        </form>
      </>
    );
  }

  return (
    <>
      {renderHeader?.(headerArgs)}
      <form onSubmit={add} className="mt-3 space-y-4">
        {stepKey === "product" && !lockedBrandId && <div className="space-y-2">
          <p className="text-sm font-medium text-neutral-700">Select an account first</p>
          <Popover open={accountOpen} onOpenChange={setAccountOpen}>
            <PopoverTrigger asChild><Button type="button" variant="outline" role="combobox" aria-expanded={accountOpen} disabled={creating || brandsLoading} className="w-full justify-between rounded-2xl border-gray-300 bg-white shadow hover:bg-white">
              <span className="truncate font-normal">{accountLabel}</span><ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button></PopoverTrigger>
            <PopoverContent align="start" className="z-[60] w-[var(--radix-popover-trigger-width)] rounded-2xl bg-white p-0 shadow-lg">
              <Command shouldFilter={false} className="rounded-2xl">
                <CommandInput wrapperClassName="border-gray-200 bg-gray-50" placeholder="Search accounts…" value={accountQuery} onValueChange={setAccountQuery} />
                <CommandList className="p-1"><CommandEmpty>No accounts found.</CommandEmpty>
                  {visibleBrands.map((brand) => <CommandItem key={brand.id} value={brand.id} onSelect={() => pickBrand(brand)} className="m-1 cursor-pointer rounded-xl px-3 py-2 data-[selected=true]:bg-gray-100">
                    <span className="min-w-0 flex-1 truncate">{brand.name}</span>{createBrandId === brand.id && <Check className="h-4 w-4 text-blue-500" />}
                  </CommandItem>)}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>}
        {createBrand && <>
        {stepKey === "product" && <>
        <Input
          aria-label="Product name"
          placeholder="Product name"
          value={form.name}
          onChange={set("name")}
          className="cs-modal-input"
          autoFocus
        />
        <ProductUrlField
          value={form.url}
          onChange={(url) => setForm((f) => ({ ...f, url }))}
          adAccountId={createBrand.metaAdAccountId}
          disabled={creating}
        />
        <Select value={form.productType} onValueChange={setType}>
          <SelectTrigger className="cs-modal-input w-full" aria-label="Product type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="cs-select-content bg-white">{typeOptions}</SelectContent>
        </Select>
        {needsAccountSetup && <BrandTypeField form={setupForm} disabled={creating} />}
              {hipaaUpFront && <HipaaField form={setupForm} disabled={creating} />}
        <details className="group rounded-2xl border border-gray-200 px-5 py-4">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-gray-700 [&::-webkit-details-marker]:hidden">
            <Filter className="h-4 w-4 text-blue-500" />
            Filter ads <span className="font-normal text-gray-400">(optional)</span>
          </summary>
          <p className="mb-4 mt-2 text-xs leading-relaxed text-gray-400">{scopeNote}</p>
          <AdScopeFields value={adScope} onChange={setAdScope} disabled={creating} />
        </details>
        </>}
        {onSetupStep && <AccountSetupFields form={setupForm} disabled={creating} hideBrandType hideHipaa={hipaaUpFront} />}
        {stepKey === "visuals" && visualsFields}
        <ErrorBanner message={err} />
        <DialogFooter className="gap-2 sm:space-x-0">
          {step > 1 && (
            <button type="button" disabled={creating} onClick={goBack} className="cs-onboarding__back h-[52px] rounded-[20px]">
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
            </button>
          )}
          <button type="submit" disabled={!form.name.trim() || !urlValid || creating} className="cs-primary-button cs-modal-submit w-full">
            {submitLabel}
          </button>
        </DialogFooter>
        </>}
      </form>
    </>
  );
}

AddProductForm.propTypes = {
  ctx: PropTypes.object.isRequired,
  lockedBrandId: PropTypes.string,
  initialBrandId: PropTypes.string,
  renderHeader: PropTypes.func,
  onCreated: PropTypes.func.isRequired,
};
