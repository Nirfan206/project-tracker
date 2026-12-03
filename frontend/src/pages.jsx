import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, Badge, Card, code, DayCard, downloadCSV, errMsg, kindName, Loading, MEMBERS, phaseOf, reportRow, STATUS, toast, useFetch } from "./lib.jsx";

const H = ({ children }) => <h2 className="text-2xl font-bold mb-4">{children}</h2>;
const Stat = ({ label, value }) => (
  <div className="bg-white rounded-lg shadow p-4"><div className="text-sm text-gray-500">{label}</div><div className="text-2xl font-bold">{value}</div></div>
);
const Bar1 = ({ pct }) => (
  <div className="bg-gray-200 rounded h-3 w-full"><div className="bg-indigo-600 h-3 rounded" style={{ width: `${pct}%` }} /></div>
);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const today = () => new Date().toISOString().slice(0, 10);

/* ---------- Dashboard ---------- */
export function Dashboard() {
  const { data: d, error } = useFetch("/api/dashboard");
  const { data: members } = useFetch("/api/members");
  const { data: todayReps } = useFetch(`/api/reports?from=${today()}&to=${today()}`);
  const { data: days } = useFetch("/api/days");
  if (!d || !members || !todayReps || !days) return <Loading error={error} />;
  const hoursToday = (m) => todayReps.filter((r) => r.member.name === m).reduce((s, r) => s + Number(r.hoursSpent), 0);
  const upcoming = days.filter((x) => x.day >= d.currentDay && x.tasks.some((t) => t.status !== "COMPLETED")).slice(0, 5);
  return (
    <>
      <H>Dashboard</H>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Stat label="Overall progress" value={`${d.overallPct}%`} />
        <Stat label="Current phase" value={`Phase ${d.currentPhase}`} />
        <Stat label="Current day" value={`${d.currentDay} / 50`} />
        <Stat label="Total tasks" value={d.totalTasks} />
        <Stat label="Completed" value={d.completed} />
        <Stat label="In progress" value={d.inProgress} />
        <Stat label="Pending" value={d.pending} />
        <Stat label="Blocked" value={d.blocked} />
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <Card title="Member progress (primary + support)">
          {MEMBERS.map((m) => {
            const x = d.perMember[m] || { total: 0, done: 0, P: { total: 0, done: 0 }, S: { total: 0, done: 0 } };
            return (
              <div key={m} className="mb-3">
                <div className="flex justify-between text-sm"><b>{m}</b><span>{x.done}/{x.total} · P {x.P.done}/{x.P.total} · S {x.S.done}/{x.S.total}</span></div>
                <Bar1 pct={pct(x.done, x.total)} />
              </div>
            );
          })}
        </Card>
        <Card title={`Working hours today (max 3h each) — ${today()}`}>
          {MEMBERS.map((m) => (
            <div key={m} className="flex justify-between border-b py-1"><span>{m}</span><span>{hoursToday(m)} h</span></div>
          ))}
        </Card>
        <Card title="Upcoming deadlines">
          {upcoming.length ? upcoming.map((x) => (
            <div key={x.day} className="text-sm border-b py-1">Day {x.day} — {x.module}: <b>{x.deliverable}</b></div>
          )) : <p className="text-sm text-gray-500">Nothing upcoming.</p>}
          <p className="text-xs text-gray-500 mt-2">Delayed tasks: {d.delayed}</p>
        </Card>
        <Card title="Latest activity">
          {d.latestActivity.length ? d.latestActivity.map((r) => (
            <div key={r.id} className="text-sm border-b py-1">
              {code(r)} · {r.member.name} · Day {r.day} · {r.completionPct}% <Badge status={r.status} />
            </div>
          )) : <p className="text-sm text-gray-500">No reports saved yet.</p>}
        </Card>
      </div>
    </>
  );
}

/* ---------- Roadmap / Phase pages ---------- */
export function Roadmap() {
  const { n } = useParams();
  const { data, error, reload } = useFetch(n ? `/api/days?phase=${n}` : "/api/days");
  if (!data) return <Loading error={error} />;
  return (
    <>
      <H>{n ? `Phase ${n}` : "50-Day Roadmap"}</H>
      {data.map((d) => <DayCard key={d.day} day={d} onChange={reload} />)}
    </>
  );
}

