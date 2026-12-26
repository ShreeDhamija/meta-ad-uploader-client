// The "Add a new product" form, in up to four screens:
//   1. account, name, product URL, type and, for an account's first product,
//      its brand type;
//   2. which of the account's ads are this product's (can be left empty);
//   3. for an account's first product, the rest of the one-time account setup;
//   4. for a physical product, optional packaging photos (or images reused from the
//      account's other products), packaging description and fonts; for software
//      or an app, optional app screenshots and fonts.
// Creating the product starts its setup cascade in the job tracker.
// Used by Products → Add New Product and by the onboarding's last screen.
import { Command, CommandInput, CommandItem } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { creativeApi } from "@/lib/creativeApi";
import { ArrowLeft, Check, ChevronDown, Info, Layers } from "./icons";
import PropTypes from "prop-types";
import { useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { useJobs } from "./JobsContext";
import ProductUrlField, { isValidProductUrl, normalizeProductUrl } from "./ProductUrlField";
import { ErrorBanner } from "./ui";
import { AccountSetupFields, BrandTypeField, ComboList, comboScrollProps, useAccountSetupForm } from "./AccountSetup";
import { AdScopeFields, EMPTY_AD_SCOPE, adScopeIsEmpty, adScopePayload } from "./AdScopeFields";
import { startBrandPreview } from "./BrandPreviewCard";
import { CurrencyContext, currencyOfBrand } from "./currency";
import ProductVisualsFields, { EMPTY_VISUALS, hasVisuals, saveProductVisuals } from "./ProductVisualsFields";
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
// games", and a service can be "Telehealth and regulated health".
const IMPLIED_BRAND_TYPE = { saas: "saas_b2b", service: "local_services", info: "education" };

// Shared by the two places that show this form (Products and the onboarding).
/** Title and description for each screen. */
export function addProductStepText(stepKey, brand, productType) {
  if (stepKey === "ads") {
    return {
      title: "Which ads are for this product?",
      description: "Filter by the names of your ads. It applies to every run, and you can change it any time.",
    };
  }
  if (stepKey === "account") {
    return {
      title: "One-time account setup",
      description: <>We ask this once. It applies to every product in {brand?.name || "this account"}, and you can change it any time with <strong>Edit account setup</strong> on the Products page.</>,
    };
  }
  if (stepKey === "visuals") {
    return {
      title: <>{productType === "saas" ? "App screenshots" : "Product photos and packaging"} <span className="cs-step-optional">(Optional)</span></>,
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
 * `lockedBrandId` creates in that account (no picker); otherwise the account is the
 * first dropdown, starting on `initialBrandId`. `renderHeader({ stepKey, step, stepCount, onSetupStep, needsAccountSetup, brand, productType })`
 * draws the title above the form; `stepKey` is "product", "ads", "account" or "visuals".
 * `onCreated({ name, started, firstProduct, brandPreview })` runs once it exists;
 * `brandPreview` is a promise for BrandPreviewCard (or null).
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
  // Packaging photos or app screenshots, reused images and packaging description: kept here until the product exists.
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
  // Physical products get the photos and packaging screen; software gets it for app screenshots.
  const hasVisualsStep = form.productType === "physical" || form.productType === "saas";
  const steps = ["product", "ads", needsAccountSetup && "account", hasVisualsStep && "visuals"].filter(Boolean);
  const stepKey = steps[Math.min(stepIndex, steps.length - 1)];
  const step = steps.indexOf(stepKey) + 1;
  const isLastStep = step === steps.length;
  const onSetupStep = stepKey === "account";
  const otherProducts = Number(createBrand?.productCount) || 0;
  // The brand's logo, colours and fonts for the last screen: read from the
  // product page while the user goes through the other screens. Read again only
  // if the page or the account changed.
  const brandPreview = useRef(null);
  const readBrand = () => {
    const url = normalizeProductUrl(form.url);
    const key = `${createBrandId} ${url}`;
    if (brandPreview.current?.key !== key) brandPreview.current = { key, promise: startBrandPreview(createBrandId, url) };
  };
  const goBack = () => { setErr(null); setStepIndex(Math.max(0, step - 2)); };

  const add = async (e) => {
    e.preventDefault();
    if (!createBrand || !form.name.trim() || !urlValid) return;
    if (stepKey === "product") readBrand();
    if (!isLastStep) { setErr(null); setStepIndex(step); return; }
    // Font files chosen but not saved would be lost when this popup closes.
    if (hasVisualsStep && visuals.fontsPending) { setErr('You chose font files but have not saved them. Press "Save fonts", or take them off the list.'); return; }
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
        if (hasVisualsStep && hasVisuals(visuals)) {
          const failed = await saveProductVisuals(response.product.id, visuals, form.productType);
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
      onCreated({ name: response.product?.name || form.name.trim(), started, firstProduct, brandPreview: brandPreview.current?.promise ?? null });
      brandPreview.current = null;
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
  const visibleBrands = brands.filter((brand) => `${brand.name} ${brand.metaAdAccountId}`.toLowerCase().includes(accountQuery.trim().toLowerCase()));
  const pickBrand = (brand) => { setFormBrandId(brand.id); setAccountOpen(false); setAccountQuery(""); setStepIndex(0); };
  const accountLabel = createBrand?.name || (brandsLoading ? "Loading accounts…" : "Select account");
  const submitLabel = !isLastStep ? (stepKey === "ads" && adScopeIsEmpty(adScope) ? "Continue with all ads" : "Next") : creating ? "Creating & starting setup…" : "Create product and start setup";
  // Why the ad filter matters, and when it can be left empty. Louder once the account already has a product.
  const productName = form.name.trim() || "this product";
  const scopeNote = otherProducts > 0 ? (
    <div className="csp-pr-why is-strong">
      <Layers aria-hidden="true" />
      <div>
        <p className="csp-pr-why__title">{createBrand.name} already has {otherProducts === 1 ? "another product" : `${otherProducts} other products`}</p>
        <p>Tell us which ads are for {productName}. Without a filter, we also learn from your other products&apos; ads, so the insights, ad ideas and statics get mixed up between them.</p>
        <p className="csp-pr-why__skip">If every ad in the account is for {productName}, leave this empty and continue.</p>
      </div>
    </div>
  ) : (
    <div className="csp-pr-why">
      <Info aria-hidden="true" />
      <div>
        <p className="csp-pr-why__title">Does this ad account run 2 or more products?</p>
        <p>Then filter by ad name. It&apos;s how each product gets its own accurate insights, ad ideas and statics, instead of a mix of everything you run.</p>
        <p className="csp-pr-why__skip"><strong>Only one product?</strong> Leave this empty and continue. We&apos;ll use every ad.</p>
      </div>
    </div>
  );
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
  const headerArgs = { stepKey, step, stepCount: steps.length, onSetupStep, needsAccountSetup, brand: createBrand, productType: form.productType };
  const visualsFields = <ProductVisualsFields brandId={createBrandId} productType={form.productType} value={visuals} onChange={setVisuals} disabled={creating} />;

  // Paper look: labelled fields with room between them. Same state and handlers.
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
              <PopoverContent align="start" {...comboScrollProps} className="csp-scope csp-pr-pop is-menu z-[60] w-[var(--radix-popover-trigger-width)]">
                <Command shouldFilter={false} className="csp-pr-command">
                  <CommandInput wrapperClassName="csp-pr-command__search" placeholder="Search accounts…" value={accountQuery} onValueChange={setAccountQuery} />
                  <ComboList className="csp-pr-command__list" empty="No accounts found.">
                    {visibleBrands.map((brand) => (
                      <CommandItem key={brand.id} value={brand.id} onSelect={() => pickBrand(brand)} className="csp-pr-command__item">
                        <span className="min-w-0 flex-1 truncate">{brand.name}</span>{createBrandId === brand.id && <Check aria-hidden="true" />}
                      </CommandItem>
                    ))}
                  </ComboList>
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
          </>}
          {stepKey === "ads" && <>
            {scopeNote}
            {/* The minimum spend is in the picked account's currency, which may not be the one selected at the top of the page. */}
            <CurrencyContext.Provider value={currencyOfBrand(createBrand)}>
              <AdScopeFields value={adScope} onChange={setAdScope} disabled={creating} />
            </CurrencyContext.Provider>
          </>}
          {onSetupStep && <AccountSetupFields form={setupForm} disabled={creating} hideBrandType />}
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

AddProductForm.propTypes = {
  ctx: PropTypes.object.isRequired,
  lockedBrandId: PropTypes.string,
  initialBrandId: PropTypes.string,
  renderHeader: PropTypes.func,
  onCreated: PropTypes.func.isRequired,
};
