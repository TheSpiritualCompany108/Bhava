import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "./toast";
import { optimizeImage } from "./catalog/adminApi";
import { invalidateHomepageSection, resolveHomepageImageUrl, PLACEHOLDER_IMAGE } from "../hooks/useHomepageSection";
import { BHAKTI_KEY, BHAKTI_DEFAULTS, bhaktiImageKey } from "../knowledge/bhaktiContent";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";
const MAX_IMAGES_PER_SAVE = 25; // server limit per request

const LINK_HINT = "Page link inside the site, starting with / (e.g. /knowledge/108-day-sadhana). Leave blank for no link.";

// ── What the admin can edit on each part of the Bhakti page ────────────────
const TABS = [
  {
    key: "hero",
    label: "Hero",
    type: "single",
    hint: "The very top of the Bhakti page: the two-line heading, the button and the picture on the right.",
    fields: [
      { key: "line1", label: "Heading — line 1 (dark maroon)" },
      { key: "line2", label: "Heading — line 2 (orange)" },
      { key: "buttonText", label: "Button text" },
      { key: "buttonLink", label: "Button link (optional)", hint: LINK_HINT },
    ],
    image: { id: "main", label: "Hero picture", hint: "Shown on the right side of the hero. A clear, tall or square image works best." },
  },
  {
    key: "commitments",
    label: "Practice Slides",
    type: "list",
    noun: "slide",
    hint: "Below the hero: the \"A structured practice makes it possible.\" slider with the 108-Day, 40-Day and 21-Day slides.",
    fields: [
      { key: "headingAccent", label: "Heading — first part (orange)" },
      { key: "headingPrimary", label: "Heading — second part (maroon)" },
    ],
    itemFields: [
      { key: "title", label: "Slide title" },
      { key: "highlights", label: "Bullet points (one per line)", lines: true },
      { key: "buttonText", label: "Button text" },
      { key: "route", label: "Button link", hint: LINK_HINT },
      { key: "color", label: "Slide colour", color: true },
    ],
    image: { label: "Slide picture", hint: "Shown on the right half of the slide." },
  },
  {
    key: "exploreWisdom",
    label: "Explore Sacred Wisdom",
    type: "list",
    noun: "card",
    hint: "The \"Explore Sacred Wisdom\" row of flip cards (Puja Rituals, Vedic Scriptures, …).",
    fields: [
      { key: "headingAccent", label: "Heading — highlighted word (orange)" },
      { key: "headingRest", label: "Heading — rest" },
      { key: "buttonText", label: "Card button text (back of the card)" },
    ],
    itemFields: [
      { key: "title", label: "Card title" },
      { key: "description", label: "Card description", textarea: true },
      { key: "route", label: "Card link", hint: LINK_HINT },
    ],
    image: { label: "Card picture", hint: "Shown on the card before it flips." },
  },
  {
    key: "tigerEye",
    label: "Tiger Eye",
    type: "list",
    noun: "slide",
    hint: "The Tiger Eye / 108 slider below Explore Sacred Wisdom. Each slide opens the Tiger Eye page.",
    fields: [{ key: "buttonText", label: "Slide button text" }],
    itemFields: [
      { key: "eyebrow", label: "Small label above the title" },
      { key: "title", label: "Slide title" },
      { key: "highlights", label: "Bullet points (one per line)", lines: true },
      { key: "description", label: "Description (shown on the Tiger Eye page)", textarea: true },
      { key: "color", label: "Slide colour", color: true },
    ],
    image: { label: "Slide picture", hint: "Shown on the right half of the slide." },
  },
  {
    key: "tigerEyeCollection",
    label: "Tiger Eye Collection",
    type: "list",
    noun: "card",
    hint: "The \"Tiger Eye Collection\" cards on the Tiger Eye page (opens from the Tiger Eye slider's Explore button).",
    fields: [
      { key: "eyebrow", label: "Small label above the heading" },
      { key: "headingPrefix", label: "Heading — first word(s) (maroon)" },
      { key: "headingAccent", label: "Heading — highlighted part (gold)" },
      { key: "subtitle", label: "Subtitle", textarea: true },
    ],
    itemFields: [
      { key: "tagline", label: "Small line above the name" },
      { key: "name", label: "Card name" },
      { key: "description", label: "Description", textarea: true },
      { key: "benefit", label: "Benefit line" },
      { key: "cta", label: "Button text" },
      { key: "route", label: "Button link", hint: LINK_HINT },
    ],
    image: { label: "Card picture", hint: "Square or 4:3 photo, at least 600px wide. Shown at the top of the card; without one the maroon box stays." },
  },
  {
    key: "structuredPractices",
    label: "Structured Practices",
    type: "list",
    noun: "card",
    hint: "The \"Structured Practices\" row with three numbered cards.",
    fields: [
      { key: "title", label: "Heading" },
      { key: "tagline", label: "Small italic tagline after the heading (clear it to hide)", allowClear: true },
      { key: "buttonText", label: "Card button text" },
    ],
    itemFields: [
      { key: "title", label: "Card title" },
      { key: "hook", label: "Short orange line" },
      { key: "description", label: "Description", textarea: true },
      { key: "route", label: "Card link", hint: LINK_HINT },
    ],
    image: null,
  },
  {
    key: "reflection",
    label: "Today's Reflection",
    type: "single",
    hint: "The \"Today's Reflection\" box with the Gita quote. The quote text itself is edited under Quotes in the sidebar — here you change the label and the picture beside it.",
    fields: [{ key: "label", label: "Label above the quote" }],
    image: { id: "main", label: "Picture beside the quote", hint: "Shown on the right side of the box." },
  },
  {
    key: "tileSections",
    label: "Section Headings",
    type: "groups",
    hint: "The headings above the four card rows lower on the page. The cards themselves are managed in the Tiles sections of the sidebar (Sacred Wisdom, Daily Sacred, Paths of Dharmic, Living Wisdom).",
    groups: [
      { key: "Sacred Wisdom", label: "Row 1 — Sacred Wisdom (Trending Teachings)" },
      { key: "Daily Sacred", label: "Row 2 — Daily Sacred (Daily Practices)" },
      { key: "Paths of Dharmic", label: "Row 3 — Paths of Dharmic (Learning Paths)" },
      { key: "Living Wisdom", label: "Row 4 — Living Wisdom (Latest Teachings)" },
    ],
  },
];

