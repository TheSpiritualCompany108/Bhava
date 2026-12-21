import React, { useCallback, useEffect, useMemo, useState } from "react";
import s from "./AdminCatalog.module.css";
import { fmtDate, useDebounced } from "./adminApi";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";
const PROVIDER_LABEL = { email: "Email", google: "Google", apple: "Apple" };

async function loadUsers() {
  const token = localStorage.getItem("bhava_admin_token");
  let res, j;
  try {
    res = await fetch(`${API_BASE}/api/admin/users`, { headers: { Authorization: `Bearer ${token}` } });
    j = await res.json().catch(() => ({}));
  } catch {
    throw new Error("Could not reach the server.");
  }
  if (!res.ok || !j.success) throw new Error(j.message || `Request failed (${res.status})`);
  return j.users || [];
}

function csvCell(v) {
  const t = String(v ?? "");
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

function downloadCsv(rows) {
  const head = ["Name", "Email", "Sign-in method", "Verified", "Phone", "City", "Orders", "Joined", "Last login"];
  const lines = rows.map((u) => [
    u.name, u.email, PROVIDER_LABEL[u.provider] || u.provider, u.isVerified ? "Yes" : "No",
    u.phone, u.city, u.orders,
    u.createdAt ? new Date(u.createdAt).toISOString() : "",
    u.lastLoginAt ? new Date(u.lastLoginAt).toISOString() : "",
  ].map(csvCell).join(","));
  const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = `bhava-users-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1500);
}

/** Admin → Users: every customer account registered on the website. */
export default function UsersPanel() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("all");
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 250).trim().toLowerCase();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setRows(await loadUsers());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return {
      total: rows.length,
      google: rows.filter((u) => u.provider === "google").length,
      email: rows.filter((u) => u.provider === "email").length,
      newThisWeek: rows.filter((u) => u.createdAt && new Date(u.createdAt).getTime() >= weekAgo).length,
    };
  }, [rows]);

  const shown = useMemo(() => rows.filter((u) => {
    if (provider !== "all" && u.provider !== provider) return false;
    if (dq && ![u.name, u.email, u.phone, u.city].some((v) => String(v || "").toLowerCase().includes(dq))) return false;
    return true;
  }), [rows, provider, dq]);

  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <div>
          <h1 className={s.h1}>Users</h1>
          <p className={s.sub}>Everyone who has created an account on the website, newest first.</p>
        </div>
        <div className={s.actions}>
          <button className={`${s.btn} ${s.btnGhost}`} onClick={() => downloadCsv(shown)} disabled={!shown.length}>Download CSV</button>
          <button className={`${s.btn} ${s.btnGhost}`} onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
        </div>
      </div>

      <div className={s.cards} style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
        <div className={s.card}><div className={s.cardNum}>{counts.total}</div><div className={s.cardLbl}>Total users</div></div>
        <div className={s.card}><div className={s.cardNum}>{counts.newThisWeek}</div><div className={s.cardLbl}>Joined in last 7 days</div></div>
        <div className={s.card}><div className={s.cardNum}>{counts.google}</div><div className={s.cardLbl}>Google sign-in</div></div>
        <div className={s.card}><div className={s.cardNum}>{counts.email}</div><div className={s.cardLbl}>Email sign-in</div></div>
      </div>

      <div className={s.bar}>
        <input className={`${s.input} ${s.search}`} placeholder="Search name, email, phone, city…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
        <select className={s.select} value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="Sign-in method">
          <option value="all">All sign-in methods</option>
          <option value="email">Email</option>
          <option value="google">Google</option>
          <option value="apple">Apple</option>
        </select>
      </div>

      {error && <div role="alert" style={{ color: "#a2331f", margin: "0 0 12px" }}>{error}</div>}

      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead>
            <tr><th>#</th><th>User</th><th>Sign-in</th><th>Phone / City</th><th>Orders</th><th>Joined</th><th>Last login</th></tr>
          </thead>
          <tbody>
            {shown.map((u, i) => (
              <tr key={u._id}>
                <td className={s.muted}>{i + 1}</td>
                <td>
                  <div className={s.name}>{u.name}</div>
                  <div><a href={`mailto:${u.email}`} className={s.muted}>{u.email}</a></div>
                </td>
                <td>
                  <span className={`${s.badge} ${s.bOk}`}>{PROVIDER_LABEL[u.provider] || u.provider}</span>
                  {!u.isVerified && u.provider === "email" && <div className={s.muted} style={{ marginTop: 4, fontSize: 12 }}>Not verified</div>}
                </td>
                <td>
                  {u.phone ? <div><a href={`tel:${u.phone.replace(/\s+/g, "")}`} className={s.mono}>{u.phone}</a></div> : <span className={s.muted}>—</span>}
                  {u.city && <div className={s.muted}>{u.city}</div>}
                </td>
                <td>{u.orders}</td>
                <td style={{ whiteSpace: "nowrap" }}><span className={s.muted}>{fmtDate(u.createdAt)}</span></td>
                <td style={{ whiteSpace: "nowrap" }}><span className={s.muted}>{fmtDate(u.lastLoginAt)}</span></td>
              </tr>
            ))}
            {!shown.length && (
              <tr><td colSpan={7} style={{ textAlign: "center", padding: 28 }} className={s.muted}>{loading ? "Loading…" : rows.length ? "No users match these filters." : "No users yet."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
