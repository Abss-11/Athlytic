import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { profileApi } from "../api/api";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import SiteFooter from "../components/layout/SiteFooter";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { isValidEmail } from "../lib/validation";
import type { UserRole } from "../types";

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, demoLogin } = useAuth();
  const { pushToast } = useToast();
  const [role, setRole] = useState<UserRole>("athlete");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [demoRole, setDemoRole] = useState<UserRole | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    if (!isValidEmail(email)) {
      setError("Enter a valid email address.");
      setIsSubmitting(false);
      return;
    }

    try {
      await login(email, password, role);
      // Warm both workspace chunks during the profile check below, so a
      // switch click immediately after landing never waits on a cold
      // lazy-chunk fetch.
      void import("./CoachDashboardPage").catch(() => {});
      void import("./AthleteDashboardPage").catch(() => {});
      pushToast("Logged in successfully.", "success");
      const pendingInvite = window.localStorage.getItem("athlytic-pending-coach-invite");
      if (pendingInvite && role === "athlete") {
        window.localStorage.removeItem("athlytic-pending-coach-invite");
        navigate(`/coach-consent?code=${encodeURIComponent(pendingInvite)}`);
        return;
      }

      if (role === "coach") { window.localStorage.removeItem("athlytic-pending-coach-invite");
        navigate("/coach");
        return;
      }

      try {
        const profileResponse = await profileApi.getMe();
        const hasEnoughProfileData = Boolean(profileResponse.data?.macroPlan?.hasEnoughProfileData);
        navigate(hasEnoughProfileData ? "/dashboard" : "/onboarding");
      } catch {
        navigate("/onboarding");
      }
    } catch (submissionError) {
      if (axios.isAxiosError(submissionError)) {
        setError(submissionError.response?.data?.message || "Unable to log in right now.");
        pushToast(submissionError.response?.data?.message || "Unable to log in right now.", "error");
      } else {
        setError("Unable to log in right now.");
        pushToast("Unable to log in right now.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDemo(nextRole: UserRole) {
    setError("");
    setDemoRole(nextRole);
    try {
      await demoLogin(nextRole);
      pushToast("Demo workspace ready — sample data, read-only.", "success");
      navigate(nextRole === "coach" ? "/coach" : "/dashboard");
    } catch {
      setError("Demo workspace could not be loaded right now. Please try again.");
    } finally {
      setDemoRole(null);
    }
  }

  return (
    <div className="grid min-h-screen bg-app px-4 py-6 lg:grid-cols-[1.05fr_0.95fr] lg:px-6">
      <section className="panel-hero hidden min-h-[calc(100vh-3rem)] p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase text-white/62 [letter-spacing:0.16em]">Athlytic access</p>
          <h1 className="mt-4 max-w-2xl text-6xl font-bold leading-[1.02]">Return to your performance workspace.</h1>
          <p className="mt-5 max-w-xl text-base leading-8 text-white/72">
            Jump back into training load, macros, sleep, running trends, and coach feedback without losing the day&apos;s context.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {["Readiness", "Fueling", "Training"].map((item) => (
            <div key={item} className="rounded-3xl border border-white/16 bg-white/10 p-4 backdrop-blur">
              <p className="text-sm text-white/62">{item}</p>
              <p className="mt-2 text-2xl font-bold">Live</p>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col items-center justify-center py-6 lg:py-0">
        <Card className="w-full max-w-md p-5 sm:p-8">
          <p className="field-label">Welcome back</p>
          <h2 className="mt-3 text-4xl font-bold text-app-text">Log into Athlytic</h2>
          <p className="mt-3 text-sm leading-7 text-app-text-soft">
            Enter your one Athlytic account credentials, then choose the athlete or coach workspace you want to open.
          </p>

          <form className="mt-8 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="login-email" className="mb-2 block text-sm font-semibold text-app-text">Email address</label>
              <Input id="login-email" name="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} />
            </div>
            <div>
              <label htmlFor="login-password" className="mb-2 block text-sm font-semibold text-app-text">Password</label>
              <div className="relative">
                <Input id="login-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} className="pr-20" />
                <button type="button" onClick={() => setShowPassword((current) => !current)} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-app-primary">
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-3xl bg-app-surface-strong/70 p-1.5">
            <button
              type="button"
              onClick={() => { setRole("athlete"); setError(""); }}
              className={`focus-ring rounded-2xl px-4 py-3 text-sm font-semibold transition ${
                role === "athlete" ? "bg-app-primary text-white shadow-lift" : "text-app-text-soft hover:text-app-text"
              }`}
            >
              Athlete
            </button>
            <button
              type="button"
              onClick={() => { setRole("coach"); setError(""); }}
              className={`focus-ring rounded-2xl px-4 py-3 text-sm font-semibold transition ${
                role === "coach" ? "bg-app-accent text-slate-950 shadow-lift" : "text-app-text-soft hover:text-app-text"
              }`}
            >
              Coach
            </button>
          </div>
          {error ? <p role="alert" className="text-sm text-app-danger">{error}</p> : null}
          <Button className="w-full" disabled={isSubmitting}>
            {isSubmitting ? "Logging in..." : "Log in"}
          </Button>
          <Link to="/forgot-password" className="text-center text-sm font-semibold text-app-primary hover:underline">
            Forgot password?
          </Link>
          </form>

          <div className="mt-6 rounded-3xl border border-app-primary/25 bg-app-primary/8 p-4">
            <p className="text-sm font-bold text-app-text">Explore with rich sample data</p>
            <p className="mt-1 text-xs leading-5 text-app-text-soft">One click, no signup. Demo data is clearly labelled, read-only, and resets on entry.</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Button type="button" variant="secondary" disabled={demoRole !== null} onClick={() => void handleDemo("athlete")}>
                {demoRole === "athlete" ? "Loading..." : "Athlete demo"}
              </Button>
              <Button type="button" variant="secondary" disabled={demoRole !== null} onClick={() => void handleDemo("coach")}>
                {demoRole === "coach" ? "Loading..." : "Coach demo"}
              </Button>
            </div>
          </div>

          <p className="mt-6 text-sm text-app-text-soft">
            New to Athlytic?{" "}
            <Link to="/signup" className="font-semibold text-app-primary">
              Create an account
            </Link>
          </p>
        </Card>
        <SiteFooter />
      </section>
    </div>
  );
}
