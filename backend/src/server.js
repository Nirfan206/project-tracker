import "dotenv/config";
import express from "express";
import cors from "cors";
import { PrismaClient } from "@prisma/client";
import path from "path";
import { fileURLToPath } from "url";

const prisma = new PrismaClient();
const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : true }));
app.use(express.json());

const STATUSES = ["NOT_STARTED", "IN_PROGRESS", "COMPLETED", "BLOCKED"];
const MAX_HOURS = 3;
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

app.get("/api/health", (_, res) => res.json({ ok: true }));
app.get("/api/members", async (_, res) => res.json(await prisma.member.findMany()));

app.get("/api/days", async (req, res) => {
  const phase = req.query.phase ? Number(req.query.phase) : undefined;
  res.json(await prisma.day.findMany({
    where: phase ? { phase } : {},
    orderBy: { day: "asc" },
    include: { tasks: { include: { member: true }, orderBy: [{ memberId: "asc" }, { kind: "asc" }] } },
  }));
});
app.get("/api/days/:day", async (req, res) => {
  const d = await prisma.day.findUnique({
    where: { day: Number(req.params.day) },
    include: { tasks: { include: { member: true }, orderBy: [{ memberId: "asc" }, { kind: "asc" }] } },
  });
  d ? res.json(d) : bad(res, "Day not found", 404);
});

// Status update (also recorded via reports; this is the quick-toggle)
app.patch("/api/tasks/:id/status", async (req, res) => {
  const { status, actualPct } = req.body;
  if (!STATUSES.includes(status)) return bad(res, "Invalid status");
  const task = await prisma.task.update({
    where: { id: Number(req.params.id) },
    data: {
      status,
      ...(actualPct !== undefined && { actualPct }),
      completedAt: status === "COMPLETED" ? new Date() : null,
    },
  });
  res.json(task);
});

async function validate(b, excludeId) {
  const need = ["taskId", "reportDate", "workCompleted", "hoursSpent", "completionPct", "status"];
  for (const k of need) if (b[k] === undefined || b[k] === "") return `${k} is required`;
  if (!STATUSES.includes(b.status)) return "Invalid status";
  const hours = Number(b.hoursSpent);
  if (!(hours >= 0 && hours <= MAX_HOURS)) return `Time spent must be 0–${MAX_HOURS} hours`;
  if (!(b.completionPct >= 0 && b.completionPct <= 100)) return "Completion must be 0–100";
  const task = await prisma.task.findUnique({ where: { id: Number(b.taskId) } });
  if (!task) return "Task not found";
  const date = new Date(b.reportDate);
  const others = await prisma.report.aggregate({
    _sum: { hoursSpent: true },
    where: { memberId: task.memberId, reportDate: date, ...(excludeId && { NOT: { id: excludeId } }) },
  });
  if (Number(others._sum.hoursSpent ?? 0) + hours > MAX_HOURS)
    return `Daily limit of ${MAX_HOURS}h exceeded for this member on this date`;
  return { task, date, hours };
}

async function syncTask(taskId) {
  // Actual progress is always derived from the latest saved report
  const last = await prisma.report.findFirst({ where: { taskId }, orderBy: [{ reportDate: "desc" }, { updatedAt: "desc" }] });
  if (!last) return;
  await prisma.task.update({
    where: { id: taskId },
    data: { status: last.status, actualPct: last.completionPct, completedAt: last.status === "COMPLETED" ? last.reportDate : null },
  });
}

const fields = (b) => ({
  workCompleted: b.workCompleted, implementation: b.implementation, filesModified: b.filesModified,
  completionPct: Number(b.completionPct), status: b.status, problems: b.problems,
  blockers: b.blockers, evidenceUrl: b.evidenceUrl, nextPlan: b.nextPlan,
});

