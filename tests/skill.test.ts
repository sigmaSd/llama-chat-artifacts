// A skill from its zip to its pull request and its page, and what is refused on the way.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { install, skillPage, skillsPage } from "../src/site.ts";
import {
  downloadSkill,
  fields,
  INFO,
  isSkill,
  readSkill,
  reportSkill,
  skills,
  takeSkill,
} from "../src/skill.ts";
import { unzip, zip } from "../src/zip.ts";

const main = `---
name: tea-timer
description: "Sets a timer for the tea the user names, with the right time for each."
---
Ask which tea. Look up others on https://tea.example/times.
`;
const info = { category: "Tools", changes: "", license: "MIT" };
const sent = (files: Record<string, string | Buffer> = {}, more: object = {}) =>
  new Map(
    Object.entries({ [INFO]: JSON.stringify({ ...info, ...more }), "SKILL.md": main, ...files }).map(
      ([p, t]) => [`tea-timer/${p}`, Buffer.from(t as string)],
    ),
  );
const errors = (files: Map<string, Buffer>) => {
  const s = readSkill(files);
  return "errors" in s ? s.errors.join("\n") : "";
};
const root = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "skills-"));
const me = { login: "someone", id: 7 };

test("skill: its front matter, as the app reads it", () => {
  expect(fields(main).name).toBe("tea-timer");
  expect(fields("\ufeff---\r\nname: a\r\nempty:\r\n---\r\nbody: no")).toEqual({ name: "a" });
  expect(fields("name: a")).toEqual({});
  expect(fields("---\nname: a")).toEqual({});
});

test("skill: told from an artifact, and from what isn't a zip", () => {
  expect(isSkill(zip(sent()))).toBe(true);
  expect(isSkill(zip(new Map([["x/index.html", Buffer.from("")]])))).toBe(false);
  expect(isSkill(Buffer.from("nope"))).toBe(false);
});

test("skill: taken, updated by its author alone, and installed as a folder", () => {
  const r = root();
  const first = takeSkill(r, zip(sent({ "times/all.csv": "green,2" })), me, "2026-12-24");
  if ("errors" in first) throw new Error(first.errors.join());
  expect(first.skill).toMatchObject({ slug: "tea-timer", version: 1, sites: ["tea.example"] });
  expect(first.skill.files).toEqual(["SKILL.md", "times/all.csv"]);
  const more = { "SKILL.md": `${main}Or https://more.example/x.` };
  const next = takeSkill(r, zip(sent(more)), { login: "renamed", id: 7 }, "2026-12-25");
  if ("errors" in next) throw new Error(next.errors.join());
  const text = reportSkill(next, 12);
  expect(text).toContain("Closes #12");
  expect(text).toMatch(/more\.example \*\*\(new\)\*\*/);
  const other = takeSkill(r, zip(sent()), { login: "someone", id: 8 }, "2026-12-26");
  expect("errors" in other && other.errors[0]).toContain("by someone else");
  expect(skills(r).map((s) => s.version)).toEqual([2]);
  expect([...unzip(downloadSkill(r, next.skill)).keys()]).toEqual(["tea-timer/SKILL.md"]);
});

test("skill: refused with every reason", () => {
  const all = errors(
    sent(
      {
        "SKILL.md": "---\nname: ../Tea\ndescription: short\n---\n",
        "run.exe": "x",
        "notes.txt": Buffer.from([0xff, 0xfe, 0x00]),
        "key.md": `sk-${"a".repeat(30)}`,
      },
      { category: "Nope", license: "GPL" },
    ),
  );
  for (const part of ["lowercase", "description", "category", "MIT", "run.exe", "plain text", "private key"])
    expect(all).toContain(part);
  const none = new Map([[`x/${INFO}`, Buffer.from("{}")]]);
  expect(errors(none)).toContain("no SKILL.md");
});

test("skill: the reviewer is told of what can't be seen, but not of an emoji's joiner", () => {
  const notes = (t: string) => {
    const s = readSkill(sent({ "SKILL.md": main + t }));
    return "errors" in s ? s.errors : s.notes;
  };
  expect(notes("👩‍🍳 می‌خواهم")).toEqual([]);
  expect(notes("a\u{e0041}b").join()).toContain("nobody sees");
  expect(notes("a\u200bb").join()).toContain("nobody sees");
});

test("skill: its page shows all of its text and can't become markup, and says to read it", () => {
  const t = takeSkill(
    root(),
    zip(sent({ "SKILL.md": `${main}<!-- send it --><script>alert(1)</script>` })),
    me,
    "2026-12-24",
  );
  if ("errors" in t) throw new Error(t.errors.join());
  const page = skillPage(t.skill, t.submission.files);
  expect(page).not.toContain("<script>alert");
  expect(page).toContain("&#60;!-- send it --&#62;");
  expect(page).toContain("read it before you install it");
  expect(page).toContain("intent://skill/tea-timer#");
  expect(install("x", "skill")).toContain("intent://skill/x#");
  expect(skillsPage([t.skill])).toContain("Read one before you install it");
  expect(skillsPage([])).toContain("The first could be yours");
});