/* ---------- Task management (pick a day) ---------- */
export function Tasks() {
  const [n, setN] = useState(0);
  const { data, error, reload } = useFetch(`/api/days/${n}`);
  return (
    <>
      <H>Task Management — daily tracking</H>
      <div className="max-w-xs mb-4">
        <label className="text-sm">Select day</label>
        <select value={n} onChange={(e) => setN(Number(e.target.value))}>
          {Array.from({ length: 51 }, (_, i) => <option key={i} value={i}>Day {i}</option>)}
        </select>
      </div>
      {data && data.day === n ? <DayCard day={data} onChange={reload} /> : <Loading error={error} />}
    </>
  );
}

/* ---------- Daily progress entry (create / edit) ---------- */
const blank = () => ({
  reportDate: today(), day: "", taskId: "", workCompleted: "", implementation: "", filesModified: "",
  hoursSpent: "", completionPct: "", status: "IN_PROGRESS", problems: "", blockers: "", evidenceUrl: "", nextPlan: "",
});
export function Entry() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const editId = sp.get("edit");
  const [f, setF] = useState(blank());
  const [day, setDay] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => {
    if (!editId) return;
    api.get(`/api/reports/${editId}`).then(({ data: x }) => {
      const next = blank();
      for (const k of Object.keys(next)) next[k] = x[k] ?? "";
      next.reportDate = x.reportDate.slice(0, 10);
      next.hoursSpent = String(Number(x.hoursSpent));
      setF(next);
    }).catch((e) => toast(errMsg(e), "err"));
  }, [editId]);
  useEffect(() => {
    if (f.day === "") return setDay(null);
    api.get(`/api/days/${f.day}`).then((r) => setDay(r.data)).catch(() => setDay(null));
  }, [f.day]);

  const task = day?.tasks.find((t) => t.id === Number(f.taskId));
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { ...f, taskId: Number(f.taskId), hoursSpent: Number(f.hoursSpent), completionPct: Number(f.completionPct) };
      const r = editId ? await api.put(`/api/reports/${editId}`, body) : await api.post("/api/reports", body);
      toast(editId ? "Report updated" : `Report saved (${r.data.code})`);
      nav("/history");
    } catch (err) {
      toast(errMsg(err), "err"); // form data is kept so nothing is lost
    } finally { setSaving(false); }
  };
  const L = ({ t, children }) => <label className="block text-sm mb-3"><span className="font-medium">{t}</span>{children}</label>;
  return (
    <>
      <H>{editId ? "Edit progress report" : "Daily Progress Entry"}</H>
      <form onSubmit={submit} className="bg-white rounded-lg shadow p-4 max-w-3xl">
        <div className="grid md:grid-cols-2 gap-x-4">
          <L t="Date"><input type="date" required value={f.reportDate} disabled={!!editId} onChange={set("reportDate")} /></L>
          <L t="Day number">
            <select required value={f.day} disabled={!!editId} onChange={(e) => setF({ ...f, day: e.target.value, taskId: "" })}>
              <option value="">Select…</option>
              {Array.from({ length: 51 }, (_, i) => <option key={i} value={i}>Day {i}</option>)}
            </select>
          </L>
        </div>
        <L t="Assigned task (member · primary/support · task)">
          <select required value={f.taskId} disabled={!!editId} onChange={set("taskId")}>
            <option value="">{day ? "Select task…" : "Select a day first"}</option>
            {day?.tasks.map((t) => <option key={t.id} value={t.id}>{t.member.name} · {kindName(t.kind)} · {t.title}</option>)}
          </select>
        </L>
        {task && <p className="text-sm bg-indigo-50 rounded p-2 mb-3">Member: <b>{task.member.name}</b> · Responsibility: <b>{kindName(task.kind)}</b> · Deliverable: {day.deliverable}</p>}
        <L t="Work completed *"><textarea required rows={3} value={f.workCompleted} onChange={set("workCompleted")} /></L>
        <L t="Implementation details"><textarea rows={3} value={f.implementation} onChange={set("implementation")} /></L>
        <L t="Files modified"><input value={f.filesModified} onChange={set("filesModified")} /></L>
        <div className="grid md:grid-cols-3 gap-x-4">
          <L t="Time spent (hours, max 3)"><input type="number" required min="0" max="3" step="0.25" value={f.hoursSpent} onChange={set("hoursSpent")} /></L>
          <L t="Completion %"><input type="number" required min="0" max="100" value={f.completionPct} onChange={set("completionPct")} /></L>
          <L t="Current status">
            <select value={f.status} onChange={set("status")}>{Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </L>
        </div>
        <L t="Problems encountered"><textarea rows={2} value={f.problems} onChange={set("problems")} /></L>
        <L t="Blockers"><textarea rows={2} value={f.blockers} onChange={set("blockers")} /></L>
        <L t="Evidence or GitHub commit link"><input type="url" value={f.evidenceUrl} onChange={set("evidenceUrl")} /></L>
        <L t="Next day's plan"><textarea rows={2} value={f.nextPlan} onChange={set("nextPlan")} /></L>
        <button disabled={saving} className="bg-indigo-600 text-white px-5 py-2 rounded disabled:opacity-50">
          {saving ? "Saving…" : editId ? "Save changes" : "Save report"}
        </button>
      </form>
    </>
  );
}