app.post("/api/reports", async (req, res) => {
  try {
    const v = await validate(req.body);
    if (typeof v === "string") return bad(res, v);
    const { task, date, hours } = v;
    const dup = await prisma.report.findUnique({ where: { taskId_reportDate: { taskId: task.id, reportDate: date } } });
    if (dup) return bad(res, `A report already exists for this task and date (R-${String(dup.seq).padStart(4, "0")}). Edit it instead.`, 409);
    const r = await prisma.report.create({
      data: { ...fields(req.body), taskId: task.id, memberId: task.memberId, day: task.day, kind: task.kind, reportDate: date, hoursSpent: hours },
    });
    await syncTask(task.id);
    res.status(201).json({ ...r, code: `R-${String(r.seq).padStart(4, "0")}` });
  } catch (e) { console.error(e); bad(res, "Could not save report", 500); }
});

app.put("/api/reports/:id", async (req, res) => {
  try {
    const existing = await prisma.report.findUnique({ where: { id: req.params.id } });
    if (!existing) return bad(res, "Report not found", 404);
    const v = await validate({ ...req.body, taskId: existing.taskId, reportDate: existing.reportDate }, existing.id);
    if (typeof v === "string") return bad(res, v);
    const r = await prisma.report.update({ where: { id: existing.id }, data: { ...fields(req.body), hoursSpent: v.hours } });
    await syncTask(existing.taskId);
    res.json(r);
  } catch (e) { console.error(e); bad(res, "Could not update report", 500); }
});
// Intentionally NO delete endpoint: history is permanent.

app.get("/api/reports", async (req, res) => {
  const { member, day, phase, from, to } = req.query;
  res.json(await prisma.report.findMany({
    where: {
      ...(member && { member: { name: member } }),
      ...(day && { day: Number(day) }),
      ...(phase && { task: { Day: { phase: Number(phase) } } }),
      ...((from || to) && { reportDate: { ...(from && { gte: new Date(from) }), ...(to && { lte: new Date(to) }) } }),
    },
    orderBy: [{ reportDate: "desc" }, { seq: "desc" }],
    include: { member: true, task: true },
  }));
});
app.get("/api/reports/:id", async (req, res) => {
  const r = await prisma.report.findUnique({ where: { id: req.params.id }, include: { member: true, task: true } });
  r ? res.json(r) : bad(res, "Report not found", 404);
});

// Dashboard: all numbers computed from saved task/report rows
app.get("/api/dashboard", async (_, res) => {
  const [tasks, hours, latest] = await Promise.all([
    prisma.task.findMany({ include: { member: true, Day: true } }),
    prisma.report.groupBy({ by: ["memberId"], _sum: { hoursSpent: true } }),
    prisma.report.findMany({ take: 10, orderBy: { updatedAt: "desc" }, include: { member: true } }),
  ]);
  const count = (s) => tasks.filter((t) => t.status === s).length;
  const start = new Date(process.env.PROJECT_START_DATE || Date.now());
  const currentDay = Math.min(50, Math.max(0, Math.floor((Date.now() - start) / 864e5)));
  const perMember = {};
  for (const t of tasks) {
    const m = (perMember[t.member.name] ??= { total: 0, done: 0, P: { total: 0, done: 0 }, S: { total: 0, done: 0 } });
    m.total++; m[t.kind].total++;
    if (t.status === "COMPLETED") { m.done++; m[t.kind].done++; }
  }
  res.json({
    currentDay, currentPhase: currentDay <= 20 ? 1 : currentDay <= 35 ? 2 : 3,
    totalTasks: tasks.length, completed: count("COMPLETED"), inProgress: count("IN_PROGRESS"),
    pending: count("NOT_STARTED"), blocked: count("BLOCKED"),
    overallPct: tasks.length ? Math.round((count("COMPLETED") / tasks.length) * 100) : 0,
    perMember, hoursByMember: hours, latestActivity: latest,
    delayed: tasks.filter((t) => t.Day.day < currentDay && t.status !== "COMPLETED").length,
  });
});

// Serve the React build from the same service (one public link)
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../frontend/dist");
app.use(express.static(dist));
app.get("*", (req, res) => (req.path.startsWith("/api") ? bad(res, "Not found", 404) : res.sendFile(path.join(dist, "index.html"))));

app.listen(process.env.PORT || 4000, () => console.log("API on", process.env.PORT || 4000));
