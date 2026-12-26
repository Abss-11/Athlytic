import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { coachApi } from "../../api/api";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import Button from "../ui/Button";
import Card from "../ui/Card";
import Input from "../ui/Input";

type Permissions = {
  performance: boolean;
  nutrition: boolean;
  biomarkers: boolean;
  medicalNotes: boolean;
};

type LinkItem = {
  id: string;
  status: "pending" | "active" | "revoked";
  permissions: Permissions;
  requestedPermissions?: Permissions;
  athlete?: { name: string; email: string };
  invitedEmail?: string;
  inviteUrl?: string;
  inviteExpiresAt?: string;
  emailSent?: boolean;
  emailReason?: string;
};

type CoachInvitePanelProps = {
  onLinksChanged?: () => void | Promise<void>;
};

const permissionLabels: { key: keyof Permissions; label: string; description: string }[] = [
  { key: "performance", label: "Performance", description: "Workouts, running, sleep, and training goals" },
  { key: "nutrition", label: "Nutrition", description: "Meals, calories, macros, and hydration logs" },
  { key: "biomarkers", label: "Biomarkers", description: "Lab results and biomarker history" },
  { key: "medicalNotes", label: "Medical notes", description: "Illness, injury, allergies, and medical notes" },
];

function getApiError(error: unknown, fallback: string) {
  return axios.isAxiosError(error) ? error.response?.data?.message || fallback : fallback;
}

function inviteMessage(link: LinkItem) {
  const scopes = permissionLabels.filter((permission) => link.requestedPermissions?.[permission.key] ?? link.permissions?.[permission.key]).map((permission) => permission.label).join(", ") || "Performance";
  const expiry = link.inviteExpiresAt ? ` It expires ${new Date(link.inviteExpiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.` : "";
  return `Hi, I would like to coach you on Athlytic. Open this invite to review and choose exactly what I can see (${scopes}). Nothing is shared until you accept.${expiry}\n\n${link.inviteUrl}`;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // In-app browsers / non-secure contexts may block the Clipboard API.
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    try { return document.execCommand("copy"); } finally { textarea.remove(); }
  }
}

