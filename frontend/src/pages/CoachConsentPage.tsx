import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { coachApi } from "../api/api";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

type Permissions = {
  performance: boolean;
  nutrition: boolean;
  biomarkers: boolean;
  medicalNotes: boolean;
};

type Invite = {
  coach?: { name: string; email: string };
  athlete?: { name: string; email: string };
  invitedEmail?: string;
  requestedPermissions: Permissions;
};

const permissionLabels: { key: keyof Permissions; label: string; description: string }[] = [
  { key: "performance", label: "Performance data", description: "Workouts, running, sleep, and training goals" },
  { key: "nutrition", label: "Nutrition data", description: "Meals, calories, macros, and hydration logs" },
  { key: "biomarkers", label: "Biomarkers", description: "Lab results and biomarker history" },
  { key: "medicalNotes", label: "Medical notes", description: "Illness, injury, allergies, and medical notes" },
];

export default function CoachConsentPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, switchRole, logout } = useAuth();
  const { pushToast } = useToast();
  const code = searchParams.get("code") || "";
  const [invite, setInvite] = useState<Invite | null>(null);
  const [permissions, setPermissions] = useState<Permissions>({ performance: false, nutrition: false, biomarkers: false, medicalNotes: false });
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadInvite() {
      if (!code) {
        setError("This invite link is missing its code.");
        setIsLoading(false);
        return;
      }

      try {
        const response = await coachApi.getInvite(code);
        const loadedInvite = {
          ...(response.data.invite || {}),
          requestedPermissions: response.data.requestedPermissions || {},
        } as Invite;
        setInvite(loadedInvite);
        setPermissions(loadedInvite.requestedPermissions);
      } catch {
        setError("This invite is invalid, revoked, or expired.");
      } finally {
        setIsLoading(false);
      }
    }

    void loadInvite();
  }, [code]);

  function continueToLogin(path: "/login" | "/signup") {
    window.localStorage.setItem("athlytic-pending-coach-invite", code);
    if (path === "/signup" && invite?.invitedEmail) {
      navigate(`/signup?invite=${encodeURIComponent(code)}&email=${encodeURIComponent(invite.invitedEmail)}`);
      return;
    }
    navigate(path);
  }

  const normalizedInviteEmail = invite?.invitedEmail?.trim().toLowerCase() || "";
  const normalizedUserEmail = user?.email?.trim().toLowerCase() || "";
  const emailMatchesInvite = Boolean(normalizedInviteEmail && normalizedUserEmail === normalizedInviteEmail);
  const canRespond = user?.role === "athlete" && emailMatchesInvite;

  async function switchToAthleteWorkspace() {
    if (emailMatchesInvite && user?.roles?.includes("athlete")) {
      try {
        await switchRole("athlete");
        setError("");
      } catch {
        setError("We could not switch to your athlete workspace. Please log in again.");
      }
      return;
    }

    if (user && !emailMatchesInvite) {
      setError(`This invite is for ${normalizedInviteEmail}. Log out and log in or register with that email.`);
      logout();
      window.localStorage.setItem("athlytic-pending-coach-invite", code);
      window.location.replace("/login");
    }
  }

  async function respond(decision: "accept" | "decline") {
    if (!user) {
      continueToLogin("/login");
      return;
    }

    setIsSubmitting(true);
    try {
      await coachApi.respondToInvite(code, { decision, permissions });
      pushToast(decision === "accept" ? "Coach access accepted." : "Coach invite declined.", "success");
      navigate("/profile", { replace: true });
    } catch (responseError) {
      const message = responseError && typeof responseError === "object" && "response" in responseError
        ? String((responseError as { response?: { data?: { message?: string } } }).response?.data?.message || "")
        : "";
      setError(message || "Your response could not be saved. The invite may have expired.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-app px-4 py-8">
      <Card className="w-full max-w-2xl p-5 sm:p-10">
        <p className="field-label">Athlytic consent</p>
        <h1 className="mt-3 text-3xl font-bold sm:text-4xl text-app-text">Choose what your coach can see.</h1>
        {isLoading ? <p className="mt-5 text-sm text-app-text-soft">Loading invite...</p> : null}
        {error ? <p className="mt-5 rounded-2xl border border-app-danger/30 bg-app-danger/10 p-4 text-sm text-app-danger">{error}</p> : null}
        {invite ? (
          <>
            <p className="mt-5 text-base leading-7 text-app-text-soft">
              <span className="font-semibold text-app-text">{invite.coach?.name || "Your coach"}</span> is requesting access to your Athlytic account. Nothing is shared until you accept.
            </p>
            {invite.invitedEmail ? (
              <p className="mt-2 text-sm text-app-text-soft">Invite sent to <span className="break-all font-semibold text-app-text">{invite.invitedEmail}</span>. Use that email when you log in or register.</p>
            ) : null}
            <div className="mt-6 grid gap-3">
              {permissionLabels.map((permission) => (
                <label key={permission.key} className="surface-tile flex cursor-pointer gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-app-primary"
                    checked={permissions[permission.key]}
                    disabled={!invite.requestedPermissions[permission.key]}
                    onChange={(event) => setPermissions((current) => ({ ...current, [permission.key]: event.target.checked }))}
                  />
                  <span>
                    <span className="block font-semibold text-app-text">{permission.label}</span>
                    <span className="mt-1 block text-sm text-app-text-soft">{permission.description}</span>
                    {!invite.requestedPermissions[permission.key] ? (
                      <span className="mt-1 block text-xs text-app-text-soft">Not requested by this coach</span>
                    ) : null}
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-5 text-xs leading-5 text-app-text-soft">
              You can change any visibility setting later from Profile, or revoke this coach completely at any time.
            </p>
            {canRespond ? (
              <div className="mt-7 flex flex-wrap gap-3">
                <Button type="button" variant="secondary" onClick={() => void respond("accept")} disabled={isSubmitting}>
                  {isSubmitting ? "Saving..." : "Accept selected access"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => void respond("decline")} disabled={isSubmitting}>
                  Decline invite
                </Button>
              </div>
            ) : (
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button type="button" variant="secondary" onClick={() => user ? void switchToAthleteWorkspace() : continueToLogin("/login")}>{user ? (emailMatchesInvite && user.roles?.includes("athlete") ? "Switch to athlete workspace" : "Use invited email") : "Log in to respond"}</Button>
                <button type="button" className="text-sm font-semibold text-app-primary" onClick={() => continueToLogin("/signup")}>
                  Register with invited email
                </button>
              </div>
            )}
          </>
        ) : null}
        <Link to="/" className="mt-8 inline-block text-sm font-semibold text-app-text-soft hover:text-app-text">Back to Athlytic</Link>
      </Card>
    </main>
  );
}
