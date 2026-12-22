import { useCallback, useEffect, useRef, useState } from "react";
import { biomarkerApi } from "../api/api";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import PageHeader from "../components/layout/PageHeader";
import PageSummaryCard from "../components/ui/PageSummaryCard";
import { useToast } from "../context/ToastContext";

interface BiomarkerLog {
  _id?: string;
  id?: string;
  date: string;
  ferritin?: number;
  vitaminD?: number;
  cortisol?: number;
  testosterone?: number;
}

export default function BiomarkersPage() {
  const [logs, setLogs] = useState<BiomarkerLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isParsingReport, setIsParsingReport] = useState(false);
  const [reportMessage, setReportMessage] = useState("");
  const reportInputRef = useRef<HTMLInputElement>(null);
  const { pushToast } = useToast();

  const [form, setForm] = useState({
    ferritin: "",
    vitaminD: "",
    cortisol: "",
    testosterone: "",
  });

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
    void fetchLogs();
  }, [fetchLogs]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await biomarkerApi.create({
        ferritin: form.ferritin ? Number(form.ferritin) : undefined,
        vitaminD: form.vitaminD ? Number(form.vitaminD) : undefined,
        cortisol: form.cortisol ? Number(form.cortisol) : undefined,
        testosterone: form.testosterone ? Number(form.testosterone) : undefined,
      });
      pushToast("Lab results logged successfully", "success");
      setIsModalOpen(false);
      setForm({ ferritin: "", vitaminD: "", cortisol: "", testosterone: "" });
      void fetchLogs();
    } catch {
      pushToast("Failed to log lab results", "error");
    }
  }

  function findMetric(text: string, labels: string[]) {
    const labelPattern = labels.join("|");
    const match = text.match(new RegExp(`(?:${labelPattern})\\s*(?:[:=,\\t]|\\s)\\s*([0-9]+(?:\\.[0-9]+)?)`, "i"));
    return match?.[1] ?? "";
  }

  async function handleReportUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setReportMessage("");
    setIsParsingReport(true);
    try {
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (!extension || !["txt", "csv", "json"].includes(extension)) {
        setReportMessage("Automatic fill currently supports .txt, .csv, and .json lab exports. PDF/image OCR needs a separate OCR service.");
        return;
      }

      const text = await file.text();
      let searchableText = text;
      if (extension === "json") {
        try {
          searchableText = JSON.stringify(JSON.parse(text));
        } catch {
          searchableText = text;
        }
      }

      const nextForm = {
        ferritin: findMetric(searchableText, ["ferritin"]),
        vitaminD: findMetric(searchableText, ["vitamin\\s*d", "vitaminD", "25\\s*-?\\s*OH\\s*D"]),
        cortisol: findMetric(searchableText, ["cortisol"]),
        testosterone: findMetric(searchableText, ["testosterone"]),
      };
      const found = Object.values(nextForm).filter(Boolean).length;
      setForm(nextForm);
      setIsModalOpen(true);
      setReportMessage(found > 0 ? `Found ${found} biomarker value${found === 1 ? "" : "s"}. Review the fields before saving.` : "No supported biomarker values were found. You can enter them manually below.");
    } finally {
      setIsParsingReport(false);
      if (reportInputRef.current) reportInputRef.current.value = "";
    }
  }

  return (
    <div className="app-page">
      <PageHeader
        eyebrow="Biomarkers + bloodwork"
        title="Keep the health context behind your performance in one place."
        description="Log lab results so the coach can explain performance changes with more context. Athlytic does not diagnose conditions."
        badge={`${logs.length} panel${logs.length === 1 ? "" : "s"} logged`}
      />
      <PageSummaryCard
        eyebrow="Biomarker overview"
        title="Give the performance story more context."
        description="Keep bloodwork alongside training and recovery. Imported values are always reviewable before they are saved, and Athlytic does not diagnose conditions."
        value={`${logs.length}`}
        valueLabel="panels logged"
        tone="plum"
        metrics={[
          { label: "Latest panel", value: logs[0] ? new Date(logs[0].date).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "None", detail: logs[0] ? "Most recent saved context" : "No lab panel saved yet" },
          { label: "Ferritin", value: logs[0]?.ferritin != null ? `${logs[0].ferritin}` : "—", detail: "Latest saved value" },
          { label: "Vitamin D", value: logs[0]?.vitaminD != null ? `${logs[0].vitaminD}` : "—", detail: "Latest saved value" },
          { label: "Import", value: isParsingReport ? "Reading" : "Ready", detail: "Text, CSV, or JSON export" },
        ]}
        action="Choose report"
        onAction={() => reportInputRef.current?.click()}
      />

      <Card className="editorial-card editorial-card--surface mb-6">
        <p className="field-label">Report import</p>
        <h2 className="mt-2 text-xl font-bold text-app-text">Auto-fill biomarker values</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-app-text-soft">Upload a text, CSV, or JSON lab export. Athlytic will detect Ferritin, Vitamin D, Cortisol, and Testosterone, then let you review the values before saving.</p>
        <input ref={reportInputRef} type="file" accept=".txt,.csv,.json" className="sr-only" onChange={handleReportUpload} />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" onClick={() => reportInputRef.current?.click()} disabled={isParsingReport}>
            {isParsingReport ? "Reading report..." : "Upload lab export"}
          </Button>
          {reportMessage ? <p className="text-sm text-app-text-soft">{reportMessage}</p> : null}
        </div>
      </Card>

      <div className="mb-6 flex justify-end">
        <Button onClick={() => setIsModalOpen(true)} className="flex items-center gap-2">
          <span className="text-lg leading-none">+</span>
          Log lab results
        </Button>
      </div>

      {isModalOpen && (
        <Card className="editorial-card editorial-card--surface border-app-primary/20 shadow-xl">
          <h2 className="text-xl font-bold text-app-text mb-4">Add Lab Results</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Ferritin (ng/mL)</label>
                <Input
                  type="number"
                  value={form.ferritin}
                  onChange={(e) => setForm({ ...form, ferritin: e.target.value })}
                  placeholder="e.g. 45"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Vitamin D (ng/mL)</label>
                <Input
                  type="number"
                  value={form.vitaminD}
                  onChange={(e) => setForm({ ...form, vitaminD: e.target.value })}
                  placeholder="e.g. 30"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Cortisol (mcg/dL)</label>
                <Input
                  type="number"
                  step="0.1"
                  value={form.cortisol}
                  onChange={(e) => setForm({ ...form, cortisol: e.target.value })}
                  placeholder="e.g. 15.5"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-app-text-soft mb-1">Testosterone (ng/dL)</label>
                <Input
                  type="number"
                  value={form.testosterone}
                  onChange={(e) => setForm({ ...form, testosterone: e.target.value })}
                  placeholder="e.g. 600"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-4">
              <Button type="button" variant="secondary" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Results</Button>
            </div>
          </form>
        </Card>
      )}

      {isLoading ? (
        <p className="text-app-text-soft">Loading your lab data...</p>
      ) : logs.length === 0 ? (
        <Card className="editorial-card editorial-card--surface border-dashed border-2 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-app-surface-strong text-2xl">
            🩸
          </div>
          <h3 className="text-lg font-medium text-app-text">No lab results found</h3>
          <p className="mt-2 text-app-text-soft max-w-sm mx-auto">
            Upload your latest bloodwork to allow the AI Coach to cross-reference performance drops with physiological deficiencies like low iron.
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
                </div>
                <div className="space-y-3">
                  {log.ferritin !== undefined && (
                    <div className="flex justify-between items-center border-b border-app-border/40 pb-2">
                      <span className="text-sm text-app-text-soft">Ferritin</span>
                      <span className={`text-sm font-bold ${log.ferritin < 30 ? "text-app-danger" : "text-app-text"}`}>
                        {log.ferritin} ng/mL
                      </span>
                    </div>
                  )}
                  {log.vitaminD !== undefined && (
                    <div className="flex justify-between items-center border-b border-app-border/40 pb-2">
                      <span className="text-sm text-app-text-soft">Vitamin D</span>
                      <span className={`text-sm font-bold ${log.vitaminD < 20 ? "text-app-danger" : "text-app-text"}`}>
                        {log.vitaminD} ng/mL
                      </span>
                    </div>
                  )}
                  {log.cortisol !== undefined && (
                    <div className="flex justify-between items-center border-b border-app-border/40 pb-2">
                      <span className="text-sm text-app-text-soft">Cortisol</span>
                      <span className="text-sm font-bold text-app-text">{log.cortisol} mcg/dL</span>
                    </div>
                  )}
                  {log.testosterone !== undefined && (
                    <div className="flex justify-between items-center pt-1">
                      <span className="text-sm text-app-text-soft">Testosterone</span>
                      <span className="text-sm font-bold text-app-text">{log.testosterone} ng/dL</span>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