export default function CoachInvitePanel({ onLinksChanged }: CoachInvitePanelProps) {
  const { pushToast } = useToast();
  const { user } = useAuth();
  const isDemo = Boolean(user?.isDemo);
  const [athleteEmail, setAthleteEmail] = useState("");
  const [permissions, setPermissions] = useState<Permissions>({ performance: true, nutrition: false, biomarkers: false, medicalNotes: false });
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [busyLinkId, setBusyLinkId] = useState<string | null>(null);

  const loadLinks = useCallback(async (preserveLink?: LinkItem) => {
    try {
      const response = await coachApi.getLinks();
      const serverLinks = (response.data.links || []) as LinkItem[];
      const nextLinks = preserveLink && !serverLinks.some((link) => link.id === preserveLink.id)
        ? [preserveLink, ...serverLinks]
        : serverLinks;
      setLinks(nextLinks);
      return nextLinks;
    } catch (error) {
      pushToast(getApiError(error, "Could not load coach consent links."), "error");
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    // Initial data fetch; state updates happen after the awaited request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadLinks();
  }, [loadLinks]);

  async function handleCreateInvite() {
    if (!athleteEmail.trim()) {
      pushToast("Enter the athlete email before creating an invite.", "error");
      return;
    }

    setIsCreating(true);
    try {
      const normalizedEmail = athleteEmail.trim().toLowerCase();
      const response = await coachApi.createInvite({ athleteEmail: normalizedEmail, permissions });
      const returnedInvite = response.data.invite || response.data;
      const inviteUrl = returnedInvite.inviteUrl as string | undefined;
      const createdLink: LinkItem = {
        ...returnedInvite,
        id: String(response.data.id || returnedInvite.id),
        invitedEmail: response.data.email || returnedInvite.invitedEmail || normalizedEmail,
        status: response.data.status || returnedInvite.status || "pending",
        permissions: response.data.scopes || returnedInvite.permissions || permissions,
        requestedPermissions: response.data.scopes || returnedInvite.requestedPermissions || permissions,
        inviteExpiresAt: response.data.expiresAt || returnedInvite.inviteExpiresAt,
        emailSent: response.data.emailSent,
        emailReason: response.data.reason,
        inviteUrl,
      };
      setLinks((current) => [createdLink, ...current.filter((link) => link.id !== createdLink.id)]);
      setAthleteEmail("");
      const emailSent = response.data.emailSent ?? response.data.emailDelivery?.status === "sent";
      // Copy only after reloading from the server, using the stored pending
      // link, so the clipboard can never hold a superseded creation code.
      const reloadedLinks = await loadLinks(createdLink);
      const storedInviteUrl = reloadedLinks?.find((link) => link.id === createdLink.id)?.inviteUrl || inviteUrl;
      if (storedInviteUrl) {
        await copyText(storedInviteUrl);
      }
      await onLinksChanged?.();
      if (emailSent) {
        pushToast(storedInviteUrl ? "Invite created, emailed, and copied to your clipboard." : "Invite created and emailed.", "success");
      } else {
        pushToast("Invite ready and copied. Send the link by WhatsApp, email, or any app — no Athlytic email needed.", "success");
      }
    } catch (error) {
      pushToast(getApiError(error, "Could not create the coach invite."), "error");
    } finally {
      setIsCreating(false);
    }
  }

  async function handleResend(link: LinkItem) {
    setBusyLinkId(link.id);
    try {
      const response = await coachApi.resendInvite(link.id);
      const linksLoaded = await loadLinks();
      if (linksLoaded) await onLinksChanged?.();
      if (linksLoaded && response.data.emailDelivery?.status === "sent") {
        pushToast("Invite email sent again.", "success");
      } else if (linksLoaded) {
        pushToast("Email sending is not set up yet. Copy or share the invite link below instead.", "info");
      }
    } catch (error) {
      pushToast(getApiError(error, "Could not resend this invite."), "error");
    } finally {
      setBusyLinkId(null);
    }
  }

  async function handleCopy(url: string) {
    const ok = await copyText(url);
    pushToast(ok ? "Invite link copied." : "Copy failed. Long-press the visible link to copy it manually.", ok ? "success" : "error");
  }

  async function handleCopyMessage(link: LinkItem) {
    const ok = await copyText(inviteMessage(link));
    pushToast(ok ? "Ready-to-send invite message copied." : "Copy failed. Long-press the visible link to copy it manually.", ok ? "success" : "error");
  }

  async function handleShare(link: LinkItem) {
    const text = inviteMessage(link);
    if (navigator.share) {
      try { await navigator.share({ title: "Athlytic coach invite", text, url: link.inviteUrl }); return; }
      catch { /* user dismissed the sheet; fall through to copy */ return; }
    }
    await handleCopyMessage(link);
  }

  async function handleRevoke(id: string) {
    try {
      await coachApi.revokeLink(id);
      pushToast("Coach access revoked.", "success");
      await loadLinks();
      await onLinksChanged?.();
    } catch (error) {
      pushToast(getApiError(error, "Could not revoke this link."), "error");
    }
  }

  return (
    <Card className="editorial-card editorial-card--surface">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="field-label">Consent-first roster</p>
          <h3 className="mt-2 text-2xl font-semibold text-app-text">Invite an athlete</h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-app-text-soft">
            Athletes must accept before anything appears in your roster. Biomarkers and medical notes are always separate permissions.
          </p>
        </div>
        <span className="metric-chip">No access by default</span>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
        <Input
          type="email"
          disabled={isDemo}
          placeholder={isDemo ? "Demo read-only — invites disabled" : "Athlete email address"}
          value={athleteEmail}
          onChange={(event) => setAthleteEmail(event.target.value)}
        />
        <Button type="button" variant="secondary" onClick={() => void handleCreateInvite()} disabled={isCreating || isDemo}>
          {isDemo ? "Demo read-only" : isCreating ? "Creating invite..." : "Create invite link"}
        </Button>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {permissionLabels.map((permission) => (
          <label key={permission.key} className="surface-tile flex cursor-pointer gap-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-app-primary"
              checked={permissions[permission.key]}
              onChange={(event) => setPermissions((current) => ({ ...current, [permission.key]: event.target.checked }))}
            />
            <span>
              <span className="block text-sm font-semibold text-app-text">{permission.label}</span>
              <span className="mt-1 block text-xs leading-5 text-app-text-soft">{permission.description}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="mt-6 border-t border-app-border/50 pt-5">
        <p className="field-label">Pending and active links</p>
        {isLoading ? (
          <p className="mt-3 text-sm text-app-text-soft">Loading consent links...</p>
        ) : links.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-app-border p-4 text-sm text-app-text-soft">
            No invites yet. Create one above to start a consented athlete relationship.
          </p>
        ) : (
          <div className="mt-3 grid gap-3">
            {links.map((link) => (
              <div key={link.id} className="surface-tile flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-app-text">{link.athlete?.name || (link.status === "pending" ? "Invite recipient" : "Athlete")}</p>
                  <p className="text-xs text-app-text-soft">{link.athlete?.email || link.invitedEmail}</p>
                  {link.status === "pending" && !link.athlete ? (
                    <p className="mt-1 text-xs leading-5 text-app-text-soft">They can register with this email, then accept the invite.</p>
                  ) : null}
                  <p className="mt-1 text-xs font-semibold uppercase tracking-[0.12em] text-app-text-soft">{link.status}</p>
                  {link.status === "pending" && link.inviteExpiresAt ? (
                    <p className="mt-1 text-xs text-app-text-soft">Expires {new Date(link.inviteExpiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
                  ) : null}
                  {link.status === "pending" && link.emailSent === false ? (
                    <p className="mt-1 text-xs leading-5 text-amber-600">
                      Share this link yourself (WhatsApp, email, or any app) — the athlete only shares data after accepting.
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs leading-5 text-app-text-soft">
                    Consent: {permissionLabels.map((permission) => `${permission.label} ${link.permissions?.[permission.key] ? "on" : "off"}`).join(" · ")}
                  </p>
                  {link.status === "pending" && link.requestedPermissions ? (
                    <p className="mt-1 text-xs leading-5 text-app-text-soft">
                      Requested: {permissionLabels.filter((permission) => link.requestedPermissions?.[permission.key]).map((permission) => permission.label).join(", ") || "No permissions"}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {link.inviteUrl ? (
                    <div className="flex min-w-0 flex-col gap-2 sm:max-w-md">
                      <p className="break-all rounded-xl border border-app-border/70 bg-app-surface px-3 py-2 text-xs leading-5 text-app-text-soft">
                        {link.inviteUrl}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="ghost" onClick={() => void handleCopy(link.inviteUrl!)}>
                          Copy invite
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => void handleShare(link)}>
                          Share invite
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => void handleCopyMessage(link)}>
                          Copy message
                        </Button>
                        {link.invitedEmail ? (
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => { window.location.href = `mailto:${encodeURIComponent(link.invitedEmail!)}?subject=${encodeURIComponent("Athlytic coach invite")}&body=${encodeURIComponent(inviteMessage(link))}`; }}
                          >
                            Email from my app
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Athlytic coach invite: ${link.inviteUrl}`)}`, "_blank", "noopener,noreferrer")}
                        >
                          Share on WhatsApp
                        </Button>
                        {link.status === "pending" ? (
                          <Button type="button" variant="ghost" disabled={busyLinkId === link.id} onClick={() => void handleResend(link)}>
                            {busyLinkId === link.id ? "Sending..." : "Resend email"}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                  {link.status !== "revoked" ? (
                    <Button type="button" variant="ghost" onClick={() => void handleRevoke(link.id)}>
                      Revoke
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
