// Starts the Part List <-> 2D / 1D nest link from a clean slate, so it can be rebuilt from one source.
//
// For the chosen project(s) it deletes
//   - the saved 2D and 1D nests (NestingWorkspace) and who-is-looking markers (NestingPresence),
//   - every Part List part that was created FROM a nest (nestKind is set),
// and clears the nest link fields on the parts that stay. With --parts it also deletes every drawing (and so every part) of the
// project. Nesting history, projects, customers and users are NOT touched.
//
// Safe by default: without --yes it only COUNTS what would be deleted.
//
//   npx tsx prisma/seed/reset-nest-data.ts --project=NEST-20261209-090317            # preview, one project (number or id)
//   npx tsx prisma/seed/reset-nest-data.ts --project=NEST-20261209-090317 --yes      # really do it
//   npx tsx prisma/seed/reset-nest-data.ts --all --yes                               # every project
//   npx tsx prisma/seed/reset-nest-data.ts --project=<number> --parts --yes          # also wipe the whole Part List of it
//
// After it, open the project: parts you add in the Part List or in a nest show up in all three places.

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const flag = (name: string) => process.argv.includes(`--${name}`);

async function main() {
  const really = flag("yes");
  const wholeList = flag("parts");
  const target = arg("project");
  if (!target && !flag("all")) {
    console.error("Say which project: --project=<number or id>  (or --all). Add --yes to really delete.");
    process.exitCode = 1;
    return;
  }

  const projects = await prisma.project.findMany({
    where: target ? { OR: [{ id: target }, { number: target }] } : {},
    select: { id: true, number: true, name: true },
  });
  if (!projects.length) { console.error(`Project "${target}" not found - nothing changed.`); process.exitCode = 1; return; }

  for (const p of projects) {
    const where = { drawing: { projectId: p.id } };
    const [workspaces, fromNest, linked, drawings] = await Promise.all([
      prisma.nestingWorkspace.count({ where: { projectId: p.id } }),
      prisma.takeoffPart.count({ where: { ...where, nestKind: { not: null } } }),
      prisma.takeoffPart.count({ where }),
      prisma.takeoffDrawing.count({ where: { projectId: p.id } }),
    ]);
    console.log(`${p.number} — ${p.name}: ${workspaces} saved nest(s), ${fromNest} part(s) made from a nest, ${linked} part(s) in ${drawings} drawing(s)${wholeList ? " (ALL of them will go)" : ""}`);
    if (!really) continue;

    // parts used by a nesting job / run are protected by the database: they are reported, not forced
    try {
      if (wholeList) await prisma.takeoffDrawing.deleteMany({ where: { projectId: p.id } });
      else {
        await prisma.takeoffPart.deleteMany({ where: { ...where, nestKind: { not: null } } });
        await prisma.takeoffPart.updateMany({ where, data: { nestKind: null, nestPartId: null, nestSyncedQty: null, nestSyncedAt: null } });
      }
    } catch (e) {
      console.error(`  could not delete some parts (they are used by a nesting job / run): ${e instanceof Error ? e.message.split("\n").pop() : e}`);
    }
    await prisma.nestingWorkspace.deleteMany({ where: { projectId: p.id } });
    await prisma.nestingPresence.deleteMany({ where: { projectId: p.id } });
    console.log("  done");
  }
  if (!really) console.log("\nPreview only — nothing was deleted. Run again with --yes to do it.");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
