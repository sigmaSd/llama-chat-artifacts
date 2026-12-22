// Checks every artifact in the gallery again, as on submission: for a pull request made by hand, or an edit.
//   node tools/check.ts

import { join } from "node:path";
import { read } from "../src/artifact.ts";
import { filesIn, list } from "../src/gallery.ts";

const root = new URL("..", import.meta.url).pathname;
let bad = 0;
for (const a of list(root)) {
  const dir = join(root, "artifacts", a.slug);
  const zipped = new Map([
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
  for (const e of errors) console.error(`${a.slug}: ${e}`);
  bad += errors.length;
}
if (bad) process.exit(1);
console.log("All good.");
