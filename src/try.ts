// "Try it": an artifact running on its page of the website, in a frame, with what only Llama Chat has stood in for
// (site/try-frame.js, and try-store.js for the browser's database). Nothing is kept, and no model is there. The
// camera, the location, links and files are the page's around it (site/try.js), which asks first.
//
// The website shares its address with other pages of the same GitHub account, and artifacts are strangers' code: a
// page of theirs opened at that address could read what those keep. So their pages are never files of the website.
// They travel as text in try.json, and only a frame without an address of its own (sandbox, no allow-same-origin)
// makes a page of it, held to the websites its code names, as in the app (Outside.kt).

import type { Artifact, Sample } from "./artifact.ts";

const ext = (path: string) => path.slice(path.lastIndexOf(".") + 1).toLowerCase();

/** Files that run when they're opened: never put on the website as they are. */
const RUNS = new Set(["html", "htm", "svg"]);
const TEXT = new Set("html htm js mjs css json svg txt md csv".split(" "));

/** Its other files, beside the frame: the page finds them where it expects. */
export const beside = (files: Map<string, Buffer>) => new Map([...files].filter(([p]) => !RUNS.has(ext(p))));

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What the frame is given. "<" is escaped: even opened by itself, it can't be taken for a page. */
export function tryJson(a: Artifact, files: Map<string, Buffer>, sample: Sample | null): string {
  let html = files.get(a.page)!.toString();
  // drawings aren't on the website: into the page
  for (const [path, data] of files)
    if (ext(path) === "svg")
      html = html.replace(
        new RegExp(`\\b(src|href)\\s*=\\s*(["'])(?:\\./)?${escape(path)}\\2`, "g"),
        (_, name: string) => `${name}="data:image/svg+xml;base64,${data.toString("base64")}"`,
      );
  // what it may read as text, by llamachat.read
  const texts = [...files].filter(([p]) => p !== a.page && TEXT.has(ext(p)));
  return JSON.stringify({
    name: a.name,
    folder: a.folder,
    html,
    files: Object.fromEntries(texts.map(([p, b]) => [p, b.toString()])),
    sample,
  }).replaceAll("<", "\\u003c");
}

/** Websites that send a big file from servers of their own, under another name than the one the code has. */
const SERVERS: Record<string, string> = { "huggingface.co": "*.hf.co" };

/** The frame's page, one per artifact for its websites. It's ours: the artifact's comes in from try.json. */
export function framePage(a: Artifact): string {
  // No frames in it: in one, a page gets back what try-frame.js took away (WebRTC, which no address list holds).
  // frame-src doesn't cover srcdoc: Trusted Types let try-frame.js refuse that. An artifact's page can't replace
  // the "default" policy, as only one may be made.
  const web = a.sites
    .map((s) => ` https://${s} wss://${s}${Object.hasOwn(SERVERS, s) ? ` https://${SERVERS[s]}` : ""}`)
    .join("");
  const ok = `'self'${web}`;
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src ${ok} data: blob: 'unsafe-inline' 'unsafe-eval'; frame-src 'none'; require-trusted-types-for 'script'; trusted-types default; object-src 'none'; base-uri 'none'; form-action 'none'" />
    <meta name="robots" content="noindex" />
    <script src="${"../".repeat(3)}try-store.js"></script>
    <script src="${"../".repeat(3)}try-frame.js"></script>
  </head>
</html>
`;
}
