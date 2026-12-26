import { useCallback, useEffect, useRef, useState } from "react";
import { biomarkerApi } from "../api/api";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import PageHeader from "../components/layout/PageHeader";
import PageSummaryCard from "../components/ui/PageSummaryCard";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { parseBiomarkerReport } from "../lib/biomarkerReportParser";
import type { BiomarkerFinding, BiomarkerKey } from "../lib/biomarkerReportParser";
import { extractApiErrorMessage } from "../lib/validation";

interface BiomarkerLog {
  _id?: string;
  id?: string;
  date: string;
  hemoglobin?: number;
  hematocrit?: number;
  rbc?: number;
  mcv?: number;
  mch?: number;
  mchc?: number;
  mpv?: number;
  rdw?: number;
  wbc?: number;
  platelets?: number;
  neutrophils?: number;
  lymphocytes?: number;
  monocytes?: number;
  eosinophils?: number;
  basophils?: number;
  absoluteNeutrophilCount?: number;
  absoluteLymphocyteCount?: number;
  absoluteMonocyteCount?: number;
  absoluteEosinophilCount?: number;
  absoluteBasophilCount?: number;
  serumIron?: number;
  tibc?: number;
  transferrinSaturation?: number;
  ferritin?: number;
  vitaminD?: number;
  vitaminB12?: number;
  folate?: number;
  tsh?: number;
  freeT4?: number;
  glucose?: number;
  hba1c?: number;
  creatinine?: number;
  egfr?: number;
  ast?: number;
  alt?: number;
  cortisol?: number;
  testosterone?: number;
  units?: Record<string, string>;
  collectionTime?: string;
  fasting?: boolean;
  patientName?: string;
  labName?: string;
  source?: string;
  importSource?: string;
  notes?: string;
  sampleType?: string;
  referenceRangeNotes?: string;
  markerFindings?: Record<string, BiomarkerFinding>;
}

function confidencePercent(finding: BiomarkerFinding) {
  return finding.confidencePercent ?? (finding.confidence === "high" ? 95 : finding.confidence === "medium" ? 70 : 35);
}

function sourceBadge(log: BiomarkerLog) {
  if (log.importSource) return log.importSource;
  return log.markerFindings && Object.keys(log.markerFindings).length > 0 ? "Report import" : "Manual entry";
}

function confidenceBadge(log: BiomarkerLog) {
  const findings = Object.values(log.markerFindings ?? {}).filter(Boolean) as BiomarkerFinding[];
  if (findings.length === 0) return null;
  const lowest = Math.min(...findings.map(confidencePercent));
  const reviewCount = findings.filter((finding) => finding.reviewRequired).length;
  return reviewCount > 0
    ? `OCR confidence from ${lowest}% · ${reviewCount} to review`
    : `OCR confidence from ${lowest}% · ${findings.length} checked`;
}

function panelId(log: BiomarkerLog) {
  return String(log.id || log._id || "");
}

type BiomarkerForm = Record<BiomarkerKey, string> & {
  date: string;
  collectionTime: string;
  fasting: string;
  patientName: string;
  labName: string;
  source: string;
  importSource: string;
  sampleType: string;
  referenceRangeNotes: string;
  notes: string;
  units: Record<BiomarkerKey, string>;
  markerFindings: Partial<Record<BiomarkerKey, BiomarkerFinding>>;
};

type BiomarkerField = {
  key: BiomarkerKey;
  label: string;
  unit: string;
  step?: string;
};

