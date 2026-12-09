import React, { useEffect, useRef, useState } from "react";
import { toast } from "../toast";
import s from "./AdminCatalog.module.css";
import { api, imgUrl, slugify, optimizeImage } from "./adminApi";
import { Modal, ErrorList, ImageLightbox } from "./common";
import AplusEditor from "./AplusEditor";
import { PENDING_RETURNS } from "../../shop/content";
import { shippingCopy } from "../../shop/shopUtils";

const EMPTY = {
  slug: "", name: "", category: "", price: "", mrp: "", mode: "single", status: "active", format: "", tagline: "", description: "", intention: "",
  pack: "", packQuantity: "", netWeight: "", fitNote: "", materials: "", usage: "", safety: "", storage: "", showShipping: true, shippingText: "", returnsText: "", contents: [], faqs: [],
  image: "", gallery: [], seoTitle: "", seoDescription: "", copyPending: false, approvalNotes: "", sortOrder: 0,
  related: { upsell: "", upsellAlt: "", upsellBundle: "", crossSell: [], bundle: "" },
  aplusContent: [],
};

function Field({ label, hint, error, full, children, htmlFor }) {
  return (
    <div className={`${s.field} ${full ? s.full : ""}`}>
      <label className={s.label} htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <span className={s.hint}>{hint}</span>}
      {error && <span className={s.errText}>{error}</span>}
    </div>
  );
}

