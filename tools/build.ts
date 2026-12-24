// Writes the website into dist/: the pages, and what the app downloads (a/<slug>/artifact.json and
// .zip, s/<slug>/skill.json and .zip). The skills have a list of their own: an app from before them reads index.json
// as artifacts only.
//   node tools/build.ts

import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dirname } from "node:path/posix";
import { download, filesIn, list, sampleIn } from "../src/gallery.ts";
import { artifactPage, indexPage, skillPage, skillsPage, tryPage } from "../src/site.ts";
import { downloadSkill, skills } from "../src/skill.ts";
import { beside, framePage, tryJson } from "../src/try.ts";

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
  if (a.try === "off") continue;
  const put = (path: string, data: string | Buffer) => {
    mkdirSync(join(to, dirname(path)), { recursive: true });
    writeFileSync(join(to, path), data);
  };
  const files = filesIn(join(root, "artifacts", a.slug, "files"));
  for (const [path, data] of beside(files)) put(`files/${path}`, data);
  put("files/_try.html", framePage(a));
  put("try.json", tryJson(a, files, sampleIn(root, a.slug)));
  put("try/index.html", tryPage(a));
}
const taught = skills(root);
mkdirSync(join(dist, "skills"));
writeFileSync(join(dist, "skills", "index.html"), skillsPage(taught));
writeFileSync(join(dist, "skills.json"), JSON.stringify(taught));
for (const s of taught) {
  const to = join(dist, "s", s.slug);
  mkdirSync(to, { recursive: true });
  writeFileSync(join(to, "index.html"), skillPage(s, filesIn(join(root, "skills", s.slug, "files"))));
  writeFileSync(join(to, "skill.json"), JSON.stringify(s));
  writeFileSync(join(to, "skill.zip"), downloadSkill(root, s));
}
console.log(
  `${all.length} artifact${all.length === 1 ? "" : "s"}, ${taught.length} skill${taught.length === 1 ? "" : "s"} → dist/`,
);