// ── small UI helpers ───────────────────────────────────────────────────────
const box = { background: "#fff", padding: 20, borderRadius: 8, border: "1px solid #eee", maxWidth: 820 };
const inputStyle = (hasValue, extra = {}) => ({
  width: "100%",
  padding: 10,
  borderRadius: 4,
  border: "1px solid #ddd",
  fontSize: 13,
  boxSizing: "border-box",
  color: hasValue ? "#4A0B1D" : "#8a7a7e",
  ...extra,
});

function Field({ label, hint, value, defaultValue, onChange, textarea, allowClear, color }) {
  const hasValue = allowClear ? value !== undefined : value !== undefined && value !== null && value !== "";
  const shown = value ?? defaultValue ?? "";
  return (
    <div>
      <label style={{ display: "block", marginBottom: 4, fontSize: 11, fontWeight: 600, color: hasValue ? "#4A0B1D" : "#8a7a7e" }}>
        {label} {!hasValue && defaultValue ? "(showing default — edit to override)" : ""}
      </label>
      {color ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(shown) ? shown : "#4A0B1D"}
            onChange={(e) => onChange(e.target.value)}
            style={{ width: 46, height: 34, padding: 0, border: "1px solid #ddd", borderRadius: 4, background: "none" }}
          />
          <span style={{ fontSize: 12, color: "#6f6064" }}>{shown}</span>
        </div>
      ) : textarea ? (
        <textarea value={shown} onChange={(e) => onChange(e.target.value)} style={inputStyle(hasValue, { minHeight: 64, resize: "vertical" })} />
      ) : (
        <input value={shown} onChange={(e) => onChange(e.target.value)} style={inputStyle(hasValue)} />
      )}
      {hint && <p style={{ margin: "4px 0 0", fontSize: 11, color: "#8a7a7e" }}>{hint}</p>}
    </div>
  );
}

