// The "Add a new product" form: account, name, product URL, type, optional ad
// filter, then (for an account's first product) the one-time account setup.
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
import { useState } from "react";
import { toast } from "@/components/ui/toast";
import { useJobs } from "./JobsContext";
import ProductUrlField, { isValidProductUrl, normalizeProductUrl } from "./ProductUrlField";
import { ErrorBanner } from "./ui";
import { AccountSetupFields, useAccountSetupForm } from "./AccountSetup";
import { AdScopeFields, EMPTY_AD_SCOPE, adScopePayload } from "./AdScopeFields";
import { usePaperLook } from "./theme";
import "./paper/products.css";

const TYPES = ["physical", "saas", "info", "service"];

/**
 * `ctx` needs: brands, brandsLoading, selectedBrandId, setSelectedBrandId,
 * setSelectedProductId, reloadBrands, reloadProducts, showSetupPopup, markSetupPopupSeen.
 * `lockedBrandId` creates in that account (no picker); otherwise the user picks one,
 * starting from `initialBrandId`. `renderHeader({ onSetupStep, step, needsAccountSetup, brand })`
 * draws the title above the form. `onCreated({ name, started, firstProduct })` runs once it exists.
 */
export default function AddProductForm({ ctx, lockedBrandId = null, initialBrandId = null, renderHeader = null, onCreated }) {
  const { brands, brandsLoading, selectedBrandId } = ctx;
  const [formBrandId, setFormBrandId] = useState(initialBrandId);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountQuery, setAccountQuery] = useState("");
  const createBrandId = lockedBrandId || formBrandId;
  const createBrand = brands.find((brand) => brand.id === createBrandId);
  const [form, setForm] = useState({ name: "", url: "", productType: "physical" });
  // Which of the account's ads belong to the new product (name phrases, minimum spend).
  const [adScope, setAdScope] = useState(EMPTY_AD_SCOPE);
  // The first product of an account is added in two screens: the product, then the one-time account setup.
  const [step, setStep] = useState(1);
  const [err, setErr] = useState(null);
  const [creating, setCreating] = useState(false);
  const { track } = useJobs();
  const urlValid = isValidProductUrl(form.url);
  // Account setup (optimization goal, HIPAA, brand notes) is asked once, with
  // the account's very first product. Every later product skips it; it is then
  // changed from "Edit account setup".
  const needsAccountSetup = Boolean(createBrand) && !createBrand.setupCompletedAt && !(Number(createBrand.productCount) > 0);
  const setupForm = useAccountSetupForm(createBrand, needsAccountSetup);
  const onSetupStep = needsAccountSetup && step === 2;

  const add = async (e) => {
    e.preventDefault();
    if (!createBrand || !form.name.trim() || !urlValid) return;
    if (needsAccountSetup && step === 1) { setErr(null); setStep(2); return; }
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
      setForm({ name: "", url: "", productType: "physical" });
      setAdScope(EMPTY_AD_SCOPE);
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
  const pickBrand = (brand) => { setFormBrandId(brand.id); setAccountOpen(false); setAccountQuery(""); setStep(1); };
  const accountLabel = createBrand?.name || (brandsLoading ? "Loading accounts…" : "Select account");
  const submitLabel = needsAccountSetup && step === 1 ? "Next" : creating ? "Creating & starting setup…" : "Create Product & Start Setup";
  const scopeNote = <>Use this when the ad account runs more than one product, or to ignore small tests. It is applied to every run, so other products&apos; ads are never mixed in. Leave it empty to use every ad.</>;

  // Paper look: labelled fields with room between them. Same state and handlers.
  if (paper) {
    return (
      <>
        {renderHeader?.({ onSetupStep, step, needsAccountSetup, brand: createBrand })}
        <form onSubmit={add} className="csp-pr-form">
          {!onSetupStep && !lockedBrandId && (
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
            {!onSetupStep && <>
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
                <Select value={form.productType} onValueChange={(v) => setForm((f) => ({ ...f, productType: v }))}>
                  <SelectTrigger className="csp-select capitalize" aria-labelledby="cs-pr-type-label">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="cs-select-content bg-white">
                    {TYPES.map((type) => (
                      <SelectItem key={type} value={type} className="capitalize">
                        {type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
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
            {onSetupStep && <AccountSetupFields form={setupForm} disabled={creating} />}
            <ErrorBanner message={err} />
            <div className="csp-pr-form__actions">
              {onSetupStep && (
                <button type="button" disabled={creating} onClick={() => { setErr(null); setStep(1); }} className="csp-btn is-raised is-large">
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
      {renderHeader?.({ onSetupStep, step, needsAccountSetup, brand: createBrand })}
      <form onSubmit={add} className="mt-3 space-y-4">
        {!onSetupStep && !lockedBrandId && <div className="space-y-2">
          <p className="text-sm font-medium text-neutral-700">Select an account first</p>
          <Popover open={accountOpen} onOpenChange={setAccountOpen}>
            <PopoverTrigger asChild><Button type="button" variant="outline" role="combobox" aria-expanded={accountOpen} disabled={creating || brandsLoading} className="w-full justify-between rounded-2xl border-gray-300 bg-white shadow hover:bg-white">
              <span className="truncate font-normal">{createBrand?.name || (brandsLoading ? "Loading accounts…" : "Select account")}</span><ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button></PopoverTrigger>
            <PopoverContent align="start" className="z-[60] w-[var(--radix-popover-trigger-width)] rounded-2xl bg-white p-0 shadow-lg">
              <Command shouldFilter={false} className="rounded-2xl">
                <CommandInput wrapperClassName="border-gray-200 bg-gray-50" placeholder="Search accounts…" value={accountQuery} onValueChange={setAccountQuery} />
                <CommandList className="p-1"><CommandEmpty>No accounts found.</CommandEmpty>
                  {brands.filter((brand) => `${brand.name} ${brand.metaAdAccountId}`.toLowerCase().includes(accountQuery.trim().toLowerCase())).map((brand) => <CommandItem key={brand.id} value={brand.id} onSelect={() => { setFormBrandId(brand.id); setAccountOpen(false); setAccountQuery(""); setStep(1); }} className="m-1 cursor-pointer rounded-xl px-3 py-2 data-[selected=true]:bg-gray-100">
                    <span className="min-w-0 flex-1 truncate">{brand.name}</span>{createBrandId === brand.id && <Check className="h-4 w-4 text-blue-500" />}
                  </CommandItem>)}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>}
        {createBrand && <>
        {!onSetupStep && <>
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
        <Select value={form.productType} onValueChange={(v) => setForm((f) => ({ ...f, productType: v }))}>
          <SelectTrigger className="cs-modal-input w-full capitalize">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="cs-select-content bg-white">
            {TYPES.map((type) => (
              <SelectItem key={type} value={type} className="capitalize">
                {type}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <details className="group rounded-2xl border border-gray-200 px-5 py-4">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-gray-700 [&::-webkit-details-marker]:hidden">
            <Filter className="h-4 w-4 text-blue-500" />
            Filter ads <span className="font-normal text-gray-400">(optional)</span>
          </summary>
          <p className="mb-4 mt-2 text-xs leading-relaxed text-gray-400">
            Use this when the ad account runs more than one product, or to ignore small tests. It is applied to every run, so other products&apos; ads are never mixed in. Leave it empty to use every ad.
          </p>
          <AdScopeFields value={adScope} onChange={setAdScope} disabled={creating} />
        </details>
        </>}
        {onSetupStep && <AccountSetupFields form={setupForm} disabled={creating} />}
        <ErrorBanner message={err} />
        <DialogFooter className="gap-2 sm:space-x-0">
          {onSetupStep && (
            <button type="button" disabled={creating} onClick={() => { setErr(null); setStep(1); }} className="cs-onboarding__back h-[52px] rounded-[20px]">
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
            </button>
          )}
          <button type="submit" disabled={!form.name.trim() || !urlValid || creating} className="cs-primary-button cs-modal-submit w-full">
            {needsAccountSetup && step === 1 ? "Next" : creating ? "Creating & starting setup…" : "Create Product & Start Setup"}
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
