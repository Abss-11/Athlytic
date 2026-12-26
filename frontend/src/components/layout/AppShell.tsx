import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Suspense, useEffect, useState, useRef } from "react";
import { dashboardApi, runningApi } from "../../api/api";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useBillingPlan } from "../../lib/plans";
import Button from "../ui/Button";
import QuickLog from "./QuickLog";
import SiteFooter from "./SiteFooter";
import { getIndiaGreeting } from "../../lib/time";

const navItems = [
  { label: "Dashboard", path: "/dashboard", icon: "⌁" },
  { label: "Workouts", path: "/workouts", icon: "▣" },
  { label: "Nutrition", path: "/nutrition", icon: "◒" },
  { label: "Running", path: "/running", icon: "↗" },
  { label: "Goals", path: "/goals", icon: "◎" },
  { label: "Reports", path: "/reports", icon: "▤" },
  { label: "Integrations", path: "/integrations", icon: "◇" },
  { label: "Biomarkers", path: "/biomarkers", icon: "◌" },
  { label: "Profile", path: "/profile", icon: "●" },
];

type RunningReportRun = {
  distanceKm?: number;
  durationMinutes?: number;
  pace?: string;
  loggedAt?: string;
  createdAt?: string;
};

export default function AppShell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Exact-match highlight: /coach must not light up on /coach/pilot (and vice versa).
  const isNavActive = (path: string) => pathname === path;
  const { user, isAuthenticated, logout, switchRole, switchingRole, demoLogin } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { plan, isPro } = useBillingPlan();
  const greeting = getIndiaGreeting();
  const hasCoachWorkspace = user?.roles?.includes("coach") || user?.role === "coach";
  const hasAthleteWorkspace = user?.roles?.includes("athlete") || user?.role === "athlete";
  // Derive the visible workspace from the route, not only the active
  // role: during a switch the route changes before the token refresh
  // settles, and nav/switch labels must match where the user already is.
  const isCoachWorkspace = pathname.startsWith("/coach")
    ? true
    : pathname === "/profile"
      ? user?.role === "coach"
      : false;

  const [notifications, setNotifications] = useState<{ id: string; title: string; message: string; type: string }[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isOffline, setIsOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  const [isSlowConnection, setIsSlowConnection] = useState(false);

  useEffect(() => {
    const updateConnection = () => {
      setIsOffline(!navigator.onLine);
      const connection = (navigator as Navigator & { connection?: { effectiveType?: string; saveData?: boolean } }).connection;
      setIsSlowConnection(Boolean(connection?.saveData || connection?.effectiveType === "2g" || connection?.effectiveType === "slow-2g"));
    };
    updateConnection();
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
    connection?.addEventListener?.("change", updateConnection);
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
      connection?.removeEventListener?.("change", updateConnection);
    };
  }, []);
  const [showQuickLog, setShowQuickLog] = useState(false);
  const [isDemoSwitching, setIsDemoSwitching] = useState(false);
  const isSwitchingWorkspace = isDemoSwitching || switchingRole !== null;
  const [switchError, setSwitchError] = useState("");
  const notifRef = useRef<HTMLDivElement>(null);

  const [showReportModal, setShowReportModal] = useState(false);
  const [reportStats, setReportStats] = useState<{
    totalKm: number;
    avgPace: string;
    activeDay: string;
  } | null>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);

  const handleOpenReport = async () => {
    setShowReportModal(true);
    setIsGeneratingReport(true);
    try {
      const response = await runningApi.list();
      const runs = Array.isArray(response.data) ? response.data : [];
      
      if (runs.length === 0) {
        setReportStats({
          totalKm: 0,
          avgPace: "N/A",
          activeDay: "None (no runs yet)"
        });
        return;
      }

      // Calculate Total Km
      const totalKm = runs.reduce((sum: number, run: RunningReportRun) => sum + (run.distanceKm ?? 0), 0);
      
      // Average pace is total time / total distance (distance-weighted),
      // matching average speed; a simple mean of paces does not reconcile.
      const totalDurationMinutes = runs.reduce((sum: number, run: RunningReportRun) => sum + (run.durationMinutes ?? 0), 0);
      let avgPace = "N/A";
      if (totalKm > 0 && totalDurationMinutes > 0) {
        const avgSeconds = Math.round((totalDurationMinutes * 60) / totalKm);
        avgPace = `${Math.floor(avgSeconds / 60)}:${String(avgSeconds % 60).padStart(2, "0")} /km`;
      }

      // Calculate Most Active Day
      const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const counts: Record<string, number> = {};
      runs.forEach((run: RunningReportRun) => {
        const date = run.loggedAt || run.createdAt;
        if (date) {
          const dayName = days[new Date(date).getDay()];
          counts[dayName] = (counts[dayName] || 0) + 1;
        }
      });

      let activeDay = "None";
      let maxCount = 0;
      Object.entries(counts).forEach(([day, countVal]) => {
        if (countVal > maxCount) {
          maxCount = countVal;
          activeDay = day;
        }
      });

      if (activeDay === "None" && runs.length > 0) {
        activeDay = "Monday";
      }

      setReportStats({
        totalKm: Math.round(totalKm * 10) / 10,
        avgPace,
        activeDay
      });
    } catch (err) {
      console.error("Failed to generate report:", err);
    } finally {
      setIsGeneratingReport(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated && user?.role === "athlete") {
      dashboardApi.getNotifications().then(res => setNotifications(res.data)).catch(console.error);
    }
  }, [isAuthenticated, user]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleDemoSwitch = () => {
    if (isSwitchingWorkspace || !user?.isDemo) return;
    const nextRole = user.role === "coach" ? "athlete" : "coach";
    setIsDemoSwitching(true);
    setSwitchError("");
    void demoLogin(nextRole)
      .then(() => navigate(nextRole === "coach" ? "/coach" : "/dashboard"))
      .catch(() => setSwitchError("Could not load the other demo workspace. Please try again."))
      .finally(() => setIsDemoSwitching(false));
  };

  const handleSwitchWorkspace = () => {
    if (isSwitchingWorkspace) return;
    const nextRole = isCoachWorkspace ? "athlete" : "coach";
    setSwitchError("");
    // switchRole flips an entitled dual-role account synchronously, so
    // navigate immediately; waiting for the token-refresh round-trip made
    // the button look dead on cold starts. On failure the context reverts
    // the role and the route guard returns here with the error shown.
    const switching = switchRole(nextRole);
    navigate(nextRole === "coach" ? "/coach" : "/dashboard");
    void switching.catch((error: unknown) => {
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setSwitchError(message || "Could not switch workspace. Please try again.");
    });
  };

  // Warm the other workspace's lazy chunk immediately on shell mount.
  // The old idle/1.2s delay left exactly the first click after login
  // waiting on a cold chunk fetch while dashboard data/charts kept the
  // main thread and network busy, so the switch looked dead.
  useEffect(() => {
    if (!hasCoachWorkspace || !hasAthleteWorkspace || user?.isDemo) return;
    void import("../../pages/CoachDashboardPage").catch(() => {});
    void import("../../pages/AthleteDashboardPage").catch(() => {});
  }, [hasAthleteWorkspace, hasCoachWorkspace, user?.isDemo]);

  const workspaceNavItems =
    isCoachWorkspace
      ? [
          { label: "Coach Portal", path: "/coach", icon: "◉" },
          { label: "Invite Pilot", path: "/coach/pilot", icon: "◎" },
          { label: "Profile", path: "/profile", icon: "○" },
        ]
      : navItems;

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-app">
      <div className="pointer-events-none absolute inset-0 opacity-70">
        <div className="absolute -top-24 left-[8%] h-72 w-72 rounded-full bg-app-primary/14 blur-3xl" />
        <div className="absolute -right-24 top-[22%] h-72 w-72 rounded-full bg-app-accent/16 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-[1600px] flex-col px-2 pb-24 pt-2 sm:px-3 sm:pt-3 md:px-5 lg:flex-row lg:gap-5 lg:pb-6 lg:pt-5">
        <aside className="glass-panel mb-4 hidden w-full flex-col gap-5 p-4 lg:sticky lg:top-5 lg:mb-0 lg:flex lg:h-[calc(100vh-2.5rem)] lg:w-80 lg:p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-app-primary to-app-accent text-lg font-black text-white shadow-lift">
                A
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-app-text-soft [letter-spacing:0.16em]">Athlytic</p>
                <h1 className="text-2xl font-bold text-app-text">Performance OS</h1>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="focus-ring rounded-2xl border border-app-border bg-app-surface px-3 py-2 text-sm font-semibold text-app-text transition hover:-translate-y-0.5 hover:border-app-primary"
              aria-label="Toggle color theme"
            >
              {theme === "dark" ? "☀" : "☾"}
            </button>
          </div>

          <div className="panel-hero hidden p-5 text-white sm:block">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-semibold uppercase text-white/70 [letter-spacing:0.16em]">Current focus</p>
              <span className="rounded-full border border-white/30 bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase text-white/80 [letter-spacing:0.12em]">
                Build
              </span>
            </div>
            <h2 className="mt-2 text-2xl font-bold">Spring Performance Block</h2>
            <p className="mt-3 text-sm leading-6 text-white/80">
              Stay sharp on protein, recovery, and running efficiency through race week.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="metric-chip border-white/20 bg-white/10 text-white/90">Sleep consistency</span>
              <span className="metric-chip border-white/20 bg-white/10 text-white/90">Progressive load</span>
            </div>
          </div>

          <nav className="-mx-1 flex gap-2 overflow-x-auto pb-1 lg:mx-0 lg:grid lg:overflow-visible lg:pb-0">
            {workspaceNavItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === "/coach"}
                className={() =>
                  `group flex shrink-0 items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium transition lg:w-full ${
                    isNavActive(item.path)
                      ? "bg-app-primary/14 text-app-text ring-1 ring-inset ring-app-primary/35"
                      : "text-app-text-soft hover:translate-x-1 hover:bg-app-surface-strong hover:text-app-text"
                  }`
                }
              >
                {() => (
                  <>
                    <span
                      className={`grid h-7 w-7 place-items-center rounded-xl text-xs transition ${
                        isNavActive(item.path) ? "bg-app-primary text-white" : "bg-app-surface-strong text-app-text-soft group-hover:text-app-primary"
                      }`}
                    >
                      {item.icon}
                    </span>
                    {item.label}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {hasCoachWorkspace && hasAthleteWorkspace ? (
            <div>
            <Button
              variant="secondary"
              className="w-full"
              disabled={isSwitchingWorkspace}
              aria-busy={switchingRole !== null}
              onClick={handleSwitchWorkspace}
            >
              {switchingRole ? (
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  Switching to {switchingRole} workspace...
                </span>
              ) : isCoachWorkspace ? "Switch to athlete workspace" : "Switch to coach workspace"}
            </Button>
            {switchError ? <p role="alert" className="mt-2 text-sm text-app-danger">{switchError}</p> : null}
            </div>
          ) : null}

          <div className="mt-auto rounded-3xl border border-app-border/70 bg-app-surface-strong/80 p-5">
            <p className="text-xs font-semibold uppercase text-app-text-soft [letter-spacing:0.16em]">Logged in as</p>
            <h3 className="mt-2 text-lg font-semibold text-app-text">{user?.name ?? "Guest user"}</h3>
            <p className="break-all text-sm text-app-text-soft">{user?.email ?? "guest@athlytic.app"}</p>
            <div className="mt-4 rounded-2xl border border-app-border/70 bg-app-surface px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-app-text-soft">Plan</p>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${isPro ? "bg-app-accent/16 text-app-accent" : "bg-app-primary/12 text-app-primary"}`}>
                  {isPro ? "Pro" : "Free"}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-app-text">{plan.name}</p>
            </div>
            <Button
              variant="secondary"
              className="mt-4 w-full"
              onClick={() => {
                if (isPro) {
                  void handleOpenReport();
                  return;
                }
                navigate("/profile");
              }}
            >
              {isPro ? "Weekly report ready" : "Weekly reports coming soon"}
            </Button>
            <Button
              variant="ghost"
              className="mt-3 w-full"
              onClick={() => {
                logout();
                window.location.replace("/login");
              }}
            >
              Log out
            </Button>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="glass-panel flex min-h-[calc(100vh-2rem)] flex-col overflow-hidden">
            <div className="relative z-50 border-b border-app-border/80 bg-app-surface/58 px-4 py-4 backdrop-blur sm:px-5 md:px-8">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="text-sm text-app-text-soft">{greeting}, {user?.name?.split(" ")[0] ?? "athlete"}</p>
                  <h2 className="text-2xl font-bold text-app-text">Your next session, grounded in your data.</h2>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="metric-chip">Live data</span>
                    <span className="metric-chip">Daily reset</span>
                    <span className="metric-chip">Coach-ready</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3" ref={notifRef}>
                  <div className="relative">
                    <Button variant="ghost" onClick={() => setShowNotifications(!showNotifications)} className="relative">
                      Alerts
                      {notifications.filter((n) => n.type !== "success").length > 0 && (
                        <span className="absolute right-1 top-1 flex h-2.5 w-2.5">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-app-danger opacity-75" />
                          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-app-danger" />
                        </span>
                      )}
                    </Button>
                    {showNotifications && (
                      <div className="absolute right-0 top-full z-50 mt-2 max-h-96 w-[min(20rem,calc(100vw-3rem))] overflow-y-auto rounded-3xl border border-app-border bg-app-surface/95 p-4 shadow-lift backdrop-blur-xl">
                        <h3 className="mb-3 text-sm font-bold text-app-text">Alerts & Insights</h3>
                        <div className="flex flex-col gap-2">
                          {notifications.map((n) => (
                            <div key={n.id} className={`rounded-2xl border p-3 ${n.type === "warning" ? "border-app-danger/20 bg-app-danger/10" : n.type === "success" ? "border-app-success/20 bg-app-success/10" : "border-app-border bg-app-surface"}`}>
                              <p className={`text-sm font-semibold ${n.type === "warning" ? "text-app-danger" : n.type === "success" ? "text-app-success" : "text-app-text"}`}>{n.title}</p>
                              <p className="text-xs mt-1 text-app-text-soft">{n.message}</p>
                            </div>
                          ))}
                          {notifications.length === 0 && <p className="text-xs text-app-text-soft">No new notifications.</p>}
                        </div>
                      </div>
                    )}
                  </div>
                  {!isCoachWorkspace ? (
                    <Button variant="ghost" onClick={() => navigate("/integrations")}>View integrations</Button>
                  ) : null}
                  <Button variant="ghost" className="lg:hidden" onClick={toggleTheme} aria-label="Toggle color theme">
                    {theme === "dark" ? "Light" : "Dark"}
                  </Button>
                  {hasCoachWorkspace && hasAthleteWorkspace ? (
                    <Button variant="secondary" className="lg:hidden" disabled={isSwitchingWorkspace} aria-busy={switchingRole !== null} onClick={handleSwitchWorkspace}>
                      {switchingRole ? (
                        <span className="inline-flex items-center gap-2">
                          <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                          Switching...
                        </span>
                      ) : isCoachWorkspace ? "Athlete workspace" : "Coach workspace"}
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    className="lg:hidden"
                    onClick={() => {
                      logout();
                      window.location.replace("/login");
                    }}
                  >
                    Log out
                  </Button>
                </div>
              </div>
              {switchError ? <p role="alert" className="mt-2 text-sm text-app-danger lg:hidden">{switchError}</p> : null}
              <nav aria-label="All sections" className="mobile-snap-row -mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1 lg:hidden">
                {workspaceNavItems.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === "/coach"}
                    className={() =>
                      `focus-ring shrink-0 rounded-full px-4 py-2.5 text-sm font-semibold transition ${
                        isNavActive(item.path)
                          ? "bg-app-primary/14 text-app-text ring-1 ring-inset ring-app-primary/35"
                          : "bg-app-surface-strong/70 text-app-text-soft hover:text-app-text"
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
              </nav>
            </div>
            <div className="bottom-safe px-4 py-5 sm:px-5 sm:py-6 md:px-8 lg:pb-8">
              {switchingRole ? (
                <div role="status" aria-live="polite" className="mb-5 flex items-center gap-3 rounded-3xl border border-app-primary/30 bg-app-primary/10 px-4 py-3 text-sm font-semibold text-app-text">
                  <span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-app-primary border-t-transparent" />
                  Switching to {switchingRole} workspace...
                </div>
              ) : null}
              {isOffline || isSlowConnection ? (
                <div role="status" className="mb-5 rounded-3xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
                  {isOffline
                    ? "You are offline. Athlytic will keep showing this screen; new data loads when the connection returns."
                    : "Slow connection detected. Screens may take longer; Athlytic retries reads automatically."}
                </div>
              ) : null}
              {user?.isDemo ? (
                <div role="status" className="mb-5 flex flex-col gap-3 rounded-3xl border border-app-primary/30 bg-app-primary/10 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-black text-app-text">Demo data — {user.role} workspace</p>
                    <p className="mt-1 text-xs leading-5 text-app-text-soft">Rich sample records for exploration. Read-only; resets fresh every time you enter demo.</p>
                    {switchError ? <p role="alert" className="mt-1 text-xs font-semibold text-app-danger">{switchError}</p> : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button type="button" variant="secondary" disabled={isSwitchingWorkspace} onClick={handleDemoSwitch}>
                      {isSwitchingWorkspace ? "Loading..." : user.role === "coach" ? "Athlete demo" : "Coach demo"}
                    </Button>
                    <Button type="button" onClick={() => { logout(); navigate("/signup?plan=free"); }}>Create free account</Button>
                  </div>
                </div>
              ) : null}
              <Suspense
                fallback={
                  <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 py-24 text-sm font-medium text-app-text-soft">
                    <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-app-primary border-t-transparent" />
                    {switchingRole ? `Switching to ${switchingRole} workspace...` : "Loading..."}
                  </div>
                }
              >
                <Outlet />
              </Suspense>
              <SiteFooter />
            </div>
          </div>
        </main>
      </div>

      <nav aria-label="Primary" className={`fixed inset-x-2 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[70] grid gap-1 rounded-[1.35rem] border border-app-border/80 bg-app-surface/95 p-2 shadow-lift backdrop-blur-xl sm:inset-x-3 lg:hidden ${isCoachWorkspace ? "grid-cols-4" : "grid-cols-5"}`}>
        {(isCoachWorkspace
          ? [
              { label: "Coach", path: "/coach" },
              { label: "Pilot", path: "/coach/pilot" },
              { label: "Log", path: "#" },
              { label: "Profile", path: "/profile" },
            ]
          : [
              { label: "Home", path: "/dashboard" },
              { label: "Training", path: "/workouts" },
              { label: "Log", path: "#" },
              { label: "Progress", path: "/running" },
              { label: "Profile", path: "/profile" },
            ]).map((item) =>
          item.path === "#" ? (
            <button
              key={item.label}
              type="button"
              onClick={() => setShowQuickLog(true)}
              aria-label="Open quick log" className="focus-ring grid min-h-11 min-w-0 place-items-center rounded-2xl bg-app-accent px-1 py-3 text-xs font-black text-slate-950"
            >
              +
            </button>
          ) : (
            <NavLink
              key={item.label}
              to={item.path}
              end={item.path === "/coach"}
              className={() =>
                `focus-ring flex min-h-11 min-w-0 items-center justify-center truncate rounded-2xl px-1 py-3 text-center text-[11px] font-semibold transition ${
                  isNavActive(item.path) ? "bg-app-primary/14 text-app-primary" : "text-app-text-soft"
                }`
              }
            >
              {item.label}
            </NavLink>
          )
        )}
      </nav>

      {!user?.isDemo ? <QuickLog isOpen={showQuickLog} onOpen={() => setShowQuickLog(true)} onClose={() => setShowQuickLog(false)} /> : null}

      {/* Weekly Performance Report Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-md border border-app-border/40 bg-app-surface/95 p-6 shadow-soft md:p-8">
            <div className="mb-6 flex items-center justify-between border-b border-app-border/40 pb-4">
              <div>
                <p className="text-xs uppercase tracking-[0.24em] text-app-accent font-semibold">Running Report</p>
                <h3 className="text-2xl font-bold text-app-text mt-1">All Logged Runs</h3>
              </div>
              <button
                onClick={() => setShowReportModal(false)}
                className="rounded-xl border border-app-border bg-app-surface px-3 py-1.5 text-xs font-semibold text-app-text transition hover:border-app-danger"
              >
                Close
              </button>
            </div>

            {isGeneratingReport ? (
              <div className="flex flex-col items-center justify-center py-8">
                <span className="animate-spin h-8 w-8 border-4 border-app-primary border-t-transparent rounded-full mb-3"></span>
                <p className="text-sm text-app-text-soft">Compiling performance database...</p>
              </div>
            ) : reportStats ? (
              <div className="space-y-5">
                <div className="rounded-2xl border border-app-border/40 bg-app-surface-strong/60 p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-app-text-soft">Total Distance</p>
                    <p className="mt-1 text-2xl font-bold text-app-primary">{reportStats.totalKm} km</p>
                  </div>
                  <span className="text-3xl">🏃‍♂️</span>
                </div>

                <div className="rounded-2xl border border-app-border/40 bg-app-surface-strong/60 p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-app-text-soft">Average Pace</p>
                    <p className="mt-1 text-2xl font-bold text-app-accent">{reportStats.avgPace}</p>
                  </div>
                  <span className="text-3xl">⚡</span>
                </div>

                <div className="rounded-2xl border border-app-border/40 bg-app-surface-strong/60 p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-app-text-soft">Most Active Day</p>
                    <p className="mt-1 text-2xl font-bold text-app-text">{reportStats.activeDay}</p>
                  </div>
                  <span className="text-3xl">📅</span>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-app-primary/10 to-app-accent/10 border border-app-border/40 p-4">
                  <p className="text-sm font-semibold text-app-text">Performance Insight</p>
                  <p className="mt-1.5 text-xs text-app-text-soft leading-5">
                    {reportStats.totalKm > 0 
                      ? `Your runs on ${reportStats.activeDay}s are driving your cardiovascular gains. Maintain your average pace of ${reportStats.avgPace} as you dial in your training block.`
                      : "Start logging your running sessions to generate personalized weekly insights and see your metrics compile here!"
                    }
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
