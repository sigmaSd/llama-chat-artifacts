// The gallery on disk: artifacts/<slug>/ with artifact.json, files/ and screenshots/. A submission is written
// here for its pull request, and the website is built from here.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type Artifact, read, type Sample, sampleOf, slugOf, type Submission } from "./artifact.ts";
import { unzip, zip } from "./zip.ts";

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Every artifact, the last updated first. */
export function list(root: string): Artifact[] {
  const dir = join(root, "artifacts");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((slug) => SLUG.test(slug))
    .map((slug) => load(root, slug)!)
    .toSorted((a, b) => b.updated.localeCompare(a.updated) || a.name.localeCompare(b.name));
}

export function load(root: string, slug: string): Artifact | null {
  const file = join(root, "artifacts", slug, "artifact.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Artifact) : null;
}

/** Its made-up data for the website. */
export function sampleIn(root: string, slug: string): Sample | null {
  const file = join(root, "artifacts", slug, "sample.json");
  return existsSync(file) ? sampleOf(readFileSync(file, "utf8")) : null;
}

/** The files under [dir], by path. */
export function filesIn(dir: string): Map<string, Buffer> {
  const paths = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .toSorted();
  return new Map(paths.map((p) => [p.slice(dir.length + 1), readFileSync(p)]));
}

/** What the app installs: its files, with what the gallery says of it beside them, for a .zip opened by hand in a chat. */
export function download(root: string, a: Artifact): Buffer {
  const files = filesIn(join(root, "artifacts", a.slug, "files"));
  const { name, icon, color, page, folder, sites, description } = a;
  files.set(
    "llamachat-artifact.json",
    Buffer.from(JSON.stringify({ name, icon, color, page, folder, sites, description })),
  );
  return zip(files);
}

/** The first .zip attached to the issue: GitHub's own address for it, and no other. */
export const attachment = (body: string) =>
  /https:\/\/github\.com\/user-attachments\/files\/\d+\/[\w.%-]+\.zip(?![\w./%-])/.exec(body)?.[0];

export interface Sender {
  login: string;
  id: number;
}

export type Taken = { slug: string; artifact: Artifact; before: Artifact | null; submission: Submission };

/** Checks a submitted zip and writes it as the gallery's artifact; or every reason it can't be taken. */
export function take(
  root: string,
  zipped: Buffer,
  from: Sender,
  today: string,
): Taken | { errors: string[] } {
  let submission: ReturnType<typeof read>;
  try {
    submission = read(unzip(zipped));
  } catch (e) {
    return { errors: [(e as Error).message] };
  }
  if ("errors" in submission) return submission;
  const slug = slugOf(submission.artifact.name);
  const before = load(root, slug);
  if (before && before.authorId !== from.id)
    return {
      errors: [`The gallery already has “${before.name}”, by someone else: give yours another name.`],
    };
  const {
    name,
    icon,
    color,
    description,
    category,
    changes,
    license,
    page,
    folder,
    sites,
    uses,
    screenshots,
  } = submission.artifact;
  // an update from an app that doesn't ask how it's tried: as it was
  const tried = submission.try ?? before?.try ?? "empty";
  const sample = submission.try ? submission.sample : sampleIn(root, slug);
  const artifact: Artifact = {
    slug,
    name,
    icon,
    color,
    description,
    category,
    changes, // prettier-ignore
    author: from.login,
    authorId: from.id,
    version: (before?.version ?? 0) + 1,
    updated: today, // prettier-ignore
    license,
    page,
    folder,
    sites,
    uses,
    screenshots, // prettier-ignore
    try: tried,
  };
  const dir = join(root, "artifacts", slug);
  rmSync(dir, { recursive: true, force: true });
  const put = (path: string, data: string | Buffer) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), data);
  };
  put("artifact.json", JSON.stringify(artifact, null, 2) + "\n");
  if (sample && tried === "sample") put("sample.json", JSON.stringify(sample, null, 2) + "\n");
  for (const [p, b] of submission.files) put(join("files", p), b);
  for (const [p, b] of submission.screenshots) put(join("screenshots", p), b);
  return { slug, artifact, before, submission };
}

/**
 * Someone's words in GitHub's Markdown, as text: nothing in them links, mentions, or draws. Escaping isn't
 * enough for a mention or a bare address, so those get an invisible break.
 */
export const md = (text: string) =>
  text
    .replace(/[\\`*_{}[\]()#+\-!|<>~&]/g, (c) => `&#${c.charCodeAt(0)};`)
    .replace(/@/g, "@\u200b")
    .replace(/(https?):/gi, "$1\u200b:");

/** The pull request's text: what the reviewer needs, read from the code and not from what was said of it. */
export function report(
  { artifact: a, before, submission: s, slug }: Taken,
  issue: number,
  raw: string,
): string {
  const added = (now: string[], old: string[] = []) =>
    now.length
      ? now.map((x) => `- ${md(x)}${before && !old.includes(x) ? " **(new)**" : ""}`).join("\n")
      : "- nothing";
  const size = [...s.files.values()].reduce((n, b) => n + b.length, 0);
  return [
    `**${md(a.name)}** ${md(a.icon)} by @${a.author}, ${before ? `an update: version ${before.version} → ${a.version}` : "new"}. Closes #${issue}.`,
    `> ${md(a.description)}`,
    a.changes && `What's new, in their words: ${md(a.changes)}`,
    `### Read from its code\n\nWebsites it names:\n${added(a.sites, before?.sites)}\n\nWhat it uses:\n${added(a.uses, before?.uses)}`,
    `### To look at\n\n${s.notes.length ? s.notes.map((n) => `- ${md(n)}`).join("\n") : "Nothing stood out. The checks can't tell that code is harmless: read it."}`,
    `### Files (${Math.ceil(size / 1000)} KB)\n\n${[...s.files].map(([p, b]) => `- ${md(p)} (${Math.ceil(b.length / 1000)} KB)`).join("\n")}`,
    `### On the website\n\n${{ sample: "It can be tried with made-up data (sample.json): read it, there should be nobody's real data in it.", empty: "It can be tried, starting empty.", off: "It can't be tried there." }[a.try]}`,
    `### Screenshots\n\n${a.screenshots.map((f) => `<img src="${raw}/artifacts/${slug}/screenshots/${f}" width="240">`).join(" ")}`,
    "Merging publishes it on the website.",
  ]
    .filter(Boolean)
    .join("\n\n");
}
