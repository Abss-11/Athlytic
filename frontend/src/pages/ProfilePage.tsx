import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { privacyApi, profileApi } from "../api/api";
import PageHeader from "../components/layout/PageHeader";
import PricingCards from "../components/billing/PricingCards";
import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import PageSummaryCard from "../components/ui/PageSummaryCard";
import CoachAccessSettings from "../components/coach/CoachAccessSettings";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useBillingPlan } from "../lib/plans";
import type { MacroPlan, UserRole } from "../types";

type ProfileApiUser = {
  id?: string;
  name: string;
  email: string;
  role: UserRole;
  profile?: {
    sport?: string;
    age?: number;
    weight?: number;
    height?: number;
    bodyFatPercent?: number;
    sex?: string;
    activityLevel?: string;
    goalType?: string;
    dietaryPreference?: string;
    allergies?: string[];
    recentIllness?: string;
    recentInjuries?: string;
    medicalNotes?: string;
    goalsSummary?: string;
  };
};

type ProfileFormState = {
  name: string;
  sport: string;
  age: string;
  weight: string;
  height: string;
  bodyFatPercent: string;
  sex: string;
  activityLevel: string;
  goalType: string;
  dietaryPreference: string;
  allergies: string;
  recentIllness: string;
  recentInjuries: string;
  medicalNotes: string;
  goalsSummary: string;
};

const selectClassName =
  "w-full rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-sm text-app-text outline-none transition focus:border-app-primary focus:ring-4 focus:ring-app-primary/15";
const textareaClassName =
  "w-full rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-sm text-app-text outline-none transition placeholder:text-app-text-soft focus:border-app-primary focus:ring-4 focus:ring-app-primary/15";

function toInputValue(value: number | undefined) {
  return value === undefined ? "" : String(value);
}

function toFormState(user: ProfileApiUser | null): ProfileFormState {
  return {
    name: user?.name ?? "",
    sport: user?.profile?.sport ?? "",
    age: toInputValue(user?.profile?.age),
    weight: toInputValue(user?.profile?.weight),
    height: toInputValue(user?.profile?.height),
    bodyFatPercent: toInputValue(user?.profile?.bodyFatPercent),
    sex: user?.profile?.sex ?? "other",
    activityLevel: user?.profile?.activityLevel ?? "moderate",
    goalType: user?.profile?.goalType ?? "maintenance",
    dietaryPreference: user?.profile?.dietaryPreference ?? "none",
    allergies: (user?.profile?.allergies ?? []).join(", "),
    recentIllness: user?.profile?.recentIllness ?? "",
    recentInjuries: user?.profile?.recentInjuries ?? "",
    medicalNotes: user?.profile?.medicalNotes ?? "",
    goalsSummary: user?.profile?.goalsSummary ?? "",
  };
}

