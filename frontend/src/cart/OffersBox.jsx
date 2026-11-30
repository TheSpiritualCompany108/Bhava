import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import x from "./CartLayout.module.css";
import o from "./Offers.module.css";
import { useCart } from "../context/CartContext";
import useOffers, { offersActions } from "../hooks/useOffers";
import { inr } from "../shop/shopUtils";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

/**
 * Myntra-style "Coupons" + "Donate" blocks for the price panel. Both are only requests:
 * the server prices them (see /api/catalog/cart) and re-checks everything at checkout.
 * `priced` = the server's pricing response; `donation` = public donation settings (null = Admin has it off).
 */
export default function OffersBox({ priced, donation: cfg }) {
  const { cartItems } = useCart();
  const offers = useOffers();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [list, setList] = useState(null);
  const [selectedCode, setSelectedCode] = useState("");
  const [checkedCoupon, setCheckedCoupon] = useState(null);
  const [checkErr, setCheckErr] = useState("");
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [custom, setCustom] = useState("");
  const inputRef = useRef(null);
  const subtotal = priced?.subtotal || 0;
  const applied = priced?.coupon;

  const openModal = () => {
    setCode("");
    setCheckErr("");
    setCheckedCoupon(null);
    setSelectedCode("");
    setChecking(false);
    setApplying(false);
    setList(null);
    setOpen(true);
  };

  const closeModal = () => {
    setOpen(false);
    setChecking(false);
    setApplying(false);
  };

  useEffect(() => {
    if (!open) return undefined;
    let dead = false;
    fetch(`${API_BASE}/api/catalog/coupons?subtotal=${subtotal}`)
      .then((r) => r.json())
      .then((j) => {
        if (dead) return;
        const rows = j.success ? j.coupons : [];
        setList(rows);
        const best = rows
          .filter((c) => c.eligible && c.saves > 0)
          .sort((a, b) => b.saves - a.saves)[0];
        if (best) setSelectedCode((cur) => cur || best.code);
      })
      .catch(() => { if (!dead) setList([]); });
    return () => { dead = true; };
  }, [open, subtotal]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") closeModal(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const validateCouponOnServer = async (rawCode) => {
    const trimmed = String(rawCode || "").trim().toUpperCase();
    if (!trimmed) return { ok: false, error: "" };
    const items = cartItems.map((i) => ({
      kind: i.kind,
      slug: i.slug,
      variant: i.variant,
      selection: i.selection,
      quantity: i.quantity,
    }));
    const res = await fetch(`${API_BASE}/api/catalog/cart`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items, couponCode: trimmed, donation: offers.donation }),
    });
    const j = await res.json();
    if (!j.success) return { ok: false, error: j.message || "Could not check coupon." };
    if (j.couponError || !j.coupon) {
      return { ok: false, error: j.couponError || "That coupon code is not valid." };
    }
    return {
      ok: true,
      coupon: {
        code: j.coupon.code,
        title: j.coupon.title || "",
        saves: j.couponDiscount || 0,
        eligible: true,
      },
    };
  };

  const handleCheck = async () => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed || checking || applying) return;
    setCheckErr("");
    setChecking(true);
    try {
      const r = await validateCouponOnServer(trimmed);
      if (!r.ok) {
        setCheckedCoupon(null);
        if (selectedCode === trimmed) setSelectedCode("");
        setCheckErr(r.error);
        return;
      }
      setCheckedCoupon(r.coupon);
      setSelectedCode(r.coupon.code);
    } catch {
      setCheckErr("Could not check this coupon right now. Please try again.");
    } finally {
      setChecking(false);
    }
  };

  const handleApply = async () => {
    if (applying || checking) return;
    const typed = code.trim().toUpperCase();
    const typedEligibleInList = list?.some((c) => c.code === typed && c.eligible && selectedCode === typed);

    if (typed && checkedCoupon?.code !== typed && !typedEligibleInList) {
      setCheckErr("");
      setApplying(true);
      try {
        const r = await validateCouponOnServer(typed);
        if (!r.ok) {
          setCheckErr(r.error);
          return;
        }
        offersActions.applyCoupon(r.coupon.code);
        closeModal();
        return;
      } catch {
        setCheckErr("Could not apply this coupon right now. Please try again.");
        return;
      } finally {
        setApplying(false);
      }
    }

    const chosen = selectedCode || (checkedCoupon?.code === typed ? typed : "");
    if (!chosen) {
      setCheckErr(list?.length ? "Select a coupon or enter a coupon code." : "Enter a coupon code to apply.");
      return;
    }

    offersActions.applyCoupon(chosen);
    closeModal();
  };

  const displayedCoupons = [
    ...(checkedCoupon && !(list || []).some((c) => c.code === checkedCoupon.code) ? [checkedCoupon] : []),
    ...(list || []),
  ];
  const activeChoice = displayedCoupons.find((c) => c.code === selectedCode && c.eligible);
  const maxSavings = activeChoice?.saves || 0;

  const donating = offers.donation > 0;
  const preset = cfg?.amounts?.includes(offers.donation);
  const pickDonation = (n) => { setCustom(""); offersActions.setDonation(n); };
  const onCustom = (v) => {
    const digits = v.replace(/\D/g, "").slice(0, 6);
    setCustom(digits);
    offersActions.setDonation(digits ? parseInt(digits, 10) : 0);
  };

  return (
    <>
      <section className={o.block} aria-label="Coupons">
        <h3 className={o.h}>COUPONS</h3>
        <div className={o.line}>
          <span className={o.tag} aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1.2" /></svg>
          </span>
          {applied ? (
            <span className={o.appliedTxt}>
              <strong>{applied.code}</strong> applied
              <small>You save {inr(priced.couponDiscount)}</small>
            </span>
          ) : (
            <span className={o.lineTxt}>Apply Coupons</span>
          )}
          {applied ? (
            <button type="button" className={o.ghost} onClick={offersActions.removeCoupon}>REMOVE</button>
          ) : (
            <button type="button" className={o.ghost} onClick={openModal} aria-haspopup="dialog" aria-expanded={open}>APPLY</button>
          )}
        </div>
      </section>

      {open && !applied && createPortal(
        <div className={o.modalBackdrop} onClick={closeModal}>
          <div
            className={o.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="apply-coupon-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={o.modalHead}>
              <h2 id="apply-coupon-title" className={o.modalTitle}>APPLY COUPON</h2>
              <button type="button" className={o.modalClose} onClick={closeModal} aria-label="Close">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className={o.modalInputSection}>
              <div className={o.inputBox}>
                <input
                  ref={inputRef}
                  type="text"
                  value={code}
                  onChange={(e) => {
                    const next = e.target.value.toUpperCase();
                    setCode(next);
                    setCheckErr("");
                    if (checkedCoupon && next.trim() !== checkedCoupon.code) {
                      if (selectedCode === checkedCoupon.code) setSelectedCode("");
                      setCheckedCoupon(null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      handleCheck();
                    }
                  }}
                  placeholder="Enter coupon code"
                  maxLength={20}
                  aria-label="Enter coupon code"
                  autoComplete="off"
                />
                <button
                  type="button"
                  className={o.checkBtn}
                  disabled={!code.trim() || checking || applying}
                  onClick={handleCheck}
                >
                  {checking ? "CHECKING…" : "CHECK"}
                </button>
              </div>
              {checkErr && <p className={o.modalErr} role="alert">{checkErr}</p>}
            </div>

            <div className={o.modalBody}>
              {list === null && <p className={o.modalEmpty}>Loading offers…</p>}
              {list !== null && displayedCoupons.length === 0 && (
                <p className={o.modalEmpty}>No other coupons available</p>
              )}
              {displayedCoupons.length > 0 && (
                <ul className={o.modalList}>
                  {displayedCoupons.map((c) => {
                    const picked = selectedCode === c.code && c.eligible;
                    return (
                      <li key={c.code} className={`${o.couponCard} ${c.eligible ? "" : o.couponOff}`}>
                        <label className={o.couponPick}>
                          <input
                            type="checkbox"
                            checked={picked}
                            disabled={!c.eligible}
                            onChange={() => {
                              setCheckErr("");
                              setSelectedCode(picked ? "" : c.code);
                            }}
                          />
                          <span className={`${o.checkBox} ${picked ? o.checkBoxOn : ""}`} aria-hidden="true">
                            {picked ? "✓" : ""}
                          </span>
                          <div className={o.couponInfo}>
                            <span className={o.codeTag}>{c.code}</span>
                            {c.eligible ? (
                              c.saves > 0 && <strong className={o.saveLine}>Save {inr(c.saves)}</strong>
                            ) : (
                              <span className={o.unlockLine}>Add {inr(Math.max(0, c.minOrder - subtotal))} more to unlock</span>
                            )}
                            <span className={o.cTitle}>
                              {c.title || (c.type === "percent" ? `${c.value}% off` : `₹${c.value} off`)}
                            </span>
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className={o.modalFoot}>
              <div className={o.savingsBox}>
                <span>Maximum savings:</span>
                <strong>{inr(maxSavings)}</strong>
              </div>
              <button
                type="button"
                className={o.modalApplyBtn}
                disabled={applying || checking}
                onClick={handleApply}
              >
                {applying ? "APPLYING…" : "APPLY"}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {cfg && (
        <section className={o.block} aria-label="Donation">
          {cfg.heading && <h3 className={o.h}>{cfg.heading.toUpperCase()}</h3>}
          <label className={o.check}>
            <input
              type="checkbox"
              checked={donating}
              onChange={(e) => (e.target.checked ? pickDonation(cfg.amounts?.[0] || 10) : (setCustom(""), offersActions.setDonation(0)))}
            />
            <span>{cfg.label || "Donate and make a difference"}</span>
          </label>
          <div className={o.chips} role="group" aria-label="Donation amount">
            {(cfg.amounts || []).map((n) => (
              <button key={n} type="button" className={offers.donation === n ? o.chipOn : ""} aria-pressed={offers.donation === n} onClick={() => pickDonation(offers.donation === n ? 0 : n)}>
                {inr(n)}
              </button>
            ))}
            <input
              className={`${o.other} ${donating && !preset ? o.chipOn : ""}`}
              inputMode="numeric"
              placeholder="Other ₹"
              aria-label="Other donation amount in rupees"
              value={custom || (donating && !preset ? String(offers.donation) : "")}
              onChange={(e) => onCustom(e.target.value)}
            />
          </div>
          {offers.donation > cfg.maxAmount && <p className={o.err} role="alert">The maximum donation is {inr(cfg.maxAmount)}.</p>}
          {offers.donationMsg && <p className={o.err} role="alert">{offers.donationMsg}</p>}
          {cfg.note && <p className={o.hint}>{cfg.note}</p>}
        </section>
      )}
    </>
  );
}

/** Price rows shared by cart + checkout. Discount rows only appear when the server reports a real discount. */
export function PriceRows({ priced, loading, shipping }) {
  const ready = !!priced;
  const val = (n) => (ready ? inr(n) : loading ? "…" : "—");
  const mrp = priced?.mrpTotal ?? 0;
  const pd = priced?.productDiscount ?? 0;
  const cd = priced?.couponDiscount ?? 0;
  const don = priced?.donation ?? 0;
  const saved = pd + cd;
  return (
    <div className={o.rows}>
      <div className={x.row}><span>Total MRP</span><span>{val(mrp)}</span></div>
      {pd > 0 && <div className={x.row}><span>Discount on MRP</span><span className={o.save}>− {inr(pd)}</span></div>}
      {cd > 0 && <div className={x.row}><span>Coupon Discount{priced?.coupon ? ` (${priced.coupon.code})` : ""}</span><span className={o.save}>− {inr(cd)}</span></div>}
      {don > 0 && <div className={x.row}><span>Donation</span><span>{inr(don)}</span></div>}
      <div className={x.row}>
        <span>Shipping</span>
        <span className={shipping === 0 && ready ? x.free : undefined}>{!ready ? "…" : shipping === 0 ? "FREE" : inr(shipping)}</span>
      </div>
      <div className={`${x.row} ${x.total}`}><span>Total Amount</span><span>{val(priced?.total ?? 0)}</span></div>
      {saved > 0 && <p className={o.saved}>🎉 You will save <strong>{inr(saved)}</strong> on this order</p>}
    </div>
  );
}
