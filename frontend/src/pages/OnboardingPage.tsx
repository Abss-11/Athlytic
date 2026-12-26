import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { profileApi } from "../api/api";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import PageSummaryCard from "../components/ui/PageSummaryCard";
import Input from "../components/ui/Input";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { MacroPlan } from "../types";

type OnboardingForm = {
  sport: string;
  age: string;
  weight: string;
  height: string;
  sex: string;
  activityLevel: string;
  goalType: string;
  dietaryPreference: string;
  allergies: string;
  recentIllness: string;
  recentInjuries: string;
  firstAction: "workout" | "nutrition" | "sleep";
};

const selectClassName =
  "w-full rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-sm text-app-text outline-none transition focus:border-app-primary focus:ring-4 focus:ring-app-primary/15";
const textareaClassName =
  "w-full rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-sm text-app-text outline-none transition placeholder:text-app-text-soft focus:border-app-primary focus:ring-4 focus:ring-app-primary/15";

function parseNumber(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export default function OnboardingPage() {
  const navigate = useNavigate();
  const { user, replaceUser } = useAuth();
  const { pushToast } = useToast();
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [macroPlan, setMacroPlan] = useState<MacroPlan | null>(null);
  const [form, setForm] = useState<OnboardingForm>({
    sport: "",
    age: "",
    weight: "",
    height: "",
    sex: "other",
    activityLevel: "moderate",
    goalType: "",
    dietaryPreference: "none",
    allergies: "",
    recentIllness: "",
    recentInjuries: "",
    firstAction: "workout",
  });

  useEffect(() => {
    async function load() {
      if (user?.role === "coach") {
        navigate("/coach", { replace: true });
        return;
      }

      try {
        const response = await profileApi.getMe();
        const nextUser = response.data.user;
        const nextMacroPlan = response.data.macroPlan as MacroPlan;
        replaceUser(nextUser);
        setMacroPlan(nextMacroPlan);
        setForm({
          sport: nextUser.profile?.sport || "",
          age: nextUser.profile?.age ? String(nextUser.profile.age) : "",
          weight: nextUser.profile?.weight ? String(nextUser.profile.weight) : "",
          height: nextUser.profile?.height ? String(nextUser.profile.height) : "",
          sex: nextUser.profile?.sex || "other",
          activityLevel: nextUser.profile?.activityLevel || "moderate",
          goalType: nextUser.profile?.goalType || "maintenance",
          dietaryPreference: nextUser.profile?.dietaryPreference || "none",
          allergies: Array.isArray(nextUser.profile?.allergies) ? nextUser.profile.allergies.join(", ") : "",
          recentIllness: nextUser.profile?.recentIllness || "",
          recentInjuries: nextUser.profile?.recentInjuries || "",
          firstAction: "workout",
        });
      } catch (error) {
        if (axios.isAxiosError(error)) {
          pushToast(error.response?.data?.message || "Could not load onboarding profile.", "error");
        } else {
          pushToast("Could not load onboarding profile.", "error");
        }
      } finally {
        setIsLoading(false);
      }
    }

    void load();
  }, [navigate, pushToast, replaceUser, user?.role]);

  function handleNext() {
    if (step === 1) {
      if (!form.sport.trim() || !form.goalType) {
        pushToast("Choose your primary sport and goal to continue.", "error");
        return;
      }
    }

    if (step === 2) {
      if (!form.age || !form.weight || !form.height) {
        pushToast("Age, weight, and height are required to continue.", "error");
        return;
      }
    }

    setStep((current) => Math.min(3, current + 1));
  }

  function handleBack() {
    setStep((current) => Math.max(1, current - 1));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step < 3) { handleNext(); return; }
    const age=Number(form.age),weight=Number(form.weight),height=Number(form.height);
    if(!form.sport.trim()||!(age>=5&&age<=100)||!(weight>=20&&weight<=400)||!(height>=80&&height<=250)){pushToast("Check sport, age (5-100), weight (20-400kg) and height (80-250cm).","error");return;}
    setIsSaving(true);

    try {
      const payload = {
        profile: {
          sport: form.sport.trim(),
          age: parseNumber(form.age),
          weight: parseNumber(form.weight),
          height: parseNumber(form.height),
          sex: form.sex,
          activityLevel: form.activityLevel,
          goalType: form.goalType,
          dietaryPreference: form.dietaryPreference,
          allergies: form.allergies
            .split(",")
            .map((entry) => entry.trim())
            .filter(Boolean),
          recentIllness: form.recentIllness.trim(),
          recentInjuries: form.recentInjuries.trim(),
        },
      };

      const response = await profileApi.updateMe(payload);
      replaceUser(response.data.user);
      setMacroPlan(response.data.macroPlan as MacroPlan);
      pushToast("Onboarding complete. Personalized plan is now active.", "success");
      navigate(form.firstAction === "nutrition" ? "/nutrition" : form.firstAction === "sleep" ? "/dashboard" : "/workouts");
    } catch (error) {
      if (axios.isAxiosError(error)) {
        pushToast(error.response?.data?.message || "Could not save onboarding data.", "error");
      } else {
        pushToast("Could not save onboarding data.", "error");
      }
    } finally {
      setIsSaving(false);
    }
  }

  const progressPercent = Math.round((step / 3) * 100);

  return (
    <div className="app-page mx-auto w-full max-w-5xl">
      <PageSummaryCard
        eyebrow="Setup progress"
        title="Build the baseline first."
        description={macroPlan?.hasEnoughProfileData ? "Your profile already has enough information for daily targets." : "Complete the three steps to activate personalized macros and recovery targets."}
        value={`${progressPercent}%`}
        valueLabel="setup complete"
        metrics={[
          { label: "Step", value: `${step} of 3`, detail: "Current onboarding stage" },
          { label: "Goal + sport", value: step > 1 ? "Added" : "Next", detail: "Choose your training direction" },
          { label: "Body metrics", value: step > 2 ? "Added" : "Next", detail: "Explain your daily targets" },
          { label: "First action", value: step === 3 ? "Choose" : "Next", detail: "Log or connect" },
        ]}
      />
      <Card className="editorial-card editorial-card--surface min-h-[680px] p-6 md:p-8">
        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <div>
            <p className="field-label">Athlete onboarding</p>
            <h1 className="mt-3 text-4xl font-bold leading-tight text-app-text">Set up your performance profile</h1>
            <p className="mt-3 text-sm leading-7 text-app-text-soft">
              Three short steps turn an empty dashboard into a useful first week, then send you straight to a first log.
            </p>
            <div className="mt-6 grid gap-3">
              {["Goal + sport", "Body metrics", "First action"].map((label, index) => (
                <div key={label} className={`surface-tile ${step === index + 1 ? "border-app-primary bg-app-primary/8" : ""}`}>
                  <div className="flex items-center gap-3">
                    <span className="grid h-8 w-8 place-items-center rounded-xl bg-app-primary text-sm font-bold text-white">
                      {index + 1}
                    </span>
                    <p className="font-semibold text-app-text">{label}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
        <div className="rounded-3xl bg-app-surface-strong/70 p-4">
          <div className="mb-2 flex items-center justify-between text-sm text-app-text-soft">
            <span>
              Step {step} of 3
            </span>
            <span>{progressPercent}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-app-surface">
            <div className="h-2.5 rounded-full bg-gradient-to-r from-app-primary to-app-accent transition-all duration-700" style={{ width: `${progressPercent}%` }} />
          </div>
        </div>

        {isLoading ? <p className="mt-6 text-sm text-app-text-soft">Loading your profile...</p> : null}

        {!isLoading ? (
          <form className="mt-6 grid gap-5" onSubmit={handleSubmit}>
            {step === 1 ? (
              <div className="grid gap-4 md:grid-cols-2">
                <Input
                  placeholder="Primary sport (e.g. football, running, strength)"
                  value={form.sport}
                  onChange={(event) => setForm((current) => ({ ...current, sport: event.target.value }))}
                />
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
                <select
                  className={selectClassName}
                  value={form.goalType}
                  onChange={(event) => setForm((current) => ({ ...current, goalType: event.target.value }))}
                >
                  <option value="">Choose your goal</option>
                  <option value="fat_loss">Fat loss</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="muscle_gain">Muscle gain</option>
                  <option value="endurance">Endurance performance</option>
                </select>
                <p className="rounded-2xl bg-app-surface-strong p-4 text-sm leading-6 text-app-text-soft md:col-span-2">
                  Your goal and sport give the dashboard a useful direction. You can change both later from Profile.
                </p>
              </div>
            ) : null}

            {step === 2 ? (
              <div className="grid gap-4 md:grid-cols-2">
                <Input
                  type="number"
                  placeholder="Age"
                  value={form.age}
                  onChange={(event) => setForm((current) => ({ ...current, age: event.target.value }))}
                />
                <Input
                  type="number"
                  placeholder="Weight (kg)"
                  value={form.weight}
                  onChange={(event) => setForm((current) => ({ ...current, weight: event.target.value }))}
                />
                <Input
                  type="number"
                  placeholder="Height (cm)"
                  value={form.height}
                  onChange={(event) => setForm((current) => ({ ...current, height: event.target.value }))}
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
                <div className="rounded-2xl bg-app-surface-strong p-4 text-sm leading-6 text-app-text-soft md:col-span-2">
                  These values explain how targets are calculated. Athlytic will not show personalized macro or recovery targets until they are saved.
                </div>
              </div>
            ) : null}

            {step === 3 ? (
              <div className="grid gap-4 md:grid-cols-2">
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
                <Input
                  placeholder="Allergies (comma separated)"
                  value={form.allergies}
                  onChange={(event) => setForm((current) => ({ ...current, allergies: event.target.value }))}
                />
                <textarea
                  rows={4}
                  className={textareaClassName}
                  placeholder="Recent illness (optional)"
                  value={form.recentIllness}
                  onChange={(event) => setForm((current) => ({ ...current, recentIllness: event.target.value }))}
                />
                <textarea
                  rows={4}
                  className={textareaClassName}
                  placeholder="Recent injuries (optional)"
                  value={form.recentInjuries}
                  onChange={(event) => setForm((current) => ({ ...current, recentInjuries: event.target.value }))}
                />
                <div className="md:col-span-2">
                  <p className="mb-1 text-sm font-semibold text-app-text">Choose your first action</p>
                  <p className="mb-3 text-xs leading-5 text-app-text-soft">Save your profile and you will land directly in the selected log flow. The first entry should take less than a minute.</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {[
                      { value: "workout", label: "Log a workout", detail: "Start your training history" },
                      { value: "nutrition", label: "Log a meal", detail: "Start your fueling history" },
                      { value: "sleep", label: "Log sleep", detail: "Add hours in under a minute" },
                    ].map((action) => (
                      <button
                        key={action.value}
                        type="button"
                        className={`rounded-2xl border p-4 text-left transition ${form.firstAction === action.value ? "border-app-primary bg-app-primary/10" : "border-app-border bg-app-surface hover:border-app-primary/50"}`}
                        onClick={() => setForm((current) => ({ ...current, firstAction: action.value as OnboardingForm["firstAction"] }))}
                      >
                        <p className="font-semibold text-app-text">{action.label}</p>
                        <p className="mt-1 text-xs leading-5 text-app-text-soft">{action.detail}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="mt-2 flex flex-wrap gap-3">
              {step > 1 ? (
                <Button type="button" variant="ghost" onClick={handleBack}>
                  Back
                </Button>
              ) : null}

              {step < 3 ? (
                <Button type="button" onClick={handleNext}>
                  Continue
                </Button>
              ) : (
                <Button type="submit" disabled={isSaving}>
                  {isSaving ? "Saving..." : "Finish onboarding"}
                </Button>
              )}

              <Button type="button" variant="secondary" onClick={() => navigate("/dashboard")}>
                Skip for now
              </Button>
            </div>
          </form>
        ) : null}
          </div>
        </div>
      </Card>
    </div>
  );
}
