// The gallery's skills: skills/<slug>/ with skill.json, and the skill as it's installed in files/ (SKILL.md and what
// sits beside it). The app writes the zip (SkillPublish.kt in sigmaSd/llama-chat). Once installed, a skill works like
// one the user wrote, with all their tools: nothing holds it back as an artifact is, and no check can tell what
// instructions will do. So a person reads it before it's merged, and its page and the app say to read it.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CATEGORIES, type Category, ext, plain, refusals, remarks, sitesIn } from "./artifact.ts";
import { filesIn, md, type Sender, SLUG } from "./gallery.ts";
import { unzip, zip } from "./zip.ts";

export interface Skill {
  /** Its name, in the app too: what's typed after the /. */
  slug: string;
  description: string;
  category: Category;
  changes: string;
  author: string;
  authorId: number;
  version: number;
  updated: string;
  license: "MIT";
  /** Read from its files: the websites it names, and what it holds, SKILL.md first. */
  sites: string[];
  files: string[];
}

/** Beside the skill's files in the zip the app makes. */
export const INFO = "llamachat-skill.json";
const MAIN = "SKILL.md";
const MAX_TEXT = 200_000;

const TEXT = new Set("md txt csv json yaml yml toml xml html css js mjs ts py sh svg".split(" "));
const PICTURES = new Set("png jpg jpeg webp gif".split(" "));
export const isText = (path: string) => TEXT.has(ext(path));

export interface SkillSubmission {
  skill: Omit<Skill, "author" | "authorId" | "version" | "updated">;
  files: Map<string, Buffer>;
  /** What the person merging it should look at. */
  notes: string[];
}

/** Whether a submission is a skill's; one that can't be unzipped isn't, and take() says why. */
export function isSkill(zipped: Buffer): boolean {
  try {
    return [...unzip(zipped).keys()].some((p) => p.split("/")[1] === INFO && p.split("/").length === 2);
  } catch {
    return false;
  }
}

