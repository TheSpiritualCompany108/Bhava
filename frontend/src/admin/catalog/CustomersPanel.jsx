import React, { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import s from "./AdminCatalog.module.css";
import { fmtDate, money, useDebounced, useNotice } from "./adminApi";
import { Confirm } from "./common";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";
const STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled"];
const PAGE = 50;

async function ordersApi(path, options = {}) {
  const token = localStorage.getItem("bhava_admin_token");
  const res = await fetch(`${API_BASE}/api/orders${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.success) throw new Error(j.message || `Request failed (${res.status})`);
  return j;
}

const code = (id) => `#${String(id).slice(-8).toUpperCase()}`;
const payLabel = (o) => (o.type === "preorder" ? "Pre-order" : o.paymentMethod === "cod" ? "Cash on Delivery" : o.paymentStatus === "paid" ? "Paid online" : "Online, not paid");

function OrderCard({ o, onStatus, busy }) {
  const a = o.address || {};
  return (
    <div className={s.card} style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "space-between", alignItems: "center" }}>
        <div><strong className={s.mono}>{code(o._id)}</strong> <span className={s.muted}>{fmtDate(o.createdAt)}</span></div>
        <div><strong>{money(o.amount)}</strong> · {payLabel(o)}</div>
        <select className={s.select} value={o.status} disabled={busy || o.status === "cancelled"} onChange={(e) => onStatus(o, e.target.value)} aria-label={`Status of order ${code(o._id)}`}>
          {STATUSES.map((v) => <option key={v} value={v}>{v[0].toUpperCase() + v.slice(1)}</option>)}
        </select>
      </div>
      {o.attention && <div className={s.errBox} role="alert" style={{ marginTop: 10 }}>{o.attention}</div>}
      <ul style={{ margin: "10px 0", paddingLeft: 18 }}>
        {o.items.map((i, n) => <li key={n}>{i.title}{i.variantLabel ? ` · ${i.variantLabel}` : ""} × {i.quantity} <span className={s.muted}>{money(i.priceNum * i.quantity)}</span></li>)}
      </ul>
      {a.line1 && <div className={s.muted}>Deliver to: {[a.fullName, a.line1, a.line2, a.city, a.state, a.pincode, a.phone].filter(Boolean).join(", ")}</div>}
      {o.pricing?.couponCode && <div className={s.muted}>Coupon: {o.pricing.couponCode} (−{money(o.pricing.discount)})</div>}
      {o.paymentId && <div className={s.muted}>Razorpay payment: <span className={s.mono}>{o.paymentId}</span></div>}
      {o.notes && <div className={s.muted}>Note: {o.notes}</div>}
    </div>
  );
}

/** Admin → Customers: every customer listed separately, registered and guest, with their own orders. */
export default function CustomersPanel() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [cancelling, setCancelling] = useState(null);
  const [busy, setBusy] = useState(false);
  const dq = useDebounced(q, 250).trim().toLowerCase();
  const [, say] = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setRows((await ordersApi("/customers")).customers || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const saveStatus = async (o, status) => {
    setBusy(true);
    try {
      say("ok", (await ordersApi(`/${o._id}/status`, { method: "PATCH", body: JSON.stringify({ status }) })).message);
      await load();
    } catch (e) {
      say("err", e.message);
    } finally {
      setBusy(false);
      setCancelling(null);
    }
  };
  const onStatus = (o, status) => (status === "cancelled" ? setCancelling(o) : saveStatus(o, status));

  const counts = useMemo(() => ({
    registered: rows.filter((r) => r.type === "registered").length,
    guest: rows.filter((r) => r.type === "guest").length,
    attention: rows.reduce((n, r) => n + r.orders.filter((o) => o.attention).length, 0),
  }), [rows]);

  const shown = useMemo(() => rows.filter((r) => {
    if (type === "attention" ? !r.orders.some((o) => o.attention) : type !== "all" && r.type !== type) return false;
    return !dq || [r.name, r.phone, r.email, ...r.orders.map((o) => code(o._id))].some((v) => String(v || "").toLowerCase().includes(dq));
  }), [rows, type, dq]);

  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <div>
          <h1 className={s.h1}>Customers</h1>
          <p className={s.sub}>Every customer has their own entry. Guests are listed by mobile number. Open a customer to see and update their orders.</p>
        </div>
        <div className={s.actions}><button className={`${s.btn} ${s.btnGhost}`} onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button></div>
      </div>

      <div className={s.cards} style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
        <div className={s.card}><div className={s.cardNum}>{rows.length}</div><div className={s.cardLbl}>All customers</div></div>
        <div className={s.card}><div className={s.cardNum}>{counts.registered}</div><div className={s.cardLbl}>Registered</div></div>
        <div className={s.card}><div className={s.cardNum}>{counts.guest}</div><div className={s.cardLbl}>Guests</div></div>
        <div className={`${s.card} ${counts.attention ? s.cardWarn : ""}`}><div className={s.cardNum}>{counts.attention}</div><div className={s.cardLbl}>Orders needing action</div></div>
      </div>

      <div className={s.bar}>
        <input className={`${s.input} ${s.search}`} placeholder="Search name, mobile, email, order ID…" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} aria-label="Search customers" />
        <select className={s.select} value={type} onChange={(e) => { setType(e.target.value); setLimit(PAGE); }} aria-label="Customer type">
          <option value="all">All customers</option>
          <option value="registered">Registered</option>
          <option value="guest">Guests</option>
          <option value="attention">Needing action</option>
        </select>
      </div>

      {error && <div className={s.errBox} role="alert">{error}</div>}

      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead><tr><th>Customer</th><th>Mobile</th><th>Type</th><th>Orders</th><th>Total ordered</th><th>Last order</th><th /></tr></thead>
          <tbody>
            {shown.slice(0, limit).map((r) => (
              <Fragment key={r.key}>
                <tr>
                  <td><div className={s.name}>{r.name || "No name"}</div>{r.email && <a href={`mailto:${r.email}`} className={s.muted}>{r.email}</a>}</td>
                  <td>{r.phone ? <a href={`tel:${r.phone}`} className={s.mono}>{r.phone}</a> : "—"}</td>
                  <td><span className={`${s.badge} ${r.type === "guest" ? s.bWarn : s.bOk}`}>{r.type === "guest" ? "Guest" : "Registered"}</span></td>
                  <td>{r.orders.length}</td>
                  <td>{money(r.spent)}</td>
                  <td><span className={s.muted}>{fmtDate(r.lastOrderAt)}</span></td>
                  <td>{r.orders.length > 0 && <button className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => setOpen(open === r.key ? "" : r.key)} aria-expanded={open === r.key}>{open === r.key ? "Hide orders" : "View orders"}</button>}</td>
                </tr>
                {open === r.key && <tr><td colSpan={7}>{r.orders.map((o) => <OrderCard key={o._id} o={o} onStatus={onStatus} busy={busy} />)}</td></tr>}
              </Fragment>
            ))}
            {!shown.length && <tr><td colSpan={7} style={{ textAlign: "center", padding: 28 }} className={s.muted}>{loading ? "Loading…" : rows.length ? "No customers match these filters." : "No customers yet."}</td></tr>}
          </tbody>
        </table>
      </div>
      {shown.length > limit && <button className={`${s.btn} ${s.btnGhost}`} style={{ marginTop: 12 }} onClick={() => setLimit(limit + PAGE)}>Show more ({shown.length - limit} left)</button>}

      {cancelling && (
        <Confirm
          title={`Cancel order ${code(cancelling._id)}?`}
          message={`The items go back into stock and the order cannot be reopened.${cancelling.paymentStatus === "paid" ? " This order is already paid: the refund is not automatic, so you must also refund it in Razorpay." : ""}`}
          confirmLabel="Cancel order" danger busy={busy}
          onConfirm={() => saveStatus(cancelling, "cancelled")} onCancel={() => setCancelling(null)}
        />
      )}
    </div>
  );
}
