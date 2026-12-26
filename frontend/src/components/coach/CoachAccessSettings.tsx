import { useEffect, useState } from "react";
import { coachApi } from "../../api/api";
import { useToast } from "../../context/ToastContext";
import Button from "../ui/Button";
import Card from "../ui/Card";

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
  requestedPermissions: Permissions;
  coach?: { name: string; email: string };
};

type AuditLog = {
  id: string;
  action: string;
  createdAt: string;
  coach?: { name: string; email: string };
};

const auditLabels: Record<string, string> = {
  view_biomarkers: "viewed biomarkers",
  view_medical_notes: "viewed medical notes",
  invite_created: "created an invite",
  invite_resent: "resent an invite",
  invite_accepted: "accepted coach access",
  invite_declined: "declined coach access",
  link_revoked_by_coach: "revoked athlete access",
  link_revoked_by_athlete: "had access revoked",
  scope_changed: "changed visibility permissions",
};

export default function CoachAccessSettings() {
  const { pushToast } = useToast();
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadLinks() {
      try {
        const [linksResponse, auditResponse] = await Promise.all([
          coachApi.getAthleteLinks(),
          coachApi.getAthleteAccessAudit(),
        ]);
        setLinks((linksResponse.data.links || []) as LinkItem[]);
        setAuditLogs((auditResponse.data.logs || []) as AuditLog[]);
      } catch {
        pushToast("Could not load coach access settings.", "error");
      } finally {
        setIsLoading(false);
      }
    }

    void loadLinks();
  }, [pushToast]);

  async function updatePermissions(link: LinkItem, key: keyof Permissions) {
    const nextPermissions = { ...link.permissions, [key]: !link.permissions[key] };
    try {
      const response = await coachApi.updateAthleteLinkPermissions(link.id, nextPermissions);
      const updated = response.data.link as LinkItem;
      setLinks((current) => current.map((entry) => (entry.id === link.id ? updated : entry)));
      pushToast("Coach visibility updated.", "success");
    } catch {
      pushToast("Could not update coach visibility.", "error");
    }
  }

  async function revoke(link: LinkItem) {
    try {
      await coachApi.revokeAthleteLink(link.id);
      setLinks((current) => current.filter((entry) => entry.id !== link.id));
      pushToast("Coach access revoked immediately.", "success");
    } catch {
      pushToast("Could not revoke coach access.", "error");
    }
  }

  return (
    <Card className="editorial-card editorial-card--surface">
      <p className="field-label">Privacy controls</p>
      <h3 className="mt-2 text-2xl font-semibold text-app-text">Coach access</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-app-text-soft">
        You decide what each coach can see. Performance, nutrition, biomarkers, and medical notes are separate controls. Biomarkers and medical notes are off by default.
      </p>
      {isLoading ? (
        <p className="mt-5 text-sm text-app-text-soft">Loading coach access...</p>
      ) : links.length === 0 ? (
        <p className="mt-5 rounded-2xl border border-dashed border-app-border p-4 text-sm text-app-text-soft">
          No coach has active access to your account.
        </p>
      ) : (
        <div className="mt-5 grid gap-4">
          {links.map((link) => (
            <div key={link.id} className="surface-tile">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-semibold text-app-text">{link.coach?.name || "Coach"}</p>
                  <p className="text-xs text-app-text-soft">{link.coach?.email}</p>
                </div>
                <span className="metric-chip">{link.status}</span>
              </div>
              {link.status === "pending" ? (
                <p className="mt-3 text-sm text-app-text-soft">Review the invite link before this coach can see any data.</p>
              ) : (
                <>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-sm text-app-text">
                      <span>Performance</span>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-app-primary"
                        checked={link.permissions.performance}
                        disabled={!link.requestedPermissions.performance}
                        onChange={() => void updatePermissions(link, "performance")}
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-sm text-app-text">
                      <span>Nutrition</span>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-app-primary"
                        checked={link.permissions.nutrition}
                        disabled={!link.requestedPermissions.nutrition}
                        onChange={() => void updatePermissions(link, "nutrition")}
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-sm text-app-text">
                      <span>Biomarkers</span>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-app-primary"
                        checked={link.permissions.biomarkers}
                        disabled={!link.requestedPermissions.biomarkers}
                        onChange={() => void updatePermissions(link, "biomarkers")}
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-sm text-app-text">
                      <span>Medical notes</span>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-app-primary"
                        checked={link.permissions.medicalNotes}
                        disabled={!link.requestedPermissions.medicalNotes}
                        onChange={() => void updatePermissions(link, "medicalNotes")}
                      />
                    </label>
                  </div>
                  <Button type="button" variant="ghost" className="mt-4" onClick={() => void revoke(link)}>
                    Revoke coach access
                  </Button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="mt-6 border-t border-app-border/50 pt-5">
        <p className="field-label">Coach access history</p>
        <p className="mt-1 text-sm leading-6 text-app-text-soft">Athlytic labels invite, permission, revoke, and sensitive-data access events separately.</p>
        {isLoading ? <div className="skeleton mt-3 h-16" aria-label="Loading coach access history" /> : auditLogs.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-app-border p-4 text-sm text-app-text-soft">No sensitive-data views recorded.</p>
        ) : (
          <div className="mt-3 grid gap-2">
            {auditLogs.slice(0, 12).map((log) => (
              <div key={log.id} className="surface-tile flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="text-app-text">{log.coach?.name || "A coach"} {auditLabels[log.action] || "performed an access action"}</span>
                <time className="text-xs text-app-text-soft" dateTime={log.createdAt}>{new Date(log.createdAt).toLocaleString()}</time>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
