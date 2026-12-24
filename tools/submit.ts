// Takes a submission from its issue: downloads the .zip attached to it, checks it, and writes the artifact into
// artifacts/, or the skill into skills/, for the workflow (.github/workflows/submit.yml) to open its pull request. Everything the issue says
// comes in through the environment, never through a command line.
//   in:  ISSUE_NUMBER, ISSUE_BODY, ISSUE_AUTHOR, ISSUE_AUTHOR_ID, BRANCH_RAW (where the branch's files will be)
//   out: SUBMISSION_OUT/path (when it's taken: artifacts/<slug> or skills/<slug>), SUBMISSION_OUT/text.md (the pull
//        request's text, or the reply)

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { attachment, report, take } from "../src/gallery.ts";
import { isSkill, reportSkill, takeSkill } from "../src/skill.ts";
import { MAX_ZIP } from "../src/zip.ts";

const env = (name: string) => process.env[name] ?? "";
const out = env("SUBMISSION_OUT");
if (!out) throw new Error("SUBMISSION_OUT isn't set");
mkdirSync(out, { recursive: true });

async function download(url: string): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok || !r.body)
    throw new Error(`GitHub didn't give the .zip (${r.status}): edit the issue to try again.`);
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of r.body) {
    size += part.length;
    if (size > MAX_ZIP) throw new Error(`The .zip is over ${MAX_ZIP / 1e6} MB.`);
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function run(): Promise<{ path: string; text: string } | { errors: string[] }> {
  const url = attachment(env("ISSUE_BODY"));
  if (!url)
    return { errors: ["There is no .zip attached to this issue. Llama Chat saved it in your Downloads."] };
  try {
    const from = { login: env("ISSUE_AUTHOR"), id: Number(env("ISSUE_AUTHOR_ID")) };
    const root = new URL("..", import.meta.url).pathname;
    const today = new Date().toISOString().slice(0, 10);
    const issue = Number(env("ISSUE_NUMBER"));
    const zipped = await download(url);
    if (isSkill(zipped)) {
      const t = takeSkill(root, zipped, from, today);
      return "errors" in t ? t : { path: `skills/${t.skill.slug}`, text: reportSkill(t, issue) };
    }
    const t = take(root, zipped, from, today);
    return "errors" in t ? t : { path: `artifacts/${t.slug}`, text: report(t, issue, env("BRANCH_RAW")) };
  } catch (e) {
    return { errors: [(e as Error).message] };
  }
}

const result = await run();
if ("errors" in result) {
  const list = result.errors.map((e) => `- ${e.replace(/[<>`@]/g, "")}`).join("\n");
  writeFileSync(
    join(out, "text.md"),
    `It can't be published yet:\n\n${list}\n\nEdit this issue with a new .zip, and it's checked again.\n`,
  );
} else {
  writeFileSync(join(out, "path"), result.path);
  writeFileSync(join(out, "text.md"), result.text);
}