function parseOptionalNumber(value: string) {
  if (!value.trim()) {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export default function ProfilePage() {
  const { user, replaceUser, logout } = useAuth();
  const { pushToast } = useToast();
  const { plan, planId, isPro, setPlanId } = useBillingPlan();
  const [form, setForm] = useState<ProfileFormState>(() => toFormState((user as ProfileApiUser | null) ?? null));
  const [macroPlan, setMacroPlan] = useState<MacroPlan | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    async function loadProfile() {
      try {
        const response = await profileApi.getMe();
        const nextUser = response.data.user as ProfileApiUser;
        const nextMacroPlan = response.data.macroPlan as MacroPlan;
        replaceUser(nextUser);
        setForm(toFormState(nextUser));
        setMacroPlan(nextMacroPlan);
        setProfileLoadError(null);
      } catch (error) {
        // A profile request can race the first authenticated render. Keep the
        // page usable and offer a retry instead of showing a false account error.
        setProfileLoadError(axios.isAxiosError(error) && error.response?.status === 404
          ? "Your profile is still syncing. Retry in a moment."
          : "Could not load your profile right now. Retry in a moment.");
      } finally {
        setIsLoading(false);
      }
    }

    void loadProfile();
  }, [pushToast, replaceUser]);

  const targetCards = useMemo(() => {
    if (!macroPlan?.hasEnoughProfileData) {
      return [];
    }

    const targets = macroPlan?.dailyTargets;
    if (!targets) {
      return [];
    }

    return [
      { label: "Calories", value: `${targets.calories} kcal` },
      { label: "Protein", value: `${targets.protein} g` },
      { label: "Carbs", value: `${targets.carbs} g` },
      { label: "Fats", value: `${targets.fats} g` },
      { label: "Water", value: `${targets.waterLiters} L` },
      { label: "Sleep", value: `${targets.sleepHours} h` },
    ];
  }, [macroPlan?.dailyTargets, macroPlan?.hasEnoughProfileData]);

  async function handleSave() {
    if (!form.name.trim()) {
      pushToast("Name is required before saving profile.", "error");
      return;
    }

    setIsSaving(true);

    try {
      const payload = {
        name: form.name.trim(),
        profile: {
          sport: form.sport.trim(),
          age: parseOptionalNumber(form.age),
          weight: parseOptionalNumber(form.weight),
          height: parseOptionalNumber(form.height),
          bodyFatPercent: parseOptionalNumber(form.bodyFatPercent),
          sex: form.sex,
          activityLevel: form.activityLevel,
          goalType: form.goalType,
          dietaryPreference: form.dietaryPreference,
          allergies: form.allergies
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
          recentIllness: form.recentIllness.trim(),
          recentInjuries: form.recentInjuries.trim(),
          medicalNotes: form.medicalNotes.trim(),
          goalsSummary: form.goalsSummary.trim(),
        },
      };

      const response = await profileApi.updateMe(payload);
      const nextUser = response.data.user as ProfileApiUser;
      const nextMacroPlan = response.data.macroPlan as MacroPlan;
      replaceUser(nextUser);
      setForm(toFormState(nextUser));
      setMacroPlan(nextMacroPlan);
      pushToast("Profile updated. Macro targets and AI advice refreshed.", "success");
    } catch (error) {
      if (axios.isAxiosError(error)) {
        pushToast(error.response?.data?.message || "Could not save profile changes.", "error");
      } else {
        pushToast("Could not save profile changes.", "error");
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleExport() {
    setIsExporting(true);
    try {
      const response = await privacyApi.exportData();
      const blob = new Blob([JSON.stringify(response.data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "athlytic-data-export.json";
      link.click();
      URL.revokeObjectURL(url);
      pushToast("Your data export is ready.", "success");
    } catch {
      pushToast("Could not export your data right now.", "error");
    } finally {
      setIsExporting(false);
    }
  }

  async function handleDeleteAccount() {
    if (!window.confirm("Delete your Athlytic account and all owned records? This cannot be undone.")) return;
    setIsDeleting(true);
    try {
      await privacyApi.deleteAccount();
      logout();
      window.location.replace("/login");
      pushToast("Your account and owned records were deleted.", "success");
    } catch {
      pushToast("Could not delete your account right now.", "error");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="app-page">
      <PageHeader
        eyebrow="Profile + health metrics"
        title="Build your athlete profile and get personalized macros, recovery targets, and diet guidance."
        description="Add body metrics, activity, goals, allergies, injuries, and illness context. Athlytic calculates personalized daily targets automatically."
        badge={isLoading ? undefined : macroPlan?.hasEnoughProfileData ? "Personalized targets active" : "Complete age, weight, and height"}
      />

      {profileLoadError ? (
        <Card className="mb-6 border-app-accent/30 bg-app-accent/10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-app-text">{profileLoadError}</p>
            <Button type="button" variant="secondary" onClick={() => window.location.reload()}>Retry profile</Button>
          </div>
        </Card>
      ) : null}

      {isLoading ? <div className="skeleton h-56" /> : <PageSummaryCard
        eyebrow="Profile overview"
        title="Make the plan fit the athlete."
        description="Body metrics, sport, activity, and health context shape the targets used across nutrition, recovery, and coaching."
        value={macroPlan?.hasEnoughProfileData ? "Ready" : "Setup"}
        valueLabel="personalized profile"
        tone="plum"
        metrics={[
          { label: "Sport", value: form.sport || "Not set", detail: `${form.activityLevel} activity` },
          { label: "Daily targets", value: `${targetCards.length}`, detail: targetCards.length > 0 ? "Targets generated" : "Add body metrics first" },
          { label: "Plan", value: plan.name, detail: isPro ? "Pro insights enabled" : "Free tracking active" },
          { label: "Health context", value: form.allergies || form.recentInjuries || form.recentIllness ? "Added" : "Open", detail: "Allergies, illness, and injuries" },
        ]}
        action="Jump to profile form"
        onAction={() => document.querySelector<HTMLInputElement>('input[placeholder="Full name"]')?.focus()}
      />}

      {user?.role === "athlete" ? <CoachAccessSettings /> : null}

      <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <Card className="editorial-card editorial-card--surface min-h-[620px]">
          <p className="field-label">Identity and physiology</p>
          <h3 className="mt-2 text-2xl font-semibold text-app-text">Athlete profile inputs</h3>
          {user?.isDemo ? <p className="mt-2 text-xs text-app-text-soft">Demo is read-only — profile inputs disabled.</p> : null}
          <fieldset disabled={Boolean(user?.isDemo)} className="mt-5 grid gap-4 disabled:opacity-60">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                placeholder="Full name"
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              />
              <Input
                placeholder="Primary sport"
                value={form.sport}
                onChange={(event) => setForm((current) => ({ ...current, sport: event.target.value }))}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Input
                placeholder="Age"
                type="number"
                value={form.age}
                onChange={(event) => setForm((current) => ({ ...current, age: event.target.value }))}
              />
              <Input
                placeholder="Weight (kg)"
                type="number"
                value={form.weight}
                onChange={(event) => setForm((current) => ({ ...current, weight: event.target.value }))}
              />
              <Input
                placeholder="Height (cm)"
                type="number"
                value={form.height}
                onChange={(event) => setForm((current) => ({ ...current, height: event.target.value }))}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Input
                placeholder="Body fat % (optional)"
                type="number"
                value={form.bodyFatPercent}
                onChange={(event) => setForm((current) => ({ ...current, bodyFatPercent: event.target.value }))}
              />
              <select
                className={selectClassName}
                value={form.sex}
                onChange={(event) => setForm((current) => ({ ...current, sex: event.target.value }))}
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
              <select
                className={selectClassName}
                value={form.activityLevel}
                onChange={(event) => setForm((current) => ({ ...current, activityLevel: event.target.value }))}
              >
                <option value="sedentary">Sedentary</option>
                <option value="light">Lightly active</option>
                <option value="moderate">Moderately active</option>
                <option value="high">Highly active</option>
                <option value="elite">Elite training</option>
              </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <select
                className={selectClassName}
                value={form.goalType}
                onChange={(event) => setForm((current) => ({ ...current, goalType: event.target.value }))}
              >
                <option value="fat_loss">Fat loss</option>
                <option value="maintenance">Maintenance</option>
                <option value="muscle_gain">Muscle gain</option>
                <option value="endurance">Endurance performance</option>
              </select>
              <select
                className={selectClassName}
                value={form.dietaryPreference}
                onChange={(event) => setForm((current) => ({ ...current, dietaryPreference: event.target.value }))}
              >
                <option value="none">No preference</option>
                <option value="vegetarian">Vegetarian</option>
                <option value="vegan">Vegan</option>
                <option value="pescatarian">Pescatarian</option>
                <option value="keto">Keto</option>
              </select>
            </div>

            <Input
              placeholder="Allergies (comma separated: peanuts, dairy, gluten)"
              value={form.allergies}
              onChange={(event) => setForm((current) => ({ ...current, allergies: event.target.value }))}
            />

            <textarea
              rows={3}
              placeholder="Recent illness (optional)"
              className={textareaClassName}
              value={form.recentIllness}
              onChange={(event) => setForm((current) => ({ ...current, recentIllness: event.target.value }))}
            />

            <textarea
              rows={3}
              placeholder="Recent injuries (optional)"
              className={textareaClassName}
              value={form.recentInjuries}
              onChange={(event) => setForm((current) => ({ ...current, recentInjuries: event.target.value }))}
            />

            <textarea
              rows={3}
              placeholder="Goal summary"
              className={textareaClassName}
              value={form.goalsSummary}
              onChange={(event) => setForm((current) => ({ ...current, goalsSummary: event.target.value }))}
            />

            <textarea
              rows={3}
              placeholder="Coach/medical notes (optional)"
              className={textareaClassName}
              value={form.medicalNotes}
              onChange={(event) => setForm((current) => ({ ...current, medicalNotes: event.target.value }))}
            />

            <Button type="button" onClick={handleSave} disabled={isSaving || isLoading}>
              {user?.isDemo ? "Demo read-only" : isSaving ? "Saving profile..." : "Save profile and update macro plan"}
            </Button>
          </fieldset>
        </Card>

        <div className="grid gap-6">
          <Card className="editorial-card editorial-card--surface">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="field-label">Subscription</p>
                <h3 className="mt-2 text-xl font-semibold text-app-text">{plan.name}</h3>
                <p className="mt-1 text-sm text-app-text-soft">
                  {isPro ? `${plan.price} ${plan.cadence}. Advanced insights are active.` : "Free tracking is active. Paid plans and live billing are coming soon; no card or renewal is processed."}
                </p>
              </div>
              <span className={`metric-chip ${isPro ? "border-app-accent/30 bg-app-accent/10 text-app-accent" : "border-app-primary/30 bg-app-primary/10 text-app-primary"}`}>
                {isPro ? "Pro active" : "Free plan"}
              </span>
            </div>
            <div className="mt-5">
              <PricingCards
                compact
                currentPlanId={planId}
                onSelectPlan={(nextPlanId) => {
                  setPlanId(nextPlanId);
                  pushToast("Free plan is active. Paid billing is coming soon and no charge was made.", "info");
                }}
              />
            </div>
          </Card>

          <Card className="editorial-card editorial-card--surface">
            <p className="field-label">Privacy controls</p>
            <h3 className="mt-2 text-xl font-semibold text-app-text">Manage your data</h3>
            <p className="mt-2 text-sm leading-6 text-app-text-soft">Download the records Athlytic stores for your account, or permanently delete the account and its owned records.</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <Button type="button" variant="secondary" onClick={() => void handleExport()} disabled={isExporting}>{isExporting ? "Preparing export..." : "Export my data"}</Button>
              {!user?.isDemo ? <Button type="button" variant="ghost" onClick={() => void handleDeleteAccount()} disabled={isDeleting}>{isDeleting ? "Deleting..." : "Delete account"}</Button> : null}
            </div>
          </Card>

          <Card className="editorial-card editorial-card--surface">
            <p className="field-label">Generated plan</p>
            <h3 className="mt-2 text-xl font-semibold text-app-text">Personalized daily targets</h3>
            {isLoading ? (
              <p className="mt-4 text-sm text-app-text-soft">Loading profile targets...</p>
            ) : (
              <>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {targetCards.map((item) => (
                    <div key={item.label} className="surface-tile">
                      <p className="text-sm text-app-text-soft">{item.label}</p>
                      <p className="mt-2 text-lg font-semibold text-app-text">{item.value}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 grid gap-2 text-sm text-app-text-soft">
                  <p>
                    Estimated BMR:{" "}
                    <span className="font-semibold text-app-text">
                      {macroPlan?.estimatedBmr ? `${macroPlan.estimatedBmr} kcal` : "Need age, weight, and height"}
                    </span>
                  </p>
                  <p>
                    Estimated TDEE:{" "}
                    <span className="font-semibold text-app-text">
                      {macroPlan?.estimatedTdee ? `${macroPlan.estimatedTdee} kcal` : "Need age, weight, and height"}
                    </span>
                  </p>
                  <p>
                    BMI:{" "}
                    <span className="font-semibold text-app-text">
                      {macroPlan?.bmi ? macroPlan.bmi : "Need age, weight, and height"}
                    </span>
                  </p>
                </div>
              </>
            )}
          </Card>

          <Card className="editorial-card editorial-card--surface">
            <p className="field-label">Personalization output</p>
            <h3 className="mt-2 text-xl font-semibold text-app-text">AI guidance + diet suggestions</h3>
            <p className="mt-2 text-xs leading-5 text-app-text-soft">AI guidance is informational performance context, not medical advice or a diagnosis.</p>
            <div className="mt-5 grid gap-3">
              {(macroPlan?.aiAdvice || []).map((tip) => (
                <div key={tip} className="rounded-2xl border border-app-border bg-app-surface-strong p-4 text-sm text-app-text">
                  {tip}
                </div>
              ))}
            </div>
            <div className="mt-5 grid gap-3">
              {(macroPlan?.dietSuggestions || []).map((line) => (
                <div key={line} className="rounded-2xl bg-app-surface-strong p-4 text-sm text-app-text-soft">
                  {line}
                </div>
              ))}
            </div>
          </Card>
        </div>
      </section>
    </div>
  );
}