/** Add / edit a catalogue product. Variants are limited to the approved fragrance matrix for the chosen type. */
export default function ProductForm({ slug, meta, onClose, onSaved }) {
  const editing = !!slug;
  const [form, setForm] = useState(EMPTY);
  const [variants, setVariants] = useState({}); // key -> {included, sku, active, existing}
  const [loading, setLoading] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [lightbox, setLightbox] = useState(null); // start index into [main, ...gallery]
  const fileRef = useRef(null);
  const galRef = useRef(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  // Store-wide shipping rule → default Shipping text (what shoppers see until a custom text is saved)
  const [shipRule, setShipRule] = useState({ fee: 50, freeAbove: 501 });
  useEffect(() => { api("/settings").then((j) => { if (j.shipping) setShipRule(j.shipping); }).catch(() => {}); }, []);
  const defShip = `${shippingCopy(shipRule)}.`;
  const defRet = PENDING_RETURNS;
  // Selling price, discount % and MRP stay in step: whichever you edit last drives the others.
  const [byPct, setByPct] = useState(false);
  const [pctTxt, setPctTxt] = useState("");
  const mrpFor = (price, pct) => (Number(price) > 0 && Number(pct) >= 1 && Number(pct) <= 90 ? String(Math.round(Number(price) / (1 - Number(pct) / 100))) : "");
  const onPrice = (v) => setForm((f) => ({ ...f, price: v, mrp: byPct ? mrpFor(v, pctTxt) : f.mrp }));
  const onMrp = (v) => { setByPct(false); setForm((f) => ({ ...f, mrp: v })); };
  const onPct = (v) => { setByPct(true); setPctTxt(v); setForm((f) => ({ ...f, mrp: mrpFor(f.price, v) })); };
  const priceN = Number(form.price);
  const mrpN = Number(form.mrp);
  const realPct = mrpN > priceN && priceN > 0 ? Math.round(((mrpN - priceN) / mrpN) * 100) : 0;
  const disc = {
    pct: byPct ? pctTxt : realPct ? String(realPct) : "",
    bad: mrpN > 0 && mrpN <= priceN,
    msg: mrpN > 0 && mrpN <= priceN
      ? `MRP ₹${mrpN} is not higher than the selling price ₹${priceN}, so no discount will show. Raise the MRP or lower the selling price.`
      : realPct ? `Customers see ₹${mrpN} struck through and ${realPct}% OFF (₹${mrpN - priceN} less). Collections add up their products’ MRPs.` : "",
  };
  const setRel = (k, v) => setForm((f) => ({ ...f, related: { ...f.related, [k]: v } }));

  const allowed = meta.allowedVariants[form.mode] || [];
  const fieldErr = (name) => error?.errors?.find((e) => e.field === name)?.message;

  useEffect(() => {
    if (!editing) return;
    api(`/products/${slug}`).then(({ item }) => {
      setForm({ ...EMPTY, ...item, price: String(item.price), mrp: item.mrp ? String(item.mrp) : "", related: { ...EMPTY.related, ...(item.related || {}) } });
      setVariants(Object.fromEntries(item.variants.map((v) => [v.key, { included: true, sku: v.sku, active: v.active !== false, existing: true, images: v.images?.length ? v.images : v.image ? [v.image] : [] }])));
      setLoading(false);
    }).catch((e) => { setError(e); setLoading(false); });
  }, [editing, slug]);

  const changeMode = (mode) => { set("mode", mode); setVariants({}); };

  const upload = async (file, target) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("image", await optimizeImage(file));
      const { url } = await api("/upload", { method: "POST", form: fd });
      if (target === "main") set("image", url);
      else set("gallery", [...form.gallery, url].slice(0, 10));
    } catch (e) { setError(e); toast.error(e.message || "Could not upload the image."); } finally { setUploading(false); }
  };

  // Optional photo per fragrance (shown on the product page when that fragrance is chosen)
  const uploadVariantImages = async (files, key) => {
    const list = Array.from(files || []);
    if (!list.length) return;
    setUploading(true);
    try {
      for (const file of list) {
        const fd = new FormData();
        fd.append("image", await optimizeImage(file));
        const { url } = await api("/upload", { method: "POST", form: fd });
        setVariants((cur) => ({ ...cur, [key]: { ...cur[key], images: [...(cur[key].images || []), url].slice(0, 8) } }));
      }
    } catch (e) { toast.error(e.message || "Could not upload the image."); } finally { setUploading(false); }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const body = {
      ...form,
      price: Number(form.price),
      mrp: form.mrp === "" ? 0 : Number(form.mrp),
      // Unchanged default text is stored as empty so it keeps following the store-wide shipping rule
      shippingText: form.shippingText.trim() === defShip ? "" : form.shippingText,
      returnsText: form.returnsText.trim() === defRet ? "" : form.returnsText,
      variants: allowed.filter((a) => variants[a.key]?.included).map((a) => ({ key: a.key, sku: variants[a.key].sku, active: variants[a.key].active !== false, images: variants[a.key].images || [] })),
    };
    try {
      const j = editing ? await api(`/products/${slug}`, { method: "PUT", body }) : await api("/products", { method: "POST", body });
      onSaved(j.message);
    } catch (e) {
      setError(e);
      toast.error(e.message || "Could not save the product.");
      setBusy(false);
      document.querySelector("[data-modal-top]")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const isBracelet = form.mode === "none";
  const rel = form.related;
  const otherProducts = meta.products.filter((p) => p.slug !== form.slug);

  return (
    <Modal title={editing ? `Edit product — ${form.name || slug}` : "Add product"} onClose={onClose}
      footer={<>
        <button className={`${s.btn} ${s.btnGhost}`} onClick={onClose} disabled={busy}>Cancel</button>
        <button className={s.btn} onClick={save} disabled={busy || loading || uploading}>{busy ? "Saving…" : editing ? "Save changes" : "Create product"}</button>
      </>}>
      <div data-modal-top />
      {loading ? <p className={s.loading}>Loading product…</p> : (
        <>
          <ErrorList error={error} />

          <div className={s.sect}>Basics</div>
          <div className={s.grid2}>
            <Field label="Exact catalogue product name" error={fieldErr("name")} htmlFor="pf-name">
              <input id="pf-name" className={`${s.input} ${fieldErr("name") ? s.invalid : ""}`} value={form.name} maxLength={120}
                onChange={(e) => { set("name", e.target.value); if (!editing && !slugTouched) set("slug", slugify(e.target.value)); }} />
            </Field>
            <Field label="URL slug" error={fieldErr("slug")} hint={editing ? "Cannot be changed after creation." : "Lowercase letters, numbers and hyphens."} htmlFor="pf-slug">
              <input id="pf-slug" className={`${s.input} ${fieldErr("slug") ? s.invalid : ""}`} value={form.slug} disabled={editing} onChange={(e) => { setSlugTouched(true); set("slug", e.target.value); }} />
            </Field>
            <Field label="Category" error={fieldErr("category")} htmlFor="pf-cat">
              <select id="pf-cat" className={`${s.select} ${fieldErr("category") ? s.invalid : ""}`} value={form.category} onChange={(e) => set("category", e.target.value)}>
                <option value="">Select…</option>
                {meta.categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </Field>
            <Field label="Selling price (₹)" error={fieldErr("price")} hint="What the customer pays, inclusive of GST. Collection prices follow automatically." htmlFor="pf-price">
              <input id="pf-price" className={`${s.input} ${fieldErr("price") ? s.invalid : ""}`} type="number" min="0" step="1" value={form.price} onChange={(e) => onPrice(e.target.value)} />
            </Field>
            <Field label="Discount (%) — optional" error={fieldErr("mrp")} htmlFor="pf-disc"
              hint={disc.msg || "Type a discount and the MRP is worked out from the selling price. Leave empty for no discount."}>
              <input id="pf-disc" className={`${s.input} ${disc.bad ? s.invalid : ""}`} type="number" min="0" max="90" step="1" value={disc.pct} onChange={(e) => onPct(e.target.value)} placeholder="e.g. 11" />
            </Field>
            <Field label="MRP (₹) — optional" htmlFor="pf-mrp" hint="The struck-through price customers see. Or type the MRP and the discount is worked out. Must be higher than the selling price.">
              <input id="pf-mrp" className={`${s.input} ${disc.bad ? s.invalid : ""}`} type="number" min="0" step="1" value={form.mrp} onChange={(e) => onMrp(e.target.value)} />
            </Field>
            <Field label="Variant type" error={fieldErr("mode")} hint={editing ? "Cannot be changed after creation." : "Decides which fragrance variants are allowed (approved matrix only)."} htmlFor="pf-mode">
              <select id="pf-mode" className={s.select} value={form.mode} disabled={editing} onChange={(e) => changeMode(e.target.value)}>
                <option value="single">One fragrance (Guggal / Oud / Sandalwood)</option>
                <option value="pair">Fragrance pair (approved pairs only)</option>
                <option value="all">All three fragrances (fixed pack)</option>
                <option value="fixed">Guggal only (Sambrani)</option>
                <option value="camphor">Camphor (Guggal / Sandalwood)</option>
                <option value="none">No fragrance (bracelet / single item)</option>
              </select>
            </Field>
            <Field label="Status" error={fieldErr("status")} htmlFor="pf-status">
              <select id="pf-status" className={s.select} value={form.status} onChange={(e) => set("status", e.target.value)}>
                <option value="active">Active (live on storefront)</option><option value="inactive">Inactive (hidden)</option><option value="archived">Archived</option>
              </select>
            </Field>
            <Field label="Product format" hint="e.g. Incense sticks, Cones, Cups, Tablets, Bracelet" htmlFor="pf-format">
              <input id="pf-format" className={s.input} value={form.format} maxLength={60} onChange={(e) => set("format", e.target.value)} />
            </Field>
            <Field label="Display order" hint="Lower numbers appear first." htmlFor="pf-sort">
              <input id="pf-sort" className={s.input} type="number" value={form.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
            </Field>
          </div>

          <div className={s.sect}>Variants &amp; SKUs — every sellable variant has its own SKU and stock</div>
          {fieldErr("variants") && <div className={s.errText} style={{ marginBottom: 8 }}>{fieldErr("variants")}</div>}
          {allowed.map((a) => {
            const v = variants[a.key] || { included: false, sku: "", active: true, existing: false };
            const upd = (patch) => setVariants((cur) => ({ ...cur, [a.key]: { ...v, ...patch } }));
            return (
              <div key={a.key} className={`${s.variantRow} ${v.included && !v.active ? s.variantOff : ""}`}>
                <input type="checkbox" checked={v.included} disabled={v.existing} onChange={(e) => upd({ included: e.target.checked })} aria-label={`Include ${a.label}`} />
                <span><b>{a.label}</b>{v.existing && <span className={s.hint}> · existing</span>}</span>
                <input className={`${s.input} ${s.mono}`} placeholder="SKU (e.g. SN-DIS-GUG)" value={v.sku} disabled={v.existing || !v.included} maxLength={31}
                  onChange={(e) => upd({ sku: e.target.value.toUpperCase() })} aria-label={`SKU for ${a.label}`} />
                <label className={s.check}><input type="checkbox" checked={v.active} disabled={!v.included} onChange={(e) => upd({ active: e.target.checked })} /> Active</label>
                {v.included && allowed.length > 1 && (
                  <div className={s.variantImg}>
                    {(v.images || []).map((u, i) => (
                      <div key={u + i} className={s.vThumb}>
                        <img src={imgUrl(u)} alt={`${a.label} photo ${i + 1}`} />
                        {i === 0 && <span className={s.vLead}>Lead</span>}
                        <button type="button" onClick={() => upd({ images: v.images.filter((_, k) => k !== i) })} aria-label={`Remove ${a.label} photo ${i + 1}`}>✕</button>
                      </div>
                    ))}
                    {(v.images || []).length < 8 && (
                      <label className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} style={{ cursor: uploading ? "wait" : "pointer" }}>
                        {(v.images || []).length ? "+ Add photo" : "Upload photos"}
                        <input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden disabled={uploading} onChange={(e) => { uploadVariantImages(e.target.files, a.key); e.target.value = ""; }} />
                      </label>
                    )}
                    <span className={s.hint}>Shown as the product images when a customer picks {a.label} (first photo leads). Optional, up to 8.</span>
                  </div>
                )}
              </div>
            );
          })}
          <span className={s.hint}>Existing SKUs are locked (they are linked to stock and past orders) — deactivate a variant instead. New variants start at 0 stock.</span>

          <div className={s.sect}>Images</div>
          <div className={s.imgs}>
            {form.image && <div className={s.imgBox}><img src={imgUrl(form.image)} alt="Main" title="Click to preview / download" onClick={() => setLightbox(0)} /><button className={s.imgX} onClick={() => set("image", "")} aria-label="Remove main image">✕</button></div>}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files[0], "main"); e.target.value = ""; }} />
            <button className={`${s.btn} ${s.btnGhost}`} onClick={() => fileRef.current.click()} disabled={uploading}>{uploading ? "Uploading…" : form.image ? "Replace main image" : "Upload main image"}</button>
          </div>
          <div className={s.hint} style={{ margin: "6px 0 12px" }}>Main image: {form.image || "none"}</div>
          <span className={s.label}>Gallery (front, close-up, packaging, contents, scale)</span>
          <div className={s.imgs} style={{ marginTop: 6 }}>
            {form.gallery.map((g, i) => (
              <div key={g + i} className={s.imgBox}><img src={imgUrl(g)} alt={`Gallery ${i + 1}`} title="Click to preview / download" onClick={() => setLightbox((form.image ? 1 : 0) + i)} /><button className={s.imgX} onClick={() => set("gallery", form.gallery.filter((_, j) => j !== i))} aria-label="Remove image">✕</button></div>
            ))}
            <input ref={galRef} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files[0], "gallery"); e.target.value = ""; }} />
            <button className={`${s.btn} ${s.btnGhost}`} onClick={() => galRef.current.click()} disabled={uploading || form.gallery.length >= 10}>+ Add gallery image</button>
          </div>

          <div className={s.sect}>Descriptions</div>
          <div className={s.grid2}>
            <Field label="Short description (product card)" full htmlFor="pf-tag"><input id="pf-tag" className={s.input} value={form.tagline} maxLength={200} onChange={(e) => set("tagline", e.target.value)} /></Field>
            <Field label="Full description" full hint="Use approved catalogue copy only — no medical, healing or guaranteed-outcome claims." htmlFor="pf-desc">
              <textarea id="pf-desc" className={s.textarea} rows={4} value={form.description} maxLength={4000} onChange={(e) => set("description", e.target.value)} />
            </Field>
            {isBracelet && <Field label="Intention" htmlFor="pf-int"><input id="pf-int" className={s.input} value={form.intention} maxLength={300} onChange={(e) => set("intention", e.target.value)} /></Field>}
            {isBracelet && <Field label="Fit note" hint='Approved wording: "Strung on a flexible stretch cord for convenient wear."' htmlFor="pf-fit"><input id="pf-fit" className={s.input} value={form.fitNote} maxLength={300} onChange={(e) => set("fitNote", e.target.value)} /></Field>}
            <Field label="Key product facts line" hint="Shown on cards, e.g. “21 sticks; 21 g net weight; one fragrance per pack.”" full htmlFor="pf-pack"><input id="pf-pack" className={s.input} value={form.pack} maxLength={300} onChange={(e) => set("pack", e.target.value)} /></Field>
          </div>

          <div className={s.sect}>Pack details</div>
          <div className={s.grid2}>
            <Field label="Pack quantity" hint="e.g. 21 sticks · 42 units (2 packs × 21)" htmlFor="pf-pq"><input id="pf-pq" className={s.input} value={form.packQuantity} maxLength={120} onChange={(e) => set("packQuantity", e.target.value)} /></Field>
            <Field label="Net weight (verified only)" hint="Leave blank until the weight is confirmed." htmlFor="pf-nw"><input id="pf-nw" className={s.input} value={form.netWeight} maxLength={60} onChange={(e) => set("netWeight", e.target.value)} /></Field>
          </div>
          <div style={{ marginTop: 10 }}>
            <span className={s.label}>Additional pack contents</span>
            {form.contents.map((c, i) => (
              <div key={i} className={`${s.rowEdit} ${s.kv}`}>
                <input className={s.input} placeholder="Label" value={c.label} onChange={(e) => set("contents", form.contents.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <input className={s.input} placeholder="Value" value={c.value} onChange={(e) => set("contents", form.contents.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                <button className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} onClick={() => set("contents", form.contents.filter((_, j) => j !== i))} aria-label="Remove row">✕</button>
              </div>
            ))}
            <button className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => set("contents", [...form.contents, { label: "", value: "" }])}>+ Add row</button>
          </div>

          <div className={s.sect}>Usage, safety &amp; materials (approved text only)</div>
          <div className={s.grid2}>
            <Field label="Usage instructions" full htmlFor="pf-use"><textarea id="pf-use" className={s.textarea} rows={3} value={form.usage} onChange={(e) => set("usage", e.target.value)} /></Field>
            <Field label="Safety information" full htmlFor="pf-safe"><textarea id="pf-safe" className={s.textarea} rows={3} value={form.safety} onChange={(e) => set("safety", e.target.value)} /></Field>
            <Field label="Storage" htmlFor="pf-sto"><textarea id="pf-sto" className={s.textarea} rows={2} value={form.storage} onChange={(e) => set("storage", e.target.value)} /></Field>
            <Field label="Materials / ingredients" hint="Only where approved / supported by supplier documents." htmlFor="pf-mat"><textarea id="pf-mat" className={s.textarea} rows={2} value={form.materials} onChange={(e) => set("materials", e.target.value)} /></Field>
          </div>

          <div className={s.sect}>Shipping &amp; returns (product page tab)</div>
          <div className={s.grid2}>
            <Field label="Show Shipping & Returns tab" full htmlFor="pf-showship" hint="Untick to hide this tab on this product's page.">
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
                <input id="pf-showship" type="checkbox" checked={form.showShipping !== false} onChange={(e) => set("showShipping", e.target.checked)} />
                Visible on the product page
              </label>
            </Field>
            <Field label="Shipping text" full htmlFor="pf-shiptxt" hint="Pre-filled with the store-wide rule (change it under Inventory → Shipping charges).">
              <textarea id="pf-shiptxt" className={s.textarea} rows={2} maxLength={1000} value={form.shippingText || defShip} onChange={(e) => set("shippingText", e.target.value)} />
            </Field>
            <Field label="Returns & refund text" full htmlFor="pf-rettxt" hint="Pre-filled with the current placeholder. Replace it with the approved returns / refund policy.">
              <textarea id="pf-rettxt" className={s.textarea} rows={3} maxLength={4000} value={form.returnsText || defRet} onChange={(e) => set("returnsText", e.target.value)} />
            </Field>
          </div>

          <div className={s.sect}>FAQs (product-specific)</div>
          {form.faqs.map((f, i) => (
            <div key={i} className={s.rowEdit} style={{ border: "1px solid #eee3d3", borderRadius: 8, padding: 8 }}>
              <input className={s.input} placeholder="Question" value={f.q} maxLength={200} onChange={(e) => set("faqs", form.faqs.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
              <textarea className={s.textarea} rows={2} placeholder="Answer" value={f.a} maxLength={1500} onChange={(e) => set("faqs", form.faqs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
              <div><button className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} onClick={() => set("faqs", form.faqs.filter((_, j) => j !== i))}>Remove FAQ</button></div>
            </div>
          ))}
          <button className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => set("faqs", [...form.faqs, { q: "", a: "" }])}>+ Add FAQ</button>
          <div className={s.hint} style={{ marginTop: 4 }}>Quantity, fragrance, contents and shipping FAQs are generated automatically from the product data.</div>

          <AplusEditor value={form.aplusContent} onChange={(v) => set("aplusContent", v)} onError={setError} />

          <div className={s.sect}>SEO</div>
          <div className={s.grid2}>
            <Field label={`SEO title (${form.seoTitle.length}/70)`} full htmlFor="pf-st"><input id="pf-st" className={s.input} maxLength={70} value={form.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} placeholder="Defaults to “Product name | Bhava:”" /></Field>
            <Field label={`SEO description (${form.seoDescription.length}/170)`} full htmlFor="pf-sd"><textarea id="pf-sd" className={s.textarea} rows={2} maxLength={170} value={form.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} placeholder="Defaults to the short description" /></Field>
          </div>

          <div className={s.sect}>Recommendations (PDF §8.2)</div>
          {fieldErr("related") && <div className={s.errText} style={{ marginBottom: 8 }}>{fieldErr("related")}</div>}
          <div className={s.grid2}>
            <Field label="Primary upsell product" htmlFor="pf-up"><select id="pf-up" className={s.select} value={rel.upsell} onChange={(e) => setRel("upsell", e.target.value)}><option value="">None</option>{otherProducts.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</select></Field>
            <Field label="Alternative (“Also available”) product" htmlFor="pf-upa"><select id="pf-upa" className={s.select} value={rel.upsellAlt} onChange={(e) => setRel("upsellAlt", e.target.value)}><option value="">None</option>{otherProducts.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</select></Field>
            <Field label="Relevant collection (shown on the product page)" htmlFor="pf-b"><select id="pf-b" className={s.select} value={rel.bundle} onChange={(e) => setRel("bundle", e.target.value)}><option value="">None</option>{meta.bundles.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}</select></Field>
            <Field label="Upsell collection" htmlFor="pf-ub"><select id="pf-ub" className={s.select} value={rel.upsellBundle} onChange={(e) => setRel("upsellBundle", e.target.value)}><option value="">None</option>{meta.bundles.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}</select></Field>
            <Field label="Cross-sell products (up to 6)" full>
              <div className={s.pickGrid}>
                {otherProducts.map((p) => (
                  <label key={p.slug} className={s.check}>
                    <input type="checkbox" checked={rel.crossSell.includes(p.slug)} disabled={!rel.crossSell.includes(p.slug) && rel.crossSell.length >= 6}
                      onChange={(e) => setRel("crossSell", e.target.checked ? [...rel.crossSell, p.slug] : rel.crossSell.filter((x) => x !== p.slug))} /> {p.name}
                  </label>
                ))}
              </div>
            </Field>
          </div>

          <div className={s.sect}>Approval tracking</div>
          <label className={s.check}><input type="checkbox" checked={form.copyPending} onChange={(e) => set("copyPending", e.target.checked)} /> Product copy is still awaiting client approval (shows a neutral “being finalised” note)</label>
          <Field label="Approval notes (internal)" htmlFor="pf-an"><textarea id="pf-an" className={s.textarea} rows={2} value={form.approvalNotes} onChange={(e) => set("approvalNotes", e.target.value)} /></Field>
        </>
      )}
      {lightbox !== null && (
        <ImageLightbox
          images={[form.image, ...form.gallery].filter(Boolean).map((u, k) => ({ url: u, name: `${form.slug || "product"}${k ? `-${k + 1}` : ""}` }))}
          start={lightbox} onClose={() => setLightbox(null)} />
      )}
    </Modal>
  );
}