function ImagePicker({ label, hint, src, onPick, hasNew, onRemove }) {
  return (
    <div>
      <label style={{ display: "block", marginBottom: 4, fontSize: 11, fontWeight: 600, color: "#4A0B1D" }}>{label}</label>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <img src={src} alt="" style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 6, border: "1px solid #eee", background: "#f6f1ea" }} />
        <div>
          <label style={{ display: "inline-block", padding: "8px 14px", background: "#E07B39", color: "#fff", borderRadius: 4, cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
            {hasNew ? "Replace again" : "Replace Image"}
            <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          {onRemove && (
            <button type="button" onClick={onRemove} style={{ marginLeft: 8, padding: "8px 14px", background: "#fff", color: "#c0392b", border: "1px solid #c0392b", borderRadius: 4, cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
              Remove Image
            </button>
          )}
          {hasNew && <span style={{ marginLeft: 10, fontSize: 11, color: "#2e7d32", fontWeight: 600 }}>New image selected — click Save to publish</span>}
          {hint && <p style={{ margin: "6px 0 0", fontSize: 11, color: "#8a7a7e" }}>{hint}</p>}
        </div>
      </div>
    </div>
  );
}

const smallBtn = (danger) => ({
  padding: "4px 10px",
  background: "#fff",
  color: danger ? "#ff6b6b" : "#4A0B1D",
  border: `1px solid ${danger ? "#ff6b6b" : "#ddd"}`,
  borderRadius: 4,
  cursor: "pointer",
  fontSize: 11,
  fontWeight: 600,
});

// ── editor ─────────────────────────────────────────────────────────────────
export default function BhaktiPageEditor() {
  const navigate = useNavigate();
  const [tabKey, setTabKey] = useState("hero");
  const [draft, setDraft] = useState({});
  const [images, setImages] = useState({}); // itemKey -> File waiting to be uploaded
  const [previews, setPreviews] = useState({}); // itemKey -> data URL
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetch(`${API_BASE}/api/homepage/${BHAKTI_KEY}`)
      .then((r) => r.json())
      .then((json) => {
        if (!alive) return;
        if (json.success) setDraft(json.data || {});
        else setError(json.message || "Failed to load Bhakti page content");
      })
      .catch((e) => alive && setError(e.message || "Network error"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  const tab = TABS.find((t) => t.key === tabKey);
  const defaults = BHAKTI_DEFAULTS[tab.key];
  const section = draft[tab.key] || {};
  const items = draft.items || {};
  const dirty = Object.keys(images).length > 0;

  // ── drafts ──
  const setSectionValue = (key, value) =>
    setDraft((d) => ({ ...d, [tab.key]: { ...(d[tab.key] || {}), [key]: value } }));

  const setGroupValue = (groupKey, key, value) =>
    setDraft((d) => ({
      ...d,
      tileSections: { ...(d.tileSections || {}), [groupKey]: { ...((d.tileSections || {})[groupKey] || {}), [key]: value } },
    }));

  // The list as the admin sees it: saved entries over the defaults (raw text, so typing is never altered).
  const entries = (() => {
    if (tab.type !== "list") return [];
    const saved = Array.isArray(section.list) && section.list.length ? section.list : defaults.list;
    return saved.map((e) => ({ ...(defaults.list.find((d) => String(d.id) === String(e.id)) || {}), ...e }));
  })();

  const writeList = (next) =>
    setDraft((d) => ({
      ...d,
      [tab.key]: {
        ...(d[tab.key] || {}),
        // only the editable fields (+id) are stored; pictures are stored separately in `items`
        list: next.map((e) => Object.fromEntries([["id", e.id], ...tab.itemFields.map((f) => [f.key, e[f.key]])])),
      },
    }));

  const setEntryValue = (id, key, value) => writeList(entries.map((e) => (e.id === id ? { ...e, [key]: value } : e)));
  const moveEntry = (idx, dir) => {
    const next = [...entries];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    writeList(next);
  };
  const removeEntry = (id) => {
    if (entries.length <= 1) return;
    if (!window.confirm(`Delete this ${tab.noun}? It disappears from the page after you click Save.`)) return;
    writeList(entries.filter((e) => e.id !== id));
  };
  const addEntry = () => {
    const blank = { id: `n${Date.now().toString(36)}` };
    tab.itemFields.forEach((f) => { blank[f.key] = f.lines ? [] : ""; });
    blank[tab.itemFields.some((f) => f.key === "name") ? "name" : "title"] = `New ${tab.noun}`;
    if (tab.itemFields.some((f) => f.key === "color")) blank.color = "#4A0B1D";
    writeList([...entries, blank]);
  };

  const resetSection = () => {
    if (!window.confirm(`Reset "${tab.label}" to the site's original content? Click Save afterwards to publish.`)) return;
    setDraft((d) => {
      const next = { ...d };
      delete next[tab.key];
      next.items = Object.fromEntries(Object.entries(d.items || {}).filter(([k]) => !k.startsWith(`${tab.key}__`)));
      return next;
    });
    setImages((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith(`${tab.key}__`))));
    setPreviews((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith(`${tab.key}__`))));
  };

  // ── images ──
  const pickImage = async (itemKey, file) => {
    if (!file) return;
    const optimized = await optimizeImage(file, 1600, 0.85);
    setImages((p) => ({ ...p, [itemKey]: optimized }));
    const reader = new FileReader();
    reader.onloadend = () => setPreviews((p) => ({ ...p, [itemKey]: reader.result }));
    reader.readAsDataURL(optimized);
  };

  // Remove an uploaded picture: the page goes back to its original picture (or none) after Save.
  const hasUploaded = (itemKey) => !!images[itemKey] || !!items[itemKey]?.image;
  const removeImage = (itemKey) => {
    if (!window.confirm("Remove this image? It disappears from the page after you click Save.")) return;
    setImages((p) => { const n = { ...p }; delete n[itemKey]; return n; });
    setPreviews((p) => { const n = { ...p }; delete n[itemKey]; return n; });
    setDraft((d) => ({ ...d, items: { ...(d.items || {}), [itemKey]: { ...((d.items || {})[itemKey] || {}), image: "" } } }));
  };

  const imageSrc = (itemKey, defaultImage) => {
    if (previews[itemKey]) return previews[itemKey];
    const up = items[itemKey]?.image;
    if (up) return resolveHomepageImageUrl(up);
    return defaultImage || PLACEHOLDER_IMAGE;
  };

  // ── save ──
  const save = async () => {
    if (Object.keys(images).length > MAX_IMAGES_PER_SAVE) {
      toast.error(`Too many new images at once (max ${MAX_IMAGES_PER_SAVE}). Save, then add the rest.`);
      return;
    }
    setSaving(true);
    setError("");
    const token = localStorage.getItem("bhava_admin_token");
    const fd = new FormData();
    fd.append("data", JSON.stringify(draft));
    Object.entries(images).forEach(([itemKey, file]) => fd.append(`image__${itemKey}`, file));
    try {
      const res = await fetch(`${API_BASE}/api/admin/homepage/${BHAKTI_KEY}`, {
        method: "PUT",
        body: fd,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setDraft(json.data || {});
        setImages({});
        setPreviews({});
        invalidateHomepageSection(BHAKTI_KEY);
        toast.success("Saved — this change is now live on the Bhakti page.");
      } else if (res.status === 401 || res.status === 403) {
        navigate("/admin/login");
      } else {
        setError(json.message || `Error ${res.status}`);
        toast.error(json.message || `Could not save (error ${res.status}).`);
      }
    } catch (e) {
      setError(e.message || "Network error");
      toast.error(e.message || "Network error — nothing was saved.");
    } finally {
      setSaving(false);
    }
  };

  const sectionValue = (f) => (f.allowClear ? (f.key in section ? section[f.key] : undefined) : section[f.key]);

  return (
    <main className="adm-main" style={{ flex: 1, minWidth: 0, padding: "80px 20px 20px", overflowY: "auto", maxHeight: "100vh" }}>
      <h3 style={{ marginTop: 0, color: "#4A0B1D" }}>Bhakti Page Content</h3>
      <p style={{ color: "#6f6064", fontSize: 13, marginTop: -8, marginBottom: 16 }}>
        Edit the text and pictures on the Bhakti page (/knowledge). Leave a field blank to keep the site's original text. Nothing goes live until you click <strong>Save Changes</strong>.
      </p>

      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTabKey(t.key)}
            style={{
              padding: "8px 16px",
              background: tabKey === t.key ? "#4A0B1D" : "#fff",
              color: tabKey === t.key ? "#fff" : "#4A0B1D",
              border: "1px solid #4A0B1D",
              borderRadius: 999,
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, background: "#FBF6EE", border: "1px solid #eee", borderRadius: 8, padding: "10px 14px", marginBottom: 16, flexWrap: "wrap" }}>
        <p style={{ margin: 0, fontSize: 13, color: "#5a4a3a", flex: 1, minWidth: 240 }}>
          📍 <strong>Where this shows:</strong> {tab.hint}
        </p>
        <a href="/knowledge" target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, fontWeight: 600, color: "#E07B39", whiteSpace: "nowrap", textDecoration: "none" }}>
          View Bhakti Page ↗
        </a>
      </div>

      {loading && <div style={{ padding: 12, background: "#fffbe6", borderRadius: 6, marginBottom: 12 }}>Loading…</div>}
      {error && <div style={{ padding: 12, background: "#ffe6e6", color: "#900", borderRadius: 6, marginBottom: 12 }}>{error}</div>}

      <div style={box}>
        {/* single block: simple fields + one picture */}
        {tab.type === "single" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {tab.fields.map((f) => (
              <Field key={f.key} label={f.label} hint={f.hint} value={sectionValue(f)} defaultValue={defaults[f.key]} onChange={(v) => setSectionValue(f.key, v)} />
            ))}
            {tab.image && (
              <ImagePicker
                label={tab.image.label}
                hint={tab.image.hint}
                src={imageSrc(bhaktiImageKey(tab.key, tab.image.id), defaults.image)}
                hasNew={!!images[bhaktiImageKey(tab.key, tab.image.id)]}
                onPick={(file) => pickImage(bhaktiImageKey(tab.key, tab.image.id), file)}
                onRemove={hasUploaded(bhaktiImageKey(tab.key, tab.image.id)) ? () => removeImage(bhaktiImageKey(tab.key, tab.image.id)) : undefined}
              />
            )}
          </div>
        )}

        {/* headings of the four tile rows */}
        {tab.type === "groups" &&
          tab.groups.map((g) => (
            <div key={g.key} style={{ marginBottom: 18, paddingBottom: 18, borderBottom: "1px solid #f0f0f0" }}>
              <h4 style={{ margin: "0 0 10px", color: "#4A0B1D", fontSize: 14 }}>{g.label}</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <Field label="Heading" value={(draft.tileSections || {})[g.key]?.title} defaultValue={defaults[g.key].title} onChange={(v) => setGroupValue(g.key, "title", v)} />
                <Field label="Subtitle" value={(draft.tileSections || {})[g.key]?.subtitle} defaultValue={defaults[g.key].subtitle} onChange={(v) => setGroupValue(g.key, "subtitle", v)} textarea />
              </div>
            </div>
          ))}

        {/* list sections */}
        {tab.type === "list" && (
          <>
            <div style={{ marginBottom: 20, paddingBottom: 20, borderBottom: "1px solid #f0f0f0" }}>
              <h4 style={{ margin: "0 0 12px", color: "#4A0B1D", fontSize: 14 }}>Section Heading</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {tab.fields.map((f) => (
                  <Field key={f.key} label={f.label} value={sectionValue(f)} defaultValue={defaults[f.key]} allowClear={f.allowClear} onChange={(v) => setSectionValue(f.key, v)} />
                ))}
              </div>
            </div>

            {entries.map((e, idx) => {
              const itemKey = bhaktiImageKey(tab.key, e.id);
              return (
                <div key={e.id} style={{ marginBottom: 20, paddingBottom: 20, borderBottom: "1px solid #f0f0f0" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8, flexWrap: "wrap" }}>
                    <h4 style={{ margin: 0, color: "#4A0B1D", fontSize: 14 }}>
                      {e.title || e.name || `New ${tab.noun}`}{" "}
                      <span style={{ color: "#8a7a7e", fontWeight: 400, fontSize: 12 }}>({tab.noun} {idx + 1} of {entries.length})</span>
                    </h4>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button onClick={() => moveEntry(idx, -1)} disabled={idx === 0} style={{ ...smallBtn(false), opacity: idx === 0 ? 0.4 : 1 }}>↑ Move up</button>
                      <button onClick={() => moveEntry(idx, 1)} disabled={idx === entries.length - 1} style={{ ...smallBtn(false), opacity: idx === entries.length - 1 ? 0.4 : 1 }}>↓ Move down</button>
                      <button onClick={() => removeEntry(e.id)} disabled={entries.length <= 1} title={entries.length <= 1 ? "Keep at least one" : ""} style={{ ...smallBtn(true), opacity: entries.length <= 1 ? 0.4 : 1 }}>🗑 Delete</button>
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {tab.itemFields.map((f) => (
                      <Field
                        key={f.key}
                        label={f.label}
                        hint={f.hint}
                        textarea={f.textarea || f.lines}
                        color={f.color}
                        value={f.lines ? (Array.isArray(e[f.key]) ? e[f.key].join("\n") : e[f.key] ?? "") : e[f.key]}
                        onChange={(v) => setEntryValue(e.id, f.key, f.lines ? v.split("\n") : v)}
                      />
                    ))}
                    {tab.image && (
                      <ImagePicker
                        label={tab.image.label}
                        hint={tab.image.hint}
                        src={imageSrc(itemKey, e.image)}
                        hasNew={!!images[itemKey]}
                        onPick={(file) => pickImage(itemKey, file)}
                        onRemove={hasUploaded(itemKey) ? () => removeImage(itemKey) : undefined}
                      />
                    )}
                  </div>
                </div>
              );
            })}

            <button onClick={addEntry} style={{ display: "block", padding: "10px 16px", background: "#4CAF50", color: "#fff", border: "none", borderRadius: 4, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
              + Add New {tab.noun[0].toUpperCase() + tab.noun.slice(1)}
            </button>
          </>
        )}

        <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 24, flexWrap: "wrap" }}>
          <button
            onClick={save}
            disabled={saving || loading}
            style={{ padding: "12px 24px", background: "#4CAF50", color: "#fff", border: "none", borderRadius: 4, cursor: "pointer", fontWeight: 600, fontSize: 14, opacity: saving || loading ? 0.7 : 1 }}
          >
            {saving ? "Saving…" : "✓ Save Changes"}
          </button>
          <button onClick={resetSection} style={{ padding: "10px 16px", background: "#fff", color: "#4A0B1D", border: "1px solid #ddd", borderRadius: 4, cursor: "pointer", fontSize: 13 }}>
            ↺ Reset this part to original
          </button>
          {dirty && <span style={{ fontSize: 12, color: "#b26a00" }}>You have new pictures waiting to be saved.</span>}
        </div>
        <p style={{ margin: "10px 0 0", fontSize: 11, color: "#8a7a7e" }}>
          Save publishes every tab at once, so you can edit several tabs and click Save one time.
        </p>
      </div>
    </main>
  );
}
