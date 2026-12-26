import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

export default function CoachRunningChart({
  runs,
}: {
  runs: Array<{ loggedAt?: string; distanceKm: number }>;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={runs.map((r, idx) => ({
          name: r.loggedAt ? new Date(r.loggedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : `Run ${idx + 1}`,
          km: r.distanceKm,
        }))}
        margin={{ top: 5, right: 5, left: -25, bottom: 5 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255, 255, 255, 0.05)" vertical={false} />
        <XAxis dataKey="name" tick={{ fontSize: 9, fill: "#94a3b8" }} tickLine={false} />
        <YAxis tick={{ fontSize: 9, fill: "#94a3b8" }} tickLine={false} />
        <Tooltip />
        <Bar dataKey="km" fill="#4c80ff" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
