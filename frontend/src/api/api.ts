import axios from "axios";

const apiBaseUrl = import.meta.env.VITE_API_URL || "/api";

const api = axios.create({
  baseURL: apiBaseUrl,
  // Cold serverless starts on slow mobile data need headroom, but a request
  // must still fail visibly instead of hanging a screen forever.
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = window.localStorage.getItem("athlytic-token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use((r)=>r,async (error)=>{
  const config = error?.config as (typeof error.config & { __athlyticRetried?: boolean; __athlyticRoleRetries?: number }) | undefined;
  const status = error?.response?.status as number | undefined;
  const isGet = String(config?.method || "get").toLowerCase() === "get";
  const transient = !error?.response || status === 502 || status === 503 || status === 504;
  // Retry reads once on a dropped/slow connection. Mutations are never
  // auto-retried: a goal/log POST may already have landed server-side.
  if (config && isGet && transient && !config.__athlyticRetried && !String(config.url || "").includes("/auth/")) {
    config.__athlyticRetried = true;
    await new Promise((resolve) => window.setTimeout(resolve, 900));
    return api.request(config);
  }
  // Workspace switch flips the UI immediately while switch-role refreshes
  // the token; data reads in that window (or with a pre-roles-claim token)
  // can 403 briefly. Retry reads twice before surfacing the error.
  if (config && isGet && status === 403 && (config.__athlyticRoleRetries || 0) < 2) {
    config.__athlyticRoleRetries = (config.__athlyticRoleRetries || 0) + 1;
    await new Promise((resolve) => window.setTimeout(resolve, config.__athlyticRoleRetries * 1400));
    return api.request(config);
  }
  if(error?.response?.status===401 && !String(error.config?.url||"").includes("/auth/login")){ window.localStorage.removeItem("athlytic-token"); window.localStorage.removeItem("athlytic-user"); if(window.location.pathname!=="/login") window.location.assign("/login"); } return Promise.reject(error); });


// --- Read cache -----------------------------------------------------------
// Navigating between sections remounted pages that refetched identical data,
// and shell + page often requested the same endpoint together. Cache GETs
// briefly, dedupe in-flight duplicates, and drop everything on any mutation
// so writes are never followed by stale reads. Short TTLs on coach/goal
// surfaces keep externally-assigned goals appearing within seconds.
type CachedRead = { expiresAt: number; data: unknown; status: number; headers: unknown };
const readCache = new Map<string, CachedRead>();
const inFlightReads = new Map<string, Promise<unknown>>();

export function clearApiReadCache() {
  readCache.clear();
  inFlightReads.clear();
}

function readTtlMs(url: string): number {
  if (url.startsWith("/auth/") || url.includes("/export") || url.includes("/pdf") || url.includes("/coach/invites/")) return 0;
  if (url.startsWith("/dashboard/notifications")) return 30000;
  if (url.startsWith("/dashboard") || url.startsWith("/coach") || url.startsWith("/goals")) return 5000;
  return 20000;
}

const rawGet = api.get.bind(api);
api.get = ((url: string, config?: Record<string, unknown>) => {
  const ttl = readTtlMs(url);
  const isBlob = (config as { responseType?: string } | undefined)?.responseType === "blob";
  if (!ttl || isBlob) return rawGet(url, config as never);
  const token = window.localStorage.getItem("athlytic-token") || "";
  const key = `${token.slice(-24)}|${url}|${JSON.stringify(config?.params || {})}|${JSON.stringify(config?.headers || {})}`;
  const hit = readCache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return Promise.resolve({ data: structuredClone(hit.data), status: hit.status, headers: hit.headers, config, statusText: "OK" });
  }
  const pending = inFlightReads.get(key);
  if (pending) return pending.then((r) => { const res = r as { data: unknown }; return { ...(r as object), data: structuredClone(res.data) }; });
  const request = rawGet(url, config as never).then((response) => {
    readCache.set(key, { expiresAt: Date.now() + ttl, data: structuredClone(response.data), status: response.status, headers: response.headers });
    return response;
  }).finally(() => inFlightReads.delete(key));
  inFlightReads.set(key, request as Promise<unknown>);
  return request;
}) as typeof api.get;

for (const method of ["post", "put", "patch", "delete"] as const) {
  const raw = api[method].bind(api) as (...args: unknown[]) => Promise<unknown>;
  (api as unknown as Record<string, unknown>)[method] = (...args: unknown[]) =>
    raw(...args).then((response) => { clearApiReadCache(); return response; });
}

export const authApi = {
  login: (payload: { email: string; password: string; role: string }) => api.post("/auth/login", { ...payload, email: payload.email.trim().toLowerCase() }),
  register: (payload: { name: string; email: string; password: string; role: string; sport?: string }) =>
    api.post("/auth/register", { ...payload, email: payload.email.trim().toLowerCase() }),
  switchRole: (role: string) => api.post("/auth/switch-role", { role }),
  demo: (role: string) => api.post("/auth/demo", { role }),
  requestPasswordReset: (email: string) => api.post("/auth/password-reset/request", { email: email.trim().toLowerCase() }),
  confirmPasswordReset: (payload: { token: string; password: string }) => api.post("/auth/password-reset/confirm", payload),
};