const BIOMARKER_FIELDS: BiomarkerField[] = [
  { key: "hemoglobin", label: "Hemoglobin", unit: "g/dL", step: "0.1" },
  { key: "hematocrit", label: "Hematocrit", unit: "%", step: "0.1" },
  { key: "rbc", label: "Red blood cells", unit: "10^12/L", step: "0.01" },
  { key: "mcv", label: "MCV", unit: "fL", step: "0.1" },
  { key: "mch", label: "MCH", unit: "pg", step: "0.1" },
  { key: "mchc", label: "MCHC", unit: "g/dL", step: "0.1" },
  { key: "mpv", label: "MPV", unit: "fL", step: "0.1" },
  { key: "rdw", label: "RDW", unit: "%", step: "0.1" },
  { key: "wbc", label: "White blood cells", unit: "10^3/uL", step: "0.1" },
  { key: "platelets", label: "Platelets", unit: "10^3/uL" },
  { key: "neutrophils", label: "Neutrophils", unit: "%", step: "0.1" },
  { key: "lymphocytes", label: "Lymphocytes", unit: "%", step: "0.1" },
  { key: "monocytes", label: "Monocytes", unit: "%", step: "0.1" },
  { key: "eosinophils", label: "Eosinophils", unit: "%", step: "0.1" },
  { key: "basophils", label: "Basophils", unit: "%", step: "0.1" },
  { key: "absoluteNeutrophilCount", label: "Absolute neutrophils", unit: "10^9/L", step: "0.01" },
  { key: "absoluteLymphocyteCount", label: "Absolute lymphocytes", unit: "10^9/L", step: "0.01" },
  { key: "absoluteMonocyteCount", label: "Absolute monocytes", unit: "10^9/L", step: "0.01" },
  { key: "absoluteEosinophilCount", label: "Absolute eosinophils", unit: "10^9/L", step: "0.01" },
  { key: "absoluteBasophilCount", label: "Absolute basophils", unit: "10^9/L", step: "0.01" },
  { key: "serumIron", label: "Serum iron", unit: "mcg/dL" },
  { key: "tibc", label: "TIBC", unit: "mcg/dL" },
  { key: "transferrinSaturation", label: "Transferrin saturation", unit: "%", step: "0.1" },
  { key: "ferritin", label: "Ferritin", unit: "ng/mL" },
  { key: "vitaminD", label: "Vitamin D (25-OH)", unit: "ng/mL", step: "0.1" },
  { key: "vitaminB12", label: "Vitamin B12", unit: "pg/mL" },
  { key: "folate", label: "Folate", unit: "ng/mL", step: "0.1" },
  { key: "tsh", label: "TSH", unit: "mIU/L", step: "0.01" },
  { key: "freeT4", label: "Free T4", unit: "ng/dL", step: "0.01" },
  { key: "glucose", label: "Glucose", unit: "mg/dL" },
  { key: "hba1c", label: "HbA1c", unit: "%", step: "0.1" },
  { key: "creatinine", label: "Creatinine", unit: "mg/dL", step: "0.01" },
  { key: "egfr", label: "eGFR", unit: "mL/min/1.73m2" },
  { key: "ast", label: "AST", unit: "U/L" },
  { key: "alt", label: "ALT", unit: "U/L" },
  { key: "cortisol", label: "Cortisol", unit: "mcg/dL", step: "0.1" },
  { key: "testosterone", label: "Testosterone", unit: "ng/dL" },
];

const DEFAULT_UNITS = Object.fromEntries(BIOMARKER_FIELDS.map((field) => [field.key, field.unit])) as Record<BiomarkerKey, string>;

const FIELD_GROUPS: Array<{ title: string; description: string; keys: BiomarkerKey[] }> = [
  {
    title: "Complete blood count",
    description: "Oxygen carrying capacity, blood cells, and platelets.",
    keys: ["hemoglobin", "hematocrit", "rbc", "mcv", "mch", "mchc", "mpv", "rdw", "wbc", "platelets"],
  },
  {
    title: "White-cell differential",
    description: "Differential percentages and absolute counts when the report provides them.",
    keys: ["neutrophils", "lymphocytes", "monocytes", "eosinophils", "basophils", "absoluteNeutrophilCount", "absoluteLymphocyteCount", "absoluteMonocyteCount", "absoluteEosinophilCount", "absoluteBasophilCount"],
  },
  {
    title: "Iron and nutrients",
    description: "Iron stores and nutrient markers commonly relevant to fatigue and recovery context.",
    keys: ["serumIron", "tibc", "transferrinSaturation", "ferritin", "vitaminD", "vitaminB12", "folate"],
  },
  {
    title: "Thyroid and metabolic panel",
    description: "General health context from thyroid, glucose, kidney, and liver markers.",
    keys: ["tsh", "freeT4", "glucose", "hba1c", "creatinine", "egfr", "ast", "alt"],
  },
];

