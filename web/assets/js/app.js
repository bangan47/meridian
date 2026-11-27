/* Meridian — portal app for parents, teachers and administrators (hash-routed SPA) */
(function () {
  const { $, $$, esc, icon, api } = M;
  const V = $("#view");
  const S = { me: null, school: null, timers: [], cache: {} };
  const LOADING = '<div class="loading"><i></i><i></i><i></i></div>';

  const NAV = {
    parent: [["home", "Home", "home"], ["messages", "Messages", "chat"], ["children", "My children", "child"], ["posts", "Announcements", "megaphone"], ["calendar", "Calendar", "calendar"], ["conferences", "Conferences", "clock"], ["account", "Account", "user"]],
    teacher: [["home", "Home", "home"], ["messages", "Messages", "chat"], ["classes", "My classes", "book"], ["posts", "Announcements", "megaphone"], ["calendar", "Calendar", "calendar"], ["conferences", "Conferences", "clock"], ["account", "Account", "user"]],
    admin: [["home", "Overview", "chart"], ["messages", "Messages", "chat"], ["people", "People", "users"], ["students", "Students", "child"], ["classes", "Classes", "book"], ["posts", "Announcements", "megaphone"], ["calendar", "Calendar", "calendar"], ["conferences", "Conferences", "clock"], ["school", "School settings", "settings"], ["account", "Account", "user"]],
    student: [["home", "Home", "home"], ["messages", "Messages", "chat"], ["planner", "Assignments", "book"], ["progress", "My grades", "chart"], ["posts", "Announcements", "megaphone"], ["calendar", "Calendar", "calendar"], ["account", "Account", "user"]],
  };
  const ROLE_LABEL = { parent: "Parent", teacher: "Teacher", admin: "Administrator", student: "Student" };
  const EXTRA_ROUTES = { parent: ["student"], teacher: ["student"], admin: ["student"], student: [] };
  const STUDENT_MIN_GRADE = 6;

  /* ── small helpers ── */
  const role = () => S.me.role;
  const isStaff = () => role() !== "parent";
  const firstName = (n) => String(n || "").replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, "").split(" ")[0];
  const scoreCls = (p) => (p == null ? "" : p >= 85 ? "s-hi" : p >= 70 ? "s-mid" : "s-lo");
  const pctOf = (score, max) => (score == null || !max ? null : (100 * score) / max);
  const empty = (ic, title, text = "", btn = "") => `<div class="empty">${icon(ic)}<b>${esc(title)}</b>${text ? `<span>${text}</span>` : ""}${btn}</div>`;
  const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
  const setHead = (title, sub = "", actions = "") => {
    $("#title").textContent = title; $("#subtitle").textContent = sub; $("#topActions").innerHTML = actions;
    document.title = `${title} · Meridian`;
  };
  const every = (ms, fn) => S.timers.push(setInterval(fn, ms));
  const stopTimers = () => { S.timers.forEach(clearInterval); S.timers = []; };
  const cached = async (key, url, fresh = false) => {
    if (fresh || !S.cache[key]) S.cache[key] = await api(url);
    return S.cache[key];
  };
  const bust = (...keys) => keys.forEach((k) => delete S.cache[k]);
  const ring = (value, label, colors = ["#5de4ff", "#9b8cff"]) => {
    const v = value == null ? 0 : Math.max(0, Math.min(100, value));
    const id = "r" + Math.random().toString(36).slice(2, 7);
    return `<div class="ring"><svg viewBox="0 0 100 100"><defs><linearGradient id="${id}"><stop offset="0" stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></linearGradient></defs>
      <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="8"/>
      <circle cx="50" cy="50" r="42" fill="none" stroke="url(#${id})" stroke-width="8" stroke-linecap="round" pathLength="100" stroke-dasharray="${v} 100"/></svg>
      <b>${value == null ? "—" : Math.round(value) + "%"}</b><small>${esc(label)}</small></div>`;
  };
  const roleChip = (r) => `<span class="chip ${r === "teacher" ? "violet" : r === "admin" ? "amber" : r === "student" ? "pink" : "cyan"}">${ROLE_LABEL[r]}</span>`;
  const langChip = (lang) => (lang ? `<span class="chip" title="Preferred language">${icon("lang")}${esc(lang)}</span>` : "");
  const postScope = (p) =>
    p.scope === "school" ? `<span class="chip violet">${icon("school")}Whole school</span>`
      : p.scope === "grade" ? `<span class="chip cyan">${M.grade(p.grade)}</span>`
        : `<span class="chip lime">${esc(p.class_name || "Class")}</span>`;
  const schoolNow = () => {
    try {
      return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: S.school.timezone }).format(new Date());
    } catch (_) { return null; }
  };
  const inQuietHours = () => {
    const t = schoolNow(); if (!t) return false;
    const { quiet_start: a, quiet_end: b } = S.school;
    return a <= b ? t >= a && t < b : t >= a || t < b;
  };
  /* When the reader isn't in the school's time zone, show school time too */
  const atSchool = (iso) => {
    if (!S.school || S.school.timezone === M.tz()) return "";
    try { return new Date(M.parse(iso)).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZone: S.school.timezone }) + " at school"; } catch (_) { return ""; }
  };
  const when = (iso) => M.dateTime(iso) + (atSchool(iso) ? ` <span class="muted">(${atSchool(iso)})</span>` : "");
  const whenT = (iso) => M.time(iso) + (atSchool(iso) ? ` <span class="muted">(${atSchool(iso)})</span>` : "");
  const bindNav = (root = V) => $$("[data-go]", root).forEach((el) => el.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); location.hash = el.dataset.go; }));

  /* ───────────────────────── boot ───────────────────────── */
  async function boot() {
    $$("[data-logo]").forEach((el) => (el.innerHTML = M.logo(30)));
    $("#menuBtn").innerHTML = icon("menu");
    $("#menuBtn").onclick = () => $("#side").classList.toggle("open");
    $("#scrim").onclick = () => $("#side").classList.remove("open");
    await loadMe();
    window.addEventListener("hashchange", render);
    render();
    pulse(); setInterval(pulse, 15000);
    if (S.me.must_change_pw) forcePasswordChange();
  }

  async function loadMe() {
    const me = await api("/api/me");
    S.me = me; S.school = me.school;
    $("#schoolCard").innerHTML = `<b>${esc(S.school.name)}</b><span>${esc([S.school.city, S.school.country].filter(Boolean).join(", ") || S.school.timezone)}</span><span class="role-tag">${ROLE_LABEL[me.role]} portal</span>`;
    $("#nav").innerHTML = NAV[me.role].map(([r, label, ic]) => `<a href="#/${r}" data-route="${r}">${icon(ic)}<span>${label}</span><i class="badge hidden" data-badge="${r}"></i></a>`).join("");
    $("#meCard").innerHTML = `${M.avatar(me.display_name, me.role)}<div><b>${esc(me.display_name)}</b><span>${esc(me.title || ROLE_LABEL[me.role])} · @${esc(me.username)}</span></div>
      <button class="btn ghost icon sm" id="logoutBtn" title="Sign out" aria-label="Sign out">${icon("logout")}</button>`;
    $("#logoutBtn").onclick = async () => { await api("/api/logout", { method: "POST" }); location.href = "/login"; };
  }

  async function pulse() {
    try {
      const p = await api("/api/pulse");
      if (p.uid !== S.me.id) return location.reload(); // signed into another account in another tab
      const set = (r, n, cls = "") => { const b = $(`[data-badge="${r}"]`); if (!b) return; b.textContent = n; b.className = `badge ${cls} ${n ? "" : "hidden"}`; };
      set("messages", p.unread);
      set("posts", p.pending_acks, "rose");
      document.title = (p.unread ? `(${p.unread}) ` : "") + document.title.replace(/^\(\d+\)\s/, "");
    } catch (_) {}
  }

  const ROUTES = { home, messages, children, student, classes, posts, calendar, conferences, people, students, school, account, planner, progress };

  async function render() {
    stopTimers();
    const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
    const parts = path.split("/").filter(Boolean);
    let r = parts[0] || "home";
    const allowed = NAV[role()].map((n) => n[0]).concat(EXTRA_ROUTES[role()]);
    if (!allowed.includes(r) || !ROUTES[r]) r = "home";
    $$("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.route === r || (r === "student" && a.dataset.route === (role() === "parent" ? "children" : role() === "admin" ? "students" : "classes"))));
    $("#side").classList.remove("open");
    V.innerHTML = LOADING;
    window.scrollTo(0, 0);
    try {
      await ROUTES[r](parts.slice(1), new URLSearchParams(query || ""));
    } catch (e) {
      if (e.message !== "Signed out") V.innerHTML = `<div class="card">${empty("alert", "Something went wrong", esc(e.message))}</div>`;
    }
    V.style.animation = "none"; void V.offsetWidth; V.style.animation = "";
  }

  /* ───────────────────────── HOME ───────────────────────── */
  async function home(_, query) {
    const d = await api("/api/dashboard");
    S.dash = d;
    if (role() === "parent") return homeParent(d);
    if (role() === "teacher") return homeTeacher(d);
    if (role() === "student") return homeStudent(d);
    return homeAdmin(d, query);
  }

  const threadRows = (threads) => threads.length
    ? threads.map((t) => `<a class="row ${t.unread ? "unread" : ""}" href="#/messages/${t.id}">${threadIcon(t)}
        <div class="grow"><b>${esc(t.members.map((m) => m.name).join(", ") || "Just you")}</b><span>${esc(t.subject)} — ${esc(M.plain(t.last ? t.last.body : ""))}</span></div>
        <span class="meta">${M.ago(t.last ? t.last.created_at : t.updated_at)}</span></a>`).join("")
    : empty("chat", "No conversations yet", "Start one any time from Messages.");

  const eventRows = (events, max = 5) => events.length
    ? events.slice(0, max).map((e) => {
      const d = M.parse(e.starts_at);
      return `<div class="row"><div class="dtile"><b>${d.getDate()}</b><span>${d.toLocaleString(undefined, { month: "short" })}</span></div>
        <div class="grow"><b>${esc(e.title)}</b><span>${when(e.starts_at)}${e.location ? " · " + esc(e.location) : ""}</span></div>
        ${e.class_name ? `<span class="chip lime">${esc(e.class_name)}</span>` : ""}</div>`;
    }).join("")
    : empty("calendar", "Nothing scheduled", "Upcoming events will appear here.");

  const postRows = (posts, max = 4) => posts.length
    ? posts.slice(0, max).map((p) => `<a class="row" href="#/posts"><div class="kind-ico ${p.urgent ? "attendance" : "conference"}">${icon(p.urgent ? "alert" : "megaphone")}</div>
        <div class="grow"><b>${esc(p.title)}</b><span>${esc(p.author_name || "School")} · ${M.ago(p.created_at)}</span></div>${postScope(p)}</a>`).join("")
    : empty("megaphone", "No announcements yet");

  function kidCard(k, i) {
    const colors = ["#5de4ff", "#ff7ad9", "#b6f36a", "#ffc56b"];
    return `<a class="kid" href="#/student/${k.id}" style="--c:${colors[i % 4]}">
      <div class="kid-top">${M.avatar(k.name, "student", "lg")}<div><b>${esc(k.name)}</b><span>${M.grade(k.grade)} · ${k.classes.length} class${k.classes.length === 1 ? "" : "es"}</span></div></div>
      <div class="kid-nums"><div><b class="${scoreCls(k.average)}">${M.pct(k.average)}</b><span>Average</span></div>
        <div><b>${M.pct(k.attendance_rate)}</b><span>Attendance · 30d</span></div>
        <div><b>${k.attendance.filter((a) => a.status !== "present").length}</b><span>Absences/lates</span></div></div>
      <div class="kid-classes">${k.classes.slice(0, 4).map((c) => `<div><span>${esc(c.name)}</span><em class="${scoreCls(c.average)}">${M.pct(c.average)}</em></div>`).join("")}</div>
    </a>`;
  }

  function homeParent(d) {
    setHead("Home", S.school.name, `<button class="btn aurora sm" data-new>${icon("plus")}<span class="lbl">Message a teacher</span></button>`);
    const confs = d.conferences;
    V.innerHTML = `
      <section class="hello"><h2>${greeting()}, <span class="serif grad">${esc(firstName(S.me.display_name))}.</span></h2>
        <p>${d.children.map((c) => `${esc(c.first_name)} · ${M.grade(c.grade)}`).join(" &nbsp;·&nbsp; ") || "No children are linked to your account yet. Ask the school office."}</p>
        <div class="hello-actions">${d.unread ? `<a class="btn sm" href="#/messages">${icon("chat")} ${d.unread} unread message${d.unread > 1 ? "s" : ""}</a>` : ""}
        <a class="btn ghost sm" href="#/conferences">${icon("clock")} Book a conference</a></div></section>
      ${d.pending_acks.map((p) => `<div class="alert">${icon("alert")}<div class="grow"><b>${esc(p.title)}</b><span>${esc(p.author_name || "School")} · needs your acknowledgement</span></div>
        <button class="btn sm" data-ack="${p.id}">Acknowledge</button></div>`).join("")}
      <div class="kids">${d.children.map(kidCard).join("")}</div>
      <div class="cols">
        <div class="card"><div class="card-head"><h2>${icon("chat")}Messages</h2><a class="more" href="#/messages">All messages →</a></div><div class="list">${threadRows(d.threads)}</div></div>
        <div class="card"><div class="card-head"><h2>${icon("calendar")}Coming up</h2><a class="more" href="#/calendar">Calendar →</a></div>
          <div class="list">${confs.map((c) => `<a class="row" href="#/conferences"><div class="kind-ico conference">${icon("clock")}</div><div class="grow"><b>Conference with ${esc(c.teacher_name)}</b><span>${when(c.starts_at)} · ${esc(c.mode)}</span></div></a>`).join("")}${eventRows(d.events, 4)}</div></div>
      </div>
      <div class="card"><div class="card-head"><h2>${icon("megaphone")}Latest announcements</h2><a class="more" href="#/posts">See all →</a></div><div class="list">${postRows(d.posts)}</div></div>`;
    $$("[data-ack]").forEach((b) => (b.onclick = async () => { await api(`/api/posts/${b.dataset.ack}/ack`, { method: "POST" }); M.toast("Thank you, acknowledged."); pulse(); render(); }));
    $("[data-new]").onclick = () => compose();
  }

  function homeTeacher(d) {
    setHead("Home", `${S.me.title || "Teacher"} · ${S.school.name}`, `<button class="btn aurora sm" data-new>${icon("plus")}<span class="lbl">New message</span></button>`);
    const st = d.stats;
    const reach = st.families ? Math.round((100 * st.families_reached) / st.families) : 0;
    V.innerHTML = `
      <section class="hello"><h2>${greeting()}, <span class="serif grad">${esc(firstName(S.me.display_name))}.</span></h2>
        <p>${d.classes.length} class${d.classes.length === 1 ? "" : "es"} · ${st.students} students · ${st.families} families</p>
        <div class="hello-actions">${d.classes.filter((c) => !c.attendance_taken_today).slice(0, 2).map((c) => `<a class="btn sm" href="#/classes/${c.id}/attendance">${icon("check")} Take attendance · ${esc(c.name)}</a>`).join("")}
        <button class="btn ghost sm" data-post>${icon("megaphone")} Post to a class</button></div></section>
      <div class="stats">
        <div class="stat" style="--c:var(--cyan)"><span><i></i>Unread</span><b>${d.unread}</b><small>messages waiting</small></div>
        <div class="stat" style="--c:var(--violet)"><span><i></i>Students</span><b>${st.students}</b><small>across ${d.classes.length} classes</small></div>
        <div class="stat" style="--c:var(--lime)"><span><i></i>Families reached</span><b>${reach}%</b><small>${st.families_reached} of ${st.families} have a thread with you</small><div class="meter"><i style="width:${reach}%"></i></div></div>
        <div class="stat" style="--c:var(--amber)"><span><i></i>Conferences</span><b>${d.conferences.length}</b><small>booked &amp; upcoming</small></div>
      </div>
      <div class="cols">
        <div class="card"><div class="card-head"><h2>${icon("book")}Today's classes</h2><a class="more" href="#/classes">All classes →</a></div>
          <div class="list">${d.classes.map((c) => `<a class="row" href="#/classes/${c.id}"><div class="dtile"><b>${M.gradeShort(c.grade)}</b><span>${c.grade === 0 ? "K" : "Gr"}</span></div>
            <div class="grow"><b>${esc(c.name)}</b><span>${esc(c.schedule || "")} · ${c.student_count} students</span></div>
            ${c.attendance_taken_today ? `<span class="chip lime">${icon("check")}Attendance done</span>` : `<button class="btn soft xs" data-go="#/classes/${c.id}/attendance">Take attendance</button>`}</a>`).join("") || empty("book", "No classes yet", "Your administrator assigns classes.")}</div></div>
        <div class="card"><div class="card-head"><h2>${icon("chat")}Messages</h2><a class="more" href="#/messages">Inbox →</a></div><div class="list">${threadRows(d.threads)}</div></div>
      </div>
      <div class="cols even">
        <div class="card"><div class="card-head"><h2>${icon("clock")}Upcoming conferences</h2><a class="more" href="#/conferences">Manage →</a></div>
          <div class="list">${d.conferences.slice(0, 5).map((c) => `<div class="row"><div class="kind-ico conference">${icon("clock")}</div><div class="grow"><b>${esc(c.parent_name)} · ${esc(c.student_name || "")}</b><span>${when(c.starts_at)} · ${esc(c.mode)}${c.note ? " · “" + esc(c.note) + "”" : ""}</span></div></div>`).join("") || empty("clock", "No bookings yet", "Publish slots so families can book.")}</div></div>
        <div class="card"><div class="card-head"><h2>${icon("calendar")}Coming up</h2><a class="more" href="#/calendar">Calendar →</a></div><div class="list">${eventRows(d.events)}</div></div>
      </div>`;
    bindNav();
    $("[data-new]").onclick = () => compose();
    $("[data-post]").onclick = () => newPost({});
  }

  function bars(data, cls = "") {
    const max = Math.max(1, ...data.map((d) => d.v));
    return `<div class="bars ${cls}">${data.map((d) => `<div class="bar"><i style="height:${(100 * d.v) / max}%" data-v="${d.v}"></i><span>${esc(d.l)}</span></div>`).join("")}</div>`;
  }

  function homeAdmin(d, query) {
    setHead("Overview", `${S.school.name} · ${S.school.timezone}`, `<button class="btn aurora sm" data-post>${icon("megaphone")}<span class="lbl">New announcement</span></button>`);
    const st = d.stats;
    const act = st.parents ? Math.round((100 * st.parents_active) / st.parents) : 0;
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 86400000);
      const key = dt.toISOString().slice(0, 10);
      const hit = st.messages_by_day.find((m) => m.day === key);
      days.push({ l: i % 2 ? "" : dt.toLocaleDateString(undefined, { day: "numeric", month: "short" }), v: hit ? hit.n : 0 });
    }
    const grades = Array.from({ length: 13 }, (_, g) => ({ l: M.gradeShort(g), v: (st.by_grade.find((x) => x.grade === g) || { n: 0 }).n }));
    const fresh = st.students === 0 && st.teachers === 0;
    V.innerHTML = `
      <section class="hello"><h2>${greeting()}, <span class="serif grad">${esc(firstName(S.me.display_name))}.</span></h2>
        <p>${esc(S.school.motto || "Here's how your school community is connecting this week.")}</p></section>
      ${fresh || query.get("welcome") ? `<div class="card"><div class="card-head"><h2>${icon("spark")}Get your school started</h2></div><div class="steps">
          <div class="step done"><div class="grow"><b>Create your school</b><span>Done. You're its first administrator.</span></div></div>
          <div class="step ${st.teachers ? "done" : ""}"><div class="grow"><b>Add your teachers</b><span>Meridian creates each login and a temporary password.</span></div><button class="btn soft sm" data-q="teacher">Add teacher</button></div>
          <div class="step ${st.students ? "done" : ""}"><div class="grow"><b>Enroll students</b><span>Any grade from K to 12.</span></div><button class="btn soft sm" data-q="student">Add student</button></div>
          <div class="step ${st.classes ? "done" : ""}"><div class="grow"><b>Build classes</b><span>Assign a teacher and enroll students.</span></div><button class="btn soft sm" data-q="class">New class</button></div>
          <div class="step ${st.parents ? "done" : ""}"><div class="grow"><b>Invite families</b><span>Create parent logins linked to their children.</span></div><button class="btn soft sm" data-q="parent">Add family</button></div>
        </div></div>` : ""}
      <div class="stats">
        <div class="stat" style="--c:var(--cyan)"><span><i></i>Students</span><b>${st.students}</b><small>${st.classes} classes · K–12</small></div>
        <div class="stat" style="--c:var(--violet)"><span><i></i>Teachers</span><b>${st.teachers}</b><small>active staff accounts</small></div>
        <div class="stat" style="--c:var(--lime)"><span><i></i>Families active</span><b>${act}%</b><small>${st.parents_active} of ${st.parents} have signed in</small><div class="meter"><i style="width:${act}%"></i></div></div>
        <div class="stat" style="--c:var(--pink)"><span><i></i>Student logins</span><b>${st.student_logins}</b><small>of ${st.students_eligible} students in grades 6–12</small><div class="meter"><i style="width:${st.students_eligible ? (100 * st.student_logins) / st.students_eligible : 0}%"></i></div></div>
        <div class="stat" style="--c:var(--amber)"><span><i></i>Attendance · 7d</span><b>${M.pct(st.attendance_rate)}</b><small>present or late</small></div>
        <div class="stat" style="--c:var(--pink)"><span><i></i>Messages · 7d</span><b>${st.messages_week}</b><small>${st.conferences_booked} conferences booked</small></div>
      </div>
      <div class="cols even">
        <div class="card"><div class="card-head"><h2>${icon("chat")}Messages per day</h2><span class="muted mono" style="font-size:11px">LAST 14 DAYS</span></div>${bars(days)}</div>
        <div class="card"><div class="card-head"><h2>${icon("child")}Students by grade</h2><span class="muted mono" style="font-size:11px">K → 12</span></div>${bars(grades, "pink")}</div>
      </div>
      <div class="card"><div class="card-head"><h2>${icon("spark")}Quick actions</h2></div><div class="quick">
        <button data-q="teacher"><i>${icon("book")}</i>Add a teacher<span>Creates their login</span></button>
        <button data-q="parent"><i>${icon("users")}</i>Add a family<span>Parent login + children</span></button>
        <button data-q="student"><i>${icon("child")}</i>Enroll a student<span>Any grade, K–12</span></button>
        <button data-q="studentlogin"><i>${icon("key")}</i>Student login<span>Grades 6–12</span></button>
        <button data-q="class"><i>${icon("school")}</i>Create a class<span>Teacher + roster</span></button>
        <button data-q="post"><i>${icon("megaphone")}</i>Announcement<span>School, grade or class</span></button>
      </div></div>
      <div class="cols">
        <div class="card"><div class="card-head"><h2>${icon("megaphone")}Recent announcements</h2><a class="more" href="#/posts">All →</a></div><div class="list">${d.posts.slice(0, 5).map((p) => `<a class="row" href="#/posts"><div class="kind-ico ${p.urgent ? "attendance" : "conference"}">${icon(p.urgent ? "alert" : "megaphone")}</div><div class="grow"><b>${esc(p.title)}</b><span>${esc(p.author_name || "")} · ${M.ago(p.created_at)}</span></div>
          ${p.ack_total != null ? `<div class="ack-meter"><div class="meter"><i style="width:${p.ack_total ? (100 * p.ack_count) / p.ack_total : 0}%"></i></div>${p.ack_count}/${p.ack_total}</div>` : postScope(p)}</a>`).join("") || empty("megaphone", "No announcements yet")}</div></div>
        <div class="card"><div class="card-head"><h2>${icon("calendar")}Coming up</h2><a class="more" href="#/calendar">Calendar →</a></div><div class="list">${eventRows(d.events)}</div></div>
      </div>`;
    $("[data-post]").onclick = () => newPost({});
    $$("[data-q]").forEach((b) => (b.onclick = () => {
      const q = b.dataset.q;
      if (q === "teacher" || q === "parent" || q === "studentlogin") userModal(q === "studentlogin" ? "student" : q);
      else if (q === "student") studentModal();
      else if (q === "class") classModal();
      else newPost({});
    }));
  }

  /* ───────────────────────── STUDENT PORTAL (grades 6–12) ───────────────────────── */
  const daysUntil = (day) => Math.round((M.parse(day) - M.parse(M.localDayKey())) / 86400000);
  const dueLabel = (day) => {
    if (!day) return '<span class="chip">No due date</span>';
    const n = daysUntil(day);
    if (n < 0) return `<span class="chip">${-n}d ago</span>`;
    if (n === 0) return '<span class="chip rose">Due today</span>';
    if (n === 1) return '<span class="chip rose">Tomorrow</span>';
    return `<span class="chip ${n <= 3 ? "amber" : "cyan"}">In ${n} days</span>`;
  };
  const taskRow = (a, { showScore = true } = {}) => {
    const d = a.due_date ? M.parse(a.due_date) : null;
    const p = pctOf(a.score, a.max_points);
    return `<div class="row"><div class="dtile ${d && daysUntil(a.due_date) <= 1 && a.status === "upcoming" ? "hot" : ""}"><b>${d ? d.getDate() : "—"}</b><span>${d ? d.toLocaleString(undefined, { month: "short" }) : ""}</span></div>
      <div class="grow"><b>${esc(a.title)}</b><span>${esc(a.class_name)} · ${esc(a.category)} · ${+a.max_points} pts${a.comment ? ` · “${esc(a.comment)}”` : ""}</span></div>
      ${a.status === "graded" && showScore ? `<span class="big-score ${scoreCls(p)}" style="font-size:20px">${Math.round(p)}%</span><span class="meta">${+a.score}/${+a.max_points}</span>`
        : a.status === "awaiting" ? '<span class="chip violet">Waiting for grade</span>' : dueLabel(a.due_date)}</div>`;
  };

  function homeStudent(d) {
    setHead("Home", `${S.school.name}`, `<button class="btn aurora sm" data-new>${icon("plus")}<span class="lbl">Message a teacher</span></button>`);
    const p = d.profile;
    if (!p) { V.innerHTML = `<div class="card">${empty("child", "Your login isn't linked to a student record", "Ask your school office to fix this.")}</div>`; return; }
    const week = d.due.filter((a) => a.due_date && daysUntil(a.due_date) <= 7).length;
    V.innerHTML = `
      <section class="hello"><h2>${greeting()}, <span class="serif grad">${esc(p.first_name)}.</span></h2>
        <p>${M.grade(p.grade)} · ${p.classes.length} class${p.classes.length === 1 ? "" : "es"}${week ? ` · ${week} thing${week === 1 ? "" : "s"} due this week` : " · nothing due this week"}</p>
        <div class="hello-actions">${d.unread ? `<a class="btn sm" href="#/messages">${icon("chat")} ${d.unread} unread message${d.unread > 1 ? "s" : ""}</a>` : ""}
        <a class="btn ghost sm" href="#/planner">${icon("book")} Open my planner</a></div></section>
      <div class="stats">
        <div class="stat" style="--c:var(--cyan)"><span><i></i>Average</span><b class="${scoreCls(p.average)}">${M.pct(p.average)}</b><small>across all classes</small></div>
        <div class="stat" style="--c:var(--lime)"><span><i></i>Attendance · 30d</span><b>${M.pct(p.attendance_rate)}</b><small>present or late</small></div>
        <div class="stat" style="--c:var(--amber)"><span><i></i>Due this week</span><b>${week}</b><small>${d.due.length} upcoming in total</small></div>
        <div class="stat" style="--c:var(--violet)"><span><i></i>Unread</span><b>${d.unread}</b><small>messages from teachers</small></div>
      </div>
      <div class="cols even">
        <div class="card"><div class="card-head"><h2>${icon("clock")}Due soon</h2><a class="more" href="#/planner">Planner →</a></div><div class="list">${d.due.map((a) => taskRow(a)).join("") || empty("check", "You're all caught up", "Nothing is due right now.")}</div></div>
        <div class="card"><div class="card-head"><h2>${icon("chart")}Recent grades</h2><a class="more" href="#/progress">All grades →</a></div><div class="list">${d.recent.map((a) => taskRow(a)).join("") || empty("chart", "No grades yet")}</div></div>
      </div>
      <div class="cols even">
        <div class="card"><div class="card-head"><h2>${icon("chat")}Messages</h2><a class="more" href="#/messages">Inbox →</a></div><div class="list">${threadRows(d.threads)}</div></div>
        <div class="card"><div class="card-head"><h2>${icon("calendar")}Coming up</h2><a class="more" href="#/calendar">Calendar →</a></div><div class="list">${eventRows(d.events)}</div></div>
      </div>
      <div class="card"><div class="card-head"><h2>${icon("megaphone")}Announcements</h2><a class="more" href="#/posts">See all →</a></div><div class="list">${postRows(d.posts)}</div></div>`;
    $("[data-new]").onclick = () => compose();
  }

  async function planner() {
    setHead("Assignments", "Everything you've been set, across every class");
    const rows = await api("/api/planner");
    let tab = "upcoming", cls = "";
    const classes = [...new Map(rows.map((r) => [r.class_id, r.class_name])).entries()];
    V.innerHTML = `<div class="toolbar"><nav class="tabs" id="pTabs"></nav>
      <select class="input" id="pClass" style="width:auto;min-height:40px"><option value="">All classes</option>${classes.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join("")}</select></div><div id="pBody"></div>`;
    const draw = () => {
      const T = [["upcoming", "To do"], ["awaiting", "Waiting for grade"], ["graded", "Graded"], ["all", "All"]];
      $("#pTabs").innerHTML = T.map(([k, l]) => `<button data-t="${k}" class="${tab === k ? "on" : ""}">${l} <span class="count">${rows.filter((r) => (k === "all" || r.status === k) && (!cls || r.class_id === +cls)).length}</span></button>`).join("");
      $$("#pTabs button").forEach((b) => (b.onclick = () => { tab = b.dataset.t; draw(); }));
      let list = rows.filter((r) => (tab === "all" || r.status === tab) && (!cls || r.class_id === +cls));
      if (tab === "graded") list = list.slice().reverse();
      const groups = {};
      list.forEach((a) => {
        let g = "Earlier";
        if (a.status === "upcoming") { const n = a.due_date ? daysUntil(a.due_date) : 99; g = n <= 7 ? "This week" : n <= 14 ? "Next week" : "Later"; }
        else if (a.due_date) g = M.parse(a.due_date).toLocaleDateString(undefined, { month: "long", year: "numeric" });
        (groups[g] = groups[g] || []).push(a);
      });
      $("#pBody").innerHTML = list.length ? Object.entries(groups).map(([g, items]) => `<div class="card"><div class="card-head"><h2>${esc(g)}</h2><span class="muted mono" style="font-size:11px">${items.length} ITEM${items.length === 1 ? "" : "S"}</span></div><div class="list">${items.map((a) => taskRow(a)).join("")}</div></div>`).join("")
        : `<div class="card">${empty("check", tab === "upcoming" ? "Nothing to do. Nice work!" : "Nothing here yet")}</div>`;
    };
    $("#pClass").onchange = (e) => { cls = e.target.value; draw(); };
    draw();
  }

  async function progress() {
    if (!S.me.student_id) { setHead("My grades"); V.innerHTML = `<div class="card">${empty("chart", "Your login isn't linked to a student record", "Ask your school office to fix this.")}</div>`; return; }
    return student([S.me.student_id]);
  }

  /* ───────────────────────── MESSAGES ───────────────────────── */
  function threadIcon(t) {
    if (["attendance", "progress", "conference"].includes(t.kind)) {
      const ic = { attendance: "check", progress: "chart", conference: "clock" }[t.kind];
      return `<div class="kind-ico ${t.kind}">${icon(ic)}</div>`;
    }
    const m = t.members.slice(0, 2);
    if (m.length < 2) return M.avatar(m[0] ? m[0].name : "?", m[0] ? m[0].role : "");
    return `<div class="av-stack">${m.map((x) => M.avatar(x.name, x.role)).join("")}</div>`;
  }

  async function messages([id]) {
    setHead("Messages", "Every conversation with your school community", `<button class="btn aurora sm" data-new>${icon("plus")}<span class="lbl">New message</span></button>`);
    $("[data-new]").onclick = () => compose();
    const threads = await api("/api/threads");
    V.innerHTML = `<div class="msg-shell ${id ? "has-thread" : ""}">
      <div class="msg-list"><div class="msg-list-head"><div class="search">${icon("search")}<input class="input" placeholder="Search conversations" id="tsearch"></div></div><div class="threads" id="threadList"></div></div>
      <div class="convo" id="convo"></div></div>`;
    const drawList = (list) => {
      $("#threadList").innerHTML = list.map((t) => `<a class="thread-item ${t.unread ? "unread" : ""} ${+id === t.id ? "on" : ""}" href="#/messages/${t.id}" data-tid="${t.id}">
        ${threadIcon(t)}<div class="grow"><div class="top"><b>${esc(t.members.map((m) => m.name).join(", ") || "Just you")}</b><span class="when">${M.ago(t.last ? t.last.created_at : t.updated_at)}</span></div>
        <div class="subj">${esc(t.subject)}</div><div class="prev">${t.last && t.last.sender_id === S.me.id ? "You: " : ""}${esc(M.plain(t.last ? t.last.body : ""))}</div></div>
        ${t.unread ? `<span class="badge ub">${t.unread}</span>` : ""}</a>`).join("") || empty("chat", "No conversations yet");
    };
    drawList(threads);
    $("#tsearch").addEventListener("input", (e) => {
      const q = e.target.value.toLowerCase();
      drawList(threads.filter((t) => (t.subject + " " + t.members.map((m) => m.name).join(" ") + " " + (t.last ? t.last.body : "")).toLowerCase().includes(q)));
    });
    if (!id) {
      $("#convo").innerHTML = `<div class="convo-empty"><div><div class="big">${icon("chat")}</div><b>Pick a conversation</b><p>Or start a new one with ${role() === "parent" ? "any of your children's teachers" : role() === "teacher" ? "families in your classes or colleagues" : "anyone in your school"}.</p><br><button class="btn aurora" id="emptyNew">${icon("plus")} New message</button></div></div>`;
      $("#emptyNew").onclick = () => compose();
      return;
    }
    await openThread(+id, threads);
  }

  async function openThread(id, threads) {
    const convo = $("#convo");
    let data = await api(`/api/threads/${id}`);
    const t = threads.find((x) => x.id === id);
    if (t && t.unread) { const el = $(`[data-tid="${id}"]`); el && el.classList.remove("unread"); const b = el && el.querySelector(".ub"); b && b.remove(); pulse(); }
    const others = data.members.filter((m) => m.id !== S.me.id);
    const studentLink = data.student ? `<a class="chip violet" href="#/student/${data.student.id}">${icon("child")}${esc(data.student.name)} · ${M.grade(data.student.grade)}</a>` : "";
    convo.innerHTML = `
      <div class="convo-head"><a class="btn ghost icon sm back-btn" href="#/messages" aria-label="Back">${icon("back")}</a>
        <div class="grow"><h2>${esc(data.thread.subject)}</h2><div class="people">${studentLink}${others.map((m) => `<span class="chip">${esc(m.name)} · ${ROLE_LABEL[m.role]}</span>${m.language && m.language !== S.me.language ? `<span class="chip cyan" title="${esc(m.name)}'s preferred language">${icon("lang")}Prefers ${esc(m.language)}</span>` : ""}`).join("")}</div></div></div>
      <div class="bubbles" id="bubbles"></div>
      <form class="composer" id="composer">
        ${role() === "student" && others.some((m) => m.role === "parent") ? `<div class="hint">${icon("users")}Your family is included in this conversation.</div>` : ""}
        ${inQuietHours() ? `<div class="hint">${icon("bell")}It's quiet hours at ${esc(S.school.name)} (${S.school.quiet_start}–${S.school.quiet_end}). Your message will be waiting; replies may come in the morning.</div>` : ""}
        <div class="composer-row"><textarea class="input" id="msgBody" rows="1" placeholder="Write a message…  (Enter to send · Shift+Enter for a new line)" maxlength="8000"></textarea>
        <button class="btn aurora icon" aria-label="Send">${icon("send")}</button></div>
      </form>`;
    const box = $("#bubbles");
    let msgs = data.messages;
    const draw = () => {
      let html = "", lastDay = "", prev = null;
      for (const m of msgs) {
        const d = M.parse(m.created_at);
        const dayKey = d.toDateString();
        if (dayKey !== lastDay) { html += `<div class="day-sep">${M.longDay(m.created_at)}</div>`; lastDay = dayKey; prev = null; }
        const mine = m.sender_id === S.me.id;
        const cont = prev && prev.sender_id === m.sender_id && d - M.parse(prev.created_at) < 6 * 60000;
        html += `<div class="msg ${mine ? "mine" : ""} ${cont ? "cont" : ""}">${M.avatar(m.sender_name || "?", m.sender_role)}
          <div class="msg-b">${!mine && !cont && others.length > 1 ? `<span class="who">${esc(m.sender_name)}</span>` : ""}${M.rich(m.body)}</div><span class="t">${M.time(m.created_at)}</span></div>`;
        prev = m;
      }
      const last = msgs[msgs.length - 1];
      if (last && last.sender_id === S.me.id) {
        const seen = data.members.filter((x) => x.id !== S.me.id && x.last_read_at >= last.created_at);
        html += `<div class="seen">${seen.length ? `${icon("check")}Seen by ${esc(seen.map((x) => firstName(x.name)).join(", "))}` : "Delivered"}</div>`;
      }
      box.innerHTML = html;
      box.scrollTop = box.scrollHeight;
    };
    draw();
    const ta = $("#msgBody");
    const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(180, ta.scrollHeight) + "px"; };
    ta.addEventListener("input", grow);
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#composer").requestSubmit(); } });
    const refresh = async () => {
      const after = msgs.length ? msgs[msgs.length - 1].id : 0;
      const upd = await api(`/api/threads/${id}?after=${after}`);
      data.members = upd.members;
      if (upd.messages.length) msgs = msgs.concat(upd.messages);
      draw();
    };
    $("#composer").addEventListener("submit", async (e) => {
      e.preventDefault();
      const body = ta.value.trim();
      if (!body) return;
      ta.value = ""; grow();
      try { await api(`/api/threads/${id}/messages`, { method: "POST", body: { body } }); await refresh(); }
      catch (err) { ta.value = body; M.toast(err.message, true); }
    });
    every(4000, () => refresh().catch(() => {}));
    if (matchMedia("(min-width: 861px)").matches) ta.focus();
  }

  /* compose({ to: [userIds], student_id, subject, body }) */
  async function compose({ to = [], student_id = null, subject = "", body = "" } = {}) {
    const [contacts, students] = await Promise.all([cached("contacts", "/api/contacts"), cached("students", "/api/students")]);
    const pre = new Set(to);
    const m = M.modal({
      title: "New message", wide: true,
      sub: role() === "parent" ? "Write to any of your children's teachers or the school office." : role() === "student" ? "Write to any of your teachers or the school office." : "Choose who should be part of this conversation.",
      body: `<div class="stack">
        <div class="field"><span>To</span><div class="search" style="width:100%">${icon("search")}<input class="input" id="cSearch" placeholder="Search by name, class or child"></div>
          <div class="picker" id="picker">${contacts.map((c) => `<label class="pick" data-s="${esc((c.name + " " + c.detail + " " + c.role).toLowerCase())}"><input type="checkbox" value="${c.id}" ${pre.has(c.id) ? "checked" : ""}>
            ${M.avatar(c.name, c.role, "sm")}<div class="grow"><b>${esc(c.name)}</b><span>${esc(c.detail || c.title || "")}</span></div>${roleChip(c.role)}${c.language !== S.me.language ? langChip(c.language) : ""}</label>`).join("") || empty("users", "No one to message yet")}</div></div>
        <div class="grid2"><label class="field"><span>Subject</span><input id="cSubject" maxlength="140" value="${esc(subject)}" placeholder="e.g. Question about homework"></label>
          <label class="field" ${role() === "student" ? 'style="display:none"' : ""}><span>About a student <small>(optional)</small></span><select id="cStudent"><option value="">—</option>${students.map((s) => `<option value="${s.id}" ${s.id === student_id ? "selected" : ""}>${esc(s.name)} · ${M.grade(s.grade)}</option>`).join("")}</select></label></div>
        <label class="field"><span>Message</span><textarea id="cBody" maxlength="8000" placeholder="Write your message…">${esc(body)}</textarea></label>
        ${S.school.copy_guardians ? (role() === "student" ? `<div class="note">${icon("users")}Your family is automatically included in conversations with school staff.</div>` : isStaff() ? `<p class="muted" style="font-size:12.5px">If you include a student (grades 6–12), their family is added to the conversation automatically.</p>` : "") : ""}
        ${inQuietHours() ? `<div class="note">${icon("bell")}It's quiet hours at school (${S.school.quiet_start}–${S.school.quiet_end}). You can still send, but replies may come in the morning.</div>` : ""}
      </div>`,
      actions: [{ label: "Cancel" }, {
        label: `${icon("send")} Send`, cls: "aurora", onClick: async (c) => {
          const ids = $$("#picker input:checked", c.el).map((i) => +i.value);
          const subj = $("#cSubject", c.el).value.trim(), txt = $("#cBody", c.el).value.trim();
          if (!ids.length) throw new Error("Choose at least one person.");
          if (!subj) throw new Error("Add a subject.");
          if (!txt) throw new Error("Write a message.");
          const sid = $("#cStudent", c.el).value;
          const r = await api("/api/threads", { method: "POST", body: { recipient_ids: ids, subject: subj, body: txt, student_id: sid ? +sid : null } });
          c.close(); M.toast("Message sent");
          location.hash = `#/messages/${r.id}`;
        },
      }],
    });
    $("#cSearch", m.el).addEventListener("input", (e) => {
      const q = e.target.value.toLowerCase();
      $$(".pick", m.el).forEach((p) => (p.style.display = p.dataset.s.includes(q) ? "" : "none"));
    });
    if (to.length) setTimeout(() => (subject ? $("#cBody", m.el) : $("#cSubject", m.el)).focus(), 40);
  }

  /* ───────────────────────── CHILDREN & STUDENT PROFILE ───────────────────────── */
  async function children() {
    setHead("My children", "Progress, attendance and teachers for each child");
    const kids = await api("/api/children");
    V.innerHTML = kids.length ? `<div class="kids">${kids.map(kidCard).join("")}</div>` : `<div class="card">${empty("child", "No children linked yet", "Ask your school office to link your children to your account.")}</div>`;
  }

  async function student([id]) {
    const s = await api(`/api/students/${id}`);
    const staff = isStaff();
    setHead(role() === "student" ? "My grades" : s.name, `${M.grade(s.grade)}${s.student_no ? " · " + s.student_no : ""}`,
      (staff && s.guardians && s.guardians.length ? `<button class="btn aurora sm" data-msgfam>${icon("chat")}<span class="lbl">Message family</span></button>` : "") +
      (role() === "admin" ? `<button class="btn ghost sm" data-edit>${icon("edit")}<span class="lbl">Edit</span></button>` : ""));
    const att = s.attendance;
    const counts = { absent: 0, tardy: 0, excused: 0 };
    att.forEach((a) => { if (counts[a.status] != null) counts[a.status]++; });
    V.innerHTML = `
      <section class="profile-head">${M.avatar(s.name, "student", "xl")}
        <div class="grow"><h2>${esc(s.name)}</h2><div class="chips"><span class="chip violet">${M.grade(s.grade)}</span>${s.student_no ? `<span class="chip mono">${esc(s.student_no)}</span>` : ""}<span class="chip">${s.classes.length} class${s.classes.length === 1 ? "" : "es"}</span></div></div>
        <div class="rings">${ring(s.average, "Average")}${ring(s.attendance_rate, "Attendance · 30d", ["#b6f36a", "#5de4ff"])}</div></section>
      <div class="cols">
        <div class="stack" style="gap:18px">${s.classes.map((c) => `
          <div class="card subject"><header>${M.avatar(c.teacher_name || "?", "teacher")}
            <div class="grow"><b>${esc(c.name)}</b><span>${esc(c.teacher_name || "No teacher yet")}${c.teacher_language && c.teacher_language !== S.me.language ? " · speaks " + esc(c.teacher_language) : ""}${c.room ? " · Room " + esc(c.room) : ""}</span></div>
            <span class="big-score ${scoreCls(c.average)}">${M.pct(c.average)}</span>
            ${["parent", "student"].includes(role()) && c.teacher_id ? `<button class="btn soft sm" data-msgt="${c.teacher_id}" data-cn="${esc(c.name)}">${icon("chat")} Message</button>` : ""}
            ${staff ? `<a class="btn ghost sm" href="#/classes/${c.id}">Open class</a>` : ""}</header>
            ${c.assignments.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Assignment</th><th>Type</th><th>Due</th><th class="num">Score</th><th class="num">%</th></tr></thead><tbody>
              ${c.assignments.map((a) => { const p = pctOf(a.score, a.max_points); return `<tr><td><b>${esc(a.title)}</b>${a.comment ? `<span class="comment">“${esc(a.comment)}”</span>` : ""}</td><td><span class="chip">${esc(a.category)}</span></td><td class="mono" style="font-size:12.5px;white-space:nowrap">${a.due_date ? M.day(a.due_date) : "—"}</td>
                <td class="num">${a.score == null ? '<span class="muted">—</span>' : `${+a.score}/${+a.max_points}`}</td><td class="num ${scoreCls(p)}">${p == null ? "" : Math.round(p) + "%"}</td></tr>`; }).join("")}
            </tbody></table></div>` : empty("book", "No assignments yet")}
          </div>`).join("") || `<div class="card">${empty("book", "Not enrolled in any classes yet")}</div>`}</div>
        <div class="stack" style="gap:18px">
          <div class="card"><div class="card-head"><h2>${icon("check")}Attendance</h2></div>
            <div class="dots">${att.slice(0, 60).reverse().map((a) => `<i class="${a.status}" title="${esc(a.day)} · ${esc(a.class_name)} · ${a.status}"></i>`).join("") || '<span class="muted">No records yet.</span>'}</div>
            <div class="legend" style="margin-top:14px"><span><i style="background:var(--green)"></i>Present</span><span><i style="background:var(--amber)"></i>Late · ${counts.tardy}</span><span><i style="background:var(--rose)"></i>Absent · ${counts.absent}</span><span><i style="background:var(--violet)"></i>Excused · ${counts.excused}</span></div>
            <div class="list" style="margin-top:12px">${att.filter((a) => a.status !== "present").slice(0, 8).map((a) => `<div class="row"><span class="chip ${a.status === "absent" ? "rose" : a.status === "tardy" ? "amber" : "violet"}">${a.status === "tardy" ? "Late" : a.status[0].toUpperCase() + a.status.slice(1)}</span><div class="grow"><b>${M.day(a.day)}</b><span>${esc(a.class_name)}${a.note ? " · " + esc(a.note) : ""}</span></div></div>`).join("")}</div></div>
          ${staff ? `<div class="card"><div class="card-head"><h2>${icon("users")}Family &amp; logins</h2></div><div class="list">${s.account ? `<div class="row">${M.avatar(s.name, "student")}<div class="grow"><b>${esc(s.first_name)}'s student login</b><span>@${esc(s.account.username)} · ${s.account.active ? (s.account.last_login ? "last seen " + M.ago(s.account.last_login) : "hasn't signed in yet") : "switched off"}</span></div>${s.account.active ? `<button class="btn soft sm" data-msgstu="${s.account.id}">${icon("chat")} Message</button>` : ""}</div>` : ""}${(s.guardians || []).map((g) => `<div class="row">${M.avatar(g.name, "parent")}<div class="grow"><b>${esc(g.name)}</b><span>${esc(g.relation)} · ${esc(g.email || "no email")}${g.phone ? " · " + esc(g.phone) : ""}</span></div>${langChip(g.language)}</div>`).join("") || empty("users", "No family linked", role() === "admin" ? "Add a parent login from People." : "")}</div>
            ${s.notes ? `<div class="note" style="margin-top:12px">${icon("alert")}<span>${esc(s.notes)}</span></div>` : ""}</div>` : ""}
        </div>
      </div>`;
    $$("[data-msgt]").forEach((b) => (b.onclick = () => compose({ to: [+b.dataset.msgt], student_id: s.id, subject: `${b.dataset.cn} · ${s.first_name}` })));
    $$("[data-msgstu]").forEach((b) => (b.onclick = () => compose({ to: [+b.dataset.msgstu], student_id: s.id, subject: `${s.first_name} · ` })));
    const mf = $("[data-msgfam]");
    if (mf) mf.onclick = () => compose({ to: s.guardians.map((g) => g.id), student_id: s.id, subject: `${s.first_name} · ` });
    const ed = $("[data-edit]");
    if (ed) ed.onclick = async () => { const all = await api("/api/admin/students"); studentModal(all.find((x) => x.id === s.id)); };
  }

  /* ───────────────────────── CLASSES ───────────────────────── */
  async function classes([id, tab]) {
    if (id) return classDetail(+id, tab || "roster");
    const list = await cached("classes", "/api/classes", true);
    setHead(role() === "admin" ? "Classes" : "My classes", `${list.length} class${list.length === 1 ? "" : "es"}`,
      role() === "admin" ? `<button class="btn aurora sm" data-newclass>${icon("plus")}<span class="lbl">New class</span></button>` : `<button class="btn ghost sm" data-post>${icon("megaphone")}<span class="lbl">Post to a class</span></button>`);
    V.innerHTML = list.length ? `<div class="class-grid">${list.map((c) => `
      <a class="class-card" href="#/classes/${c.id}"><div style="display:flex;gap:14px;align-items:center"><span class="gbadge">${M.gradeShort(c.grade)}</span><div style="flex:1;min-width:0"><h3>${esc(c.name)}</h3><p>${esc(c.subject || "")}${c.room ? " · Room " + esc(c.room) : ""}</p></div>
        ${role() === "admin" ? `<button class="btn ghost icon sm" data-editclass="${c.id}" aria-label="Edit">${icon("edit")}</button>` : ""}</div>
        <p>${icon("clock", 13).replace("<svg", '<svg style="display:inline;vertical-align:-2px"')} ${esc(c.schedule || "No schedule set")}</p>
        <div class="cc-foot"><span class="chip">${icon("user")}${esc(c.teacher_name || "No teacher")}</span>
          <span class="chip">${c.student_count} students</span>${c.attendance_taken_today ? `<span class="chip lime">${icon("check")}Today</span>` : ""}</div></a>`).join("")}</div>`
      : `<div class="card">${empty("book", "No classes yet", role() === "admin" ? "Create your first class and assign a teacher." : "Your administrator will assign your classes.", role() === "admin" ? `<button class="btn aurora sm" data-newclass>${icon("plus")} New class</button>` : "")}</div>`;
    $$("[data-newclass]").forEach((b) => (b.onclick = () => classModal()));
    const pb = $("[data-post]"); if (pb) pb.onclick = () => newPost({});
    $$("[data-editclass]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); classModal(list.find((c) => c.id === +b.dataset.editclass)); }));
  }

  async function classDetail(id, tab) {
    const d = await api(`/api/classes/${id}`);
    const c = d.class;
    const guardianIds = [...new Set(d.students.flatMap((s) => (s.guardians || []).map((g) => g.id)))];
    setHead(c.name, `${M.grade(c.grade)} · ${c.teacher_name || "No teacher"}`,
      `<button class="btn aurora sm" data-msgall>${icon("chat")}<span class="lbl">Message all families</span></button><button class="btn ghost sm" data-post>${icon("megaphone")}<span class="lbl">Post</span></button>`);
    const tabs = [["roster", "Roster", d.students.length], ["gradebook", "Gradebook", d.assignments.length], ["attendance", "Attendance", ""], ["posts", "Posts & events", d.posts.length + d.events.length]];
    V.innerHTML = `
      <section class="class-head"><span class="gbadge" style="width:58px;height:58px;border-radius:18px;display:grid;place-items:center;font:700 22px var(--display);color:#05060b;background:var(--aurora)">${M.gradeShort(c.grade)}</span>
        <div class="grow"><h2>${esc(c.name)}</h2><div class="chips"><span class="chip violet">${M.grade(c.grade)}</span>${c.subject ? `<span class="chip">${esc(c.subject)}</span>` : ""}${c.room ? `<span class="chip">${icon("map")}Room ${esc(c.room)}</span>` : ""}${c.schedule ? `<span class="chip">${icon("clock")}${esc(c.schedule)}</span>` : ""}<span class="chip cyan">${icon("user")}${esc(c.teacher_name || "No teacher")}</span></div></div>
        <a class="btn ghost sm" href="#/classes">${icon("back")} All classes</a></section>
      <nav class="tabs">${tabs.map(([k, l, n]) => `<a href="#/classes/${id}/${k}" class="${tab === k ? "on" : ""}">${l}${n !== "" ? ` <span class="count">${n}</span>` : ""}</a>`).join("")}</nav>
      <div id="tabBody"></div>`;
    $("[data-msgall]").onclick = () => guardianIds.length ? compose({ to: guardianIds, subject: `${c.name} · ` }) : M.toast("No families are linked to this class yet.", true);
    $("[data-post]").onclick = () => newPost({ class_id: id });
    const body = $("#tabBody");
    if (tab === "gradebook") return gradebook(body, d);
    if (tab === "attendance") return attendance(body, d);
    if (tab === "posts") return classPosts(body, d);
    // roster
    body.innerHTML = d.students.length ? `<div class="card pad-0"><div class="table-wrap"><table class="t"><thead><tr><th>Student</th><th class="num">Average</th><th class="num">Attendance</th><th>Family</th><th>Student login</th><th></th></tr></thead><tbody>
      ${d.students.map((s) => `<tr class="click" data-go="#/student/${s.id}"><td><div class="cell-person">${M.avatar(s.name, "student")}<div><b>${esc(s.name)}</b><span class="sub">${esc(s.student_no || M.grade(s.grade))}</span></div></div></td>
        <td class="num ${scoreCls(s.average)}">${M.pct(s.average)}</td><td class="num">${M.pct(s.attendance_rate)}</td>
        <td>${(s.guardians || []).map((g) => `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:2px 0"><span>${esc(g.name)}</span>${langChip(g.language)}${g.last_login ? "" : '<span class="chip amber">Not signed in yet</span>'}</div>`).join("") || '<span class="muted">No family linked</span>'}</td>
        <td>${s.account ? (s.account.active ? (s.account.last_login ? `<span class="chip lime">Active · ${M.ago(s.account.last_login)}</span>` : '<span class="chip amber">Not signed in yet</span>') : '<span class="chip rose">Off</span>') : `<span class="muted">${s.grade >= STUDENT_MIN_GRADE ? "No login yet" : "Family only (K–5)"}</span>`}</td>
        <td class="actions">${s.account && s.account.active ? `<button class="btn ghost sm" data-msgstu="${s.account.id}" data-sid="${s.id}">${icon("chat")} Student</button>` : ""}${(s.guardians || []).length ? `<button class="btn soft sm" data-msgfam="${s.id}">${icon("chat")} Family</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div></div>` : `<div class="card">${empty("users", "No students enrolled", role() === "admin" ? "Edit the class to enroll students." : "")}</div>`;
    bindNav(body);
    $$("[data-msgstu]", body).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const s = d.students.find((x) => x.id === +b.dataset.sid);
      compose({ to: [+b.dataset.msgstu], student_id: s.id, subject: `${c.name} · ` });
    }));
    $$("[data-msgfam]", body).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const s = d.students.find((x) => x.id === +b.dataset.msgfam);
      compose({ to: s.guardians.map((g) => g.id), student_id: s.id, subject: `${s.first_name} · ${c.name}` });
    }));
  }

  function gradebook(body, d) {
    const A = d.assignments, St = d.students;
    const g = {}; d.grades.forEach((x) => (g[x.assignment_id + ":" + x.student_id] = x));
    body.innerHTML = `<div class="toolbar"><p class="muted">Click an assignment to enter scores and comments. Families see them right away.</p><button class="btn aurora sm" data-newa>${icon("plus")} New assignment</button></div>
      ${A.length && St.length ? `<div class="card pad-0"><div class="table-wrap"><table class="t matrix"><thead><tr><th>Student</th>${A.map((a) => `<th><button class="link" data-a="${a.id}" title="Enter grades">${esc(a.title)}</button><br><span class="muted" style="font-size:10px">${esc(a.category)} · /${+a.max_points}</span></th>`).join("")}<th>Avg</th></tr></thead><tbody>
        ${St.map((s) => `<tr><td><a href="#/student/${s.id}" style="text-decoration:none"><b>${esc(s.name)}</b></a></td>${A.map((a) => { const x = g[a.id + ":" + s.id]; const p = x ? pctOf(x.score, a.max_points) : null; return `<td class="cellscore"><i class="${scoreCls(p)}" title="${x && x.comment ? esc(x.comment) : ""}">${x && x.score != null ? +x.score : "·"}</i></td>`; }).join("")}<td class="num ${scoreCls(s.average)}">${M.pct(s.average)}</td></tr>`).join("")}
      </tbody></table></div></div>` : `<div class="card">${empty("chart", A.length ? "No students enrolled yet" : "No assignments yet", "Create an assignment to start the gradebook.")}</div>`}`;
    $("[data-newa]", body).onclick = () => assignmentModal(d.class.id);
    $$("[data-a]", body).forEach((b) => (b.onclick = () => gradeModal(A.find((a) => a.id === +b.dataset.a), St, g)));
  }

  function assignmentModal(classId) {
    M.modal({
      title: "New assignment", sub: "It appears in each family's view of their child's progress.",
      body: `<form class="stack" id="aForm"><label class="field"><span>Title</span><input name="title" required maxlength="140" placeholder="e.g. Chapter 4 review"></label>
        <div class="grid3"><label class="field"><span>Type</span><select name="category">${["Homework", "Classwork", "Quiz", "Test", "Project", "Lab", "Essay", "Participation"].map((x) => `<option>${x}</option>`).join("")}</select></label>
        <label class="field"><span>Due date</span><input name="due_date" type="date"></label><label class="field"><span>Out of</span><input name="max_points" type="number" min="1" step="any" value="100"></label></div>
        <label class="field"><span>Description <small>(optional)</small></span><textarea name="description" maxlength="4000"></textarea></label></form>`,
      actions: [{ label: "Cancel" }, { label: "Create", cls: "aurora", onClick: async (c) => {
        const f = M.formData($("#aForm", c.el));
        if (!f.title.trim()) throw new Error("Add a title.");
        await api(`/api/classes/${classId}/assignments`, { method: "POST", body: { ...f, max_points: +f.max_points || 100 } });
        c.close(); M.toast("Assignment created"); render();
      } }],
    });
  }

  function gradeModal(a, students, g) {
    M.modal({
      title: a.title, wide: true, sub: `${esc(a.category)} · out of ${+a.max_points}${a.due_date ? " · due " + M.day(a.due_date) : ""}`,
      body: `<div class="stack">${students.map((s) => { const x = g[a.id + ":" + s.id] || {}; return `<div class="att-row" data-sid="${s.id}"><div class="cell-person">${M.avatar(s.name, "student", "sm")}<b>${esc(s.name)}</b></div>
          <div style="display:flex;align-items:center;gap:8px"><input class="input" style="width:90px;min-height:38px" type="number" step="any" min="0" data-score value="${x.score ?? ""}" placeholder="—"><span class="muted mono">/ ${+a.max_points}</span></div>
          <input class="input att-note" data-comment maxlength="2000" value="${esc(x.comment || "")}" placeholder="Comment for the family (optional)"></div>`; }).join("")}
        <label class="check"><input type="checkbox" id="notifyLow"> Start a check-in with the family when a score is below 70%</label></div>`,
      actions: [
        { label: `${icon("trash")} Delete`, cls: "danger", onClick: async (c) => {
          if (!(await M.confirm("Delete this assignment?", "Its scores and comments are removed for every student.", "Delete", true))) return;
          await api(`/api/assignments/${a.id}`, { method: "DELETE" }); c.close(); M.toast("Assignment deleted"); render();
        } },
        { label: "Cancel" },
        { label: "Save grades", cls: "aurora", onClick: async (c) => {
          const grades = $$("[data-sid]", c.el).map((r) => {
            const v = $("[data-score]", r).value;
            return { student_id: +r.dataset.sid, score: v === "" ? null : +v, comment: $("[data-comment]", r).value };
          });
          const r = await api(`/api/assignments/${a.id}/grades`, { method: "PUT", body: { grades, notify_low: $("#notifyLow", c.el).checked } });
          c.close(); M.toast("Grades saved" + (r.notified ? ` · ${r.notified} famil${r.notified === 1 ? "y" : "ies"} checked in with` : "")); render();
        } },
      ],
    });
  }

  async function attendance(body, d) {
    const St = d.students;
    let day = sessionStorage.getItem("attDay") || M.localDayKey();
    const draw = async () => {
      const recs = await api(`/api/classes/${d.class.id}/attendance?day=${day}`);
      const map = {}; recs.forEach((r) => (map[r.student_id] = r));
      const taken = recs.length > 0;
      body.innerHTML = `<div class="card"><div class="toolbar" style="margin-bottom:12px">
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><input class="input" type="date" id="attDay" value="${day}" style="width:auto;min-height:40px">
          ${taken ? `<span class="chip lime">${icon("check")}Taken</span>` : `<span class="chip amber">Not taken yet</span>`}</div>
          <div style="display:flex;gap:8px"><button class="btn ghost sm" id="allP">Mark all present</button></div></div>
        <div class="legend" style="margin-bottom:6px"><span><b class="mono">P</b> Present</span><span><b class="mono">A</b> Absent</span><span><b class="mono">L</b> Late</span><span><b class="mono">E</b> Excused</span></div>
        <div id="attRows">${St.map((s) => { const st = (map[s.id] || {}).status || "present"; return `<div class="att-row" data-sid="${s.id}"><div class="cell-person">${M.avatar(s.name, "student", "sm")}<div><b>${esc(s.name)}</b><span class="sub">${(s.guardians || []).length ? esc(s.guardians.map((g) => g.name).join(", ")) : "No family linked"}</span></div></div>
          <div class="seg">${[["present", "P"], ["absent", "A"], ["tardy", "L"], ["excused", "E"]].map(([k, l]) => `<button type="button" data-s="${k}" class="${st === k ? "on" : ""}" title="${k}">${l}</button>`).join("")}</div>
          <input class="input att-note" data-note maxlength="400" value="${esc((map[s.id] || {}).note || "")}" placeholder="Note (optional)"></div>`; }).join("") || empty("users", "No students enrolled")}</div>
        <div class="toolbar" style="margin-top:16px"><label class="check"><input type="checkbox" id="attNotify" checked> Message families right away when a child is absent or late</label>
          <button class="btn aurora" id="attSave">${icon("check")} Save attendance</button></div></div>`;
      $("#attDay").onchange = (e) => { day = e.target.value; sessionStorage.setItem("attDay", day); draw(); };
      $$(".seg button", body).forEach((b) => (b.onclick = () => { $$("button", b.parentNode).forEach((x) => x.classList.remove("on")); b.classList.add("on"); }));
      $("#allP").onclick = () => $$(".seg", body).forEach((sg) => $$("button", sg).forEach((x) => x.classList.toggle("on", x.dataset.s === "present")));
      $("#attSave").onclick = async () => {
        const records = $$("[data-sid]", body).map((r) => ({ student_id: +r.dataset.sid, status: $(".seg .on", r).dataset.s, note: $("[data-note]", r).value }));
        try {
          const r = await api(`/api/classes/${d.class.id}/attendance`, { method: "PUT", body: { day, records, notify: $("#attNotify").checked } });
          M.toast(`Attendance saved${r.notified ? ` · ${r.notified} famil${r.notified === 1 ? "y" : "ies"} notified` : ""}`);
          draw();
        } catch (e) { M.toast(e.message, true); }
      };
    };
    await draw();
  }

  function classPosts(body, d) {
    body.innerHTML = `<div class="cols"><div class="stack"><div class="toolbar"><h2 style="font-size:17px">Class posts</h2><button class="btn aurora sm" id="cpNew">${icon("plus")} Post to class</button></div><div class="feed" id="cpFeed"></div></div>
      <div class="card"><div class="card-head"><h2>${icon("calendar")}Class events</h2><button class="btn soft sm" id="ceNew">${icon("plus")} Add</button></div><div class="list">${eventRows(d.events, 20)}</div></div></div>`;
    renderFeed($("#cpFeed"), d.posts);
    $("#cpNew").onclick = () => newPost({ class_id: d.class.id });
    $("#ceNew").onclick = () => eventModal(d.class.id);
  }

  /* ───────────────────────── ANNOUNCEMENTS ───────────────────────── */
  function renderFeed(host, list) {
    host.innerHTML = list.length ? list.map((p) => `
      <article class="post ${p.urgent ? "urgent" : ""} ${p.pinned ? "pinned" : ""}">
        <div class="chips" style="margin:0">${postScope(p)}${p.urgent ? `<span class="chip rose">${icon("alert")}Urgent</span>` : ""}${p.pinned ? `<span class="chip amber">${icon("pin")}Pinned</span>` : ""}${p.audience !== "all" ? `<span class="chip">${p.audience === "parents" ? "Families only" : "Staff only"}</span>` : ""}${p.require_ack && role() !== "student" ? `<span class="chip cyan">${icon("check")}Acknowledgement requested</span>` : ""}</div>
        <h3>${esc(p.title)}</h3>${p.body ? `<div class="body">${M.rich(p.body)}</div>` : ""}
        <div class="post-foot"><div class="post-by">${M.avatar(p.author_name || "School", p.author_role, "sm")}<span><b>${esc(p.author_name || "School")}</b> · ${esc(p.author_title || "")} · ${M.ago(p.created_at)}</span></div>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          ${p.require_ack && role() === "parent" ? (p.acked ? `<span class="chip lime">${icon("check")}Acknowledged</span>` : `<button class="btn aurora sm" data-ack="${p.id}">${icon("check")} Acknowledge</button>`) : ""}
          ${p.ack_total != null ? `<div class="ack-meter"><div class="meter"><i style="width:${p.ack_total ? (100 * p.ack_count) / p.ack_total : 0}%"></i></div>${p.ack_count} of ${p.ack_total} families</div>` : ""}
          ${p.can_delete ? `<button class="btn ghost icon sm" data-delpost="${p.id}" title="Delete" aria-label="Delete">${icon("trash")}</button>` : ""}</div></div>
      </article>`).join("") : `<div class="card">${empty("megaphone", "Nothing here yet")}</div>`;
    $$("[data-ack]", host).forEach((b) => (b.onclick = async () => { b.disabled = true; await api(`/api/posts/${b.dataset.ack}/ack`, { method: "POST" }); M.toast("Thank you, acknowledged."); pulse(); render(); }));
    $$("[data-delpost]", host).forEach((b) => (b.onclick = async () => {
      if (!(await M.confirm("Delete this announcement?", "It disappears for everyone who could see it.", "Delete", true))) return;
      await api(`/api/posts/${b.dataset.delpost}`, { method: "DELETE" }); M.toast("Deleted"); render();
    }));
  }

  async function posts() {
    setHead("Announcements", role() === "parent" ? "News from your school, grade and classes" : "School-wide, grade and class posts",
      isStaff() ? `<button class="btn aurora sm" data-newpost>${icon("plus")}<span class="lbl">New announcement</span></button>` : "");
    const list = await api("/api/posts");
    let filter = role() === "parent" && list.some((p) => p.needs_my_ack) ? "ack" : "all";
    const F = [["all", "All"], ["school", "Whole school"], ["grade", "Grade"], ["class", "Class"], ["ack", role() === "parent" ? "Needs my acknowledgement" : "Acknowledgements"], ["urgent", "Urgent"]];
    if (role() === "student") F.splice(F.findIndex((f) => f[0] === "ack"), 1);
    V.innerHTML = `<div class="filters" id="filters"></div><div class="feed" id="feed"></div>`;
    const draw = () => {
      $("#filters").innerHTML = F.map(([k, l]) => `<button data-f="${k}" class="${filter === k ? "on" : ""}">${l}</button>`).join("");
      $$("#filters button").forEach((b) => (b.onclick = () => { filter = b.dataset.f; draw(); }));
      const shown = list.filter((p) => filter === "all" || (filter === "ack" ? (role() === "parent" ? p.needs_my_ack : p.require_ack) : filter === "urgent" ? p.urgent : p.scope === filter));
      renderFeed($("#feed"), shown);
    };
    draw();
    const nb = $("[data-newpost]"); if (nb) nb.onclick = () => newPost({});
  }

  async function newPost({ class_id = null } = {}) {
    const cls = await cached("classes", "/api/classes", true);
    const admin = role() === "admin";
    if (!admin && !cls.length) return M.toast("You don't have any classes to post to yet.", true);
    const m = M.modal({
      title: "New announcement", wide: true, sub: "Families see it on their home screen and in Announcements.",
      body: `<form class="stack" id="pForm">
        <div class="grid3">
          <label class="field"><span>Post to</span><select name="scope" id="pScope">${admin ? `<option value="school" ${class_id ? "" : "selected"}>Whole school</option><option value="grade">One grade</option>` : ""}<option value="class" ${class_id || !admin ? "selected" : ""}>One class</option></select></label>
          <label class="field" id="pGradeF"><span>Grade</span><select name="grade">${Array.from({ length: 13 }, (_, g) => `<option value="${g}">${M.grade(g)}</option>`).join("")}</select></label>
          <label class="field" id="pClassF"><span>Class</span><select name="class_id">${cls.map((c) => `<option value="${c.id}" ${c.id === class_id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
          ${admin ? `<label class="field"><span>Who sees it</span><select name="audience"><option value="all">Families &amp; staff</option><option value="parents">Families only</option><option value="teachers">Staff only</option></select></label>` : ""}
        </div>
        <label class="field"><span>Title</span><input name="title" required maxlength="160" placeholder="e.g. Science fair this Friday"></label>
        <label class="field"><span>Message</span><textarea name="body" maxlength="10000" style="min-height:140px" placeholder="Write the details families need…"></textarea></label>
        <div style="display:flex;gap:22px;flex-wrap:wrap"><label class="check"><input type="checkbox" name="urgent"> Mark as urgent</label>
          <label class="check"><input type="checkbox" name="require_ack"> Ask families to acknowledge (e.g. permission slips)</label>
          ${admin ? `<label class="check"><input type="checkbox" name="pinned"> Pin to top</label>` : ""}</div>
      </form>`,
      actions: [{ label: "Cancel" }, { label: `${icon("send")} Publish`, cls: "aurora", onClick: async (c) => {
        const f = M.formData($("#pForm", c.el));
        if (!f.title.trim()) throw new Error("Add a title.");
        const body = { scope: f.scope, title: f.title, body: f.body, urgent: f.urgent, require_ack: f.require_ack, pinned: !!f.pinned, audience: f.audience || "all",
          grade: f.scope === "grade" ? +f.grade : null, class_id: f.scope === "class" ? +f.class_id : null };
        await api("/api/posts", { method: "POST", body });
        c.close(); M.toast("Announcement published"); render();
      } }],
    });
    const sync = () => {
      const s = $("#pScope", m.el).value;
      $("#pGradeF", m.el).style.display = s === "grade" ? "" : "none";
      $("#pClassF", m.el).style.display = s === "class" ? "" : "none";
    };
    $("#pScope", m.el).onchange = sync; sync();
  }

  /* ───────────────────────── CALENDAR ───────────────────────── */
  async function calendar() {
    setHead("Calendar", `Times shown in your time zone · ${M.tz().replace(/_/g, " ")}`, isStaff() ? `<button class="btn aurora sm" data-newev>${icon("plus")}<span class="lbl">Add event</span></button>` : "");
    const evs = await api("/api/events");
    const groups = {};
    evs.forEach((e) => { const k = M.parse(e.starts_at).toLocaleDateString(undefined, { month: "long", year: "numeric" }); (groups[k] = groups[k] || []).push(e); });
    V.innerHTML = Object.keys(groups).length ? Object.entries(groups).map(([month, list]) => `<div class="card"><div class="card-head"><h2>${icon("calendar")}${esc(month)}</h2></div><div class="list">
      ${list.map((e) => { const d = M.parse(e.starts_at); return `<div class="row"><div class="dtile"><b>${d.getDate()}</b><span>${d.toLocaleString(undefined, { weekday: "short" })}</span></div>
        <div class="grow"><b>${esc(e.title)}</b><span>${whenT(e.starts_at)}${e.location ? " · " + esc(e.location) : ""}${e.description ? " · " + esc(e.description) : ""}</span></div>
        ${e.class_name ? `<span class="chip lime">${esc(e.class_name)}</span>` : `<span class="chip violet">School</span>`}
        ${e.can_delete ? `<button class="btn ghost icon sm" data-delev="${e.id}" aria-label="Delete">${icon("trash")}</button>` : ""}</div>`; }).join("")}</div></div>`).join("")
      : `<div class="card">${empty("calendar", "No upcoming events")}</div>`;
    const nb = $("[data-newev]"); if (nb) nb.onclick = () => eventModal();
    $$("[data-delev]").forEach((b) => (b.onclick = async () => {
      if (!(await M.confirm("Delete this event?", "It's removed from everyone's calendar.", "Delete", true))) return;
      await api(`/api/events/${b.dataset.delev}`, { method: "DELETE" }); M.toast("Event deleted"); render();
    }));
  }

  async function eventModal(class_id = null) {
    const cls = await cached("classes", "/api/classes", true);
    const admin = role() === "admin";
    if (!admin && !cls.length) return M.toast("You don't have any classes yet.", true);
    M.modal({
      title: "Add an event", sub: `Everyone sees it in their own time zone. You're entering ${esc(M.tz().replace(/_/g, " "))} time.`,
      body: `<form class="stack" id="eForm"><label class="field"><span>Title</span><input name="title" required maxlength="140"></label>
        <div class="grid2"><label class="field"><span>Date &amp; time</span><input name="starts_at" type="datetime-local" required></label>
        <label class="field"><span>For</span><select name="class_id">${admin ? '<option value="">Whole school</option>' : ""}${cls.map((c) => `<option value="${c.id}" ${c.id === class_id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label></div>
        <label class="field"><span>Location</span><input name="location" maxlength="140"></label>
        <label class="field"><span>Details <small>(optional)</small></span><textarea name="description" maxlength="4000"></textarea></label></form>`,
      actions: [{ label: "Cancel" }, { label: "Add event", cls: "aurora", onClick: async (c) => {
        const f = M.formData($("#eForm", c.el));
        if (!f.title.trim() || !f.starts_at) throw new Error("Add a title, date and time.");
        await api("/api/events", { method: "POST", body: { ...f, starts_at: new Date(f.starts_at).toISOString(), class_id: f.class_id ? +f.class_id : null } });
        c.close(); M.toast("Event added"); render();
      } }],
    });
  }

  /* ───────────────────────── CONFERENCES ───────────────────────── */
  const byDay = (slots) => { const g = {}; slots.forEach((s) => { const k = M.parse(s.starts_at).toDateString(); (g[k] = g[k] || []).push(s); }); return Object.values(g); };

  async function conferences() {
    const { slots, children: kids } = await api("/api/conferences");
    const tz = M.tz().replace(/_/g, " ");
    if (role() === "parent") {
      setHead("Conferences", `Book time with your children's teachers · shown in ${tz}`);
      const mine = slots.filter((s) => s.mine);
      const open = slots.filter((s) => !s.parent_id);
      const teachers = {};
      open.forEach((s) => { (teachers[s.teacher_id] = teachers[s.teacher_id] || { name: s.teacher_name, title: s.teacher_title, slots: [] }).slots.push(s); });
      V.innerHTML = `
        <div class="card"><div class="card-head"><h2>${icon("check")}Your bookings</h2></div><div class="stack" style="gap:10px">${mine.map((s) => `<div class="slot-row2 booked"><span class="tm">${M.time(s.starts_at)}</span><div class="grow"><b>${esc(s.teacher_name)} · about ${esc(s.student_name || "")}</b><span class="muted" style="display:block;font-size:13px">${M.longDay(s.starts_at)}${atSchool(s.starts_at) ? " · " + atSchool(s.starts_at) : ""} · ${esc(s.mode)}${s.location ? " · " + esc(s.location) : ""}</span></div>
          <button class="btn danger sm" data-cancel="${s.id}">Cancel</button></div>`).join("") || empty("clock", "No conferences booked yet", "Pick an open time below.")}</div></div>
        <div class="card"><div class="card-head"><h2>${icon("calendar")}Open times</h2></div>
          ${Object.entries(teachers).map(([tid, t]) => {
            const forKids = kids.filter((k) => k.teacher_ids.includes(+tid)).map((k) => k.name.split(" ")[0]);
            return `<div class="teacher-block"><header>${M.avatar(t.name, "teacher")}<div class="grow"><b>${esc(t.name)}</b><span>${esc(t.title || "")} · teaches ${esc(forKids.join(" & "))}</span></div></header>
            ${byDay(t.slots).map((list) => `<div class="day-group"><h4>${M.longDay(list[0].starts_at)}</h4><div class="slot-chips">${list.map((s) => `<button class="slot-chip" data-book="${s.id}">${M.time(s.starts_at)}<small>${atSchool(s.starts_at) ? atSchool(s.starts_at).replace(" at school", " school") + " · " : ""}${s.minutes}m · ${esc(s.mode)}</small></button>`).join("")}</div></div>`).join("")}</div>`;
          }).join("") || empty("clock", "No open times right now", "Teachers publish slots ahead of conference week. Check back soon or message them directly.")}</div>`;
      $$("[data-cancel]").forEach((b) => (b.onclick = async () => {
        if (!(await M.confirm("Cancel this conference?", "The time opens up again for other families.", "Cancel booking", true))) return;
        await api(`/api/conferences/${b.dataset.cancel}/cancel`, { method: "POST" }); M.toast("Booking cancelled"); render();
      }));
      $$("[data-book]").forEach((b) => (b.onclick = () => {
        const s = open.find((x) => x.id === +b.dataset.book);
        const eligible = kids.filter((k) => k.teacher_ids.includes(s.teacher_id));
        M.modal({
          title: `Book ${M.time(s.starts_at)} with ${s.teacher_name}`,
          sub: `${M.longDay(s.starts_at)}${atSchool(s.starts_at) ? " (" + atSchool(s.starts_at) + ")" : ""} · ${s.minutes} minutes · ${esc(s.mode)}${s.location ? " · " + esc(s.location) : ""}`,
          body: `<form class="stack" id="bForm"><label class="field"><span>About</span><select name="student_id">${eligible.map((k) => `<option value="${k.id}">${esc(k.name)}</option>`).join("")}</select></label>
            <label class="field"><span>What would you like to talk about? <small>(optional)</small></span><textarea name="note" maxlength="1000" placeholder="e.g. Reading progress, settling in, next steps"></textarea></label></form>`,
          actions: [{ label: "Cancel" }, { label: "Book this time", cls: "aurora", onClick: async (c) => {
            const f = M.formData($("#bForm", c.el));
            await api(`/api/conferences/${s.id}/book`, { method: "POST", body: { student_id: +f.student_id, note: f.note } });
            c.close(); M.toast("Booked! The teacher has been told."); render();
          } }],
        });
      }));
      return;
    }
    const teacherView = role() === "teacher";
    setHead("Conferences", teacherView ? `Publish times and see who's booked · shown in ${tz}` : `All conference slots across the school · shown in ${tz}`,
      teacherView ? `<button class="btn aurora sm" data-slots>${icon("plus")}<span class="lbl">Publish slots</span></button>` : "");
    const booked = slots.filter((s) => s.parent_id).length;
    V.innerHTML = `<div class="stats"><div class="stat" style="--c:var(--cyan)"><span><i></i>Published</span><b>${slots.length}</b><small>upcoming slots</small></div>
        <div class="stat" style="--c:var(--lime)"><span><i></i>Booked</span><b>${booked}</b><small>${slots.length ? Math.round((100 * booked) / slots.length) : 0}% of slots</small><div class="meter"><i style="width:${slots.length ? (100 * booked) / slots.length : 0}%"></i></div></div></div>
      <div class="card">${slots.length ? byDay(slots).map((list) => `<div class="day-group"><h4>${M.longDay(list[0].starts_at)}</h4>${list.map((s) => `
        <div class="slot-row2 ${s.parent_id ? "booked" : ""}"><span class="tm">${M.time(s.starts_at)}</span>
          <div class="grow">${s.parent_id ? `<b>${esc(s.parent_name)} · ${esc(s.student_name || "")}</b>` : `<b class="muted">Open</b>`}<span class="muted" style="display:block;font-size:13px">${atSchool(s.starts_at) ? atSchool(s.starts_at) + " · " : ""}${teacherView ? "" : esc(s.teacher_name) + " · "}${s.minutes} min · ${esc(s.mode)}${s.location ? " · " + esc(s.location) : ""}${s.note ? ` · “${esc(s.note)}”` : ""}</span></div>
          ${s.parent_id ? `<button class="btn soft sm" data-msgp="${s.parent_id}" data-st="${s.student_id || ""}">${icon("chat")} Message</button>` : ""}
          <button class="btn ghost icon sm" data-del="${s.id}" title="${s.parent_id ? "Cancel and tell the family" : "Remove slot"}" aria-label="Remove">${icon("trash")}</button></div>`).join("")}</div>`).join("")
        : empty("clock", "No slots yet", teacherView ? "Publish a block of times and families can book instantly." : "Teachers haven't published any slots yet.")}</div>`;
    const sb = $("[data-slots]"); if (sb) sb.onclick = slotsModal;
    $$("[data-msgp]").forEach((b) => (b.onclick = () => compose({ to: [+b.dataset.msgp], student_id: b.dataset.st ? +b.dataset.st : null, subject: "Our conference" })));
    $$("[data-del]").forEach((b) => (b.onclick = async () => {
      const s = slots.find((x) => x.id === +b.dataset.del);
      if (!(await M.confirm(s.parent_id ? "Cancel this booked conference?" : "Remove this slot?", s.parent_id ? `${esc(s.parent_name)} will get a message asking them to pick another time.` : "Families won't be able to book it.", s.parent_id ? "Cancel conference" : "Remove", true))) return;
      await api(`/api/conferences/${s.id}/cancel`, { method: "POST" }); M.toast(s.parent_id ? "Cancelled. The family has been told." : "Slot removed"); render();
    }));
  }

  function slotsModal() {
    const tomorrow = new Date(Date.now() + 86400000);
    M.modal({
      title: "Publish conference slots", sub: `Families book them instantly. You're entering times in ${esc(M.tz().replace(/_/g, " "))}.`,
      body: `<form class="stack" id="sForm"><div class="grid2"><label class="field"><span>Day</span><input name="day" type="date" required value="${M.localDayKey(tomorrow)}"></label><label class="field"><span>First slot starts</span><input name="time" type="time" required value="15:00"></label></div>
        <div class="grid3"><label class="field"><span>Number of slots</span><input name="count" type="number" min="1" max="40" value="6"></label><label class="field"><span>Minutes each</span><input name="minutes" type="number" min="5" max="120" value="15"></label><label class="field"><span>Break between</span><input name="gap" type="number" min="0" max="60" value="5"></label></div>
        <div class="grid2"><label class="field"><span>How</span><select name="mode"><option>In person</option><option>Video call</option><option>Phone</option></select></label><label class="field"><span>Where / link</span><input name="location" maxlength="140" placeholder="Room, or 'link shared in Messages'"></label></div></form>`,
      actions: [{ label: "Cancel" }, { label: "Publish", cls: "aurora", onClick: async (c) => {
        const f = M.formData($("#sForm", c.el));
        const start = new Date(`${f.day}T${f.time}`);
        if (isNaN(start)) throw new Error("Pick a day and time.");
        await api("/api/conferences/slots", { method: "POST", body: { start: start.toISOString(), count: +f.count, minutes: +f.minutes, gap: +f.gap, mode: f.mode, location: f.location } });
        c.close(); M.toast("Slots published"); render();
      } }],
    });
  }

  /* ───────────────────────── ADMIN: PEOPLE ───────────────────────── */
  async function people([tab = "teacher"]) {
    if (!["teacher", "parent", "student", "admin"].includes(tab)) tab = "teacher";
    const all = await api("/api/admin/users");
    const label = { teacher: "Teachers", parent: "Families", student: "Students · 6–12", admin: "Administrators" };
    const one = { teacher: "teacher", parent: "family", student: "student login", admin: "administrator" };
    setHead("People", "Logins for everyone in your school", `<button class="btn aurora sm" data-add>${icon("plus")}<span class="lbl">Add ${one[tab]}</span></button>`);
    const list = all.filter((u) => u.role === tab);
    V.innerHTML = `<div class="toolbar"><nav class="tabs">${["teacher", "parent", "student", "admin"].map((r) => `<a href="#/people/${r}" class="${r === tab ? "on" : ""}">${label[r]} <span class="count">${all.filter((u) => u.role === r).length}</span></a>`).join("")}</nav>
      <div class="search">${icon("search")}<input class="input" id="pSearch" placeholder="Search ${label[tab].toLowerCase()}"></div></div>
      <div class="card pad-0"><div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th>Username</th><th>${tab === "parent" ? "Children" : tab === "teacher" ? "Classes" : tab === "student" ? "Grade" : "Role"}</th><th>Language</th><th>Last sign-in</th><th></th></tr></thead><tbody id="pBody"></tbody></table></div></div>`;
    const draw = (q = "") => {
      const rows = list.filter((u) => (u.display_name + u.username + u.email + JSON.stringify(u.children || u.classes || u.student || "")).toLowerCase().includes(q));
      $("#pBody").innerHTML = rows.map((u) => `<tr style="${u.active ? "" : "opacity:.5"}"><td><div class="cell-person">${M.avatar(u.display_name, u.role)}<div><b>${esc(u.display_name)}</b><span class="sub">${esc(u.title || u.email || "")}</span></div></div></td>
        <td class="mono" style="font-size:12.5px">@${esc(u.username)}${u.must_change_pw ? '<span class="sub" style="font-family:var(--sans)">Temporary password</span>' : ""}</td>
        <td>${tab === "parent" ? (u.children || []).map((c) => `<span class="chip" style="margin:2px">${esc(c.first_name)} · ${M.gradeShort(c.grade)}</span>`).join("") || '<span class="muted">None linked</span>' : tab === "teacher" ? (u.classes || []).map((c) => `<span class="chip" style="margin:2px">${esc(c.name)}</span>`).join("") || '<span class="muted">No classes</span>' : tab === "student" ? (u.student ? `<span class="chip violet">${M.grade(u.student.grade)}</span>` : '<span class="muted">Not linked</span>') : esc(u.title || "Administrator")}</td>
        <td>${langChip(u.language)}</td><td class="mono" style="font-size:12px;white-space:nowrap">${u.active ? (u.last_login ? M.ago(u.last_login) : '<span class="chip amber">Never</span>') : '<span class="chip rose">Deactivated</span>'}</td>
        <td class="actions">${u.id !== S.me.id ? `<button class="btn ghost icon sm" data-msg="${u.id}" title="Message">${icon("chat")}</button><button class="btn ghost icon sm" data-reset="${u.id}" title="Reset password">${icon("key")}</button>` : ""}<button class="btn ghost icon sm" data-edit="${u.id}" title="Edit">${icon("edit")}</button></td></tr>`).join("")
        || `<tr><td colspan="6">${empty("users", `No ${label[tab].toLowerCase()} yet`, "", `<button class="btn aurora sm" data-add2>${icon("plus")} Add ${one[tab]}</button>`)}</td></tr>`;
      $$("[data-edit]").forEach((b) => (b.onclick = () => userModal(tab, list.find((u) => u.id === +b.dataset.edit))));
      $$("[data-reset]").forEach((b) => (b.onclick = async () => {
        const u = list.find((x) => x.id === +b.dataset.reset);
        if (!(await M.confirm(`Reset ${u.display_name}'s password?`, "They'll be signed out everywhere and get a new temporary password.", "Reset password"))) return;
        const r = await api(`/api/admin/users/${u.id}/reset-password`, { method: "POST" });
        credentials(u.display_name, r.username, r.password, u.role);
      }));
      $$("[data-msg]").forEach((b) => (b.onclick = () => compose({ to: [+b.dataset.msg] })));
      const a2 = $("[data-add2]"); if (a2) a2.onclick = () => userModal(tab);
    };
    draw();
    $("#pSearch").addEventListener("input", (e) => draw(e.target.value.toLowerCase()));
    $("[data-add]").onclick = () => userModal(tab);
  }

  async function userModal(r, u = null, preStudents = []) {
    const studentsAll = r === "parent" || r === "student" ? await api("/api/admin/students") : [];
    const linked = new Set(u ? (u.children || []).map((c) => c.id) : preStudents);
    const word = { teacher: "teacher", parent: "family", admin: "administrator", student: "student" }[r];
    const eligible = studentsAll.filter((s) => s.grade >= STUDENT_MIN_GRADE && (!s.account || preStudents.includes(s.id)));
    const pre = eligible.find((s) => preStudents.includes(s.id));
    M.modal({
      title: u ? `Edit ${u.display_name}` : r === "student" ? "Add a student login" : `Add a ${word}`, wide: r === "parent",
      sub: u ? `@${esc(u.username)}` : r === "student" ? "Students in grades 6–12 can have their own login for assignments, grades and messages with their teachers. They choose their own password the first time they sign in." : "Meridian creates a username and a temporary password. They choose their own password the first time they sign in.",
      body: `<form class="stack" id="uForm">
        ${r === "student" && !u ? (eligible.length ? `<label class="field"><span>Student</span><select id="stuPick">${eligible.map((s) => `<option value="${s.id}" data-name="${esc(s.first_name + " " + s.last_name)}" ${pre && pre.id === s.id ? "selected" : ""}>${esc(s.first_name)} ${esc(s.last_name)} · ${M.grade(s.grade)}</option>`).join("")}</select><small>Only students in grades 6–12 without a login are listed.</small></label>` : `<div class="note">${icon("alert")}<span>Every student in grades 6–12 already has a login. Enroll a student in grade 6 or above first.</span></div>`) : ""}
        <div class="grid2"><label class="field"><span>${r === "parent" ? "Parent / guardian name" : "Full name"}</span><input name="display_name" required maxlength="80" value="${esc(u ? u.display_name : pre ? pre.first_name + " " + pre.last_name : eligible[0] && r === "student" ? eligible[0].first_name + " " + eligible[0].last_name : "")}"></label>
          <label class="field" ${r === "student" ? 'style="display:none"' : ""}><span>${r === "parent" ? "Relationship" : "Title"} <small>(optional)</small></span><input name="${r === "parent" ? "relation" : "title"}" maxlength="80" value="${esc(u ? u.title : "")}" placeholder="${r === "parent" ? "Mother, Father, Guardian…" : r === "teacher" ? "e.g. Grade 4 Homeroom" : "e.g. Deputy Head"}"></label></div>
        <div class="grid3"><label class="field"><span>Email</span><input name="email" type="email" maxlength="120" value="${esc(u ? u.email : "")}"></label>
          <label class="field"><span>Phone</span><input name="phone" maxlength="40" value="${esc(u ? u.phone : "")}"></label>
          <label class="field"><span>Preferred language</span><select name="language">${M.langOptions(u ? u.language : S.school.language)}</select></label></div>
        ${r === "parent" ? `<div class="field"><span>Children</span>${studentsAll.length ? `<div class="search" style="width:100%">${icon("search")}<input class="input" id="kSearch" placeholder="Search students"></div><div class="picker" id="kPick">${studentsAll.map((s) => `<label class="pick" data-s="${esc((s.first_name + " " + s.last_name).toLowerCase())}"><input type="checkbox" value="${s.id}" ${linked.has(s.id) ? "checked" : ""}>${M.avatar(s.first_name + " " + s.last_name, "student", "sm")}<div class="grow"><b>${esc(s.first_name)} ${esc(s.last_name)}</b><span>${M.grade(s.grade)}${s.guardians.length ? " · " + esc(s.guardians.map((g) => g.name).join(", ")) : ""}</span></div></label>`).join("")}</div>` : '<div class="note">' + icon("alert") + "Enroll students first, then link them to this family.</div>"}</div>` : ""}
        ${u && u.id !== S.me.id ? `<label class="check"><input type="checkbox" name="active" ${u.active ? "checked" : ""}> Account active (unticking signs them out and blocks sign-in)</label>` : ""}
      </form>`,
      actions: [{ label: "Cancel" }, { label: u ? "Save" : `Create ${word} login`, cls: "aurora", onClick: async (c) => {
        const f = M.formData($("#uForm", c.el));
        if (!f.display_name.trim()) throw new Error("Add a name.");
        const ids = $$("#kPick input:checked", c.el).map((i) => +i.value);
        if (u) {
          await api(`/api/admin/users/${u.id}`, { method: "PATCH", body: { display_name: f.display_name, title: f.title || u.title || "", email: f.email, phone: f.phone, language: f.language, active: u.id === S.me.id ? true : !!f.active, student_ids: r === "parent" ? ids : null } });
          c.close(); M.toast("Saved"); bust("contacts"); render();
        } else {
          const pick = $("#stuPick", c.el);
          if (r === "student" && !pick) throw new Error("There's no student in grades 6–12 without a login.");
          const res = await api("/api/admin/users", { method: "POST", body: { role: r, display_name: f.display_name, title: r === "student" ? "Student" : f.title || "", email: f.email, phone: f.phone, language: f.language, student_ids: ids, relation: f.relation || "Parent", student_id: pick ? +pick.value : null } });
          c.close(); bust("contacts"); credentials(f.display_name, res.username, res.password, r); render();
        }
      } }],
    });
    const sp = $("#stuPick");
    if (sp) sp.addEventListener("change", () => { const n = $('#uForm [name="display_name"]'); n.value = sp.selectedOptions[0].dataset.name; });
    const ks = $("#kSearch"); if (ks) ks.addEventListener("input", (e) => { const q = e.target.value.toLowerCase(); $$("#kPick .pick").forEach((p) => (p.style.display = p.dataset.s.includes(q) ? "" : "none")); });
  }

  function credentials(name, username, password, r) {
    const url = location.origin + "/login";
    const text = `${S.school.name} on Meridian\nSign in: ${url}\nUsername: ${username}\nTemporary password: ${password}\nYou'll choose your own password after signing in.`;
    M.modal({
      title: `${name}'s login is ready`, sub: "Share these details privately. This temporary password is shown only once.",
      body: `<div class="cred-card"><div class="cc-school">${M.logo(26)} ${esc(S.school.name)}</div><dl>
        <div><dt>Sign in at</dt><dd>${esc(url)}</dd></div><div><dt>Username</dt><dd>${esc(username)}</dd></div><div><dt>Password</dt><dd class="pw">${esc(password)}</dd></div></dl>
        <span class="muted" style="font-size:12.5px">They'll be asked to choose their own password the first time they sign in.</span></div>
        <div class="note" style="margin-top:14px">${icon("shield")}<span>Send these through a channel only this person can see, or print the card and hand it over.</span></div>`,
      actions: [
        { label: `${icon("print")} Print card`, cls: "ghost", onClick: () => { document.body.classList.add("printing"); window.print(); setTimeout(() => document.body.classList.remove("printing"), 500); } },
        { label: `${icon("copy")} Copy`, cls: "ghost", onClick: async () => { await navigator.clipboard.writeText(text); M.toast("Copied to clipboard"); } },
        { label: "Done", cls: "aurora" },
      ],
    });
  }

  /* ───────────────────────── ADMIN: STUDENTS ───────────────────────── */
  async function students() {
    const list = await api("/api/admin/students");
    setHead("Students", `${list.length} enrolled · K–12`, `<button class="btn aurora sm" data-add>${icon("plus")}<span class="lbl">Enroll student</span></button>`);
    let grade = "", q = "";
    V.innerHTML = `<div class="toolbar"><div style="display:flex;gap:10px;flex-wrap:wrap;flex:1"><div class="search">${icon("search")}<input class="input" id="sSearch" placeholder="Search students or families"></div>
      <select class="input" id="sGrade" style="width:auto;min-height:40px"><option value="">All grades</option>${Array.from({ length: 13 }, (_, g) => `<option value="${g}">${M.grade(g)}</option>`).join("")}</select></div></div>
      <div class="card pad-0"><div class="table-wrap"><table class="t"><thead><tr><th>Student</th><th>Grade</th><th>Family</th><th>Student login</th><th class="num">Classes</th><th></th></tr></thead><tbody id="sBody"></tbody></table></div></div>`;
    const draw = () => {
      const rows = list.filter((s) => (grade === "" || s.grade === +grade) && (s.first_name + " " + s.last_name + " " + s.student_no + " " + s.guardians.map((g) => g.name).join(" ")).toLowerCase().includes(q));
      $("#sBody").innerHTML = rows.map((s) => `<tr class="click" data-go="#/student/${s.id}"><td><div class="cell-person">${M.avatar(s.first_name + " " + s.last_name, "student")}<div><b>${esc(s.first_name)} ${esc(s.last_name)}</b><span class="sub mono">${esc(s.student_no)}</span></div></div></td>
        <td><span class="chip violet">${M.grade(s.grade)}</span></td>
        <td>${s.guardians.map((g) => `<div>${esc(g.name)} ${g.last_login ? "" : '<span class="chip amber" style="margin-left:4px">Not signed in</span>'}</div>`).join("") || `<button class="btn soft xs" data-fam="${s.id}">${icon("plus")} Add family login</button>`}</td>
        <td>${s.grade < STUDENT_MIN_GRADE ? '<span class="muted" style="font-size:13px">Family only (K–5)</span>' : s.account ? `<span class="mono" style="font-size:12.5px">@${esc(s.account.username)}</span>${s.account.active ? (s.account.last_login ? "" : ' <span class="chip amber">Not signed in</span>') : ' <span class="chip rose">Off</span>'}` : `<button class="btn soft xs" data-stulogin="${s.id}">${icon("key")} Create login</button>`}</td>
        <td class="num">${s.class_ids.length}</td>
        <td class="actions"><button class="btn ghost icon sm" data-edit="${s.id}" title="Edit">${icon("edit")}</button><button class="btn ghost icon sm" data-del="${s.id}" title="Remove">${icon("trash")}</button></td></tr>`).join("")
        || `<tr><td colspan="6">${empty("child", list.length ? "No matches" : "No students yet", list.length ? "" : "Enroll your first student. Any grade from K to 12.")}</td></tr>`;
      bindNav($("#sBody"));
      $$("[data-edit]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); studentModal(list.find((s) => s.id === +b.dataset.edit)); }));
      $$("[data-stulogin]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); userModal("student", null, [+b.dataset.stulogin]); }));
      $$("[data-fam]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); userModal("parent", null, [+b.dataset.fam]); }));
      $$("[data-del]").forEach((b) => (b.onclick = async (e) => {
        e.stopPropagation();
        const s = list.find((x) => x.id === +b.dataset.del);
        if (!(await M.confirm(`Remove ${s.first_name} ${s.last_name}?`, "This permanently deletes their grades and attendance. Family logins are kept.", "Remove student", true))) return;
        await api(`/api/admin/students/${s.id}`, { method: "DELETE" }); M.toast("Student removed"); bust("students"); render();
      }));
    };
    draw();
    $("#sSearch").addEventListener("input", (e) => { q = e.target.value.toLowerCase(); draw(); });
    $("#sGrade").addEventListener("change", (e) => { grade = e.target.value; draw(); });
    $("[data-add]").onclick = () => studentModal();
  }

  async function studentModal(s = null) {
    const [cls, parents] = await Promise.all([api("/api/classes"), api("/api/admin/users?role=parent")]);
    const inClass = new Set(s ? s.class_ids : []), fams = new Set(s ? s.guardians.map((g) => g.id) : []);
    const m = M.modal({
      title: s ? `Edit ${s.first_name} ${s.last_name}` : "Enroll a student", wide: true,
      body: `<form class="stack" id="stForm">
        <div class="grid3"><label class="field"><span>First name</span><input name="first_name" required maxlength="60" value="${esc(s ? s.first_name : "")}"></label>
          <label class="field"><span>Last name</span><input name="last_name" maxlength="60" value="${esc(s ? s.last_name : "")}"></label>
          <label class="field"><span>Grade</span><select name="grade" id="stGrade">${Array.from({ length: 13 }, (_, g) => `<option value="${g}" ${s && s.grade === g ? "selected" : ""}>${M.grade(g)}</option>`).join("")}</select></label></div>
        <div class="grid2"><label class="field"><span>Student number <small>(optional)</small></span><input name="student_no" maxlength="40" value="${esc(s ? s.student_no : "")}"></label>
          <label class="field"><span>Date of birth <small>(optional)</small></span><input name="dob" type="date" value="${esc(s ? s.dob : "")}"></label></div>
        <div class="grid2"><div class="field"><span>Classes <label class="check" style="float:right;font-weight:400"><input type="checkbox" id="allGrades"> show all grades</label></span><div class="picker" id="clsPick">${cls.map((c) => `<label class="pick" data-g="${c.grade}"><input type="checkbox" value="${c.id}" ${inClass.has(c.id) ? "checked" : ""}><div class="grow"><b>${esc(c.name)}</b><span>${M.grade(c.grade)} · ${esc(c.teacher_name || "No teacher")}</span></div></label>`).join("") || '<p class="muted" style="padding:10px">No classes yet.</p>'}</div></div>
          <div class="field"><span>Family logins</span><div class="picker" id="famPick">${parents.map((p) => `<label class="pick"><input type="checkbox" value="${p.id}" ${fams.has(p.id) ? "checked" : ""}>${M.avatar(p.display_name, "parent", "sm")}<div class="grow"><b>${esc(p.display_name)}</b><span>${(p.children || []).map((c) => esc(c.first_name)).join(", ") || "No children yet"}</span></div></label>`).join("") || '<p class="muted" style="padding:10px">No family logins yet. You can add one after enrolling.</p>'}</div></div></div>
        <label class="field"><span>Staff notes <small>(visible to teachers and admins only)</small></span><textarea name="notes" maxlength="2000" placeholder="Allergies, learning support, pickup arrangements…">${esc(s ? s.notes : "")}</textarea></label>
      </form>`,
      actions: [{ label: "Cancel" }, { label: s ? "Save" : "Enroll student", cls: "aurora", onClick: async (c) => {
        const f = M.formData($("#stForm", c.el));
        if (!f.first_name.trim()) throw new Error("Add a first name.");
        const body = { first_name: f.first_name, last_name: f.last_name, grade: +f.grade, student_no: f.student_no, dob: f.dob, notes: f.notes,
          class_ids: $$("#clsPick input:checked", c.el).map((i) => +i.value), guardian_ids: $$("#famPick input:checked", c.el).map((i) => +i.value) };
        if (s) await api(`/api/admin/students/${s.id}`, { method: "PATCH", body });
        else {
          const r = await api("/api/admin/students", { method: "POST", body });
          if (!body.guardian_ids.length) {
            c.close(); bust("students");
            if (await M.confirm(`${f.first_name} is enrolled`, "Would you like to create a family login for them now?", "Add family login")) userModal("parent", null, [r.id]);
            else render();
            return;
          }
        }
        c.close(); bust("students"); M.toast(s ? "Saved" : "Student enrolled"); render();
      } }],
    });
    const filter = () => {
      const g = $("#stGrade", m.el).value, all = $("#allGrades", m.el).checked;
      $$("#clsPick .pick", m.el).forEach((p) => (p.style.display = all || p.dataset.g === g || p.querySelector("input").checked ? "" : "none"));
    };
    $("#stGrade", m.el).onchange = filter; $("#allGrades", m.el).onchange = filter; filter();
  }

  async function classModal(c = null) {
    const [teachers, studs] = await Promise.all([api("/api/admin/users?role=teacher"), api("/api/admin/students")]);
    const inClass = new Set(c ? studs.filter((s) => s.class_ids.includes(c.id)).map((s) => s.id) : []);
    const m = M.modal({
      title: c ? `Edit ${c.name}` : "Create a class", wide: true,
      body: `<form class="stack" id="cForm">
        <div class="grid3"><label class="field"><span>Class name</span><input name="name" required maxlength="100" value="${esc(c ? c.name : "")}" placeholder="e.g. Grade 5 Science"></label>
          <label class="field"><span>Subject</span><input name="subject" maxlength="60" value="${esc(c ? c.subject : "")}" placeholder="e.g. Science"></label>
          <label class="field"><span>Grade</span><select name="grade" id="cGrade">${Array.from({ length: 13 }, (_, g) => `<option value="${g}" ${c && c.grade === g ? "selected" : ""}>${M.grade(g)}</option>`).join("")}</select></label></div>
        <div class="grid3"><label class="field"><span>Teacher</span><select name="teacher_id"><option value="">— None yet —</option>${teachers.filter((t) => t.active).map((t) => `<option value="${t.id}" ${c && c.teacher_id === t.id ? "selected" : ""}>${esc(t.display_name)}</option>`).join("")}</select></label>
          <label class="field"><span>Room</span><input name="room" maxlength="40" value="${esc(c ? c.room : "")}"></label>
          <label class="field"><span>Schedule</span><input name="schedule" maxlength="80" value="${esc(c ? c.schedule : "")}" placeholder="e.g. Mon · Wed · Fri — Period 2"></label></div>
        <div class="field"><span>Students <label class="check" style="float:right;font-weight:400"><input type="checkbox" id="cAll"> show all grades</label></span>
          <div class="picker" id="cPick">${studs.map((s) => `<label class="pick" data-g="${s.grade}"><input type="checkbox" value="${s.id}" ${inClass.has(s.id) ? "checked" : ""}>${M.avatar(s.first_name + " " + s.last_name, "student", "sm")}<div class="grow"><b>${esc(s.first_name)} ${esc(s.last_name)}</b><span>${M.grade(s.grade)}</span></div></label>`).join("") || '<p class="muted" style="padding:10px">No students yet. Enroll students first, or add them later.</p>'}</div></div>
      </form>`,
      actions: [
        ...(c ? [{ label: `${icon("trash")} Delete`, cls: "danger", onClick: async (x) => {
          if (!(await M.confirm(`Delete ${c.name}?`, "Its assignments, grades, attendance and class posts are removed. Students stay enrolled in the school.", "Delete class", true))) return;
          await api(`/api/admin/classes/${c.id}`, { method: "DELETE" }); x.close(); bust("classes"); M.toast("Class deleted"); location.hash = "#/classes"; render();
        } }] : []),
        { label: "Cancel" },
        { label: c ? "Save" : "Create class", cls: "aurora", onClick: async (x) => {
          const f = M.formData($("#cForm", x.el));
          if (!f.name.trim()) throw new Error("Name the class.");
          const body = { name: f.name, subject: f.subject, grade: +f.grade, teacher_id: f.teacher_id ? +f.teacher_id : null, room: f.room, schedule: f.schedule, student_ids: $$("#cPick input:checked", x.el).map((i) => +i.value) };
          if (c) await api(`/api/admin/classes/${c.id}`, { method: "PATCH", body }); else await api("/api/admin/classes", { method: "POST", body });
          x.close(); bust("classes", "contacts"); M.toast(c ? "Saved" : "Class created"); render();
        } },
      ],
    });
    const filter = () => {
      const g = $("#cGrade", m.el).value, all = $("#cAll", m.el).checked;
      $$("#cPick .pick", m.el).forEach((p) => (p.style.display = all || p.dataset.g === g || p.querySelector("input").checked ? "" : "none"));
    };
    $("#cGrade", m.el).onchange = filter; $("#cAll", m.el).onchange = filter; filter();
  }

  /* ───────────────────────── ADMIN: SCHOOL ───────────────────────── */
  async function school() {
    setHead("School settings", "How your school appears to everyone on Meridian");
    const s = S.school;
    const zones = (Intl.supportedValuesOf && Intl.supportedValuesOf("timeZone")) || [s.timezone];
    V.innerHTML = `<div class="cols"><form class="card stack" id="schoolForm">
        <div class="card-head" style="margin:0"><h2>${icon("school")}School profile</h2></div>
        <label class="field"><span>School name</span><input name="name" required maxlength="120" value="${esc(s.name)}"></label>
        <label class="field"><span>Motto or welcome line</span><input name="motto" maxlength="200" value="${esc(s.motto)}"></label>
        <div class="grid2"><label class="field"><span>Country</span><input name="country" maxlength="80" value="${esc(s.country)}"></label><label class="field"><span>City</span><input name="city" maxlength="80" value="${esc(s.city)}"></label></div>
        <div class="grid2"><label class="field"><span>Time zone</span><select name="timezone">${zones.map((z) => `<option value="${z}" ${z === s.timezone ? "selected" : ""}>${z.replace(/_/g, " ")}</option>`).join("")}</select></label>
          <label class="field"><span>Main language</span><select name="language">${M.langOptions(s.language)}</select></label></div>
        <div class="grid2"><label class="field"><span>Quiet hours start</span><input name="quiet_start" type="time" value="${esc(s.quiet_start)}"></label><label class="field"><span>Quiet hours end</span><input name="quiet_end" type="time" value="${esc(s.quiet_end)}"></label></div>
        <small class="muted">During quiet hours, everyone writing a message sees a gentle reminder that replies may come in the morning.</small>
        <label class="check"><input type="checkbox" name="copy_guardians" ${s.copy_guardians ? "checked" : ""}> Automatically include families in conversations between staff and students (grades 6–12)</label>
        <div><button class="btn aurora">Save settings</button></div></form>
      <div class="card"><div class="card-head"><h2>${icon("shield")}Sign-in link</h2></div><p class="muted" style="margin-bottom:14px">Share one link with your whole community. Families, students, teachers and admins all sign in on the same page, and Meridian opens the right portal for each account.</p>
        <dl class="kv"><div><dt>Everyone</dt><dd class="mono">${esc(location.origin)}/login</dd></div></dl></div></div>`;
    $("#schoolForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await api("/api/admin/school", { method: "PATCH", body: M.formData(e.target) }); await loadMe(); M.toast("School settings saved"); render(); }
      catch (err) { M.toast(err.message, true); }
    });
  }

  /* ───────────────────────── ACCOUNT ───────────────────────── */
  async function account() {
    setHead("Account", `${ROLE_LABEL[role()]} · @${S.me.username}`);
    const me = S.me;
    V.innerHTML = `<div class="cols even">
      <form class="card stack" id="profForm"><div class="card-head" style="margin:0"><h2>${icon("user")}Your profile</h2></div>
        <label class="field"><span>Name</span><input name="display_name" required maxlength="80" value="${esc(me.display_name)}"></label>
        <div class="grid2"><label class="field"><span>Email</span><input name="email" type="email" maxlength="120" value="${esc(me.email)}"></label><label class="field"><span>Phone</span><input name="phone" maxlength="40" value="${esc(me.phone)}"></label></div>
        <label class="field"><span>Preferred language</span><select name="language">${M.langOptions(me.language)}</select><small>${role() === "parent" ? "Your children's teachers see this, so they know when to bring in an interpreter or translate." : "Shown to families and colleagues you message."}</small></label>
        <div><button class="btn aurora">Save profile</button></div></form>
      <form class="card stack" id="pwForm"><div class="card-head" style="margin:0"><h2>${icon("key")}Change password</h2></div>
        <label class="field"><span>Current password</span><input name="current" type="password" required autocomplete="current-password"></label>
        <label class="field"><span>New password</span><input name="new" type="password" required minlength="10" autocomplete="new-password"><small>At least 10 characters. Changing it signs you out on other devices.</small></label>
        <label class="field"><span>Confirm new password</span><input name="confirm" type="password" required minlength="10" autocomplete="new-password"></label>
        <div><button class="btn aurora">Update password</button></div></form></div>`;
    $("#profForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await api("/api/me", { method: "PATCH", body: M.formData(e.target) }); await loadMe(); M.toast("Profile saved"); render(); } catch (err) { M.toast(err.message, true); }
    });
    $("#pwForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = M.formData(e.target);
      if (f.new !== f.confirm) return M.toast("The new passwords don't match.", true);
      try { await api("/api/me/password", { method: "POST", body: { current: f.current, new: f.new } }); e.target.reset(); M.toast("Password updated"); } catch (err) { M.toast(err.message, true); }
    });
  }

  function forcePasswordChange() {
    const m = M.modal({
      title: "Choose your own password", sub: "You signed in with a temporary password from your school. Pick a new one only you know.",
      body: `<form class="stack" id="fpForm"><label class="field"><span>Temporary password</span><input name="current" type="password" required autocomplete="current-password"></label>
        <label class="field"><span>New password</span><input name="new" type="password" required minlength="10" autocomplete="new-password"><small>At least 10 characters.</small></label>
        <label class="field"><span>Confirm new password</span><input name="confirm" type="password" required minlength="10" autocomplete="new-password"></label></form>`,
      actions: [{ label: "Save my password", cls: "aurora", onClick: async (c) => {
        const f = M.formData($("#fpForm", c.el));
        if (f.new !== f.confirm) throw new Error("The new passwords don't match.");
        await api("/api/me/password", { method: "POST", body: { current: f.current, new: f.new } });
        S.me.must_change_pw = false; c.close(); M.toast("All set. Welcome to Meridian!");
      } }],
      onClose: () => { if (S.me.must_change_pw) setTimeout(forcePasswordChange, 50); },
    });
    $(".modal-x", m.el).remove();
  }

  boot().catch((e) => { if (e.message !== "Signed out") V.innerHTML = `<div class="card">${empty("alert", "Couldn't load Meridian", esc(e.message))}</div>`; });
})();
