/* Meridian — scroll choreography + the living globe on the landing page */
(function () {
  const { $, $$ } = M;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DPR = Math.min(2, devicePixelRatio || 1);

  $$("[data-logo]").forEach((el) => (el.innerHTML = M.logo(32)));
  $$("[data-icon]").forEach((el) => (el.innerHTML = M.icon(el.dataset.icon)));
  $("#year").textContent = new Date().getFullYear();
  $$("[data-tz]").forEach((el) => (el.textContent = M.tz().replace(/_/g, " ")));

  /* ── demo buttons: one click into the fictional demo school ── */
  $$("[data-demo]").forEach((b) =>
    b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        await M.api("/api/demo-login", { method: "POST", body: { role: b.dataset.demo } });
        location.href = "/app";
      } catch (_) {
        location.href = "/login";
      }
    })
  );

  /* ── marquee ── */
  $$(".marquee-row").forEach((row) => {
    const words = row.dataset.words.split(" · ");
    const html = words.map((w) => `<span>${M.esc(w)}</span>`).join("");
    row.innerHTML = html + html;
  });

  /* ── star field ── */
  const stars = $("#stars");
  if (stars) {
    const ctx = stars.getContext("2d");
    let pts = [];
    const size = () => {
      stars.width = stars.clientWidth * DPR; stars.height = stars.clientHeight * DPR;
      pts = Array.from({ length: Math.round((stars.clientWidth * stars.clientHeight) / 5200) }, () => ({
        x: Math.random() * stars.width, y: Math.random() * stars.height,
        r: (Math.random() * 1.1 + .2) * DPR, t: Math.random() * 6.28, s: .4 + Math.random() * 1.4,
      }));
    };
    size(); addEventListener("resize", size);
    const draw = (time) => {
      ctx.clearRect(0, 0, stars.width, stars.height);
      for (const p of pts) {
        const a = .25 + .55 * (0.5 + 0.5 * Math.sin(p.t + time * 0.001 * p.s));
        ctx.fillStyle = `rgba(220,225,255,${a})`;
        ctx.fillRect(p.x, p.y, p.r, p.r);
      }
      if (!reduced) requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }

  /* ── the globe: a dotted world, with messages arcing between schools and homes ── */
  // Rough continents as lat/lon ellipses: [lat, lon, radiusLat, radiusLon]
  const LAND = [
    [48, -100, 20, 30], [62, -112, 10, 32], [64, -152, 6, 14], [33, -95, 10, 18], [18, -97, 6, 9], [10, -84, 5, 5],
    [72, -42, 10, 16], [-12, -58, 20, 15], [-32, -64, 12, 8], [-46, -70, 8, 4],
    [50, 12, 9, 18], [62, 18, 7, 10], [54, -3, 4, 3], [40, -4, 4, 6], [42, 13, 4, 4],
    [10, 18, 16, 24], [-6, 26, 14, 14], [-22, 25, 10, 11], [28, 12, 8, 18], [-20, 47, 6, 3],
    [55, 90, 16, 50], [40, 70, 10, 20], [24, 46, 8, 9], [21, 79, 9, 8], [33, 112, 11, 14], [14, 102, 8, 7],
    [-2, 114, 4, 14], [36, 138, 5, 4], [62, 140, 10, 24], [-25, 134, 10, 16], [-41, 173, 4, 3], [7, 124, 5, 3],
  ];
  const isLand = (lat, lon) => LAND.some(([a, b, ra, rb]) => ((lat - a) / ra) ** 2 + ((lon - b) / rb) ** 2 < 1);
  const CITIES = [
    ["Lisbon", 38.7, -9.1, "Europe/Lisbon"], ["Lagos", 6.5, 3.4, "Africa/Lagos"], ["Mumbai", 19, 72.8, "Asia/Kolkata"],
    ["Tokyo", 35.7, 139.7, "Asia/Tokyo"], ["São Paulo", -23.5, -46.6, "America/Sao_Paulo"], ["New York", 40.7, -74, "America/New_York"],
    ["Sydney", -33.9, 151.2, "Australia/Sydney"], ["Nairobi", -1.3, 36.8, "Africa/Nairobi"], ["Mexico City", 19.4, -99.1, "America/Mexico_City"],
    ["Seoul", 37.6, 127, "Asia/Seoul"], ["Cairo", 30, 31.2, "Africa/Cairo"], ["Berlin", 52.5, 13.4, "Europe/Berlin"],
    ["Toronto", 43.7, -79.4, "America/Toronto"], ["Jakarta", -6.2, 106.8, "Asia/Jakarta"], ["Dubai", 25.2, 55.3, "Asia/Dubai"],
    ["Cape Town", -33.9, 18.4, "Africa/Johannesburg"], ["Singapore", 1.35, 103.8, "Asia/Singapore"], ["Istanbul", 41, 29, "Europe/Istanbul"],
    ["Buenos Aires", -34.6, -58.4, "America/Argentina/Buenos_Aires"], ["Manila", 14.6, 121, "Asia/Manila"], ["Vancouver", 49.3, -123.1, "America/Vancouver"],
  ];
  const PINGS = [
    ["A", "#5de4ff", "Attendance notice sent"], ["M", "#9b8cff", "New message from a teacher"], ["G", "#ff7ad9", "Grade posted · Algebra quiz"],
    ["C", "#ffc56b", "Conference booked"], ["✓", "#b6f36a", "Permission slip acknowledged"], ["R", "#5de4ff", "Message read by family"],
    ["P", "#9b8cff", "Class post · Science fair"], ["✓", "#b6f36a", "Reply from a parent"], ["S", "#b6f36a", "Student asked a question"],
  ];
  const vec = (lat, lon, r = 1) => {
    const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
    return [r * Math.cos(la) * Math.sin(lo), r * Math.sin(la), r * Math.cos(la) * Math.cos(lo)];
  };

  function Globe(canvas, { cards = null, density = 2.3, speed = 1 } = {}) {
    const ctx = canvas.getContext("2d");
    const dots = [];
    for (let lat = -58; lat <= 80; lat += density) {
      const step = density / Math.max(.25, Math.cos((lat * Math.PI) / 180));
      for (let lon = -180; lon < 180; lon += step) {
        if (isLand(lat, lon)) dots.push(vec(lat, lon));
      }
    }
    const grid = [];
    for (let lat = -60; lat <= 60; lat += 30) for (let lon = -180; lon < 180; lon += 3) grid.push(vec(lat, lon));
    for (let lon = -180; lon < 180; lon += 30) for (let lat = -84; lat <= 84; lat += 3) grid.push(vec(lat, lon));

    let W = 0, R = 0, rot = 0.6, extra = 0, visible = true, last = performance.now();
    const tilt = -0.32;
    const arcs = [];
    const size = () => { W = canvas.clientWidth * DPR; canvas.width = canvas.height = W; R = W * 0.36; };
    size(); addEventListener("resize", size);
    new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);

    const project = ([x, y, z]) => {
      const a = rot + extra;
      const x1 = x * Math.cos(a) + z * Math.sin(a), z1 = -x * Math.sin(a) + z * Math.cos(a);
      const y2 = y * Math.cos(tilt) - z1 * Math.sin(tilt), z2 = y * Math.sin(tilt) + z1 * Math.cos(tilt);
      return [W / 2 + x1 * R, W / 2 - y2 * R, z2];
    };

    const spawn = () => {
      const a = CITIES[Math.floor(Math.random() * CITIES.length)];
      let b = a; while (b === a) b = CITIES[Math.floor(Math.random() * CITIES.length)];
      const pa = vec(a[1], a[2]), pb = vec(b[1], b[2]);
      const dot = clamp(pa[0] * pb[0] + pa[1] * pb[1] + pa[2] * pb[2], -1, 1);
      const om = Math.acos(dot);
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const t = i / 48, s = Math.sin(om) || 1;
        const k1 = Math.sin((1 - t) * om) / s, k2 = Math.sin(t * om) / s;
        const h = 1 + Math.sin(Math.PI * t) * (0.12 + om * 0.12);
        pts.push([(pa[0] * k1 + pb[0] * k2) * h, (pa[1] * k1 + pb[1] * k2) * h, (pa[2] * k1 + pb[2] * k2) * h]);
      }
      const ping = PINGS[Math.floor(Math.random() * PINGS.length)];
      const c = ping[1];
      arcs.push({ pts, born: performance.now(), life: 3400, color: c, from: a, to: b, ping, carded: false });
      if (arcs.length > 9) arcs.shift();
    };

    const showCard = (arc) => {
      if (!cards) return;
      const [x, y, z] = project(vec(arc.to[1], arc.to[2]));
      if (z < 0.05) return;
      const t = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: arc.to[3] });
      const el = document.createElement("div");
      el.className = "ping";
      el.style.setProperty("--c", arc.ping[1]);
      const px = (x / W) * 100, py = (y / W) * 100;
      el.style.left = `${clamp(px + (px > 50 ? -4 : 4), 2, 70)}%`;
      el.style.top = `${clamp(py - 6, 4, 90)}%`;
      if (px > 50) { el.style.left = "auto"; el.style.right = `${clamp(100 - px + 4, 2, 70)}%`; }
      el.innerHTML = `<i>${arc.ping[0]}</i><div><b>${arc.ping[2]}</b><span>${M.esc(arc.to[0])} · ${t} local</span></div>`;
      cards.appendChild(el);
      setTimeout(() => el.remove(), 4700);
      while (cards.children.length > 3) cards.firstChild.remove();
    };

    let nextSpawn = 0;
    const frame = (now) => {
      requestAnimationFrame(frame);
      if (!visible) { last = now; return; }
      const dt = Math.min(64, now - last); last = now;
      if (!reduced) rot += dt * 0.00009 * speed;
      ctx.clearRect(0, 0, W, W);

      // atmosphere
      const g = ctx.createRadialGradient(W / 2, W / 2, R * 0.85, W / 2, W / 2, R * 1.32);
      g.addColorStop(0, "rgba(155,140,255,0.16)"); g.addColorStop(0.45, "rgba(93,228,255,0.06)"); g.addColorStop(1, "rgba(93,228,255,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(W / 2, W / 2, R * 1.32, 0, 6.283); ctx.fill();
      const body = ctx.createRadialGradient(W * 0.42, W * 0.38, R * 0.1, W / 2, W / 2, R);
      body.addColorStop(0, "rgba(40,46,80,0.55)"); body.addColorStop(1, "rgba(8,10,20,0.9)");
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(W / 2, W / 2, R, 0, 6.283); ctx.fill();
      ctx.strokeStyle = "rgba(155,140,255,0.35)"; ctx.lineWidth = 1 * DPR; ctx.stroke();

      // lat/lon grid
      for (const p of grid) {
        const [x, y, z] = project(p);
        if (z < 0) continue;
        ctx.fillStyle = `rgba(150,160,255,${0.05 + z * 0.12})`;
        ctx.fillRect(x, y, 1.1 * DPR, 1.1 * DPR);
      }
      // land
      const ds = 1.7 * DPR;
      for (const p of dots) {
        const [x, y, z] = project(p);
        if (z < -0.1) continue;
        const a = clamp(0.15 + z * 0.85, 0.06, 1);
        ctx.fillStyle = z > 0.55 ? `rgba(160,236,255,${a})` : `rgba(155,140,255,${a})`;
        ctx.fillRect(x - ds / 2, y - ds / 2, ds, ds);
      }
      // cities
      for (const c of CITIES) {
        const [x, y, z] = project(vec(c[1], c[2]));
        if (z < 0) continue;
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.003 + c[1]);
        ctx.fillStyle = `rgba(182,243,106,${0.5 + z * 0.5})`;
        ctx.beginPath(); ctx.arc(x, y, (1.8 + pulse) * DPR, 0, 6.283); ctx.fill();
      }
      // arcs
      if (now > nextSpawn) { spawn(); nextSpawn = now + 900 + Math.random() * 900; }
      ctx.lineCap = "round";
      for (const arc of arcs) {
        const t = (now - arc.born) / arc.life;
        if (t > 1.25) continue;
        const head = clamp(t * 1.4, 0, 1), tail = clamp(t * 1.4 - 0.45, 0, 1);
        const n = arc.pts.length - 1;
        const P = arc.pts.map(project);
        for (let i = Math.floor(tail * n); i < Math.floor(head * n); i++) {
          const [x1, y1, z1] = P[i], [x2, y2, z2] = P[i + 1];
          const vis = Math.min(z1, z2) > -0.05 ? 1 : 0.18;
          const fade = (i / n - tail) / Math.max(0.01, head - tail);
          ctx.strokeStyle = hexA(arc.color, (0.15 + 0.85 * fade) * vis * (t > 1 ? (1.25 - t) * 4 : 1));
          ctx.lineWidth = (1 + fade * 1.6) * DPR;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        }
        if (head > 0 && head < 1) {
          const [hx, hy, hz] = P[Math.floor(head * n)];
          if (hz > -0.05) {
            const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 10 * DPR);
            hg.addColorStop(0, hexA(arc.color, 0.95)); hg.addColorStop(1, hexA(arc.color, 0));
            ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(hx, hy, 10 * DPR, 0, 6.283); ctx.fill();
          }
        }
        if (head >= 1 && !arc.carded) {
          arc.carded = true; showCard(arc);
        }
        if (head >= 1 && t < 1.25) {
          const [ex, ey, ez] = P[n];
          if (ez > 0) {
            const k = (t - 1 / 1.4) * 3;
            ctx.strokeStyle = hexA(arc.color, clamp(1 - k, 0, 1));
            ctx.lineWidth = 1.5 * DPR;
            ctx.beginPath(); ctx.arc(ex, ey, (4 + k * 22) * DPR, 0, 6.283); ctx.stroke();
          }
        }
      }
    };
    requestAnimationFrame(frame);
    return { setExtra: (v) => (extra = v) };
  }
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${clamp(a, 0, 1).toFixed(3)})`;
  }

  const heroGlobe = $("#globe") ? Globe($("#globe"), { cards: $("#pingCards") }) : null;
  if ($("#ctaGlobe")) Globe($("#ctaGlobe"), { density: 2.8, speed: 1.6 });

  /* ── manifesto words (*word* = highlighted) ── */
  const man = $("#manifestoText");
  const raw = man.textContent.trim();
  man.innerHTML = raw.split(/\s+/).map((w) => {
    const hl = /^\*.*\*[.,—]?$/.test(w);
    const clean = w.replace(/\*/g, "");
    return `<span class="w${hl ? " hl" : ""}">${M.esc(clean)}</span>`;
  }).join(" ");
  const words = $$(".w", man);

  /* ── scroll scenes ── */
  const scenes = $$("[data-scene]");
  const nav = $("#topnav"), line = $("#progressLine"), cue = $("#scrollCue");
  const signals = $$("#signalsList li"), arts = $$("#signalsStage .art"), sBar = $("#signalsBar");
  const track = $("#dayTrack");
  const gBig = $("#gradeBig"), gSmall = $("#gradeSmall"), gArc = $("#gradesArc"), bands = $$("#bands .band");
  const device = $("#device"), screens = $$(".dscreen"), tabs = $$("#roleTabs span");
  let lastGrade = -1, lastSignal = -1;

  const progress = (el) => {
    const r = el.getBoundingClientRect();
    return clamp(-r.top / Math.max(1, r.height - innerHeight));
  };

  function onScroll() {
    const y = scrollY;
    nav.classList.toggle("solid", y > 40);
    line.style.transform = `scaleX(${clamp(y / (document.documentElement.scrollHeight - innerHeight))})`;
    for (const s of scenes) {
      const r = s.getBoundingClientRect();
      if (r.bottom < -50 || r.top > innerHeight + 50) continue;
      const p = progress(s);
      switch (s.dataset.scene) {
        case "hero":
          s.style.setProperty("--p", p.toFixed(4));
          cue.classList.toggle("gone", p > 0.15);
          heroGlobe && heroGlobe.setExtra(p * 2.4);
          break;
        case "manifesto": {
          const n = Math.round(clamp(p * 1.3) * words.length);
          words.forEach((w, i) => w.classList.toggle("on", i < n));
          break;
        }
        case "signals": {
          const i = Math.min(3, Math.floor(p * 4));
          if (i !== lastSignal) {
            lastSignal = i;
            signals.forEach((li, k) => li.classList.toggle("active", k === i));
            arts.forEach((a, k) => a.classList.toggle("on", k === i));
          }
          sBar.style.transform = `scaleX(${p})`;
          break;
        }
        case "day": {
          const max = track.scrollWidth - innerWidth;
          track.style.transform = `translate3d(${-max * clamp(p * 1.08 - 0.04)}px,0,0)`;
          break;
        }
        case "grades": {
          const g = Math.min(12, Math.floor(p * 13));
          gArc.style.strokeDashoffset = String(1 - p);
          if (g !== lastGrade) {
            lastGrade = g;
            gBig.textContent = g === 0 ? "K" : g;
            gSmall.textContent = g === 0 ? "Kindergarten" : g === 12 ? "Graduation year" : `Grade ${g}`;
            gBig.classList.add("bump"); setTimeout(() => gBig.classList.remove("bump"), 180);
            bands.forEach((b) => b.classList.toggle("on", g >= +b.dataset.from && g <= +b.dataset.to));
          }
          break;
        }
        case "showcase": {
          device.style.setProperty("--p", clamp(p * 1.6).toFixed(4));
          const i = Math.min(screens.length - 1, Math.floor(p * screens.length));
          screens.forEach((sc, k) => sc.classList.toggle("on", k === i));
          tabs.forEach((t, k) => t.classList.toggle("on", k === i));
          break;
        }
      }
    }
  }
  let ticking = false;
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { onScroll(); ticking = false; }); } }, { passive: true });
  addEventListener("resize", onScroll);
  onScroll();

  /* ── reveal on view ── */
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), { threshold: 0.15 });
  $$(".reveal").forEach((el) => io.observe(el));
})();