const CONTEXT_KEYS: BiomarkerKey[] = ["cortisol", "testosterone"];

function createEmptyForm(
  values: Partial<Record<BiomarkerKey, string>> = {},
  units: Partial<Record<BiomarkerKey, string>> = {},
  markerFindings: Partial<Record<BiomarkerKey, BiomarkerFinding>> = {},
): BiomarkerForm {
  const emptyValues = Object.fromEntries(BIOMARKER_FIELDS.map((field) => [field.key, values[field.key] ?? ""])) as Record<BiomarkerKey, string>;
  return {
    ...emptyValues,
    date: "",
    collectionTime: "",
    fasting: "",
    patientName: "",
    labName: "",
    source: "",
    importSource: "",
    sampleType: "",
    referenceRangeNotes: "",
    notes: "",
    units: { ...DEFAULT_UNITS, ...units },
    markerFindings,
  };
}

export default function BiomarkersPage() {
  const [logs, setLogs] = useState<BiomarkerLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isParsingReport, setIsParsingReport] = useState(false);
  const [reportMessage, setReportMessage] = useState("");
  const [reportSource, setReportSource] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BiomarkerLog | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const reportInputRef = useRef<HTMLInputElement>(null);
  const { pushToast } = useToast();
  const { user } = useAuth();
  const isDemo = Boolean(user?.isDemo);

  const [form, setForm] = useState<BiomarkerForm>(() => createEmptyForm());

  const fetchLogs = useCallback(async () => {
    try {
      const { data } = await biomarkerApi.list();
      setLogs(data);
    } catch {
      pushToast("Failed to load biomarker logs", "error");
    } finally {
      setIsLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    // Initial data fetch; state updates happen after the awaited request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchLogs();
  }, [fetchLogs]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      const values = Object.fromEntries(
        BIOMARKER_FIELDS
          .filter((field) => form[field.key])
          .map((field) => [field.key, Number(form[field.key])])
      );
      const units = Object.fromEntries(
        BIOMARKER_FIELDS
          .filter((field) => form[field.key] && form.units[field.key])
          .map((field) => [field.key, form.units[field.key]])
      );
      const collectionTime = form.date && form.collectionTime
        ? new Date(`${form.date}T${form.collectionTime}`).toISOString()
        : undefined;

      const payload = {
        ...values,
        units,
        date: form.date || undefined,
        collectionTime,
        fasting: form.fasting === "true" ? true : form.fasting === "false" ? false : undefined,
        patientName: form.patientName || undefined,
        labName: form.labName,
        source: form.source,
        importSource: form.importSource || (Object.keys(form.markerFindings).length > 0 ? "Report import" : "Manual entry"),
        sampleType: form.sampleType,
        referenceRangeNotes: form.referenceRangeNotes,
        markerFindings: form.markerFindings,
        notes: form.notes,
      };
      const response = editingId
        ? await biomarkerApi.update(editingId, payload)
        : await biomarkerApi.create(payload);
      pushToast(
        response.data?.duplicate
          ? "This biomarker panel is already saved."
          : editingId
            ? "Lab panel updated"
            : "Lab results logged successfully",
        response.data?.duplicate ? "info" : "success",
      );
      await fetchLogs();
      setIsModalOpen(false);
      setEditingId(null);
      setForm(createEmptyForm());
    } catch (error) {
      pushToast(extractApiErrorMessage(error, "Failed to save lab results"), "error");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleReportUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setReportMessage("");
    setReportSource("");
    setIsParsingReport(true);
    try {
      const parsed = await parseBiomarkerReport(file);
      setEditingId(null);
      setForm({
        ...createEmptyForm(parsed.values, parsed.units, parsed.markerFindings),
        ...parsed.metadata,
        source: file.name,
        importSource: parsed.source,
      });
      setReportSource(parsed.source);
      setIsModalOpen(true);
      setReportMessage(parsed.detected > 0 ? `Found ${parsed.detected} biomarker value${parsed.detected === 1 ? "" : "s"}. Review the fields before saving.` : "No supported biomarker values were found. You can enter them manually below.");
    } catch (error) {
      setReportMessage(error instanceof Error ? error.message : "Could not read this report.");
    } finally {
      setIsParsingReport(false);
      if (reportInputRef.current) reportInputRef.current.value = "";
    }
  }

  function updateFormValue(key: BiomarkerKey, value: string) {
    setForm((current) => {
      // A hand-corrected value no longer matches the OCR evidence, so its
      // confidence finding must not keep vouching for it.
      const markerFindings = { ...current.markerFindings };
      delete markerFindings[key];
      return { ...current, [key]: value, markerFindings };
    });
  }

  function handleEdit(log: BiomarkerLog) {
    const values = Object.fromEntries(
      BIOMARKER_FIELDS.map((field) => [field.key, log[field.key] != null ? String(log[field.key]) : ""]),
    ) as Record<BiomarkerKey, string>;
    const date = log.date ? new Date(log.date) : null;
    const collection = log.collectionTime ? new Date(log.collectionTime) : null;
    setEditingId(panelId(log));
    setForm({
      ...createEmptyForm(values, log.units ?? {}, log.markerFindings ?? {}),
      date: date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : "",
      collectionTime: collection && !Number.isNaN(collection.getTime())
        ? collection.toTimeString().slice(0, 5)
        : "",
      fasting: log.fasting === undefined ? "" : String(log.fasting),
      labName: log.labName ?? "",
      source: log.source ?? "",
      importSource: sourceBadge(log),
      sampleType: log.sampleType ?? "",
      referenceRangeNotes: log.referenceRangeNotes ?? "",
      notes: log.notes ?? "",
    });
    setReportMessage("");
    setIsModalOpen(true);
  }

  function closeForm() {
    setIsModalOpen(false);
    setEditingId(null);
    setForm(createEmptyForm());
  }

  async function handleDelete() {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await biomarkerApi.remove(panelId(deleteTarget));
      if (editingId === panelId(deleteTarget)) closeForm();
      setDeleteTarget(null);
      await fetchLogs();
      pushToast("Lab panel deleted", "success");
    } catch (error) {
      pushToast(extractApiErrorMessage(error, "Failed to delete lab panel"), "error");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="app-page">
      <PageHeader
        eyebrow="Biomarkers + bloodwork"
        title="Keep the health context behind your performance in one place."
        description="Log lab results so the coach can explain performance changes with more context. Athlytic does not diagnose conditions."
        badge={isLoading ? undefined : `${logs.length} panel${logs.length === 1 ? "" : "s"} logged`}
      />
      {isLoading ? <div className="skeleton h-56" /> : <PageSummaryCard
        eyebrow="Biomarker overview"
        title="Give the performance story more context."
        description="Keep a focused core panel alongside training and recovery. Imported values are always reviewable before they are saved, and Athlytic does not diagnose conditions."
        value={`${logs.length}`}
        valueLabel="panels logged"
        tone="plum"
        metrics={[
          { label: "Latest panel", value: logs[0] ? new Date(logs[0].date).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "None", detail: logs[0] ? "Most recent saved context" : "No lab panel saved yet" },
          { label: "Ferritin", value: logs[0]?.ferritin != null ? `${logs[0].ferritin}` : "—", detail: "Latest saved value" },
          { label: "Vitamin D", value: logs[0]?.vitaminD != null ? `${logs[0].vitaminD}` : "—", detail: "Latest saved value" },
          { label: "Import", value: isDemo ? "Read-only" : isParsingReport ? "Reading" : "Ready", detail: isDemo ? "Demo panels cannot be edited" : "PDF, image, or lab export" },
        ]}
        action={isDemo ? undefined : "Choose report"}
        onAction={isDemo ? undefined : () => reportInputRef.current?.click()}
      />}

      <Card className="editorial-card editorial-card--surface mb-6">
        <p className="field-label">Report import</p>
        <h2 className="mt-2 text-xl font-bold text-app-text">Auto-fill biomarker values</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-app-text-soft">Upload a PDF, image, text, CSV, or JSON lab report. Athlytic reads the core panel and contextual markers in your browser, then lets you review every value before saving.</p>
        <input ref={reportInputRef} type="file" accept=".pdf,.txt,.csv,.json,image/*" className="sr-only" onChange={handleReportUpload} />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" onClick={() => reportInputRef.current?.click()} disabled={isParsingReport || isDemo}>
            {isDemo ? "Demo read-only" : isParsingReport ? "Reading report..." : "Upload lab export"}
          </Button>
          {reportMessage ? <p className="text-sm text-app-text-soft">{reportMessage}{reportSource ? ` · ${reportSource}` : ""}</p> : null}
        </div>
      </Card>

      <div className="mb-6 flex justify-end">
        <Button disabled={isDemo} onClick={() => { setEditingId(null); setForm(createEmptyForm()); setIsModalOpen(true); }} className="flex items-center gap-2">
          <span className="text-lg leading-none">+</span>
          Log lab results
        </Button>
      </div>

      {isModalOpen && (
        <Card className="editorial-card editorial-card--surface border-app-primary/20 shadow-xl">
          <h2 className="text-xl font-bold text-app-text mb-2">{editingId ? "Edit Lab Panel" : "Add Lab Results"}</h2>
          <p className="mb-6 text-sm leading-6 text-app-text-soft">Use the reference ranges printed on your report. Athlytic stores the values as context and does not diagnose conditions from a single result.</p>
          <form onSubmit={handleSubmit} className="space-y-4">
            {Object.keys(form.markerFindings).length > 0 ? (
              <section className="rounded-2xl border border-app-primary/30 bg-app-primary/5 p-4">
                <h3 className="text-base font-bold text-app-text">OCR evidence review</h3>
                <p className="mt-1 text-xs leading-5 text-app-text-soft">Review every imported value before saving. Explicit, known unit conversions are shown in each finding; ambiguous values are never silently repaired. The source snippet is retained with the panel for auditability.</p>
                <div className="mt-4 space-y-3">
                  {Object.entries(form.markerFindings).map(([key, finding]) => {
                    if (!finding) return null;
                    const field = BIOMARKER_FIELDS.find((candidate) => candidate.key === key);
                    return (
                      <div key={key} className="rounded-xl border border-app-border/50 bg-app-surface/70 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-app-text">{field?.label || key}</span>
                          <span className={finding.reviewRequired ? "font-bold text-amber-700" : "font-bold text-emerald-700"}>
                            {confidencePercent(finding)}% confidence · {finding.plausibility.replace("_", " ")}
                          </span>
                        </div>
                        <p className="mt-1 text-app-text-soft">Detected: {finding.value} {finding.unit}{finding.observedUnit && finding.observedUnit !== finding.unit ? ` · report unit: ${finding.observedUnit}` : ""}</p>
                        <p className="mt-1 text-app-text-soft">Evidence: {finding.sourceSnippet}</p>
                        <p className="mt-1 text-app-text-soft">{finding.reason}</p>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {FIELD_GROUPS.map((group) => (
              <section key={group.title} className="rounded-2xl border border-app-border/50 bg-app-surface/35 p-4">
                <h3 className="text-base font-bold text-app-text">{group.title}</h3>
                <p className="mt-1 text-xs leading-5 text-app-text-soft">{group.description}</p>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {group.keys.map((key) => {
                    const field = BIOMARKER_FIELDS.find((candidate) => candidate.key === key);
                    if (!field) return null;
                    return (
                      <div key={field.key}>
                        <label className="block text-sm font-medium text-app-text-soft mb-1">{field.label} ({field.unit})</label>
                        <Input
                          type="number"
                          step={field.step}
                          value={form[field.key]}
                          onChange={(e) => updateFormValue(field.key, e.target.value)}
                          placeholder="Optional"
                        />
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            <section className="rounded-2xl border border-app-border/50 bg-app-surface/35 p-4">
              <h3 className="text-base font-bold text-app-text">Contextual markers</h3>
              <p className="mt-1 text-xs leading-5 text-app-text-soft">Keep these for clinician-guided context. Cortisol is time-sensitive; testosterone depends on assay, timing, and clinical context.</p>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {CONTEXT_KEYS.map((key) => {
                  const field = BIOMARKER_FIELDS.find((candidate) => candidate.key === key);
                  if (!field) return null;
                  return (
                    <div key={field.key}>
                      <label className="block text-sm font-medium text-app-text-soft mb-1">{field.label} ({field.unit})</label>
                      <Input
                        type="number"
                        step={field.step}
                        value={form[field.key]}
                        onChange={(e) => updateFormValue(field.key, e.target.value)}
                        placeholder="Optional"
                      />
                    </div>
                  );
                })}
              </div>
            </section>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Patient name</label>
                <Input value={form.patientName} onChange={(e) => setForm({ ...form, patientName: e.target.value })} placeholder="Name on the report" />
              </div>
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Lab / facility</label>
                <Input value={form.labName} onChange={(e) => setForm({ ...form, labName: e.target.value })} placeholder="Clinic or lab name" />
              </div>
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Panel date</label>
                <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Collection time</label>
                <Input type="time" value={form.collectionTime} onChange={(e) => setForm({ ...form, collectionTime: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Fasting status</label>
                <select value={form.fasting} onChange={(e) => setForm({ ...form, fasting: e.target.value })} className="focus-ring w-full rounded-[1.1rem] border border-app-border bg-app-surface/82 px-4 py-3 text-sm text-app-text outline-none">
                  <option value="">Unknown / not provided</option>
                  <option value="true">Fasted</option>
                  <option value="false">Not fasted</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Report source</label>
                <Input value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="Clinic or file name" />
              </div>
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Sample type</label>
                <Input value={form.sampleType} onChange={(e) => setForm({ ...form, sampleType: e.target.value })} placeholder="e.g. serum" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-app-text-soft mb-1">Lab reference ranges</label>
              <Input value={form.referenceRangeNotes} onChange={(e) => setForm({ ...form, referenceRangeNotes: e.target.value })} placeholder="Paste the ranges from the report, if available" />
            </div>
            <div>
              <label className="block text-sm font-medium text-app-text-soft mb-1">Notes</label>
              <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional context for this panel" />
            </div>
            <div className="flex justify-end gap-3 mt-4">
              <Button type="button" variant="secondary" onClick={closeForm}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>{isSaving ? "Saving..." : editingId ? "Save changes" : "Save Results"}</Button>
            </div>
          </form>
        </Card>
      )}

      {isLoading ? (
        <div className="grid gap-4" role="status" aria-label="Loading lab data"><div className="skeleton h-40" /><div className="skeleton h-40" /></div>
      ) : logs.length === 0 ? (
        <Card className="editorial-card editorial-card--surface border-dashed border-2 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-app-surface-strong text-2xl">
            🩸
          </div>
          <h3 className="text-lg font-medium text-app-text">No lab results found</h3>
          <p className="mt-2 text-app-text-soft max-w-sm mx-auto">
            Upload your latest bloodwork to let the AI Coach compare logged performance patterns with lab context. Athlytic does not diagnose deficiencies or conditions.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {logs.map((log) => (
            <Card key={log._id || log.id} className="editorial-card editorial-card--surface relative overflow-hidden">
              <div className="absolute -right-2 -top-2 text-6xl opacity-5">
                🧪
              </div>
              <div className="relative z-10">
                <div className="mb-4">
                  <p className="text-sm font-medium text-app-text-soft">
                    {new Date(log.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                  </p>
                  <h3 className="text-lg font-bold text-app-text">Lab Panel</h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className="rounded-full border border-app-border bg-app-surface-strong px-2.5 py-1 text-[11px] font-bold text-app-text-soft">
                      {sourceBadge(log)}
                    </span>
                    {confidenceBadge(log) ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                        {confidenceBadge(log)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="space-y-3">
                  {BIOMARKER_FIELDS.map((field) => {
                    const value = log[field.key];
                    if (value === undefined || value === null) return null;
                    return (
                      <div key={field.key} className="flex justify-between items-center border-b border-app-border/40 pb-2">
                        <span className="text-sm text-app-text-soft">{field.label}</span>
                        <span className="flex items-center gap-2">
                          {log.markerFindings?.[field.key] ? (
                            <span className={log.markerFindings[field.key]?.reviewRequired
                              ? "rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800"
                              : "rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800"}>
                              {confidencePercent(log.markerFindings[field.key] as BiomarkerFinding)}%
                            </span>
                          ) : null}
                          <span className="text-sm font-bold text-app-text">{value} {log.units?.[field.key] || field.unit}</span>
                        </span>
                      </div>
                    );
                  })}
                  {Object.entries(log.markerFindings ?? {}).filter(([, finding]) => finding?.reviewRequired).map(([key, finding]) => {
                    if (!finding) return null;
                    const field = BIOMARKER_FIELDS.find((candidate) => candidate.key === key);
                    return (
                      <div key={`evidence-${key}`} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs text-app-text-soft">
                        <p className="font-bold text-amber-800">Review imported {field?.label || key} · {confidencePercent(finding)}% confidence</p>
                        <p className="mt-1">{finding.reason}</p>
                        <p className="mt-1">Evidence: {finding.sourceSnippet}</p>
                      </div>
                    );
                  })}
                  {log.patientName ? <p className="pt-2 text-xs text-app-text-soft">Patient: {log.patientName}</p> : null}
                  {log.labName ? <p className="text-xs text-app-text-soft">Lab: {log.labName}</p> : null}
                  {log.source ? <p className="pt-2 text-xs text-app-text-soft">Source: {log.source}</p> : null}
                  {log.fasting !== undefined ? <p className="text-xs text-app-text-soft">Fasting: {log.fasting ? "Yes" : "No"}</p> : null}
                  {log.referenceRangeNotes ? <p className="text-xs leading-5 text-app-text-soft">Lab ranges: {log.referenceRangeNotes}</p> : null}
                  {!isDemo ? (
                  <div className="flex gap-2 pt-3">
                    <Button type="button" variant="secondary" onClick={() => handleEdit(log)}>Edit panel</Button>
                    <Button type="button" variant="ghost" onClick={() => setDeleteTarget(log)}>Delete</Button>
                  </div>
                  ) : null}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {deleteTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Confirm biomarker panel deletion">
          <Card className="editorial-card editorial-card--surface w-full max-w-md">
            <h2 className="text-lg font-bold text-app-text">Delete this lab panel?</h2>
            <p className="mt-2 text-sm leading-6 text-app-text-soft">
              The panel dated {new Date(deleteTarget.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
              {deleteTarget.labName ? ` from ${deleteTarget.labName}` : ""} and its OCR evidence will be permanently removed. This cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>
                Keep panel
              </Button>
              <Button type="button" onClick={() => void handleDelete()} disabled={isDeleting}>
                {isDeleting ? "Deleting..." : "Delete permanently"}
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
