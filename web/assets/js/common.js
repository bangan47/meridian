/* Meridian — shared helpers (landing, sign-in and the portal app) */
(function () {
  const M = (window.M = {});

  M.$ = (s, r = document) => r.querySelector(s);
  M.$$ = (s, r = document) => [...r.querySelectorAll(s)];

  M.logo = (size = 32, id = "lg" + Math.random().toString(36).slice(2, 7)) =>
    `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5de4ff"/><stop offset=".5" stop-color="#9b8cff"/><stop offset="1" stop-color="#ff7ad9"/></linearGradient></defs>
      <circle cx="32" cy="32" r="22" fill="none" stroke="url(#${id})" stroke-width="4"/>
      <ellipse cx="32" cy="32" rx="9" ry="22" fill="none" stroke="url(#${id})" stroke-width="3.4"/>
      <path d="M10 32h44" stroke="url(#${id})" stroke-width="2.4" opacity=".5"/>
      <circle cx="49" cy="17" r="5.5" fill="#b6f36a"/></svg>`;

  M.esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  /* ── dates: the server stores UTC; everyone sees their own local time ── */
  M.parse = (s) => {
    if (!s) return null;
    if (s.length === 10) return new Date(s + "T12:00:00");
    return new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");
  };
  const fmt = (s, o) => { const d = M.parse(s); return d && !isNaN(d) ? d.toLocaleString(undefined, o) : "—"; };
  M.date = (s) => fmt(s, { month: "short", day: "numeric", year: "numeric" });
  M.day = (s) => fmt(s, { weekday: "short", month: "short", day: "numeric" });
  M.longDay = (s) => fmt(s, { weekday: "long", month: "long", day: "numeric" });
  M.time = (s) => fmt(s, { hour: "numeric", minute: "2-digit" });
  M.dateTime = (s) => fmt(s, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  M.ago = (s) => {
    const d = M.parse(s);
    if (!d) return "never";
    const sec = (Date.now() - d) / 1000;
    if (sec < 50) return "just now";
    if (sec < 3600) return Math.round(sec / 60) + "m ago";
    if (sec < 86400) return Math.round(sec / 3600) + "h ago";
    if (sec < 86400 * 6) return Math.round(sec / 86400) + "d ago";
    return M.date(s);
  };
  M.localDayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  M.tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

  M.grade = (g) => (g === 0 ? "Kindergarten" : `Grade ${g}`);
  M.gradeShort = (g) => (g === 0 ? "K" : String(g));
  M.pct = (n) => (n == null ? "—" : `${Math.round(n)}%`);
  M.initials = (name) => String(name || "?").replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, "").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  M.avatar = (name, role = "", size = "") =>
    `<span class="av ${role} ${size}" aria-hidden="true">${M.esc(M.initials(name))}</span>`;

  /* Message bodies: escape, then render [[time:ISO]] tokens in the reader's own time zone */
  M.rich = (body) =>
    M.esc(body)
      .replace(/\[\[time:([0-9TZ:\-]+)\]\]/g, (_, iso) => `<b class="ltime">${M.dateTime(iso)}</b>`)
      .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
      .replace(/\n/g, "<br>");
  M.plain = (body) => String(body || "").replace(/\[\[time:([0-9TZ:\-]+)\]\]/g, (_, iso) => M.dateTime(iso));

  M.LANGS = ["English", "Spanish", "French", "Portuguese", "German", "Italian", "Dutch", "Arabic", "Mandarin",
    "Cantonese", "Japanese", "Korean", "Hindi", "Bengali", "Urdu", "Tamil", "Telugu", "Punjabi", "Russian",
    "Ukrainian", "Polish", "Turkish", "Persian", "Hebrew", "Greek", "Swedish", "Norwegian", "Danish", "Finnish",
    "Vietnamese", "Thai", "Indonesian", "Malay", "Tagalog", "Swahili", "Amharic", "Yoruba", "Hausa", "Igbo",
    "Zulu", "Xhosa", "Afrikaans", "Somali", "Haitian Creole"];
  M.langOptions = (sel) => M.LANGS.map((l) => `<option ${l === sel ? "selected" : ""}>${l}</option>`).join("");

  M.api = async (path, { method = "GET", body } = {}) => {
    const opts = { method, headers: { "X-Meridian": "1" }, credentials: "same-origin" };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(path, opts);
    if (res.status === 401 && !path.startsWith("/api/login") && !path.startsWith("/api/me/password")) {
      location.href = "/login";
      throw new Error("Signed out");
    }
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      let msg = data && data.detail;
      if (Array.isArray(msg)) msg = msg.map((d) => (d.loc ? d.loc[d.loc.length - 1] + ": " : "") + d.msg).join(", ");
      throw new Error(msg || "Something went wrong. Please try again.");
    }
    return data;
  };

  M.toast = (msg, err = false) => {
    let host = M.$(".toasts");
    if (!host) { host = document.createElement("div"); host.className = "toasts"; host.setAttribute("role", "status"); document.body.appendChild(host); }
    const t = document.createElement("div");
    t.className = "toast" + (err ? " err" : "");
    t.textContent = msg;
    host.appendChild(t);
    setTimeout(() => { t.style.transition = "opacity .3s"; t.style.opacity = "0"; setTimeout(() => t.remove(), 320); }, err ? 5200 : 3200);
  };

  /* modal({ title, sub, body, wide, actions: [{label, cls, onClick(ctx)}] }) → { el, close } */
  M.modal = ({ title = "", sub = "", body = "", wide = false, actions = [], onClose } = {}) => {
    const back = document.createElement("div");
    back.className = "modal-back";
    back.innerHTML = `<div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true" aria-label="${M.esc(title)}">
      <button class="btn ghost icon sm modal-x" data-x aria-label="Close">${M.icon("x")}</button>
      ${title ? `<h3>${M.esc(title)}</h3>` : ""}${sub ? `<p class="sub">${sub}</p>` : ""}
      <div class="modal-body">${body}</div>
      ${actions.length ? `<div class="modal-actions">${actions.map((a, i) => `<button class="btn ${a.cls || "ghost"}" data-act="${i}">${a.label}</button>`).join("")}</div>` : ""}
    </div>`;
    const prevFocus = document.activeElement;
    const close = () => { back.remove(); document.removeEventListener("keydown", onKey); onClose && onClose(); prevFocus && prevFocus.focus && prevFocus.focus(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    back.addEventListener("mousedown", (e) => { if (e.target === back) close(); });
    back.querySelector("[data-x]").onclick = close;
    const el = back.querySelector(".modal");
    const ctx = { el, close, back };
    actions.forEach((a, i) => {
      const b = back.querySelector(`[data-act="${i}"]`);
      b.onclick = async () => {
        if (!a.onClick) return close();
        b.disabled = true;
        try { await a.onClick(ctx); } catch (err) { M.toast(err.message, true); } finally { b.disabled = false; }
      };
    });
    document.body.appendChild(back);
    setTimeout(() => { const f = el.querySelector("input:not([type=checkbox]),select,textarea"); (f || el.querySelector("[data-act]") || el).focus(); }, 30);
    return ctx;
  };

  M.confirm = (title, text, okLabel = "Confirm", danger = false) =>
    new Promise((resolve) => {
      let done = false;
      M.modal({
        title, sub: text,
        onClose: () => !done && resolve(false),
        actions: [
          { label: "Cancel", cls: "ghost", onClick: (c) => { done = true; resolve(false); c.close(); } },
          { label: okLabel, cls: danger ? "danger" : "aurora", onClick: (c) => { done = true; resolve(true); c.close(); } },
        ],
      });
    });

  M.formData = (form) => {
    const out = {};
    new FormData(form).forEach((v, k) => { out[k] = typeof v === "string" ? v : v; });
    form.querySelectorAll('input[type="checkbox"][name]').forEach((c) => { if (!c.dataset.multi) out[c.name] = c.checked; });
    return out;
  };

  const P = {
    home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8M8 13h5"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    child: '<circle cx="12" cy="7" r="3"/><path d="M12 10v6M8 13l4-2 4 2M9 21l3-5 3 5"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M9 7h6"/>',
    megaphone: '<path d="M3 10v4l11 5V5z"/><path d="M14 8a4 4 0 0 1 0 8M6 14v4a2 2 0 0 0 4 0v-2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    send: '<path d="M4 12 20 4l-6 16-3-7z"/><path d="m11 13 9-9"/>',
    check: '<path d="m5 12 5 5L20 7"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    school: '<path d="M2 9 12 4l10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5"/><path d="M22 9v6"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',
    pin: '<path d="M9 4h6l-1 6 4 3H6l4-3z"/><path d="M12 13v8"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
    map: '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    print: '<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3"/><path d="M7 14h10v7H7z"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
    lang: '<path d="M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c-1 4-4 7-7 8"/><path d="m13 21 4-9 4 9M14.5 18h5"/>',
  };
  M.icon = (name, size) =>
    `<svg viewBox="0 0 24 24" ${size ? `width="${size}" height="${size}"` : ""} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;
})();
