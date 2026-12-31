(function () {
  const TOKEN_KEY = "peddamandyam_auth_token";

  function getApiBase() {
    if (window.PANCHAYAT_API_BASE) {
      return window.PANCHAYAT_API_BASE;
    }
    const { protocol, hostname, port, origin } = window.location;
    if (protocol === "file:") {
      return "http://localhost:5000";
    }
    // Support running Frontend separately in VS Code Live Server (e.g., 127.0.0.1:5500)
    // while Backend runs on http://localhost:5000
    const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
    if (isLocal && port && port !== "5000") {
      return "http://localhost:5000";
    }
    return origin;
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || "";
  }

  function setToken(token) {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  }

  async function request(path, options = {}) {
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {})
    };

    const token = getToken();
    if (token && !options.skipAuth) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
      response = await fetch(`${getApiBase()}${path}`, {
        ...options,
        headers
      });
    } catch (err) {
      const error = new Error("Cannot connect to the Panchayat server. Make sure the backend is running on port 5000.");
      error.status = 0;
      throw error;
    }

    let payload = {};
    try {
      payload = await response.json();
    } catch {
      payload = {};
    }

    if (!response.ok) {
      const error = new Error(payload.message || `Request failed (${response.status})`);
      error.status = response.status;
      error.payload = payload;
      if (response.status === 401 && !options.skipAuth) {
        setToken("");
        window.dispatchEvent(new CustomEvent("auth:expired", { detail: error.message }));
      }
      throw error;
    }

    return payload;
  }

  window.PanchayatAPI = {
    getToken,
    setToken,
    health: () => request("/api/health", { skipAuth: true }),
    publicOverview: () => request("/api/public/overview", { skipAuth: true }),
    publicCms: () => request("/api/cms/public", { skipAuth: true }),
    getStreetlightSummary: () => request("/api/public/streetlights-summary", { skipAuth: true }),
    updateStreetlightSummary: (villageId, data) =>
      request(`/api/villages/${villageId}/streetlights-summary`, {
        method: "PUT",
        body: JSON.stringify(data)
      }),
    submitPublicComplaint: (data) =>
      request("/api/public/complaints", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify(data)
      }),
    trackPublicComplaint: (code) =>
      request(`/api/public/complaints/track?code=${encodeURIComponent(code)}`, { skipAuth: true }),
    register: (data) =>
      request("/api/auth/register", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify(data)
      }),
    login: (email, password) =>
      request("/api/auth/login", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({ email, password })
      }),
    me: () => request("/api/auth/me"),
    listUsers: () => request("/api/auth/users"),
    createUser: (data) =>
      request("/api/auth/users", {
        method: "POST",
        body: JSON.stringify(data)
      }),
    updateUser: (id, data) =>
      request(`/api/auth/users/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data)
      }),
    getMeta: () => request("/api/villages/meta"),
    getVillages: () => request("/api/villages"),
    createVillage: (data) =>
      request("/api/villages", {
        method: "POST",
        body: JSON.stringify(data)
      }),
    updateVillage: (id, data) =>
      request(`/api/villages/${id}`, {
        method: "PUT",
        body: JSON.stringify(data)
      }),
    getStats: () => request("/api/villages/stats"),
    getRecords: (params = {}) => {
      const qs = new URLSearchParams();
      if (params.villageId) qs.set("villageId", String(params.villageId));
      if (params.module) qs.set("module", params.module);
      if (params.status) qs.set("status", params.status);
      if (params.search) qs.set("search", params.search);
      if (params.superOnly) qs.set("superOnly", "1");
      const query = qs.toString() ? `?${qs.toString()}` : "";
      return request(`/api/records${query}`);
    },
    createRecord: (data) =>
      request("/api/records", {
        method: "POST",
        body: JSON.stringify(data)
      }),
    updateRecord: (id, data) =>
      request(`/api/records/${id}`, {
        method: "PUT",
        body: JSON.stringify(data)
      }),
    deleteRecord: (id) =>
      request(`/api/records/${id}`, {
        method: "DELETE"
      }),
    reportPortalIssue: (data) =>
      request("/api/records/report-portal-issue", {
        method: "POST",
        body: JSON.stringify(data)
      }),
    // Super Admin Roads & Drainage Estimations
    getEstimations: (params = {}) => {
      const qs = new URLSearchParams();
      if (params.villageId) qs.set("villageId", String(params.villageId));
      if (params.workType) qs.set("workType", params.workType);
      if (params.status) qs.set("status", params.status);
      const query = qs.toString() ? `?${qs.toString()}` : "";
      return request(`/api/estimations${query}`);
    },
    createEstimation: (data) =>
      request("/api/estimations", {
        method: "POST",
        body: JSON.stringify(data)
      }),
    updateEstimation: (id, data) =>
      request(`/api/estimations/${id}`, {
        method: "PUT",
        body: JSON.stringify(data)
      }),
    deleteEstimation: (id) =>
      request(`/api/estimations/${id}`, {
        method: "DELETE"
      }),
    // Super Admin CMS (Settings & Schemes)
    getSettings: () => request("/api/cms/settings"),
    saveSettings: (settings) =>
      request("/api/cms/settings", {
        method: "PUT",
        body: JSON.stringify({ settings })
      }),
    getSchemes: () => request("/api/cms/schemes"),
    createScheme: (data) =>
      request("/api/cms/schemes", {
        method: "POST",
        body: JSON.stringify(data)
      }),
    updateScheme: (id, data) =>
      request(`/api/cms/schemes/${id}`, {
        method: "PUT",
        body: JSON.stringify(data)
      }),
    deleteScheme: (id) =>
      request(`/api/cms/schemes/${id}`, {
        method: "DELETE"
      })
  };
})();
