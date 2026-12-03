// Idempotent: upserts planned roadmap only. Never touches Report rows or task status/progress.
import { PrismaClient } from "@prisma/client";
import fs from "fs";
const prisma = new PrismaClient();
const phaseOf = (d) => (d <= 20 ? 1 : d <= 35 ? 2 : 3);

const members = ["Irfan", "Shivaraj", "Poojith"];
const ids = {};
for (const name of members) {
  ids[name] = (await prisma.member.upsert({ where: { name }, update: {}, create: { name } })).id;
}

const lines = fs.readFileSync(new URL("./roadmap.txt", import.meta.url), "utf8").trim().split("\n");
for (const line of lines) {
  const [d, module, iP, iS, sP, sS, pP, pS, deliverable] = line.split("|");
  const day = Number(d);
  await prisma.day.upsert({
    where: { day },
    update: { module, deliverable, phase: phaseOf(day) },
    create: { day, module, deliverable, phase: phaseOf(day) },
  });
  const rows = [
    ["Irfan", "P", iP], ["Irfan", "S", iS],
    ["Shivaraj", "P", sP], ["Shivaraj", "S", sS],
    ["Poojith", "P", pP], ["Poojith", "S", pS],
  ];
  for (const [m, kind, title] of rows) {
    if (!title) continue; // Days 33-34: PDF lists no S task for Poojith
    await prisma.task.upsert({
      where: { day_memberId_kind: { day, memberId: ids[m], kind } },
      update: { title },
      create: { day, memberId: ids[m], kind, title },
    });
  }
}
console.log("Seeded", lines.length, "days");
await prisma.$disconnect();
