import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import SiteFooter from "../components/layout/SiteFooter";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { isValidEmail } from "../lib/validation";
import type { UserRole } from "../types";
import { getPlan, type PlanId } from "../lib/plans";

export default function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register } = useAuth();
  const { pushToast } = useToast();
  const [role, setRole] = useState<UserRole>("athlete");
  const inviteCode = searchParams.get("invite") || "";
  const invitedEmail = searchParams.get("email") || "";
  const [form, setForm] = useState({
    name: "",
    email: invitedEmail,
    password: "",
    sport: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const requestedPlan = searchParams.get("plan") as PlanId | null;
  const selectedPlan = requestedPlan && ["free", "pro_monthly", "pro_yearly", "student"].includes(requestedPlan) ? getPlan(requestedPlan) : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    if (!form.name.trim()) {
      setError("Enter your name to create an account.");
      setIsSubmitting(false);
      return;
    }

    if (!isValidEmail(form.email)) {
      setError("Enter a valid email address.");
      setIsSubmitting(false);
      return;
    }

    if (form.password.length < 8) {
      setError("Password must be at least 8 characters.");
      setIsSubmitting(false);
      return;
    }

    try {
      await register({
        name: form.name,
        email: form.email,
        password: form.password,
        role,
        sport: form.sport,
      });
      pushToast("Account created successfully.", "success");
      const pendingInvite = window.localStorage.getItem("athlytic-pending-coach-invite") || inviteCode;
      if (pendingInvite && role === "athlete") {
        window.localStorage.removeItem("athlytic-pending-coach-invite");
        navigate(`/coach-consent?code=${encodeURIComponent(pendingInvite)}`);
        return;
      }

      navigate(role === "coach" ? "/coach" : "/onboarding");
    } catch (submissionError) {
      if (axios.isAxiosError(submissionError)) {
        setError(submissionError.response?.data?.message || "Unable to create your account.");
        pushToast(submissionError.response?.data?.message || "Unable to create your account.", "error");
      } else {
        setError("Unable to create your account.");
        pushToast("Unable to create your account.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-app px-4 py-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-6">
      <section className="hidden items-center lg:flex">
        <div className="max-w-xl">
          <p className="field-label">Start your workspace</p>
          <h1 className="mt-4 text-6xl font-bold leading-[1.02] text-app-text">Set up the system behind your next training block.</h1>
          <p className="mt-5 text-base leading-8 text-app-text-soft">
            Create one account and choose a workspace. The same email and password can be enabled for both athlete and coach workspaces.
          </p>
          <div className="mt-8 grid gap-3">
            {["Profile and macro personalization", "Daily performance dashboard", "Coach-ready athlete notes"].map((item) => (
              <div key={item} className="surface-tile font-semibold text-app-text">
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="flex flex-col items-center justify-center">
      <Card className="w-full max-w-xl p-5 sm:p-8">
        <p className="field-label">Create account</p>
        <h2 className="mt-3 text-4xl font-bold text-app-text">Join Athlytic</h2>
        {inviteCode ? (
          <p className="mt-3 rounded-2xl border border-app-primary/20 bg-app-primary/8 p-3 text-sm leading-6 text-app-text-soft">
            This registration is connected to a coach invite. The invited email is prefilled; create the athlete workspace, then review and accept the requested permissions.
          </p>
        ) : null}
        {selectedPlan ? (
          <p className="mt-3 rounded-2xl border border-app-primary/20 bg-app-primary/8 p-3 text-sm text-app-text-soft">
            Selected plan: <span className="font-semibold text-app-text">{selectedPlan.name}</span>. Paid plans are coming soon; your account will start on Free and no charge will be made.
          </p>
        ) : null}
        <form className="mt-8 grid gap-4" onSubmit={handleSubmit}>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="signup-name" className="mb-2 block text-sm font-semibold text-app-text">Full name</label>
              <Input id="signup-name" name="name" autoComplete="name" placeholder="Your full name" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
            </div>
            <div>
              <label htmlFor="signup-email" className="mb-2 block text-sm font-semibold text-app-text">Email address</label>
              <Input id="signup-email" name="email" type="email" autoComplete="email" placeholder="you@example.com" readOnly={Boolean(inviteCode)} value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} />
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="signup-password" className="mb-2 block text-sm font-semibold text-app-text">Password</label>
              <div className="relative">
                <Input id="signup-password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} className="pr-20" />
                <button type="button" onClick={() => setShowPassword((current) => !current)} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-app-primary">
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="signup-sport" className="mb-2 block text-sm font-semibold text-app-text">Primary sport or team</label>
              <Input id="signup-sport" name="sport" placeholder="Optional" value={form.sport} onChange={(event) => setForm((current) => ({ ...current, sport: event.target.value }))} />
            </div>
          </div>
          {inviteCode ? (
            <p className="rounded-3xl bg-app-surface-strong/70 px-4 py-3 text-sm font-semibold text-app-text">Athlete workspace required for this invite</p>
          ) : <div className="grid grid-cols-2 gap-3 rounded-3xl bg-app-surface-strong/70 p-1.5">
            <button
              type="button"
              onClick={() => setRole("athlete")}
              className={`focus-ring rounded-2xl px-4 py-3 text-sm font-semibold transition ${
                role === "athlete" ? "bg-app-primary text-white shadow-lift" : "text-app-text-soft hover:text-app-text"
              }`}
            >
              Athlete account
            </button>
            <button
              type="button"
              onClick={() => setRole("coach")}
              className={`focus-ring rounded-2xl px-4 py-3 text-sm font-semibold transition ${
                role === "coach" ? "bg-app-accent text-slate-950 shadow-lift" : "text-app-text-soft hover:text-app-text"
              }`}
            >
              Coach account
            </button>
          </div>}
          <p className="-mt-1 text-xs leading-5 text-app-text-soft">Already registered with this email? Use the same password to add the other workspace instead of creating a duplicate account.</p>
          <label className="flex items-start gap-3 text-sm leading-6 text-app-text-soft">
            <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} className="mt-1 h-4 w-4 accent-app-primary" />
            <span>I agree to the <Link to="/terms" className="font-semibold text-app-primary hover:underline">Terms</Link> and <Link to="/privacy" className="font-semibold text-app-primary hover:underline">Privacy Policy</Link>.</span>
          </label>
          {error ? <p className="text-sm text-app-danger">{error}</p> : null}
          <Button variant="secondary" className="w-full" disabled={isSubmitting || !acceptedTerms}>
            {isSubmitting ? "Creating account..." : "Create account"}
          </Button>
        </form>
        <p className="mt-6 text-sm text-app-text-soft">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-app-primary">
            Log in
          </Link>
        </p>
      </Card>
      <SiteFooter />
      </section>
    </div>
  );
}
