(function () {
  const api = window.PanchayatAPI;
  const i18n = window.PanchayatI18n;

  const state = {
    user: null,
    permissions: {},
    modules: [],
    fields: {},
    villages: [],
    publicSummary: null,
    streetlightSurvey: [],
    streetlightTotals: { working: 0, not_working: 0, new_required: 0 },
    siteSettings: {},
    portalSchemes: [],
    allSchemes: [],
    estimations: [],
    relatedEstIssues: [],
    stats: null,
    recentActivity: [],
    view: "home",
    selectedVillage: null,
    selectedModule: null,
    villageModuleCounts: {},
    currentRecords: [],
    filteredRecords: [],
    editingRecord: null,
    users: [],
    pendingAction: null
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  function formatINR(num) {
    return "₹" + Number(num || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function roleLabel(role) {
    const map = {
      super_admin: i18n.t("roleSuperAdmin"),
      admin: i18n.t("roleAdmin"),
      secretary: i18n.t("roleSecretary"),
      staff: i18n.t("roleStaff"),
      citizen: i18n.t("roleCitizen")
    };
    return map[role] || role;
  }

  function modInfo(m) {
    return i18n.tModule(m.id, m.title, m.desc);
  }

  function formatDateTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function showToast(message, type = "success") {
    const container = $("toastContainer");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.classList.add("fade-out");
      setTimeout(() => toast.remove(), 250);
    }, 3400);
  }

  function statusBadgeClass(value) {
    const v = String(value || "").toLowerCase();
    if (!v) return "neutral";
    if (/(resolved|working|approved|sanctioned|credited|completed|verified|active|fixed|closed|benefit received)/.test(v)) return "ok";
    if (/(not working|repair|rejected|issue|no house|not eligible|critical)/.test(v)) return "danger";
    if (/(pending|progress|under|submitted|applied|assessment|documents|query|referred|new|open|investigating|draft|estimated)/.test(v)) return "warn";
    return "neutral";
  }

  function setActiveNav(navId) {
    document.querySelectorAll(".nav button").forEach((b) => b.classList.remove("active"));
    const el = $(navId);
    if (el) el.classList.add("active");
  }

  // ==================== CMS & HEADER STATE ====================

  async function loadPublicCms() {
    try {
      const res = await api.publicCms();
      state.siteSettings = res.settings || {};
      state.portalSchemes = res.portalSchemes || [];
      applySiteSettings();
      renderWelfareLinks();
    } catch {}
  }

  function applySiteSettings() {
    const s = state.siteSettings || {};
    const bannerText = (s.announcement_banner || "").trim();
    const annEl = $("dashAnnouncement");
    if (annEl) {
      if (bannerText) {
        annEl.textContent = "📢 " + bannerText;
        annEl.classList.remove("hidden");
      } else {
        annEl.classList.add("hidden");
      }
    }

    if (s.panchayat_name && $("bannerTitleNavy")) $("bannerTitleNavy").textContent = s.panchayat_name.toUpperCase();
    if (s.panchayat_subtitle && $("bannerTitleGreen")) $("bannerTitleGreen").textContent = s.panchayat_subtitle.toUpperCase();
    if (s.privacy_notice && $("dashPrivacyNotice")) $("dashPrivacyNotice").textContent = s.privacy_notice;
    if (s.footer_title && $("dashFooterTitle")) $("dashFooterTitle").textContent = s.footer_title;
    if (s.footer_sub && $("dashFooterSub")) $("dashFooterSub").textContent = s.footer_sub;
  }

  function renderWelfareLinks() {
    const schemes = state.portalSchemes || [];
    const html = schemes
      .map(
        (sc) => `
        <a class="welfare-link ${escapeHtml(sc.color_theme || "gsws")}" href="${escapeHtml(sc.portal_url || "#")}" target="_blank" rel="noopener">
          <span>${escapeHtml(sc.icon || "🏛️")}</span>
          <b>${escapeHtml(sc.name)}</b>
          <small>${escapeHtml(sc.short_desc || "")}</small>
        </a>`
      )
      .join("");
    if ($("dashWelfareLinks")) $("dashWelfareLinks").innerHTML = html;
  }

  function updateDynamicVillageCountLabels(count) {
    const n = count || state.villages.length || 22;
    const isTe = i18n.getLang() === "te";
    if ($("navVillagesLabel")) $("navVillagesLabel").textContent = isTe ? `గ్రామాలు (${n})` : `Villages (${n})`;
    if ($("bannerVillageCountPill")) $("bannerVillageCountPill").textContent = isTe ? `${n} గ్రామాల డాష్‌బోర్డ్` : `${n} Villages Dashboard`;
    if ($("villagesListTitle")) $("villagesListTitle").textContent = isTe ? `${n} గ్రామాల జాబితా` : `${n} Villages List`;
  }

  function updateAuthHeaderUI() {
    const isLoggedIn = Boolean(state.user);
    const isSuper = Boolean(state.permissions.isSuperAdmin);

    if (isLoggedIn) {
      $("topUserLabel").textContent = `${state.user.full_name} (${roleLabel(state.user.role)})`;
      $("topLogoutBtn").classList.remove("hidden");
      $("topLogoutSep").classList.remove("hidden");
    } else {
      $("topUserLabel").textContent = "Super Admin / Login";
      $("topLogoutBtn").classList.add("hidden");
      $("topLogoutSep").classList.add("hidden");
    }

    $("nav-super-entry").classList.toggle("hidden", isSuper);
    $("superAdminNavItems").classList.toggle("hidden", !isSuper);
  }

  // ==================== DATA LOADING ====================

  async function loadDashboardData() {
    if (state.user && api.getToken()) {
      const [metaRes, villagesRes, statsRes] = await Promise.all([
        api.getMeta(),
        api.getVillages(),
        api.getStats()
      ]);
      state.modules = metaRes.modules || [];
      state.fields = metaRes.fields || {};
      state.villages = villagesRes.villages || [];
      state.stats = statsRes.stats || {};
      state.recentActivity = statsRes.recentActivity || [];
      renderStatsFromOfficial();
      renderRecentActivity();
    } else {
      const pubRes = await api.publicOverview();
      state.villages = (pubRes.villages || []).map((v) => ({ ...v, total_records: 0, open_complaints: 0 }));
      state.publicSummary = pubRes.summary || {};
      renderStatsFromPublic();
      $("activityPanel")?.classList.add("hidden");
    }

    updateDynamicVillageCountLabels(state.villages.length);
    renderVillages();
    populatePublicVillageDropdown();
    await loadPublicCms();
  }

  function renderStatsFromPublic() {
    const s = state.publicSummary || {};
    $("stat-villages").textContent = s.villages ?? 22;
    $("stat-voters").textContent = s.voters ?? 0;
    $("stat-complaints").textContent = s.totalComplaints ?? 0;
    $("stat-complaints-hint").textContent = `(Pending: ${s.pendingComplaints ?? 0})`;
    $("stat-lights").textContent = s.streetLightsTotal ?? 183;
    $("stat-lights-hint").textContent = `(Working: ${s.streetLightsWorking ?? 27})`;
    $("stat-welfare").textContent = s.schemes ?? 0;
    $("stat-motors").textContent = s.motors ?? 0;
    $("stat-motors-hint").textContent = `(Working: ${s.motorsWorking ?? 0})`;
    $("stat-students").textContent = s.students ?? 0;
  }

  function renderStatsFromOfficial() {
    const s = state.stats || {};
    $("stat-villages").textContent = s.villages ?? 22;
    $("stat-voters").textContent = s.voters ?? 0;
    $("stat-complaints").textContent = s.complaints ?? 0;
    $("stat-complaints-hint").textContent = `(Pending: ${s.openComplaints ?? 0})`;
    $("stat-lights").textContent = s.lights ?? 183;
    $("stat-lights-hint").textContent = `(Working: ${s.workingLights ?? 27})`;
    $("stat-welfare").textContent = s.welfareTotal ?? 0;
    $("stat-motors").textContent = s.motors ?? 0;
    $("stat-motors-hint").textContent = `(Working: ${s.workingMotors ?? 0})`;
    $("stat-students").textContent = s.students ?? 0;
  }

  // Exact 4-column top-to-bottom layout matching reference mockup (Col1: 1-6, Col2: 7-12, Col3: 13-17, Col4: 18-22)
  function renderVillages() {
    const q = ($("villageSearch")?.value || "").trim().toLowerCase();
    const filtered = state.villages.filter((v) => v.name.toLowerCase().includes(q) || String(v.display_order).includes(q));

    if (!filtered.length) {
      $("villageGrid").innerHTML = `<div class="empty" style="grid-column:1/-1">No villages match "${escapeHtml(q)}".</div>`;
      return;
    }

    const numCols = 4;
    const cols = [[], [], [], []];
    const total = filtered.length;
    const baseSize = Math.floor(total / numCols);
    const remainder = total % numCols;
    let cursor = 0;
    for (let c = 0; c < numCols; c++) {
      const size = baseSize + (c < remainder ? 1 : 0);
      cols[c] = filtered.slice(cursor, cursor + size);
      cursor += size;
    }

    $("villageGrid").innerHTML = cols
      .map(
        (col) => `
        <div class="village-col">
          ${col
            .map(
              (v) => `
            <button class="village-row" onclick="openVillage(${v.id})">
              <span class="v-num">${v.display_order}</span>
              <span class="v-name" title="${escapeHtml(v.name)}">${escapeHtml(v.name)}</span>
              ${v.total_records > 0 ? `<span class="v-badge-mini">${v.total_records}</span>` : ""}
              <span class="v-arrow">›</span>
            </button>`
            )
            .join("")}
        </div>`
      )
      .join("");
  }

  function populatePublicVillageDropdown() {
    const select = $("pubVillage");
    if (!select) return;
    const current = select.value;
    select.innerHTML = state.villages
      .map((v) => `<option value="${v.id}">${v.display_order}. ${escapeHtml(v.name)}</option>`)
      .join("");
    if (current) select.value = current;
  }

  function renderRecentActivity() {
    const panel = $("activityPanel");
    if (!panel) return;
    if (!state.permissions.canViewAudit) {
      panel.classList.add("hidden");
      return;
    }
    panel.classList.remove("hidden");

    const listEl = $("activityList");
    if (!state.recentActivity.length) {
      listEl.innerHTML = `<div class="empty">No activity logged yet.</div>`;
      return;
    }

    listEl.innerHTML = state.recentActivity
      .map(
        (log) => `
        <div class="activity-item">
          <div>
            <span class="action-tag">${escapeHtml(log.action)}</span>
            <strong>${escapeHtml(log.summary)}</strong>
          </div>
          <small>${escapeHtml(log.user_name)} (${escapeHtml(roleLabel(log.user_role))}) • ${escapeHtml(formatDateTime(log.created_at))}</small>
        </div>`
      )
      .join("");
  }

  function hideAllSections() {
    ["home", "citizenSection", "villagePage", "globalModulePage", "reportsPage", "estimationsPage", "manageVillagesPage", "cmsPage", "usersPage"].forEach((id) => {
      const el = $(id);
      if (el) el.classList.add("hidden");
    });
  }

  async function showHome() {
    state.view = "home";
    state.selectedVillage = null;
    state.selectedModule = null;
    hideAllSections();
    $("home").classList.remove("hidden");
    setActiveNav("nav-home");
    try {
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function showVillageList() {
    await showHome();
    setActiveNav("nav-villages");
    $("villageDirectoryHead")?.scrollIntoView({ behavior: "smooth" });
  }

  // ==================== PUBLIC CITIZEN GRIEVANCE SECTION ====================

  function openCitizenSection() {
    state.view = "citizen";
    hideAllSections();
    $("citizenSection").classList.remove("hidden");
    setActiveNav("nav-citizen");
    populatePublicVillageDropdown();
  }

  async function handlePublicComplaintSubmit(e) {
    e.preventDefault();
    const errEl = $("pubFormError");
    const receiptEl = $("pubReceipt");
    const btn = $("pubSubmitBtn");
    errEl.classList.add("hidden");
    receiptEl.classList.add("hidden");
    btn.disabled = true;

    const payload = Object.fromEntries(new FormData(e.target).entries());
    payload.villageId = Number(payload.villageId);

    try {
      const res = await api.submitPublicComplaint(payload);
      e.target.reset();
      const code = res.trackingCode;
      receiptEl.innerHTML = `
        <div class="receipt-title">✅ ${escapeHtml(i18n.t("trackingSuccessHead"))}</div>
        <div class="receipt-sub">${escapeHtml(i18n.t("trackingSuccessNote"))}</div>
        <div class="receipt-code-row">
          <code class="tracking-code">${escapeHtml(code)}</code>
          <button type="button" class="btn secondary sm" onclick="quickTrackCode('${escapeHtml(code)}')">${escapeHtml(i18n.t("btnTrackNow"))}</button>
        </div>`;
      receiptEl.classList.remove("hidden");
      showToast(`Complaint registered: ${code}`);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  }

  async function quickTrackCode(code) {
    $("trackCodeInput").value = code;
    await runTrackComplaint(code);
  }

  async function handleTrackSubmit(e) {
    e.preventDefault();
    const code = $("trackCodeInput").value.trim();
    if (!code) return;
    await runTrackComplaint(code);
  }

  async function runTrackComplaint(code) {
    const errEl = $("trackError");
    const resEl = $("trackResult");
    const btn = $("trackSubmitBtn");
    errEl.classList.add("hidden");
    resEl.classList.add("hidden");
    btn.disabled = true;

    try {
      const res = await api.trackPublicComplaint(code);
      const c = res.complaint;
      const stepIdx = c.status === "Resolved" ? 3 : c.status === "In Progress" ? 2 : 1;

      resEl.innerHTML = `
        <div class="track-header">
          <code class="tracking-code">${escapeHtml(c.trackingCode)}</code>
          <span class="status-pill ${statusBadgeClass(c.status)}">${escapeHtml(c.status)}</span>
        </div>
        <div class="track-steps">
          <div class="t-step ${stepIdx >= 1 ? "done" : ""}"><span>1</span>Pending</div>
          <div class="t-step ${stepIdx >= 2 ? "done" : ""}"><span>2</span>In Progress</div>
          <div class="t-step ${stepIdx >= 3 ? "done" : ""}"><span>3</span>Resolved</div>
        </div>
        <div class="track-grid">
          <div><small>${escapeHtml(i18n.t("trackVillage"))}</small><b>${escapeHtml(c.villageName)}</b></div>
          <div><small>${escapeHtml(i18n.t("trackCategory"))}</small><b>${escapeHtml(c.category)}</b></div>
          <div><small>${escapeHtml(i18n.t("trackOfficer"))}</small><b>${escapeHtml(c.assignedOfficer)}</b></div>
          <div><small>${escapeHtml(i18n.t("trackSubmitted"))}</small><b>${escapeHtml(formatDateTime(c.createdAt))}</b></div>
          <div><small>${escapeHtml(i18n.t("trackUpdated"))}</small><b>${escapeHtml(formatDateTime(c.updatedAt))}</b></div>
        </div>
        <div class="track-details">${escapeHtml(c.details)}</div>`;
      resEl.classList.remove("hidden");
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  }

  // ==================== AUTH MODAL & GUARD ====================

  function requireLogin(actionFn, hintMessage = "Please sign in to access this management section.") {
    if (state.user && api.getToken()) {
      return true;
    }
    state.pendingAction = actionFn;
    openLoginModal(hintMessage);
    return false;
  }

  function handleTopAccountClick() {
    if (!state.user) {
      openLoginModal();
    } else if (state.permissions.isSuperAdmin) {
      openCmsPage();
    } else {
      showToast(`Signed in as ${state.user.full_name} (${roleLabel(state.user.role)})`);
    }
  }

  function openSuperAdminEntry() {
    if (state.permissions.isSuperAdmin) {
      openEstimationsPage();
      return;
    }
    openLoginModal("Sign in with the Super Admin account to access Portal Issues, Roads & Drainage Estimations, Schemes/Website CMS, Villages, and User Management.");
    fillDemoAccount("superadmin@peddamandyam.local", "SuperAdmin@2026");
  }

  function switchAuthTab(tab) {
    const isReg = tab === "register";
    $("tabLoginBtn").classList.toggle("active", !isReg);
    $("tabRegisterBtn").classList.toggle("active", isReg);
    $("loginForm").classList.toggle("hidden", isReg);
    $("registerForm").classList.toggle("hidden", !isReg);
    $("demoRolesBox").classList.toggle("hidden", isReg);
  }

  function openLoginModal(message = "") {
    switchAuthTab("login");
    const errEl = $("loginError");
    if (message) {
      errEl.textContent = message;
      errEl.classList.remove("hidden");
    } else {
      errEl.classList.add("hidden");
    }
    $("loginModal").classList.add("open");
  }

  function closeLoginModal() {
    $("loginModal").classList.remove("open");
    state.pendingAction = null;
  }

  function fillDemoAccount(email, password) {
    switchAuthTab("login");
    $("loginEmail").value = email;
    $("loginPassword").value = password;
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value;
    const errEl = $("loginError");
    const btn = $("loginBtn");
    errEl.classList.add("hidden");
    btn.disabled = true;

    try {
      const res = await api.login(email, password);
      api.setToken(res.token);
      state.user = res.user;
      state.permissions = res.permissions || {};
      const next = state.pendingAction;
      closeLoginModal();
      updateAuthHeaderUI();
      await loadDashboardData();
      showToast(`Welcome, ${res.user.full_name} (${roleLabel(res.user.role)})!`);
      if (typeof next === "function") {
        await next();
      }
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    const errEl = $("registerError");
    const btn = $("registerBtn");
    errEl.classList.add("hidden");
    btn.disabled = true;
    const payload = Object.fromEntries(new FormData(e.target).entries());

    try {
      const res = await api.register(payload);
      api.setToken(res.token);
      state.user = res.user;
      state.permissions = res.permissions || {};
      e.target.reset();
      closeLoginModal();
      updateAuthHeaderUI();
      await loadDashboardData();
      showToast(`Account created! Welcome, ${res.user.full_name}.`);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  }

  function logout() {
    api.setToken("");
    state.user = null;
    state.permissions = {};
    updateAuthHeaderUI();
    showHome();
    showToast("Signed out.");
  }

  // ==================== 22-VILLAGE STREETLIGHT SURVEY TABLE (IMAGE 1) ====================

  async function renderStreetlightSurveyBox() {
    const box = $("streetLightSurveyBox");
    if (!box) return;
    try {
      const res = await api.getStreetlightSummary();
      state.streetlightSurvey = res.rows || [];
      state.streetlightTotals = res.totals || { working: 0, not_working: 0, new_required: 0 };
      const canEdit = Boolean(state.permissions.canEditRegularRecords);

      box.classList.remove("hidden");
      box.innerHTML = `
        <div class="panel-head">
          <div>
            <h3>💡 22-Village Street Light Survey Sheet</h3>
            <div class="muted">Exact S/No 1–22 village order • Working: <b>${state.streetlightTotals.working}</b> • Not Working: <b>${state.streetlightTotals.not_working}</b> • New Lights Required: <b>${state.streetlightTotals.new_required}</b></div>
          </div>
          <div class="panel-actions no-print">
            <button class="btn secondary sm" onclick="exportStreetlightSurveyCSV()">⬇ Export Survey CSV</button>
            <button class="btn secondary sm" onclick="printStreetlightSurvey()">🖨 Print Survey Sheet</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th style="width:60px">S/No</th>
                <th>Village / Area</th>
                <th style="text-align:center">Working</th>
                <th style="text-align:center">Not Working</th>
                <th style="text-align:center">New Lights Required</th>
                ${canEdit ? '<th class="no-print" style="width:90px">Save</th>' : ""}
              </tr>
            </thead>
            <tbody>
              ${state.streetlightSurvey
                .map((r) =>
                  canEdit
                    ? `<tr>
                        <td><strong>${r.display_order}</strong></td>
                        <td><strong>${escapeHtml(r.village_name)}</strong></td>
                        <td style="text-align:center"><input class="inline-num-input" type="number" min="0" id="sl-w-${r.village_id}" value="${r.working_count}"></td>
                        <td style="text-align:center"><input class="inline-num-input" type="number" min="0" id="sl-nw-${r.village_id}" value="${r.not_working_count}"></td>
                        <td style="text-align:center"><input class="inline-num-input" type="number" min="0" id="sl-nr-${r.village_id}" value="${r.new_required_count}"></td>
                        <td class="no-print"><button class="btn secondary sm" onclick="saveStreetlightRow(${r.village_id})">Update</button></td>
                      </tr>`
                    : `<tr>
                        <td><strong>${r.display_order}</strong></td>
                        <td>${escapeHtml(r.village_name)}</td>
                        <td style="text-align:center">${r.working_count || ""}</td>
                        <td style="text-align:center">${r.not_working_count || ""}</td>
                        <td style="text-align:center"><strong>${r.new_required_count || ""}</strong></td>
                      </tr>`
                )
                .join("")}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="2">Total</td>
                <td style="text-align:center">${state.streetlightTotals.working}</td>
                <td style="text-align:center">${state.streetlightTotals.not_working}</td>
                <td style="text-align:center">${state.streetlightTotals.new_required}</td>
                ${canEdit ? '<td class="no-print"></td>' : ""}
              </tr>
            </tfoot>
          </table>
        </div>`;
    } catch (err) {
      box.classList.add("hidden");
    }
  }

  async function saveStreetlightRow(villageId) {
    const working_count = Number($(`sl-w-${villageId}`)?.value || 0);
    const not_working_count = Number($(`sl-nw-${villageId}`)?.value || 0);
    const new_required_count = Number($(`sl-nr-${villageId}`)?.value || 0);
    try {
      await api.updateStreetlightSummary(villageId, { working_count, not_working_count, new_required_count });
      showToast("Street light counts updated.");
      await renderStreetlightSurveyBox();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function exportStreetlightSurveyCSV() {
    if (!state.streetlightSurvey.length) {
      api.getStreetlightSummary().then((res) => {
        state.streetlightSurvey = res.rows || [];
        state.streetlightTotals = res.totals || { working: 0, not_working: 0, new_required: 0 };
        exportStreetlightSurveyCSV();
      });
      return;
    }
    const headers = ["S/No", "Village / Area", "Working", "Not Working", "New Lights Required"];
    const matrix = state.streetlightSurvey.map((r) => [r.display_order, r.village_name, r.working_count, r.not_working_count, r.new_required_count]);
    matrix.push(["", "Total", state.streetlightTotals.working, state.streetlightTotals.not_working, state.streetlightTotals.new_required]);
    downloadCsvFile(`peddamandyam_22_villages_streetlights_${new Date().toISOString().slice(0, 10)}.csv`, headers, matrix);
    showToast("Exported 22-village Street Light Survey CSV.");
  }

  function printStreetlightSurvey() {
    $("printReportMeta").textContent = `22-Village Street Lights Survey Sheet • Generated ${formatDateTime(new Date().toISOString())}`;
    document.body.classList.remove("printing-village-summary");
    window.print();
  }

  // ==================== VILLAGE WORKSPACE ====================

  async function openVillage(villageId) {
    if (!requireLogin(() => openVillage(villageId), "Sign in to open the village workspace and add or view village records.")) return;
    const village = state.villages.find((v) => v.id === villageId);
    if (!village) return;

    state.view = "village";
    state.selectedVillage = village;
    state.selectedModule = null;
    hideAllSections();
    $("villagePage").classList.remove("hidden");
    $("villageName").textContent = `${village.display_order}. ${village.name}`;
    $("villageCodeBadge").textContent = `${village.code} • ${i18n.t("villageDashTag")}`;
    setActiveNav("nav-villages");
    $("moduleContent").innerHTML = "";
    $("villagePrintReport").innerHTML = "";

    await refreshVillageModuleGrid();
  }

  async function refreshVillageModuleGrid() {
    if (!state.selectedVillage) return;
    let counts = {};
    try {
      const res = await api.getRecords({ villageId: state.selectedVillage.id });
      for (const r of res.records || []) counts[r.module] = (counts[r.module] || 0) + 1;
    } catch {}
    state.villageModuleCounts = counts;

    $("moduleGrid").innerHTML = state.modules
      .map((m) => {
        const count = counts[m.id] || 0;
        const activeClass = state.selectedModule === m.id ? "selected" : "";
        const info = modInfo(m);
        if (m.locked) {
          return `
            <button class="module locked" onclick="notifyLockedModule('${escapeHtml(info.title)}')">
              <div class="mod-top"><span class="emoji">${m.icon}</span><span class="mod-lock">${escapeHtml(i18n.t("restrictedBadge"))}</span></div>
              <strong>${escapeHtml(info.title)}</strong>
              <small>${escapeHtml(i18n.t("restrictedHint"))}</small>
            </button>`;
        }
        const superTag = m.superAdminOnly ? `<span class="super-pill">👑 Super</span>` : "";
        return `
          <button class="module ${activeClass}" onclick="openModule('${m.id}')">
            <div class="mod-top"><span class="emoji">${m.icon}</span><div>${superTag} <span class="mod-count">${count}</span></div></div>
            <strong>${escapeHtml(info.title)}</strong>
            <small>${escapeHtml(info.desc)}</small>
          </button>`;
      })
      .join("");
  }

  function notifyLockedModule(title) {
    showToast(`"${title}" — ${i18n.t("restrictedHint")}.`, "error");
  }

  function getStatusOptions(moduleId) {
    const mod = state.modules.find((m) => m.id === moduleId);
    if (!mod || !mod.statusField) return [];
    const f = (state.fields[moduleId] || []).find((x) => x[0] === mod.statusField);
    if (!f || f[1] !== "select" || !f[2]) return [];
    return f[2].split(" / ");
  }

  async function openModule(moduleId) {
    const m = state.modules.find((x) => x.id === moduleId);
    if (!m) return;
    const info = modInfo(m);
    if (m.locked) { notifyLockedModule(info.title); return; }

    state.selectedModule = moduleId;
    document.querySelectorAll("#moduleGrid .module").forEach((el) => el.classList.remove("selected"));
    const idx = state.modules.findIndex((x) => x.id === moduleId);
    const card = document.querySelectorAll("#moduleGrid .module")[idx];
    if (card) card.classList.add("selected");

    const statusOptions = getStatusOptions(moduleId);
    const statusFilterHtml = statusOptions.length
      ? `<select id="recordStatusFilter" onchange="loadCurrentRecords()"><option value="">${escapeHtml(i18n.t("allStatuses"))}</option>${statusOptions.map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join("")}</select>`
      : "";
    const superOnlyFilterHtml =
      moduleId === "complaints" && state.permissions.isSuperAdmin
        ? `<label class="inline-check"><input type="checkbox" id="recordSuperOnlyFilter" onchange="loadCurrentRecords()"> 👑 Super Admin Only issues</label>`
        : "";
    const noteHtml =
      moduleId === "people" && !state.permissions.canUpdateResidentData
        ? `<div class="mini-info">Normal users can <b>Add</b> new resident/user records. Only <b>Super Admin</b> can update or delete existing resident records.</div>`
        : "";

    $("moduleContent").innerHTML = `
      <div class="panel printable-panel">
        <div class="panel-head">
          <div><h3>${m.icon} ${escapeHtml(info.title)}</h3><div class="muted">${escapeHtml(state.selectedVillage.name)}</div></div>
          <div class="panel-actions no-print">
            <button class="btn secondary sm" onclick="exportCurrentCSV()">${escapeHtml(i18n.t("btnExportCsv"))}</button>
            <button class="btn secondary sm" onclick="printCurrentTable()">${escapeHtml(i18n.t("btnPrintReport"))}</button>
            <button class="btn" onclick="openRecordModal()">${escapeHtml(i18n.t("btnAddRecord"))}</button>
          </div>
        </div>
        ${noteHtml}
        <div class="toolbar no-print">
          <input id="recordSearch" placeholder="${escapeHtml(i18n.t("searchRecordsPh"))}" oninput="renderRecordTable('recordTable', false)">
          ${statusFilterHtml}
          ${superOnlyFilterHtml}
        </div>
        <div id="recordTable"><div class="empty">Loading...</div></div>
      </div>`;

    await loadCurrentRecords();
    $("moduleContent").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function openModuleGlobal(moduleId) {
    // Allow guest preview of the 22-village Street Light Survey Sheet!
    if (moduleId === "lights" && !state.user) {
      state.view = "global";
      state.selectedVillage = null;
      state.selectedModule = "lights";
      hideAllSections();
      $("globalModulePage").classList.remove("hidden");
      setActiveNav("nav-lights");
      await renderStreetlightSurveyBox();
      $("globalModuleTitle").textContent = "💡 Street Lights — Detailed Pole Records";
      $("globalModuleSub").textContent = "Sign in to edit survey counts or add pole-by-pole maintenance records.";
      $("globalToolbar").innerHTML = `<button class="btn" onclick="openLoginModal('Sign in to add or update street light records.')">🔑 Sign In to Edit</button>`;
      $("globalRecordTable").innerHTML = "";
      return;
    }

    if (!requireLogin(() => openModuleGlobal(moduleId), "Sign in to view and manage Panchayat records.")) return;
    const m = state.modules.find((x) => x.id === moduleId);
    if (!m) { showToast("Module requires higher role permissions.", "error"); return; }
    const info = modInfo(m);
    if (m.locked) { notifyLockedModule(info.title); return; }

    state.view = "global";
    state.selectedVillage = null;
    state.selectedModule = moduleId;
    hideAllSections();
    $("globalModulePage").classList.remove("hidden");
    setActiveNav(`nav-${moduleId}`);

    if (moduleId === "lights") {
      await renderStreetlightSurveyBox();
    } else {
      $("streetLightSurveyBox").classList.add("hidden");
      $("streetLightSurveyBox").innerHTML = "";
    }

    const statusOptions = getStatusOptions(moduleId);
    const statusFilterHtml = statusOptions.length
      ? `<select id="globalStatusFilter" onchange="loadCurrentRecords()"><option value="">${escapeHtml(i18n.t("allStatuses"))}</option>${statusOptions.map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join("")}</select>`
      : "";
    const superOnlyFilterHtml =
      moduleId === "complaints" && state.permissions.isSuperAdmin
        ? `<label class="inline-check"><input type="checkbox" id="globalSuperOnlyFilter" onchange="loadCurrentRecords()"> 👑 Super Admin Only issues</label>`
        : "";

    $("globalModuleTitle").textContent = `${m.icon} ${info.title}`;
    $("globalModuleSub").textContent = `${info.desc} — ${state.villages.length} Villages`;
    $("globalToolbar").innerHTML = `
      <select id="globalVillageFilter" onchange="loadCurrentRecords()">
        <option value="">All ${state.villages.length} villages</option>
        ${state.villages.map((v) => `<option value="${v.id}">${v.display_order}. ${escapeHtml(v.name)}</option>`).join("")}
      </select>
      ${statusFilterHtml}
      <input id="globalSearch" placeholder="${escapeHtml(i18n.t("searchAcrossPh"))}" oninput="renderRecordTable('globalRecordTable', true)">
      ${superOnlyFilterHtml}
      <button class="btn secondary sm" onclick="exportCurrentCSV()">${escapeHtml(i18n.t("btnExportCsv"))}</button>
      <button class="btn secondary sm" onclick="printCurrentTable()">${escapeHtml(i18n.t("btnPrintReport"))}</button>
      <button class="btn" onclick="openRecordModal()">${escapeHtml(i18n.t("btnAddRecord"))}</button>
    `;

    await loadCurrentRecords();
  }

  function openReportsPage() {
    state.view = "reports";
    hideAllSections();
    $("reportsPage").classList.remove("hidden");
    setActiveNav("nav-reports");
  }

  async function loadCurrentRecords() {
    const isGlobal = state.view === "global";
    const targetId = isGlobal ? "globalRecordTable" : "recordTable";
    const container = $(targetId);
    if (!container) return;

    const params = { module: state.selectedModule };
    if (isGlobal) {
      const vFilter = $("globalVillageFilter")?.value;
      const sFilter = $("globalStatusFilter")?.value;
      if (vFilter) params.villageId = vFilter;
      if (sFilter) params.status = sFilter;
      if ($("globalSuperOnlyFilter")?.checked) params.superOnly = true;
    } else if (state.selectedVillage) {
      params.villageId = state.selectedVillage.id;
      const sFilter = $("recordStatusFilter")?.value;
      if (sFilter) params.status = sFilter;
      if ($("recordSuperOnlyFilter")?.checked) params.superOnly = true;
    }

    try {
      const res = await api.getRecords(params);
      state.currentRecords = res.records || [];
      renderRecordTable(targetId, isGlobal);
    } catch (err) {
      container.innerHTML = `<div class="empty error-text">${escapeHtml(err.message)}</div>`;
    }
  }

  function canEditRecordRow(rec) {
    if (state.permissions.isSuperAdmin) return true;
    if (rec.superAdminOnly) return false;
    if (rec.module === "people") return false;
    return Boolean(state.permissions.canEditRegularRecords);
  }

  function canDeleteRecordRow(rec) {
    if (state.permissions.isSuperAdmin) return true;
    if (rec.superAdminOnly || rec.module === "people") return false;
    return Boolean(state.permissions.canDeleteRecords);
  }

  function renderRecordTable(targetId, showVillageCol) {
    const container = $(targetId);
    if (!container) return;

    const searchId = showVillageCol ? "globalSearch" : "recordSearch";
    const q = ($(searchId)?.value || "").trim().toLowerCase();

    const rows = state.currentRecords.filter((rec) => {
      if (!q) return true;
      return [rec.trackingCode || "", rec.villageName, rec.status, rec.createdBy, ...Object.values(rec.data || {})].join(" ").toLowerCase().includes(q);
    });
    state.filteredRecords = rows;

    const moduleDef = state.modules.find((m) => m.id === state.selectedModule);
    const cols = (state.fields[state.selectedModule] || []).map((f) => f[0]);
    const showTracking = state.selectedModule === "complaints" || state.selectedModule === "portal_issues";

    if (!rows.length) {
      container.innerHTML = `<div class="empty">${escapeHtml(i18n.t("noRecords"))}<br>${escapeHtml(i18n.t("noRecordsHint"))}</div>`;
      return;
    }

    const headCells = [
      ...(showTracking ? [`<th>${escapeHtml(i18n.t("colTracking"))}</th>`] : []),
      ...(showVillageCol ? [`<th>${escapeHtml(i18n.t("colVillage"))}</th>`] : []),
      ...cols.map((c) => `<th>${escapeHtml(c)}</th>`),
      `<th>${escapeHtml(i18n.t("colUpdated"))}</th>`,
      `<th class="no-print">${escapeHtml(i18n.t("colActions"))}</th>`
    ].join("");

    const bodyRows = rows
      .map((rec) => {
        const superBadge = rec.superAdminOnly ? `<br><span class="super-pill">👑 Super Only</span>` : "";
        const trackCell = showTracking ? `<td><code class="tracking-chip">${escapeHtml(rec.trackingCode || "#" + rec.id)}</code>${superBadge}</td>` : "";
        const villageCell = showVillageCol ? `<td><span class="village-chip">${escapeHtml(rec.villageName)}</span></td>` : "";
        const dataCells = cols
          .map((col) => {
            const val = rec.data?.[col] || "";
            if (moduleDef?.statusField === col && val) return `<td><span class="status-pill ${statusBadgeClass(val)}">${escapeHtml(val)}</span></td>`;
            return `<td>${escapeHtml(val || "—")}</td>`;
          })
          .join("");
        const editBtn = canEditRecordRow(rec) ? `<button class="btn secondary sm" onclick="openRecordModal(${rec.id})">${escapeHtml(i18n.t("btnEdit"))}</button>` : "";
        const deleteBtn = canDeleteRecordRow(rec) ? `<button class="btn danger-soft sm" onclick="deleteRecord(${rec.id})">${escapeHtml(i18n.t("btnDelete"))}</button>` : "";

        return `<tr>${trackCell}${villageCell}${dataCells}<td><small class="muted">${escapeHtml(formatDateTime(rec.updatedAt))}<br>by ${escapeHtml(rec.updatedBy)}</small></td><td class="actions-cell no-print">${editBtn}${deleteBtn}${!editBtn && !deleteBtn ? '<span class="muted">Read only</span>' : ""}</td></tr>`;
      })
      .join("");

    container.innerHTML = `<div class="table-wrap"><table><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
  }

  // ==================== CSV & PRINT HELPERS ====================

  function csvCell(val) {
    const s = String(val ?? "").replace(/\r?\n/g, " ");
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function downloadCsvFile(filename, headers, matrix) {
    const lines = [headers.map(csvCell).join(",")];
    for (const row of matrix) lines.push(row.map(csvCell).join(","));
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportCurrentCSV() {
    if (!state.selectedModule) return;
    const rows = state.filteredRecords || [];
    if (!rows.length) { showToast("No records to export.", "error"); return; }
    const cols = (state.fields[state.selectedModule] || []).map((f) => f[0]);
    const includeTracking = state.selectedModule === "complaints" || state.selectedModule === "portal_issues";
    const headers = [...(includeTracking ? ["Tracking ID"] : []), "Record ID", "Village", ...cols, "Updated By", "Updated At"];
    const matrix = rows.map((r) => [...(includeTracking ? [r.trackingCode || ""] : []), r.id, r.villageName, ...cols.map((c) => r.data?.[c] || ""), r.updatedBy || "", formatDateTime(r.updatedAt)]);
    const scope = state.selectedVillage ? state.selectedVillage.name.toLowerCase().replace(/[^a-z0-9]+/g, "_") : "all_villages";
    downloadCsvFile(`peddamandyam_${scope}_${state.selectedModule}_${new Date().toISOString().slice(0, 10)}.csv`, headers, matrix);
    showToast(`Exported ${rows.length} record(s).`);
  }

  function printCurrentTable() {
    const mod = state.modules.find((m) => m.id === state.selectedModule);
    const title = mod ? modInfo(mod).title : "Report";
    const scope = state.selectedVillage ? state.selectedVillage.name : `All ${state.villages.length} Villages`;
    $("printReportMeta").textContent = `${title} • ${scope} • Generated on ${formatDateTime(new Date().toISOString())}`;
    document.body.classList.remove("printing-village-summary");
    window.print();
  }

  async function printVillageSummary() {
    if (!state.selectedVillage) return;
    try {
      const res = await api.getRecords({ villageId: state.selectedVillage.id });
      const all = res.records || [];
      const grouped = {};
      for (const r of all) { grouped[r.module] = grouped[r.module] || []; grouped[r.module].push(r); }
      const summaryRows = state.modules.filter((m) => !m.locked).map((m) => `<tr><td>${escapeHtml(modInfo(m).title)}</td><td><strong>${(grouped[m.id] || []).length}</strong></td></tr>`).join("");
      const detailSections = state.modules.filter((m) => !m.locked && grouped[m.id]?.length).map((m) => {
        const cols = (state.fields[m.id] || []).map((f) => f[0]);
        const showTrack = m.id === "complaints" || m.id === "portal_issues";
        return `<div class="print-section"><h4>${escapeHtml(modInfo(m).title)} (${grouped[m.id].length})</h4><table><thead><tr>${showTrack ? "<th>Tracking ID</th>" : ""}${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr></thead><tbody>${grouped[m.id].map((rec) => `<tr>${showTrack ? `<td>${escapeHtml(rec.trackingCode || "")}</td>` : ""}${cols.map((c) => `<td>${escapeHtml(rec.data?.[c] || "—")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
      }).join("");
      $("printReportMeta").textContent = `Village Summary Report • ${state.selectedVillage.name} (${state.selectedVillage.code}) • Total Records: ${all.length}`;
      $("villagePrintReport").innerHTML = `<div class="print-section"><h4>Module-Wise Summary</h4><table><thead><tr><th>Section</th><th>Records</th></tr></thead><tbody>${summaryRows}</tbody></table></div>${detailSections}`;
      document.body.classList.add("printing-village-summary");
      window.print();
      setTimeout(() => document.body.classList.remove("printing-village-summary"), 500);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  // ==================== SUPER ADMIN: ROADS & DRAINAGE ESTIMATIONS ====================

  async function openEstimationsPage() {
    if (!state.permissions.canAccessEstimations) { openSuperAdminEntry(); return; }
    state.view = "estimations";
    hideAllSections();
    $("estimationsPage").classList.remove("hidden");
    setActiveNav("nav-estimations");

    const vOptions = state.villages.map((v) => `<option value="${v.id}">${v.display_order}. ${escapeHtml(v.name)}</option>`).join("");
    $("estVillage").innerHTML = vOptions;
    $("estFilterVillage").innerHTML = `<option value="">All ${state.villages.length} villages</option>` + vOptions;

    recalcEstimationPreview();
    await loadEstimations();
  }

  function recalcEstimationPreview() {
    const L = Math.max(0, Number($("estLength")?.value) || 0);
    const W = Math.max(0, Number($("estWidth")?.value) || 0);
    const D = Math.max(0, Number($("estDepth")?.value) || 0);
    const basis = $("estBasis")?.value === "area" ? "area" : "volume";
    const rate = Math.max(0, Number($("estRate")?.value) || 0);
    const contPct = Math.max(0, Math.min(100, Number($("estContingency")?.value) || 0));
    const workType = $("estWorkType")?.value || "";

    const area = L * W;
    const vol = L * W * D;
    const baseCost = (basis === "area" ? area : vol) * rate;
    const contCost = (baseCost * contPct) / 100;
    const total = baseCost + contCost;
    const isConcrete = /cc|rcc|drain|culvert/i.test(workType);

    $("estCalcPreview").innerHTML = `
      <div class="calc-item"><small>Surface Area (L × W)</small><strong>${area.toFixed(2)} sq.m</strong></div>
      <div class="calc-item"><small>Volume (L × W × D)</small><strong>${vol.toFixed(3)} cu.m</strong></div>
      <div class="calc-item"><small>Base Work Cost</small><strong>${formatINR(baseCost)}</strong></div>
      <div class="calc-item"><small>Contingency (${contPct}%)</small><strong>${formatINR(contCost)}</strong></div>
      <div class="calc-item highlight"><small>Grand Estimated Total</small><strong>${formatINR(total)}</strong></div>
      <div class="calc-item"><small>Approx Cement (M20)</small><strong>${isConcrete ? (vol * 8.0).toFixed(1) + " bags" : "—"}</strong></div>
      <div class="calc-item"><small>Approx Sand</small><strong>${isConcrete ? (vol * 0.42).toFixed(2) + " cu.m" : "—"}</strong></div>
      <div class="calc-item"><small>Approx Metal / Agg.</small><strong>${isConcrete ? (vol * 0.84).toFixed(2) + " cu.m" : "—"}</strong></div>
    `;
  }

  async function loadEstimations() {
    try {
      const params = {};
      if ($("estFilterVillage")?.value) params.villageId = $("estFilterVillage").value;
      if ($("estFilterStatus")?.value) params.status = $("estFilterStatus").value;
      const res = await api.getEstimations(params);
      state.estimations = res.estimations || [];
      state.relatedEstIssues = res.relatedIssues || [];

      const s = res.summary || {};
      $("estSummaryGrid").innerHTML = `
        <div class="est-kpi"><small>Total Estimates</small><b>${s.count || 0}</b></div>
        <div class="est-kpi"><small>Total Length</small><b>${Number(s.totalLengthM || 0).toFixed(1)} m</b></div>
        <div class="est-kpi"><small>Total Area</small><b>${Number(s.totalAreaSqm || 0).toFixed(1)} sq.m</b></div>
        <div class="est-kpi"><small>Total Volume</small><b>${Number(s.totalVolumeCum || 0).toFixed(2)} cu.m</b></div>
        <div class="est-kpi accent"><small>Total Estimated Budget</small><b>${formatINR(s.totalEstimatedCost)}</b></div>
      `;
      renderEstimationsTable();
      renderRelatedEstIssues();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function renderEstimationsTable() {
    const wrap = $("estimationsTableWrap");
    if (!state.estimations.length) { wrap.innerHTML = `<div class="empty">No road or drainage estimations saved yet.</div>`; return; }
    wrap.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Code</th><th>Village</th><th>Work Type &amp; Title</th><th>Dimensions (L×W×D m)</th><th>Area / Volume</th><th>Material (M20)</th><th>Total Cost</th><th>Related Issue</th><th>Status</th><th class="no-print">Actions</th></tr></thead><tbody>${state.estimations.map((e) => `<tr><td><code class="tracking-chip">${escapeHtml(e.estimate_code || "#" + e.id)}</code></td><td><span class="village-chip">${escapeHtml(e.village_name)}</span></td><td><strong>${escapeHtml(e.work_title)}</strong><br><small class="muted">${escapeHtml(e.work_type)}${e.location_details ? " • " + escapeHtml(e.location_details) : ""}</small></td><td>${Number(e.length_m)} × ${Number(e.width_m)} × ${Number(e.depth_m)}</td><td>${Number(e.area_sqm)} sq.m<br><small class="muted">${Number(e.volume_cum)} cu.m</small></td><td><small>${Number(e.cement_bags) > 0 ? `${e.cement_bags} bags<br>${e.sand_cum}m³ sand / ${e.aggregate_cum}m³ agg` : "—"}</small></td><td><strong>${formatINR(e.total_cost)}</strong></td><td>${e.related_complaint_code ? `<code class="tracking-chip">${escapeHtml(e.related_complaint_code)}</code>` : "—"}</td><td><span class="status-pill ${statusBadgeClass(e.status)}">${escapeHtml(e.status)}</span></td><td class="actions-cell no-print"><button class="btn secondary sm" onclick="editEstimation(${e.id})">Edit</button><button class="btn danger-soft sm" onclick="deleteEstimation(${e.id})">Delete</button></td></tr>`).join("")}</tbody></table></div>`;
  }

  function renderRelatedEstIssues() {
    const wrap = $("relatedEstIssuesWrap");
    if (!state.relatedEstIssues.length) { wrap.innerHTML = `<div class="empty">No Road or Drainage complaints found yet.</div>`; return; }
    wrap.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Tracking ID</th><th>Village</th><th>Category</th><th>Details</th><th>Status</th><th>Action</th></tr></thead><tbody>${state.relatedEstIssues.map((i) => `<tr><td><code class="tracking-chip">${escapeHtml(i.trackingCode || "#" + i.id)}</code>${i.superAdminOnly ? '<br><span class="super-pill">👑 Super Only</span>' : ""}</td><td><span class="village-chip">${escapeHtml(i.villageName)}</span></td><td>${escapeHtml(i.category)}</td><td>${escapeHtml(i.details)}</td><td><span class="status-pill ${statusBadgeClass(i.status)}">${escapeHtml(i.status)}</span></td><td><button class="btn secondary sm" onclick="prefillEstimateFromIssue('${escapeHtml(i.trackingCode || "")}', '${escapeHtml(i.villageName)}', '${escapeHtml(i.category)}', '${escapeHtml(i.details.slice(0, 80))}')">＋ Estimate</button></td></tr>`).join("")}</tbody></table></div>`;
  }

  function prefillEstimateFromIssue(code, villageName, category, details) {
    resetEstimationForm();
    const v = state.villages.find((x) => x.name === villageName);
    if (v) $("estVillage").value = v.id;
    $("estWorkType").value = /drain/i.test(category) ? "Covered RCC Drain" : "CC Road";
    $("estTitle").value = details || `${category} Work`;
    $("estComplaintCode").value = code;
    recalcEstimationPreview();
    $("estimationForm").scrollIntoView({ behavior: "smooth" });
  }

  function editEstimation(id) {
    const e = state.estimations.find((x) => x.id === id);
    if (!e) return;
    $("estEditId").value = e.id;
    $("estVillage").value = e.village_id;
    $("estWorkType").value = e.work_type;
    $("estTitle").value = e.work_title;
    $("estLocation").value = e.location_details || "";
    $("estLength").value = e.length_m;
    $("estWidth").value = e.width_m;
    $("estDepth").value = e.depth_m;
    $("estBasis").value = e.calc_basis;
    $("estRate").value = e.unit_rate;
    $("estContingency").value = e.contingency_pct;
    $("estComplaintCode").value = e.related_complaint_code || "";
    $("estStatus").value = e.status;
    $("estRemarks").value = e.remarks || "";
    $("estFormHeading").textContent = `Edit Estimation ${e.estimate_code || "#" + e.id}`;
    $("estSaveBtn").textContent = "Update Estimation";
    $("estCancelEditBtn").classList.remove("hidden");
    recalcEstimationPreview();
    $("estimationForm").scrollIntoView({ behavior: "smooth" });
  }

  function resetEstimationForm() {
    $("estimationForm").reset();
    $("estEditId").value = "";
    $("estFormHeading").textContent = "New Measurement & Cost Estimation";
    $("estSaveBtn").textContent = "Save Estimation";
    $("estCancelEditBtn").classList.add("hidden");
    recalcEstimationPreview();
  }

  async function handleEstimationSubmit(e) {
    e.preventDefault();
    const errEl = $("estFormError");
    errEl.classList.add("hidden");
    const data = Object.fromEntries(new FormData(e.target).entries());
    const editId = data.id ? Number(data.id) : null;
    delete data.id;
    try {
      if (editId) { await api.updateEstimation(editId, data); showToast("Estimation updated."); }
      else { const res = await api.createEstimation(data); showToast(`Saved estimation ${res.estimation.estimate_code}.`); }
      resetEstimationForm();
      await loadEstimations();
    } catch (err) { errEl.textContent = err.message; errEl.classList.remove("hidden"); }
  }

  async function deleteEstimation(id) {
    if (!confirm("Delete this road/drainage estimation?")) return;
    try { await api.deleteEstimation(id); showToast("Estimation deleted."); await loadEstimations(); }
    catch (err) { showToast(err.message, "error"); }
  }

  function exportEstimationsCSV() {
    if (!state.estimations.length) { showToast("No estimations to export.", "error"); return; }
    const headers = ["Code", "Village", "Work Type", "Work Title", "Location", "Length(m)", "Width(m)", "Depth(m)", "Area(sq.m)", "Volume(cu.m)", "Basis", "Unit Rate", "Contingency %", "Base Cost", "Total Cost (INR)", "Cement Bags", "Sand (cu.m)", "Aggregate (cu.m)", "Related Issue", "Status", "Remarks"];
    const matrix = state.estimations.map((e) => [e.estimate_code, e.village_name, e.work_type, e.work_title, e.location_details, e.length_m, e.width_m, e.depth_m, e.area_sqm, e.volume_cum, e.calc_basis, e.unit_rate, e.contingency_pct, e.base_cost, e.total_cost, e.cement_bags, e.sand_cum, e.aggregate_cum, e.related_complaint_code, e.status, e.remarks]);
    downloadCsvFile(`peddamandyam_roads_drainage_estimations_${new Date().toISOString().slice(0, 10)}.csv`, headers, matrix);
    showToast(`Exported ${state.estimations.length} estimation(s).`);
  }

  function printEstimationsReport() {
    $("printReportMeta").textContent = `Roads & Drainage Measurement & Estimation Sheet • Generated ${formatDateTime(new Date().toISOString())}`;
    document.body.classList.remove("printing-village-summary");
    window.print();
  }

  // ==================== SUPER ADMIN: MANAGE VILLAGES ====================

  async function openManageVillagesPage() {
    if (!state.permissions.canManageVillages) { openSuperAdminEntry(); return; }
    state.view = "manageVillages";
    hideAllSections();
    $("manageVillagesPage").classList.remove("hidden");
    setActiveNav("nav-manage-villages");
    await refreshManageVillages();
  }

  async function refreshManageVillages() {
    const res = await api.getVillages();
    state.villages = res.villages || [];
    updateDynamicVillageCountLabels(state.villages.length);
    $("manageVillagesTableWrap").innerHTML = `<div class="table-wrap"><table><thead><tr><th>S/No</th><th>Code</th><th>Village / Street Name</th><th>Records</th><th>Update</th></tr></thead><tbody>${state.villages.map((v) => `<tr><td><strong>${v.display_order}</strong></td><td><code class="tracking-chip">${escapeHtml(v.code)}</code></td><td><input class="inline-text-input" id="vname-${v.id}" value="${escapeHtml(v.name)}"></td><td>${v.total_records}</td><td><button class="btn secondary sm" onclick="saveVillageRename(${v.id})">Update Name</button></td></tr>`).join("")}</tbody></table></div>`;
  }

  async function handleCreateVillage(e) {
    e.preventDefault();
    const errEl = $("villageManageError");
    errEl.classList.add("hidden");
    const data = Object.fromEntries(new FormData(e.target).entries());
    try { await api.createVillage(data); e.target.reset(); showToast(`Added village "${data.name}".`); await refreshManageVillages(); }
    catch (err) { errEl.textContent = err.message; errEl.classList.remove("hidden"); }
  }

  async function saveVillageRename(id) {
    const name = $(`vname-${id}`)?.value.trim() || "";
    if (!name) { showToast("Village name cannot be empty.", "error"); return; }
    try { await api.updateVillage(id, { name }); showToast(`Village updated to "${name}".`); await refreshManageVillages(); }
    catch (err) { showToast(err.message, "error"); }
  }

  // ==================== SUPER ADMIN: CMS ====================

  async function openCmsPage() {
    if (!state.permissions.canManageSchemesAndSite) { openSuperAdminEntry(); return; }
    state.view = "cms";
    hideAllSections();
    $("cmsPage").classList.remove("hidden");
    setActiveNav("nav-cms");
    switchCmsTab("schemes");
    await Promise.all([loadCmsSchemes(), loadCmsSettings()]);
  }

  function switchCmsTab(tab) {
    const isSite = tab === "site";
    $("cmsTabSchemes").classList.toggle("active", !isSite);
    $("cmsTabSite").classList.toggle("active", isSite);
    $("cmsSchemesSection").classList.toggle("hidden", isSite);
    $("cmsSiteSection").classList.toggle("hidden", !isSite);
  }

  async function loadCmsSchemes() {
    const res = await api.getSchemes();
    state.allSchemes = res.schemes || [];
    $("cmsSchemesTableWrap").innerHTML = `<div class="table-wrap"><table><thead><tr><th>Icon</th><th>Scheme Name</th><th>Description</th><th>Portal Card</th><th>Status</th><th>Actions</th></tr></thead><tbody>${state.allSchemes.map((sc) => `<tr><td style="font-size:18px">${escapeHtml(sc.icon)}</td><td><strong>${escapeHtml(sc.name)}</strong>${sc.portal_url ? `<br><small class="muted">${escapeHtml(sc.portal_url)}</small>` : ""}</td><td>${escapeHtml(sc.short_desc || "—")}</td><td><span class="status-pill ${sc.show_on_portal ? "ok" : "neutral"}">${sc.show_on_portal ? "Shown on Portal" : "Dropdown Only"}</span></td><td><span class="status-pill ${sc.is_active ? "ok" : "danger"}">${sc.is_active ? "Active" : "Hidden"}</span></td><td class="actions-cell"><button class="btn secondary sm" onclick="editScheme(${sc.id})">Edit</button><button class="btn secondary sm" onclick="toggleSchemeActive(${sc.id}, ${sc.is_active ? "false" : "true"})">${sc.is_active ? "Hide" : "Enable"}</button><button class="btn danger-soft sm" onclick="deleteScheme(${sc.id})">Delete</button></td></tr>`).join("")}</tbody></table></div>`;
  }

  function editScheme(id) {
    const sc = state.allSchemes.find((x) => x.id === id);
    if (!sc) return;
    $("schemeEditId").value = sc.id;
    $("scName").value = sc.name;
    $("scDesc").value = sc.short_desc || "";
    $("scUrl").value = sc.portal_url || "";
    $("scIcon").value = sc.icon || "🏛️";
    $("scTheme").value = sc.color_theme || "gsws";
    $("scShow").value = sc.show_on_portal ? "1" : "0";
    $("scSaveBtn").textContent = "Update Scheme";
    $("scCancelBtn").classList.remove("hidden");
  }

  function resetSchemeForm() {
    $("schemeForm").reset();
    $("schemeEditId").value = "";
    $("scIcon").value = "🏛️";
    $("scSaveBtn").textContent = "＋ Add New Scheme";
    $("scCancelBtn").classList.add("hidden");
  }

  async function handleSchemeSubmit(e) {
    e.preventDefault();
    const errEl = $("schemeFormError");
    errEl.classList.add("hidden");
    const data = Object.fromEntries(new FormData(e.target).entries());
    const editId = data.id ? Number(data.id) : null;
    delete data.id;
    data.show_on_portal = data.show_on_portal === "1";
    try {
      if (editId) { await api.updateScheme(editId, data); showToast("Scheme updated."); }
      else { await api.createScheme(data); showToast(`New scheme "${data.name}" added.`); }
      resetSchemeForm();
      await Promise.all([loadCmsSchemes(), loadPublicCms()]);
      const meta = await api.getMeta();
      state.fields = meta.fields || state.fields;
    } catch (err) { errEl.textContent = err.message; errEl.classList.remove("hidden"); }
  }

  async function toggleSchemeActive(id, nextActive) {
    await api.updateScheme(id, { is_active: nextActive });
    await Promise.all([loadCmsSchemes(), loadPublicCms()]);
  }

  async function deleteScheme(id) {
    if (!confirm("Delete this scheme from the catalog?")) return;
    await api.deleteScheme(id);
    await Promise.all([loadCmsSchemes(), loadPublicCms()]);
  }

  async function loadCmsSettings() {
    const res = await api.getSettings();
    for (const [k, v] of Object.entries(res.settings || {})) {
      const el = $(`set_${k}`);
      if (el) el.value = v || "";
    }
  }

  async function handleSiteSettingsSubmit(e) {
    e.preventDefault();
    const settings = Object.fromEntries(new FormData(e.target).entries());
    const res = await api.saveSettings(settings);
    state.siteSettings = res.settings || settings;
    applySiteSettings();
    showToast("Website settings updated live!");
  }

  // ==================== SUPER ADMIN: USERS ====================

  async function openUsersPage() {
    if (!state.permissions.canManageUsers) { openSuperAdminEntry(); return; }
    state.view = "users";
    hideAllSections();
    $("usersPage").classList.remove("hidden");
    setActiveNav("nav-users");
    await loadUsers();
  }

  async function loadUsers() {
    const res = await api.listUsers();
    state.users = res.users || [];
    $("usersTableWrap").innerHTML = `<div class="table-wrap"><table><thead><tr><th>Full Name</th><th>Email</th><th>Mobile</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>${state.users.map((u) => {
      const isSelf = u.id === state.user.id;
      return `<tr><td><strong>${escapeHtml(u.full_name)}</strong>${isSelf ? ' <span class="self-tag">(You)</span>' : ""}</td><td>${escapeHtml(u.email)}</td><td>${escapeHtml(u.mobile || "—")}</td><td><span class="role-badge role-${escapeHtml(u.role)}">${escapeHtml(roleLabel(u.role))}</span></td><td><span class="status-pill ${u.is_active ? "ok" : "danger"}">${u.is_active ? "Active" : "Disabled"}</span></td><td class="actions-cell"><button class="btn secondary sm" onclick="openEditUserModal(${u.id})">Update</button><button class="btn ${u.is_active ? "danger-soft" : "secondary"} sm" ${isSelf ? "disabled" : ""} onclick="toggleUserActive(${u.id}, ${u.is_active ? "false" : "true"})">${u.is_active ? "Deactivate" : "Activate"}</button></td></tr>`;
    }).join("")}</tbody></table></div>`;
  }

  function openEditUserModal(id) {
    const u = state.users.find((x) => x.id === id);
    if (!u) return;
    $("editUserId").value = u.id;
    $("editUserName").value = u.full_name;
    $("editUserEmail").value = u.email;
    $("editUserMobile").value = u.mobile || "";
    $("editUserRole").value = u.role;
    $("editUserRole").disabled = u.id === state.user.id;
    $("editUserPassword").value = "";
    $("editUserError").classList.add("hidden");
    $("editUserModal").classList.add("open");
  }

  function closeEditUserModal() { $("editUserModal").classList.remove("open"); }

  async function handleEditUserSubmit(e) {
    e.preventDefault();
    const errEl = $("editUserError");
    errEl.classList.add("hidden");
    const id = Number($("editUserId").value);
    const payload = { full_name: $("editUserName").value.trim(), email: $("editUserEmail").value.trim(), mobile: $("editUserMobile").value.trim(), role: $("editUserRole").value };
    if ($("editUserPassword").value) payload.password = $("editUserPassword").value;
    try { await api.updateUser(id, payload); closeEditUserModal(); showToast("User account updated."); await loadUsers(); }
    catch (err) { errEl.textContent = err.message; errEl.classList.remove("hidden"); }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    const errEl = $("userFormError");
    errEl.classList.add("hidden");
    const data = Object.fromEntries(new FormData(e.target).entries());
    try { await api.createUser(data); e.target.reset(); showToast(`Account created for ${data.full_name}.`); await loadUsers(); }
    catch (err) { errEl.textContent = err.message; errEl.classList.remove("hidden"); }
  }

  async function toggleUserActive(userId, nextActive) {
    await api.updateUser(userId, { is_active: nextActive });
    showToast(nextActive ? "Account activated." : "Account deactivated.");
    await loadUsers();
  }

  // ==================== RECORD & PORTAL ISSUE MODALS ====================

  function openRecordModal(recordId = null) {
    const m = state.modules.find((x) => x.id === state.selectedModule);
    if (!m) return;
    const info = modInfo(m);
    const existing = recordId ? state.currentRecords.find((r) => r.id === recordId) : null;
    state.editingRecord = existing || null;
    const isGlobal = state.view === "global";
    const defaultVillageId = existing ? existing.villageId : state.selectedVillage ? state.selectedVillage.id : Number($("globalVillageFilter")?.value) || state.villages[0]?.id;

    $("modalTitle").textContent = existing ? `${i18n.t("btnEdit")} ${info.title} (${existing.trackingCode || "#" + existing.id})` : `${info.title}${state.selectedVillage ? " – " + state.selectedVillage.name : ""}`;
    const villageFieldHtml = isGlobal || existing
      ? `<div class="field full"><label>${escapeHtml(i18n.t("colVillage"))} *</label><select name="__villageId" required>${state.villages.map((v) => `<option value="${v.id}" ${v.id === defaultVillageId ? "selected" : ""}>${v.display_order}. ${escapeHtml(v.name)}</option>`).join("")}</select></div>`
      : "";
    const superFlagHtml = state.selectedModule === "complaints" && state.permissions.isSuperAdmin
      ? `<div class="field full"><label class="inline-check"><input type="checkbox" name="__superAdminOnly" value="1" ${existing?.superAdminOnly ? "checked" : ""}> 👑 Super Admin Only (hidden from normal users, staff, secretary &amp; public tracker)</label></div>`
      : "";
    const fieldsHtml = (state.fields[state.selectedModule] || []).map((f) => {
      const [label, type, optionsStr, required] = f;
      const val = existing?.data?.[label] ?? "";
      const full = type === "textarea" ? "full" : "";
      const reqAttr = required ? "required" : "";
      let el = type === "select"
        ? `<select name="${escapeHtml(label)}" ${reqAttr}>${optionsStr.split(" / ").map((o) => `<option value="${escapeHtml(o)}" ${o === val ? "selected" : ""}>${escapeHtml(o)}</option>`).join("")}</select>`
        : type === "textarea"
          ? `<textarea name="${escapeHtml(label)}" ${reqAttr}>${escapeHtml(val)}</textarea>`
          : `<input name="${escapeHtml(label)}" type="${type}" value="${escapeHtml(val)}" ${reqAttr} ${label.toLowerCase().includes("last 4") ? 'maxlength="4" pattern="[0-9]{4}" placeholder="4 digits only"' : ""}>`;
      return `<div class="field ${full}"><label>${escapeHtml(label)}${required ? " *" : ""}</label>${el}</div>`;
    }).join("");

    $("formError").classList.add("hidden");
    $("formFields").innerHTML = villageFieldHtml + fieldsHtml + superFlagHtml;
    $("modalSaveBtn").textContent = existing ? i18n.t("btnUpdate") : i18n.t("btnSave");
    $("modal").classList.add("open");
  }

  function closeModal() { $("modal").classList.remove("open"); state.editingRecord = null; }

  async function handleRecordSubmit(e) {
    e.preventDefault();
    const raw = Object.fromEntries(new FormData(e.target).entries());
    const villageId = raw.__villageId ? Number(raw.__villageId) : state.selectedVillage?.id;
    const superAdminOnly = raw.__superAdminOnly === "1";
    delete raw.__villageId;
    delete raw.__superAdminOnly;
    const errEl = $("formError");
    errEl.classList.add("hidden");
    try {
      if (state.editingRecord) { await api.updateRecord(state.editingRecord.id, { villageId, superAdminOnly, data: raw }); showToast("Record updated."); }
      else { const res = await api.createRecord({ villageId, module: state.selectedModule, superAdminOnly, data: raw }); showToast(res.record?.trackingCode ? `Saved (${res.record.trackingCode})` : "Record saved."); }
      closeModal();
      await loadCurrentRecords();
      if (state.view === "village") await refreshVillageModuleGrid();
    } catch (err) { errEl.textContent = err.message; errEl.classList.remove("hidden"); }
  }

  async function deleteRecord(id) {
    if (!confirm("Permanently delete this record from the database?")) return;
    await api.deleteRecord(id);
    showToast("Record deleted.");
    await loadCurrentRecords();
    if (state.view === "village") await refreshVillageModuleGrid();
  }

  function openReportPortalIssueModal() {
    if (!requireLogin(() => openReportPortalIssueModal(), "Sign in to report a portal issue to Super Admin.")) return;
    $("portalIssueError").classList.add("hidden");
    $("portalIssueForm").reset();
    $("portalIssueModal").classList.add("open");
  }

  function closePortalIssueModal() { $("portalIssueModal").classList.remove("open"); }

  async function handlePortalIssueSubmit(e) {
    e.preventDefault();
    const errEl = $("portalIssueError");
    errEl.classList.add("hidden");
    try {
      const res = await api.reportPortalIssue(Object.fromEntries(new FormData(e.target).entries()));
      closePortalIssueModal();
      showToast(res.message || "Portal issue sent to Super Admin.");
    } catch (err) { errEl.textContent = err.message; errEl.classList.remove("hidden"); }
  }

  function toggleLanguage() {
    i18n.toggleLang();
    applySiteSettings();
    updateAuthHeaderUI();
    updateDynamicVillageCountLabels(state.villages.length);
    if (state.view === "village") { refreshVillageModuleGrid(); if (state.selectedModule) openModule(state.selectedModule); }
    else if (state.view === "global" && state.selectedModule) openModuleGlobal(state.selectedModule);
  }

  // ==================== BOOTSTRAP ====================

  async function init() {
    $("publicComplaintForm").addEventListener("submit", handlePublicComplaintSubmit);
    $("trackComplaintForm").addEventListener("submit", handleTrackSubmit);
    $("loginForm").addEventListener("submit", handleLoginSubmit);
    $("registerForm").addEventListener("submit", handleRegisterSubmit);
    $("recordForm").addEventListener("submit", handleRecordSubmit);
    $("createUserForm").addEventListener("submit", handleCreateUser);
    $("editUserForm").addEventListener("submit", handleEditUserSubmit);
    $("portalIssueForm").addEventListener("submit", handlePortalIssueSubmit);
    $("estimationForm").addEventListener("submit", handleEstimationSubmit);
    $("createVillageForm").addEventListener("submit", handleCreateVillage);
    $("schemeForm").addEventListener("submit", handleSchemeSubmit);
    $("siteSettingsForm").addEventListener("submit", handleSiteSettingsSubmit);

    i18n.applyTranslations();

    window.addEventListener("auth:expired", (ev) => {
      state.user = null;
      state.permissions = {};
      updateAuthHeaderUI();
      openLoginModal(ev.detail || "Your session expired. Please sign in again.");
    });

    if (api.getToken()) {
      try {
        const meRes = await api.me();
        state.user = meRes.user;
        state.permissions = meRes.permissions || {};
      } catch {
        api.setToken("");
      }
    }

    updateAuthHeaderUI();
    await showHome();
  }

  Object.assign(window, {
    showHome, showVillageList, openCitizenSection, openReportsPage,
    handleTopAccountClick, openSuperAdminEntry, openLoginModal, closeLoginModal, switchAuthTab, fillDemoAccount, logout,
    quickTrackCode, toggleLanguage,
    openVillage, openModule, openModuleGlobal, notifyLockedModule,
    renderVillages, renderRecordTable, loadCurrentRecords, openRecordModal, closeModal, deleteRecord,
    saveStreetlightRow, exportStreetlightSurveyCSV, printStreetlightSurvey,
    openReportPortalIssueModal, closePortalIssueModal,
    exportCurrentCSV, printCurrentTable, printVillageSummary,
    openEstimationsPage, recalcEstimationPreview, loadEstimations, prefillEstimateFromIssue, editEstimation, resetEstimationForm, deleteEstimation, exportEstimationsCSV, printEstimationsReport,
    openManageVillagesPage, saveVillageRename,
    openCmsPage, switchCmsTab, editScheme, resetSchemeForm, toggleSchemeActive, deleteScheme,
    openUsersPage, openEditUserModal, closeEditUserModal, toggleUserActive
  });

  document.addEventListener("DOMContentLoaded", init);
})();
