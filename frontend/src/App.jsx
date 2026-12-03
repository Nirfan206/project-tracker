import { NavLink, Route, Routes } from "react-router-dom";
import { Toaster } from "./lib.jsx";
import { Dashboard, Roadmap, Entry, Team, Tasks, History, Analytics, Reports, Settings } from "./pages.jsx";

const nav = [
  ["/", "Dashboard"], ["/roadmap", "50-Day Roadmap"], ["/phase/1", "Phase 1 (0–20)"], ["/phase/2", "Phase 2 (21–35)"],
  ["/phase/3", "Phase 3 (36–50)"], ["/entry", "Daily Progress Entry"], ["/team", "Team Members"], ["/tasks", "Task Management"],
  ["/history", "Daily Report History"], ["/analytics", "Progress Analytics"], ["/reports", "Weekly Reports"], ["/settings", "Settings"],
];
export default function App() {
  return (
    <div className="md:flex min-h-screen">
      <Toaster />
      <aside className="md:w-60 bg-slate-900 text-white p-3 print:hidden shrink-0">
        <h1 className="font-bold mb-3">Project Tracker</h1>
        <nav className="flex md:block flex-wrap gap-1">
          {nav.map(([to, label]) => (
            <NavLink key={to} to={to} end className={({ isActive }) => `block px-3 py-2 rounded text-sm ${isActive ? "bg-indigo-600" : "hover:bg-slate-700"}`}>{label}</NavLink>
          ))}
        </nav>
      </aside>
      <main className="flex-1 p-4 overflow-x-auto">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/roadmap" element={<Roadmap />} />
          <Route path="/phase/:n" element={<Roadmap />} />
          <Route path="/entry" element={<Entry />} />
          <Route path="/team" element={<Team />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/history" element={<History />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </main>
    </div>
  );
}