/* ---------- History ---------- */
export function History() {
  const [q, setQ] = useState({ member: "", day: "", phase: "" });
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();
  const { data, error } = useFetch("/api/reports?" + qs);
  const [open, setOpen] = useState(null);
  return (
    <>
      <H>Daily Report History</H>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3 max-w-2xl">
        <select value={q.member} onChange={(e) => setQ({ ...q, member: e.target.value })}><option value="">All members</option>{MEMBERS.map((m) => <option key={m}>{m}</option>)}</select>
        <select value={q.phase} onChange={(e) => setQ({ ...q, phase: e.target.value })}><option value="">All phases</option>{[1, 2, 3].map((p) => <option key={p} value={p}>Phase {p}</option>)}</select>
        <select value={q.day} onChange={(e) => setQ({ ...q, day: e.target.value })}><option value="">All days</option>{Array.from({ length: 51 }, (_, i) => <option key={i} value={i}>Day {i}</option>)}</select>
        <button className="bg-gray-800 text-white rounded px-3" onClick={() => data && downloadCSV("reports.csv", data.map(reportRow))}>Export CSV</button>
      </div>
      {!data ? <Loading error={error} /> : (
        <div className="bg-white rounded-lg shadow overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-100 text-left"><tr>{["ID", "Date", "Day", "Member", "Type", "Hours", "%", "Status", ""].map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
            <tbody>
              {data.map((r) => (
                <>
                  <tr key={r.id} className="border-t cursor-pointer hover:bg-gray-50" onClick={() => setOpen(open === r.id ? null : r.id)}>
                    <td className="p-2">{code(r)}</td><td className="p-2">{r.reportDate.slice(0, 10)}</td><td className="p-2">{r.day}</td>
                    <td className="p-2">{r.member.name}</td><td className="p-2">{kindName(r.kind)}</td><td className="p-2">{Number(r.hoursSpent)}</td>
                    <td className="p-2">{r.completionPct}</td><td className="p-2"><Badge status={r.status} /></td>
                    <td className="p-2"><Link className="text-indigo-600" to={`/entry?edit=${r.id}`} onClick={(e) => e.stopPropagation()}>Edit</Link></td>
                  </tr>
                  {open === r.id && (
                    <tr key={r.id + "d"} className="bg-gray-50"><td colSpan={9} className="p-3 space-y-1">
                      <div><b>Task:</b> {r.task.title}</div><div><b>Work:</b> {r.workCompleted}</div>
                      {r.implementation && <div><b>Implementation:</b> {r.implementation}</div>}
                      {r.filesModified && <div><b>Files:</b> {r.filesModified}</div>}
                      {r.problems && <div><b>Problems:</b> {r.problems}</div>}
                      {r.blockers && <div><b>Blockers:</b> {r.blockers}</div>}
                      {r.evidenceUrl && <div><b>Evidence:</b> <a className="text-indigo-600" href={r.evidenceUrl} target="_blank" rel="noreferrer">{r.evidenceUrl}</a></div>}
                      {r.nextPlan && <div><b>Next plan:</b> {r.nextPlan}</div>}
                    </td></tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
          {!data.length && <p className="p-4 text-gray-500">No reports saved yet.</p>}
        </div>
      )}
    </>
  );
}

/* ---------- Team ---------- */
export function Team() {
  const { data, error } = useFetch("/api/days");
  if (!data) return <Loading error={error} />;
  const tasks = data.flatMap((d) => d.tasks.map((t) => ({ ...t, day: d.day })));
  return (
    <>
      <H>Team Members</H>
      <div className="grid lg:grid-cols-3 gap-4">
        {MEMBERS.map((m) => (
          <Card key={m} title={m}>
            {["P", "S"].map((k) => {
              const ts = tasks.filter((t) => t.member.name === m && t.kind === k);
              const done = ts.filter((t) => t.status === "COMPLETED").length;
              return (
                <div key={k} className="mb-3">
                  <div className="font-medium text-indigo-700">{kindName(k)} responsibilities — {done}/{ts.length} done</div>
                  <div className="max-h-64 overflow-y-auto text-xs border rounded mt-1">
                    {ts.map((t) => <div key={t.id} className="flex justify-between gap-2 border-b p-1"><span>D{t.day}: {t.title}</span><Badge status={t.status} /></div>)}
                  </div>
                </div>
              );
            })}
          </Card>
        ))}
      </div>
    </>
  );
}

/* ---------- Analytics ---------- */
const Chart = ({ title, children }) => (
  <Card title={title}><div style={{ width: "100%", height: 250 }}><ResponsiveContainer>{children}</ResponsiveContainer></div></Card>
);
export function Analytics() {
  const { data: days, error } = useFetch("/api/days");
  const { data: reps } = useFetch("/api/reports");
  const { data: dash } = useFetch("/api/dashboard");
  if (!days || !reps || !dash) return <Loading error={error} />;
  const tasks = days.flatMap((d) => d.tasks.map((t) => ({ ...t, day: d.day, phase: d.phase })));
  const done = (a) => a.filter((t) => t.status === "COMPLETED").length;
  const phaseData = [1, 2, 3].map((p) => { const ts = tasks.filter((t) => t.phase === p); return { name: `Phase ${p}`, Completion: pct(done(ts), ts.length) }; });
  const dayData = days.map((d) => ({ name: d.day, Completion: pct(done(d.tasks), d.tasks.length) }));
  const memberData = MEMBERS.map((m) => {
    const ts = tasks.filter((t) => t.member.name === m);
    return {
      name: m, Completion: pct(done(ts), ts.length),
      Primary: done(ts.filter((t) => t.kind === "P")), Support: done(ts.filter((t) => t.kind === "S")),
      Hours: +reps.filter((r) => r.member.name === m).reduce((s, r) => s + Number(r.hoursSpent), 0).toFixed(2),
    };
  });
  const cd = dash.currentDay;
  const planned = [1, 2, 3].map((p) => { const due = tasks.filter((t) => t.phase === p && t.day <= cd); return { name: `Phase ${p}`, Planned: due.length, Actual: done(due) }; });
  const delayed = tasks.filter((t) => t.day < cd && t.status !== "COMPLETED");
  const deliverables = days.filter((d) => d.tasks.length && d.tasks.every((t) => t.status === "COMPLETED"));
  return (
    <>
      <H>Progress Analytics</H>
      <p className="text-sm text-gray-500 mb-3">All numbers are calculated from saved task and report records.</p>
      <div className="grid lg:grid-cols-2 gap-4">
        <Chart title="Phase-wise completion (%)"><BarChart data={phaseData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis domain={[0, 100]} /><Tooltip /><Bar dataKey="Completion" fill="#4f46e5" /></BarChart></Chart>
        <Chart title="Member-wise completion (%)"><BarChart data={memberData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis domain={[0, 100]} /><Tooltip /><Bar dataKey="Completion" fill="#0891b2" /></BarChart></Chart>
        <Chart title="Primary vs support (completed tasks)"><BarChart data={memberData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Legend /><Bar dataKey="Primary" fill="#4f46e5" /><Bar dataKey="Support" fill="#f59e0b" /></BarChart></Chart>
        <Chart title="Hours worked (from saved reports)"><BarChart data={memberData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis /><Tooltip /><Bar dataKey="Hours" fill="#16a34a" /></BarChart></Chart>
        <Chart title={`Planned vs actual (tasks due by Day ${cd})`}><BarChart data={planned}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Legend /><Bar dataKey="Planned" fill="#94a3b8" /><Bar dataKey="Actual" fill="#4f46e5" /></BarChart></Chart>
        <Chart title="Day-wise completion (%)"><BarChart data={dayData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis domain={[0, 100]} /><Tooltip /><Bar dataKey="Completion" fill="#7c3aed" /></BarChart></Chart>
        <Card title={`Delayed tasks (${delayed.length})`}>
          <div className="max-h-56 overflow-y-auto text-sm">{delayed.length ? delayed.map((t) => <div key={t.id} className="border-b py-1">Day {t.day} · {t.member.name} ({t.kind}) · {t.title}</div>) : "None."}</div>
        </Card>
        <Card title={`Completed deliverables (${deliverables.length})`}>
          <div className="max-h-56 overflow-y-auto text-sm">{deliverables.length ? deliverables.map((d) => <div key={d.day} className="border-b py-1">Day {d.day} · {d.deliverable}</div>) : "None yet."}</div>
        </Card>
      </div>
    </>
  );
}

/* ---------- Reports (daily / combined / weekly / phase / full) ---------- */
export function Reports() {
  const { data, error } = useFetch("/api/reports");
  const [scope, setScope] = useState("week");
  const [n, setN] = useState(0);
  const [member, setMember] = useState("");
  if (!data) return <Loading error={error} />;
  const pass = {
    individual: (r) => r.day === n && r.member.name === member,
    team: (r) => r.day === n,
    week: (r) => r.day >= n * 7 && r.day <= n * 7 + 6 && (!member || r.member.name === member),
    phase: (r) => phaseOf(r.day) === n && (!member || r.member.name === member),
    full: (r) => !member || r.member.name === member,
  }[scope];
  const rows = data.filter(pass);
  const hrs = rows.reduce((s, r) => s + Number(r.hoursSpent), 0);
  const opts = { individual: 51, team: 51, week: 8, phase: 3, full: 0 };
  const label = { individual: "Day", team: "Day", week: "Week", phase: "Phase" }[scope];
  return (
    <>
      <H>Reports</H>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-3 max-w-3xl print:hidden">
        <select value={scope} onChange={(e) => { setScope(e.target.value); setN(scope === "phase" ? 1 : 0); }}>
          <option value="individual">Individual daily</option><option value="team">Combined daily team</option>
          <option value="week">Weekly</option><option value="phase">Phase-wise</option><option value="full">Complete 50-day</option>
        </select>
        {opts[scope] > 0 && (
          <select value={n} onChange={(e) => setN(Number(e.target.value))}>
            {Array.from({ length: opts[scope] }, (_, i) => { const v = scope === "phase" ? i + 1 : i; return <option key={v} value={v}>{label} {v}</option>; })}
          </select>
        )}
        <select value={member} onChange={(e) => setMember(e.target.value)}><option value="">All members</option>{MEMBERS.map((m) => <option key={m}>{m}</option>)}</select>
        <button className="bg-gray-800 text-white rounded px-3" onClick={() => downloadCSV(`report-${scope}-${n}.csv`, rows.map(reportRow))}>Export CSV</button>
        <button className="bg-indigo-600 text-white rounded px-3" onClick={() => window.print()}>Export PDF</button>
      </div>
      {scope === "individual" && !member && <p className="text-sm text-amber-700 mb-2">Choose a member for an individual report.</p>}
      <Card title={`${rows.length} reports · ${hrs} hours total`}>
        <table className="w-full text-sm">
          <thead className="text-left bg-gray-100"><tr>{["ID", "Date", "Day", "Member", "Type", "Work completed", "Hrs", "%", "Status"].map((h) => <th key={h} className="p-1">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t align-top">
                <td className="p-1">{code(r)}</td><td className="p-1">{r.reportDate.slice(0, 10)}</td><td className="p-1">{r.day}</td>
                <td className="p-1">{r.member.name}</td><td className="p-1">{r.kind}</td><td className="p-1">{r.workCompleted}</td>
                <td className="p-1">{Number(r.hoursSpent)}</td><td className="p-1">{r.completionPct}</td><td className="p-1">{STATUS[r.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-gray-500 mt-2 print:hidden">Export PDF opens the print dialog — choose “Save as PDF”.</p>
    </>
  );
}

/* ---------- Settings ---------- */
export function Settings() {
  const { data, error } = useFetch("/api/health");
  const { data: dash } = useFetch("/api/dashboard");
  return (
    <>
      <H>Settings</H>
      <Card title="System">
        <p>API status: {data?.ok ? "✅ online" : error ? `❌ ${error}` : "checking…"}</p>
        <p>Current project day (from server start date): {dash ? `${dash.currentDay} / 50` : "…"}</p>
        <p className="text-sm text-gray-500 mt-2">Start date is set with PROJECT_START_DATE in the Render environment. Saved reports are never deleted or reset.</p>
      </Card>
    </>
  );
}
