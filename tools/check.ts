// Checks every artifact and skill in the gallery again, as on submission: for a pull request made by hand, or an edit.
//   node tools/check.ts

import { join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { read } from "../src/artifact.ts";
import { filesIn, list } from "../src/gallery.ts";
import { INFO, readSkill, skills } from "../src/skill.ts";

const root = new URL("..", import.meta.url).pathname;
let bad = 0;
for (const a of list(root)) {
  const dir = join(root, "artifacts", a.slug);
  const sample = join(dir, "sample.json");
  const zipped = new Map([
    ...(existsSync(sample) ? [["x/llamachat-sample.json", readFileSync(sample)] as const] : []),
    ["x/llamachat-artifact.json", Buffer.from(JSON.stringify(a))],
    ...[...filesIn(join(dir, "files"))].map(([p, b]) => [`x/${p}`, b] as const),
    ...[...filesIn(join(dir, "screenshots"))].map(([p, b]) => [`x/llamachat-screenshots/${p}`, b] as const),
  ]);
  const s = read(zipped);
  const errors = "errors" in s ? s.errors : [];
  if (!("errors" in s))
    for (const key of ["sites", "uses", "screenshots"] as const)
      if (JSON.stringify(s.artifact[key]) !== JSON.stringify(a[key]))
        errors.push(`artifact.json's ${key} should be ${JSON.stringify(s.artifact[key])}`);
  if (!("errors" in s) && s.try !== a.try) errors.push(`artifact.json's try should be ${s.try}`);
  if (existsSync(sample) !== (a.try === "sample"))
    errors.push("sample.json goes with try: sample, and only with it");
  for (const e of errors) console.error(`${a.slug}: ${e}`);
  bad += errors.length;
}
for (const a of skills(root)) {
  const files = [...filesIn(join(root, "skills", a.slug, "files"))].map(([p, b]) => [`x/${p}`, b] as const);
  const s = readSkill(new Map([[`x/${INFO}`, Buffer.from(JSON.stringify(a))], ...files]));
  const errors = "errors" in s ? s.errors : [];
  if (!("errors" in s))
    for (const key of ["slug", "description", "sites", "files"] as const)
      if (JSON.stringify(s.skill[key]) !== JSON.stringify(a[key]))
        errors.push(`skill.json's ${key} should be ${JSON.stringify(s.skill[key])}`);
  for (const e of errors) console.error(`skill ${a.slug}: ${e}`);
  bad += errors.length;
}
if (bad) process.exit(1);
console.log("All good.");
