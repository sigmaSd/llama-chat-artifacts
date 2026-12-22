// Takes a submission from its issue: downloads the .zip attached to it, checks it, and writes the artifact into
// artifacts/ for the workflow (.github/workflows/submit.yml) to open its pull request. Everything the issue says
// comes in through the environment, never through a command line.
//   in:  ISSUE_NUMBER, ISSUE_BODY, ISSUE_AUTHOR, ISSUE_AUTHOR_ID, BRANCH_RAW (where the branch's files will be)
//   out: SUBMISSION_OUT/slug (when it's taken), SUBMISSION_OUT/text.md (the pull request's text, or the reply)

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { attachment, report, take } from "../src/gallery.ts";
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

async function run(): Promise<ReturnType<typeof take>> {
  const url = attachment(env("ISSUE_BODY"));
  if (!url)
    return { errors: ["There is no .zip attached to this issue. Llama Chat saved it in your Downloads."] };
  try {
    const from = { login: env("ISSUE_AUTHOR"), id: Number(env("ISSUE_AUTHOR_ID")) };
    return take(
      new URL("..", import.meta.url).pathname,
      await download(url),
      from,
      new Date().toISOString().slice(0, 10),
    );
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
  writeFileSync(join(out, "slug"), result.slug);
  writeFileSync(join(out, "text.md"), report(result, Number(env("ISSUE_NUMBER")), env("BRANCH_RAW")));
}