export const privacyApi = {
  exportData: () => api.get("/profile/me/export"),
  deleteAccount: () => api.delete("/profile/me", { data: { confirmation: "DELETE" } }),
};

export const profileApi = {
  getMe: () => api.get("/profile/me"),
  updateMe: (payload: Record<string, unknown>) => api.put("/profile/me", payload),
};

export const dashboardApi = {
  getAthleteDashboard: () => api.get("/dashboard/athlete"),
  getCoachDashboard: () => api.get("/dashboard/coach"),
  getNotifications: () => api.get("/dashboard/notifications"),
};

export const nutritionApi = {
  list: () => api.get("/nutrition"),
  summary: () => api.get("/nutrition/summary"),
  create: (payload: Record<string, unknown>) => api.post("/nutrition", payload),
  update: (id: string, payload: Record<string, unknown>) => api.put(`/nutrition/${id}`, payload),
  remove: (id: string) => api.delete(`/nutrition/${id}`),
};

export const workoutApi = {
  list: () => api.get("/workouts"),
  summary: () => api.get("/workouts/summary"),
  create: (payload: Record<string, unknown>) => api.post("/workouts", payload),
  update: (id: string, payload: Record<string, unknown>) => api.put(`/workouts/${id}`, payload),
  remove: (id: string) => api.delete(`/workouts/${id}`),
};

export const runningApi = {
  list: () => api.get("/running"),
  create: (payload: Record<string, unknown>) => api.post("/running", payload),
  update: (id: string, payload: Record<string, unknown>) => api.put(`/running/${id}`, payload),
  remove: (id: string) => api.delete(`/running/${id}`),
  delete: (id: string) => api.delete(`/running/${id}`),
};

export const sleepApi = {
  list: () => api.get("/sleep"),
  summary: () => api.get("/sleep/summary"),
  create: (payload: Record<string, unknown>) => api.post("/sleep", payload),
  update: (id: string, payload: Record<string, unknown>) => api.put(`/sleep/${id}`, payload),
  remove: (id: string) => api.delete(`/sleep/${id}`),
};

export const goalApi = {
  list: () => api.get("/goals"),
  create: (payload: Record<string, unknown>) => api.post("/goals", payload),
  updateProgress: (id: string, currentValue: number) => api.put(`/goals/${id}/progress`, { currentValue }),
};

export const communityApi = {
  list: () => api.get("/community"),
  create: (payload: Record<string, unknown>) => api.post("/community", payload),
};

export const reportsApi = {
  getWeeklyReports: () => api.get("/reports/weekly"),
  downloadWeeklyPdf: () => api.get("/reports/weekly/pdf", { responseType: "blob" }),
};

export const integrationApi = {
  status: () => api.get("/integrations"),
  connect: (provider: string) => api.get(`/integrations/${provider}/connect`),
  disconnect: (provider: string) => api.delete(`/integrations/${provider}`),
  syncProvider: (provider: string) => api.post(`/integrations/sync/${provider}`),
};

export const coachApi = {
  getAthletes: () => api.get("/coach/athletes"),
  getLinks: () => api.get("/coach/links"),
  createInvite: (payload: { athleteEmail: string; permissions: Record<string, boolean> }) => api.post("/coach/invites", payload),
  resendInvite: (linkId: string) => api.post(`/coach/links/${linkId}/resend`),
  revokeLink: (linkId: string) => api.post(`/coach/links/${linkId}/revoke`),
  getInvite: (code: string) => api.get(`/coach/invites/${encodeURIComponent(code)}`),
  respondToInvite: (code: string, payload: { decision: "accept" | "decline"; permissions?: Record<string, boolean> }) =>
    api.post(`/coach/invites/${encodeURIComponent(code)}/respond`, payload),
  getAthleteLinks: () => api.get("/coach/athlete-links"),
  getAthleteAccessAudit: () => api.get("/coach/athlete-access-audit"),
  updateAthleteLinkPermissions: (linkId: string, permissions: Record<string, boolean>) =>
    api.patch(`/coach/athlete-links/${linkId}/permissions`, { permissions }),
  revokeAthleteLink: (linkId: string) => api.post(`/coach/athlete-links/${linkId}/revoke`),
  updateNotes: (athleteId: string, notes: string) => api.put(`/coach/athletes/${athleteId}/notes`, { notes }),
  getAthletePerformance: (athleteId: string, viewId?: string) => api.get(`/coach/athletes/${athleteId}/performance`, {
    headers: { ...(viewId ? { "X-Coach-View-Id": viewId } : {}) },
  }),
  assignGoal: (athleteId: string, goalPayload: Record<string, unknown>) => api.post(`/coach/athletes/${athleteId}/goals`, goalPayload),
  updateFeedback: (athleteId: string, feedback: string) => api.put(`/coach/athletes/${athleteId}/feedback`, { feedback }),
};

export const biomarkerApi = {
  list: () => api.get("/biomarkers"),
  create: (payload: Record<string, unknown>) => api.post("/biomarkers", payload),
  update: (id: string, payload: Record<string, unknown>) => api.put(`/biomarkers/${id}`, payload),
  remove: (id: string) => api.delete(`/biomarkers/${id}`, { data: { confirmation: "DELETE" } }),
};

export default api;