/** A SKILL.md's front matter, its fields with a value on their own line: as the app reads it (Skills.kt). */
export function fields(text: string): Record<string, string> {
  const lines = text.replace(/^\ufeff/, "").split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return {};
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  const found: [string, string][] = [];
  for (const l of lines.slice(1, Math.max(end, 1))) {
    const at = l.indexOf(":");
    const value = l
      .slice(at + 1)
      .trim()
      .replace(/^["']+|["']+$/g, "");
    if (at > 0 && value) found.push([l.slice(0, at).trim(), value]);
  }
  return Object.fromEntries(found);
}

/** Characters nobody sees and a model reads: spaces of no width, and the tags that can spell out a text. */
const HIDDEN = /[\u200b\u2060-\u2064\u{e0000}-\u{e007f}]|(?!^)\ufeff/u;

/** A submission from its zip's files, or every reason it can't be taken. */
export function readSkill(zipped: Map<string, Buffer>): SkillSubmission | { errors: string[] } {
  const tops = new Set([...zipped.keys()].map((p) => (p.includes("/") ? p.slice(0, p.indexOf("/")) : "")));
  const top = [...tops][0];
  if (tops.size !== 1 || !top)
    return { errors: ["This .zip wasn't made by Llama Chat's Publish: its files should be in one folder."] };
  const files = new Map([...zipped].map(([p, b]) => [p.slice(top.length + 1), b]));
  let info: Record<string, unknown>;
  try {
    info = JSON.parse(files.get(INFO)!.toString()) as Record<string, unknown>;
  } catch {
    return { errors: [`This .zip wasn't made by Llama Chat's Publish: it has no ${INFO}.`] };
  }
  files.delete(INFO);
  const main = files.get(MAIN);
  if (!main) return { errors: [`It has no ${MAIN}.`] };

  const errors: string[] = [];
  const notes: string[] = [];
  const { name = "", description: about } = fields(main.toString());
  if (!SLUG.test(name) || name.length > 40)
    errors.push(
      "Its name (in SKILL.md) should be lowercase words from a to z joined by hyphens, up to 40 characters.",
    );
  const description = plain(about, 600);
  if (description.length < 20)
    errors.push("Its description (in SKILL.md) is missing, or under 20 characters.");
  const category = CATEGORIES.find((c) => c === info.category);
  if (!category) errors.push(`The category should be one of: ${CATEGORIES.join(", ")}.`);
  if (info.license !== "MIT") errors.push("It isn't shared under the MIT license.");

  const texts: string[] = [];
  for (const [path, data] of files) {
    if (PICTURES.has(ext(path))) continue;
    if (!isText(path)) {
      errors.push(`${path}: this type of file isn't taken.`);
      continue;
    }
    const text = data.toString();
    if (!Buffer.from(text).equals(data)) errors.push(`${path} isn't plain text (UTF-8).`);
    if (data.length > MAX_TEXT) errors.push(`${path} is over ${MAX_TEXT / 1000} KB.`);
    errors.push(...refusals(path, text));
    notes.push(...remarks(path, text));
    if (HIDDEN.test(text)) notes.push(`${path} has characters nobody sees: they can hide instructions.`);
    texts.push(text);
  }
  if (errors.length || !category) return { errors };
  return {
    skill: {
      slug: name,
      description,
      category,
      changes: plain(info.changes, 400),
      license: "MIT",
      sites: sitesIn(texts.join("\n")),
      files: [MAIN, ...[...files.keys()].filter((p) => p !== MAIN).toSorted()],
    },
    files,
    notes,
  };
}

/** Every skill, the last updated first. */
export function skills(root: string): Skill[] {
  const dir = join(root, "skills");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((slug) => SLUG.test(slug))
    .map((slug) => loadSkill(root, slug)!)
    .toSorted((a, b) => b.updated.localeCompare(a.updated) || a.slug.localeCompare(b.slug));
}

export function loadSkill(root: string, slug: string): Skill | null {
  const file = join(root, "skills", slug, "skill.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Skill) : null;
}

/** What the app installs, and what any program that knows skills can: the skill's folder. */
export const downloadSkill = (root: string, s: Skill): Buffer =>
  zip(new Map([...filesIn(join(root, "skills", s.slug, "files"))].map(([p, b]) => [`${s.slug}/${p}`, b])));

export type TakenSkill = { skill: Skill; before: Skill | null; submission: SkillSubmission };

/** Checks a submitted zip and writes it as the gallery's skill; or every reason it can't be taken. */
export function takeSkill(
  root: string,
  zipped: Buffer,
  from: Sender,
  today: string,
): TakenSkill | { errors: string[] } {
  const submission = readSkill(unzip(zipped));
  if ("errors" in submission) return submission;
  const { slug } = submission.skill;
  const before = loadSkill(root, slug);
  if (before && before.authorId !== from.id)
    return {
      errors: [`The gallery already has a skill “${slug}”, by someone else: give yours another name.`],
    };
  const { description, category, changes, license, sites, files } = submission.skill;
  const skill: Skill = {
    slug,
    description,
    category,
    changes,
    author: from.login,
    authorId: from.id,
    version: (before?.version ?? 0) + 1,
    updated: today,
    license,
    sites,
    files,
  };
  const dir = join(root, "skills", slug);
  rmSync(dir, { recursive: true, force: true });
  const put = (path: string, data: string | Buffer) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), data);
  };
  put("skill.json", JSON.stringify(skill, null, 2) + "\n");
  for (const [p, b] of submission.files) put(join("files", p), b);
  return { skill, before, submission };
}

/** The pull request's text. */
export function reportSkill({ skill: s, before, submission }: TakenSkill, issue: number): string {
  return [
    `The skill **${md(s.slug)}** by @${s.author}, ${before ? `an update: version ${before.version} → ${s.version}` : "new"}. Closes #${issue}.`,
    `> ${md(s.description)}`,
    s.changes && `What's new, in their words: ${md(s.changes)}`,
    "### Read all of it\n\nWho installs it has their model follow it, with all their tools: files, email, Termux. Look for anything that sends what it read somewhere, hides what it does, or runs what it downloads.",
    `### Websites it names\n\n${s.sites.length ? s.sites.map((x) => `- ${md(x)}${before && !before.sites.includes(x) ? " **(new)**" : ""}`).join("\n") : "- none"}`,
    `### To look at\n\n${submission.notes.length ? submission.notes.map((n) => `- ${md(n)}`).join("\n") : "Nothing stood out. The checks can't tell what instructions will do."}`,
    `### Files\n\n${s.files.map((p) => `- ${md(p)} (${Math.ceil(submission.files.get(p)!.length / 1000)} KB)`).join("\n")}`,
    "Merging publishes it on the website.",
  ]
    .filter(Boolean)
    .join("\n\n");
}
