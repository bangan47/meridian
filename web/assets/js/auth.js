/* Meridian — sign-in and school sign-up pages */
(function () {
  const { $, $$ } = M;
  $$("[data-logo]").forEach((el) => (el.innerHTML = M.logo(32)));
  $$("[data-logo-lg]").forEach((el) => (el.innerHTML = M.logo(120)));

  $$("[data-toggle]").forEach((b) =>
    b.addEventListener("click", () => {
      const input = b.previousElementSibling;
      input.type = input.type === "password" ? "text" : "password";
      b.textContent = input.type === "password" ? "Show" : "Hide";
    })
  );

  /* ── sign in ── */
  const login = $("#loginForm");
  if (login) {
    // One login for every role: the account itself decides which portal /app shows.
    login.addEventListener("submit", async (e) => {
      e.preventDefault();
      const go = $("#go"), err = $("#err");
      err.textContent = ""; go.disabled = true; go.textContent = "Signing in…";
      try {
        const f = new FormData(login);
        await M.api("/api/login", { method: "POST", body: { username: f.get("username").trim(), password: f.get("password") } });
        location.href = "/app";
      } catch (ex) {
        err.textContent = ex.message; go.disabled = false; go.textContent = "Sign in";
      }
    });

    M.api("/api/config").then((cfg) => {
      if (!cfg.signup) $("#signupLink").classList.add("hidden");
      if (!cfg.demo) return;
      $("#demo").classList.remove("hidden");
      const names = { parent: "Parent", student: "Student", teacher: "Teacher", admin: "Administrator" };
      $("#demoCreds").innerHTML =
        Object.entries(cfg.demo_accounts).map(([r, u]) => `<span>${names[r]}: <b>${M.esc(u)}</b></span>`).join("") +
        `<span>Password: <b>${M.esc(cfg.demo_password)}</b></span>`;
      $$("[data-demo]").forEach((b) =>
        b.addEventListener("click", async () => {
          b.disabled = true;
          try {
            await M.api("/api/demo-login", { method: "POST", body: { role: b.dataset.demo } });
            location.href = "/app";
          } catch (ex) { M.toast(ex.message, true); b.disabled = false; }
        })
      );
    }).catch(() => {});
  }

  /* ── create a school ── */
  const reg = $("#registerForm");
  if (reg) {
    const here = M.tz();
    const zones = (Intl.supportedValuesOf && Intl.supportedValuesOf("timeZone")) || [here, "UTC"];
    $("#tzSelect").innerHTML = zones.map((z) => `<option value="${z}" ${z === here ? "selected" : ""}>${z.replace(/_/g, " ")}</option>`).join("");
    $("#langSelect").innerHTML = M.langOptions("English");
    const countries = ["Argentina", "Australia", "Bangladesh", "Brazil", "Canada", "Chile", "China", "Colombia", "Egypt", "Ethiopia",
      "France", "Germany", "Ghana", "India", "Indonesia", "Ireland", "Italy", "Japan", "Kenya", "Malaysia", "Mexico", "Morocco",
      "Netherlands", "New Zealand", "Nigeria", "Pakistan", "Peru", "Philippines", "Poland", "Portugal", "Saudi Arabia", "Singapore",
      "South Africa", "South Korea", "Spain", "Sweden", "Switzerland", "Tanzania", "Thailand", "Turkey", "Uganda", "Ukraine",
      "United Arab Emirates", "United Kingdom", "United States", "Vietnam"];
    $("#countries").innerHTML = countries.map((c) => `<option value="${c}">`).join("");

    reg.addEventListener("submit", async (e) => {
      e.preventDefault();
      const go = $("#go"), err = $("#err");
      const d = Object.fromEntries(new FormData(reg));
      err.textContent = "";
      if (d.password !== d.confirm) { err.textContent = "The two passwords don't match."; return; }
      delete d.confirm;
      go.disabled = true; go.textContent = "Creating your school…";
      try {
        await M.api("/api/register-school", { method: "POST", body: d });
        location.href = "/app#/home?welcome=1";
      } catch (ex) {
        err.textContent = ex.message; go.disabled = false; go.textContent = "Create school & sign in";
      }
    });
  }
})();
