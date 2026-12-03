import axios from "axios";
import { useEffect, useState, useCallback } from "react";

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "" });
export const STATUS = { NOT_STARTED: "Not Started", IN_PROGRESS: "In Progress", COMPLETED: "Completed", BLOCKED: "Blocked" };
export const COLORS = { NOT_STARTED: "bg-gray-200 text-gray-700", IN_PROGRESS: "bg-blue-100 text-blue-700", COMPLETED: "bg-green-100 text-green-700", BLOCKED: "bg-red-100 text-red-700" };
export const MEMBERS = ["Irfan", "Shivaraj", "Poojith"];
export const code = (r) => "R-" + String(r.seq).padStart(4, "0");
export const phaseOf = (d) => (d <= 20 ? 1 : d <= 35 ? 2 : 3);
export const errMsg = (e) => e.response?.data?.error || e.message || "Network error";
export const kindName = (k) => (k === "P" ? "Primary" : "Support");

let listeners = [];
export const toast = (msg, type = "ok") => listeners.forEach((l) => l({ id: Math.random(), msg, type }));
export function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const l = (t) => {
      setItems((x) => [...x, t]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== t.id)), 5000);
    };
    listeners.push(l);
    return () => { listeners = listeners.filter((x) => x !== l); };
  }, []);
  return (
    <div className="fixed top-4 right-4 z-50 space-y-2 print:hidden">
      {items.map((t) => (
        <div key={t.id} className={`px-4 py-2 rounded shadow text-white ${t.type === "ok" ? "bg-green-600" : "bg-red-600"}`}>{t.msg}</div>
      ))}
    </div>
  );
}

export function useFetch(url) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    if (!url) return;
    setError(null);
    api.get(url).then((r) => setData(r.data)).catch((e) => setError(errMsg(e)));
  }, [url]);
  useEffect(() => { load(); }, [load]);
  return { data, error, reload: load };
}

export const Loading = ({ error }) => (
  <p className="p-4 text-gray-500">{error ? `Error: ${error} (the free server may be waking up — refresh in a minute)` : "Loading…"}</p>
);
export const Badge = ({ status }) => <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${COLORS[status]}`}>{STATUS[status]}</span>;
export const Card = ({ title, children, className = "" }) => (
  <div className={`bg-white rounded-lg shadow p-4 ${className}`}>
    {title && <h3 className="font-semibold mb-3">{title}</h3>}
    {children}
  </div>
);

export function downloadCSV(name, rows) {
  if (!rows.length) return toast("Nothing to export", "err");
  const keys = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
}
export const reportRow = (r) => ({
  ID: code(r), Date: r.reportDate.slice(0, 10), Day: r.day, Member: r.member.name, Type: kindName(r.kind),
  Task: r.task.title, Work: r.workCompleted, Implementation: r.implementation, Files: r.filesModified,
  Hours: Number(r.hoursSpent), "Completion %": r.completionPct, Status: STATUS[r.status],
  Problems: r.problems, Blockers: r.blockers, Evidence: r.evidenceUrl, Next: r.nextPlan,
});

export function dayStatus(tasks) {
  if (tasks.some((t) => t.status === "BLOCKED")) return "BLOCKED";
  if (tasks.length && tasks.every((t) => t.status === "COMPLETED")) return "COMPLETED";
  if (tasks.some((t) => t.status !== "NOT_STARTED")) return "IN_PROGRESS";
  return "NOT_STARTED";
}

export function DayCard({ day, onChange }) {
  const setStatus = async (t, status) => {
    try {
      await api.patch(`/api/tasks/${t.id}/status`, { status, ...(status === "COMPLETED" && { actualPct: 100 }) });
      toast(`${t.member.name} · Day ${day.day} → ${STATUS[status]}`);
      onChange?.();
    } catch (e) { toast(errMsg(e), "err"); }
  };
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap justify-between gap-2 mb-3">
        <div>
          <h3 className="font-bold text-lg">Day {day.day} — {day.module}</h3>
          <p className="text-sm text-gray-600">Phase {day.phase} · Expected deliverable: <b>{day.deliverable}</b></p>
        </div>
        <Badge status={dayStatus(day.tasks)} />
      </div>
      <div className="grid md:grid-cols-3 gap-3">
        {MEMBERS.map((m) => (
          <div key={m} className="border rounded p-2">
            <div className="font-semibold mb-2">{m}</div>
            {["P", "S"].map((k) => {
              const t = day.tasks.find((x) => x.member.name === m && x.kind === k);
              if (!t) return <p key={k} className="text-xs text-gray-400 mb-2">{kindName(k)}: none listed in PDF</p>;
              return (
                <div key={k} className="mb-2">
                  <div className="text-xs font-semibold text-indigo-600">{kindName(k)} ({k})</div>
                  <div className="text-sm">{t.title}</div>
                  <select className="mt-1 text-sm" value={t.status} onChange={(e) => setStatus(t, e.target.value)}>
                    {Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <div className="text-xs text-gray-500">Actual: {t.actualPct}%</div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </Card>
  );
}
