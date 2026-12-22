// Writes the website into dist/: the pages, and what the app downloads (a/<slug>/artifact.json and .zip).
//   node tools/build.ts

import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { download, list } from "../src/gallery.ts";
import { artifactPage, indexPage } from "../src/site.ts";

const root = new URL("..", import.meta.url).pathname;
const dist = join(root, "dist");
rmSync(dist, { recursive: true, force: true });
cpSync(join(root, "site"), dist, { recursive: true });
const all = list(root);
writeFileSync(join(dist, "index.html"), indexPage(all));
writeFileSync(join(dist, "index.json"), JSON.stringify(all));
for (const a of all) {
  const to = join(dist, "a", a.slug);
  mkdirSync(to, { recursive: true });
  cpSync(join(root, "artifacts", a.slug, "screenshots"), to, { recursive: true });
  writeFileSync(join(to, "index.html"), artifactPage(a));
  writeFileSync(join(to, "artifact.json"), JSON.stringify(a));
  writeFileSync(join(to, "artifact.zip"), download(root, a));
}
console.log(`${all.length} artifact${all.length === 1 ? "" : "s"} → dist/`);
