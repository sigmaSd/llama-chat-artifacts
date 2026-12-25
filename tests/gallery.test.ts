// A submission from its zip to its pull request, and what is refused on the way.

import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { read, sampleOf, sitesIn, slugOf, usesIn } from "../src/artifact.ts";
import { attachment, download, list, md, report, sampleIn, take } from "../src/gallery.ts";
import { artifactPage, html, indexPage, install, tryPage } from "../src/site.ts";
import { beside, framePage, tryJson } from "../src/try.ts";
import { unzip, zip } from "../src/zip.ts";

const info = {
  name: "Water tracker",
  icon: "💧",
  color: "#2266AA",
  page: "index.html",
  folder: "water",
  description: "Count your glasses of water, and see the week.",
  category: "Health",
  changes: "",
  license: "MIT",
};
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const page = `<!doctype html><script>fetch("https://api.water.example/v1"); llamachat.tool('get_location'); llamachat.ask("hi")</script>`;

function sent(change: { info?: object; files?: Record<string, string | Buffer>; shots?: number } = {}) {
  const files = new Map<string, Buffer>([
    ["Water/llamachat-artifact.json", Buffer.from(JSON.stringify({ ...info, ...change.info }))],
  ]);
  for (const [p, t] of Object.entries({ "index.html": page, ...change.files }))
    files.set(`Water/${p}`, Buffer.from(t as string));
  for (let i = 1; i <= (change.shots ?? 1); i++) files.set(`Water/llamachat-screenshots/${i}.jpg`, jpg);
  return files;
}
const errors = (files: Map<string, Buffer>) => {
  const s = read(files);
  return "errors" in s ? s.errors.join("\n") : "";
};
const gallery = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "gallery-"));
const me = { login: "someone", id: 7 };

test("zip: what is written is read back, the same bytes each time", () => {
  const files = new Map([
    ["index.html", Buffer.from("héllo".repeat(500))],
    ["js/a b.js", Buffer.from("1")],
  ]);
  expect(unzip(zip(files))).toEqual(files);
  expect(zip(files)).toEqual(zip(files));
});

test("zip: odd ones are refused", () => {
  const evil = (path: string) => () => unzip(zip(new Map([[path, Buffer.from("x")]])));
  for (const path of [
    "../x.html",
    "/etc/x",
    "a/../../x",
    ".github/workflows/x.yml",
    "a\\b",
    "a/.git/config",
    "x\n.js",
    "-rf",
  ])
    expect(evil(path), path).toThrow("name");
  expect(() => unzip(Buffer.from("not a zip at all, really"))).toThrow("isn't a .zip");
  const bomb = zip(new Map([["a.txt", Buffer.alloc(13_000_000)]]));
  expect(bomb.length).toBeLessThan(20_000);
  expect(() => unzip(bomb)).toThrow("unpacked");
  // Says it's small and isn't.
  const at = bomb.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
  bomb.writeUInt32LE(10, at + 24);
  expect(() => unzip(bomb)).toThrow("can't be unpacked");
});

test("submission: taken, with what it reaches read from its code", () => {
  const s = read(sent({ info: { sites: ["lies.example"], uses: [] } }));
  if ("errors" in s) throw new Error(s.errors.join());
  expect(s.artifact.sites).toEqual(["api.water.example"]);
  expect(s.artifact.uses).toEqual(["your model", "your location"]);
  expect([...s.files.keys()]).toEqual(["index.html"]);
});

test("submission: refused with every reason", () => {
  const all = errors(
    sent({
      info: { description: "short", category: "Nope", license: "GPL", name: "ماء", page: "x.html" },
      shots: 0,
      files: { "a.exe": "x" },
    }),
  );
  for (const why of ["a to z", "description", "category", "MIT", "a.exe", "screenshots", "first page"])
    expect(all).toContain(why);
  expect(errors(new Map([["index.html", jpg]]))).toContain("wasn't made by Llama Chat");
  expect(errors(sent({ files: { "llamachat-screenshots/9.jpg": "<script>" } }))).toContain("isn't a JPEG");
});

test("submission: no code from elsewhere, and no keys", () => {
  for (const code of [
    `<script src="https://cdn.example/x.js"></script>`,
    `<script defer src=//cdn.example/x.js>`,
    `import x from "https://esm.example/x"`,
    `const m = await import('https://esm.example/x')`,
    `importScripts("https://x.example/w.js")`,
  ])
    expect(errors(sent({ files: { "b.html": code } })), code).toContain("script from a website");
  expect(errors(sent({ files: { "b.js": `const key = "sk-abcdefghijklmnopqrstuvwx"` } }))).toContain(
    "private key (sk-abc…)",
  );
  expect(
    errors(sent({ files: { "b.js": `import x from "./x.js"; const u = "https://api.example/x"` } })),
  ).toBe("");
});

test("submission: the reviewer is told what to look at", () => {
  const s = read(sent({ files: { "b.js": `eval(atob("aGk=")); // me@example.com +216 20 123 456\u202e` } }));
  if ("errors" in s) throw new Error(s.errors.join());
  const notes = s.notes.join("\n");
  for (const what of ["eval", "atob", "me@example.com", "phone number", "turn the writing around"])
    expect(notes).toContain(what);
});

test("code: websites and uses, as the app reads them", () => {
  expect(
    sitesIn(
      '<a href="https://link.example/">x</a> fetch(`https://API.example.com/${q}`) "wss://live.example:8443" "https://" + h http://www.w3.org/2000/svg',
    ),
  ).toEqual(["api.example.com", "live.example:8443"]);
  expect(
    usesIn(`llamachat.tool("read_calendar"); llamachat.tool(name); llamachat.reminders.replace([])`),
  ).toEqual(["notifications", "your calendar", "tools it chooses while running"]);
  expect(slugOf("Thé à la menthe !")).toBe("the-a-la-menthe");
});

test("code: the app's object under another name", () => {
  const page = `const LC = typeof llamachat !== 'undefined' ? llamachat : null;
    await LC.ask(q, {local: true}); LC.tool('call', {to: n}); LC?.tool("get_location", {}); llamachat.onWake(plan)`;
  expect(usesIn(page).toSorted()).toEqual([
    "running by itself on a schedule",
    "the call tool",
    "your location",
    "your model",
  ]);
  // A test of it isn't a name for it.
  expect(usesIn("const hasApp = !!window.llamachat; hasApp.ask")).toEqual(["your model"]);
  expect(usesIn("x = 1; x.ask(1); other.tool('call')")).toEqual([]);
  expect(usesIn("window.llamachat?.onShare?.(add)")).toEqual(["what you share to it from other apps"]);
  expect(usesIn("const L = window.llamachat; await L.fetch(`http://${tv}/key`)")).toEqual([
    "devices on your network",
  ]);
  expect(usesIn("fetch('https://a.example/x')")).toEqual([]);
});

test("submission: a page made in a chat goes without the chat's folder", () => {
  const s = read(sent({ info: { folder: ".chats/7e6aecd0-a11d-4c28-bc3c-1fae7985994a" } }));
  expect("errors" in s ? s.errors : s.artifact.folder).toBe("");
});

test("gallery: a new one, its update, and someone else's name", () => {
  const root = gallery();
  const first = take(root, zip(sent()), me, "2026-12-22");
  if ("errors" in first) throw new Error(first.errors.join());
  expect(first.artifact).toMatchObject({
    slug: "water-tracker",
    version: 1,
    author: "someone",
    color: "#2266aa",
  });
  // The account by its id: its name may have changed.
  const next = take(
    root,
    zip(sent({ files: { "new.js": `fetch("https://more.example/")` }, info: { changes: "A chart" } })),
    { login: "renamed", id: 7 },
    "2026-12-23",
  );
  if ("errors" in next) throw new Error(next.errors.join());
  expect(next.artifact.version).toBe(2);
  const text = report(next, 12, "https://raw.example");
  expect(text).toContain("Closes #12");
  expect(text).toMatch(/more\.example \*\*\(new\)\*\*/);
  expect(text).not.toMatch(/api\.water\.example \*\*/);
  const other = take(root, zip(sent()), { login: "someone", id: 8 }, "2026-12-24");
  expect("errors" in other && other.errors[0]).toContain("by someone else");
  expect(list(root).map((a) => a.version)).toEqual([2]);
  expect([...unzip(download(root, next.artifact)).keys()]).toEqual([
    "index.html",
    "new.js",
    "llamachat-artifact.json",
  ]);
  expect(readFileSync(join(root, "artifacts/water-tracker/files/index.html"), "utf8")).toBe(page);
});

test("what people write can't become markup", () => {
  const nasty = `<img src=x onerror=alert(1)> "quoted" @sigmaSd [x](https://evil.example) \`\``;
  const root = gallery();
  const t = take(root, zip(sent({ info: { description: nasty } })), me, "2026-12-22");
  if ("errors" in t) throw new Error(t.errors.join());
  for (const page of [indexPage([t.artifact]), artifactPage(t.artifact)]) {
    expect(page).not.toContain("<img src=x");
    expect(page).toContain(html("<img src=x onerror=alert(1)>"));
  }
  const text = report(t, 1, "https://raw.example");
  expect(text).not.toMatch(/@sigmaSd|\]\(https|<img src=x/);
  expect(md("a_b* #1")).toBe("a&#95;b&#42; &#35;1");
});

test("issue: only a file attached on GitHub", () => {
  expect(
    attachment("### The .zip\n\n[Water.zip](https://github.com/user-attachments/files/123/Water.zip)\n"),
  ).toBe("https://github.com/user-attachments/files/123/Water.zip");
  for (const body of [
    "https://evil.example/user-attachments/files/1/x.zip",
    "https://github.com/x/y/raw/main/x.zip",
    "https://github.com/user-attachments/files/1/../../x/y.zip",
    "https://github.com/user-attachments/files/1/x.zip/../y",
  ])
    expect(attachment(body), body).toBeUndefined();
});

test("site: an empty gallery, and the install link", () => {
  expect(indexPage([])).toContain("The first could be yours");
  expect(install("water")).toBe(
    "intent://gallery/water#Intent;scheme=llamachat;package=io.github.sigmasd.llamachat;S.browser_fallback_url=https%3A%2F%2Fsigmasd.github.io%2Fllama-chat%2F%23download;end",
  );
});

const sample = { day: "2026-12-22", storage: { glasses: "[3,5]" }, files: { "days.csv": "mon,3" } };
const withSample = (s: unknown, info: object = { try: "sample" }) =>
  sent({ info, files: { "llamachat-sample.json": JSON.stringify(s) } });

test("sample: only text by name, and a day", () => {
  expect(sampleOf(JSON.stringify(sample))).toEqual(sample);
  for (const bad of [
    null,
    [],
    { ...sample, day: "today" },
    { ...sample, storage: { a: 1 } },
    { ...sample, storage: ["a"] },
    { ...sample, files: { "../../x": "a" } },
  ])
    expect(sampleOf(JSON.stringify(bad)), JSON.stringify(bad)).toBeNull();
  expect(sampleOf("{")).toBeNull();
});

test("submission: its made-up data is checked, and only taken when it's to be shown", () => {
  const s = read(withSample(sample));
  if ("errors" in s) throw new Error(s.errors.join());
  expect(s.try).toBe("sample");
  expect(s.sample).toEqual(sample);
  expect([...s.files.keys()]).toEqual(["index.html"]);
  expect(read(withSample(sample, { try: "empty" }))).toMatchObject({ try: "empty", sample: null });
  expect(read(sent({ info: { try: "sample" } }))).toMatchObject({ try: "empty", sample: null });
  expect(errors(withSample({ day: 1 }))).toContain("can't be read");
  expect(errors(withSample({ ...sample, storage: { a: "x".repeat(600_000) } }))).toContain("over 500 KB");
  expect(errors(withSample({ ...sample, storage: { a: `ghp_${"a1".repeat(18)}` } }))).toContain(
    "private key",
  );
  const mail = read(withSample({ ...sample, files: { "a.txt": "me@home.example" } }));
  expect("notes" in mail && mail.notes.join()).toContain("email address");
});

test("gallery: how it's tried is kept by an update from an app that doesn't ask", () => {
  const root = gallery();
  const send = (files: Map<string, Buffer>) => {
    const t = take(root, zip(files), me, "2026-12-22");
    if ("errors" in t) throw new Error(t.errors.join());
    return t;
  };
  expect(send(sent()).artifact.try).toBe("empty");
  const taken = send(withSample(sample));
  expect(sampleIn(root, "water-tracker")).toEqual(sample);
  expect(report(taken, 1, "https://raw.example")).toContain("made-up data (sample.json)");
  expect(send(sent()).artifact.try).toBe("sample");
  expect(sampleIn(root, "water-tracker")).toEqual(sample);
  expect(send(sent({ info: { try: "off" } })).artifact.try).toBe("off");
  expect(sampleIn(root, "water-tracker")).toBeNull();
});

test("Hugging Face comes with the server it sends big files from", () => {
  expect(sitesIn("fetch('https://huggingface.co/x/resolve/main/m.onnx')")).toEqual([
    "huggingface.co",
    "us.aws.cdn.hf.co",
  ]);
});

test("try: a stranger's page is never a page of the website", () => {
  const root = gallery();
  const t = take(root, zip(withSample({ ...sample, storage: { x: "</script><b>" } })), me, "2026-12-22");
  if ("errors" in t) throw new Error(t.errors.join());
  const files = new Map([
    ["index.html", Buffer.from(`<img src="a.svg"><script src="app.js"></script>`)],
    ["a.svg", Buffer.from("<svg/>")],
    ["old.HTM", Buffer.from("x")],
    ["app.js", Buffer.from("1")],
  ]);
  expect([...beside(files).keys()]).toEqual(["app.js"]);
  const given = tryJson(t.artifact, files, sampleIn(root, t.slug));
  expect(given).not.toContain("<");
  expect(JSON.parse(given)).toMatchObject({
    html: `<img src="data:image/svg+xml;base64,PHN2Zy8+"><script src="app.js"></script>`,
    sample: { storage: { x: "</script><b>" } },
  });
  const csp = /content="(default-src[^"]+)"/.exec(framePage(t.artifact))![1]!;
  expect(csp).toContain("default-src 'self' https://api.water.example wss://api.water.example data:");
  expect(csp).not.toMatch(/https:(?!\/\/)|\*/);
  // (Hugging Face sends big files from its own servers)
  expect(framePage({ ...t.artifact, sites: ["huggingface.co"] })).toContain(
    "wss://huggingface.co https://*.hf.co data:",
  );
  expect(tryPage(t.artifact)).toContain("frame-src 'self'");
  const script = readFileSync(new URL("../site/try.js", import.meta.url), "utf8");
  const sandbox = [...script.matchAll(/"sandbox",\s*"([^"]*)"/g)].map((m) => m[1]!);
  expect(sandbox).toHaveLength(1);
  expect(sandbox[0]).toMatch(/^allow-scripts /);
  expect(sandbox[0]).not.toMatch(/same-origin|popups|top-navigation|downloads/);
  expect(artifactPage(t.artifact)).toContain("Try it here");
  expect(artifactPage({ ...t.artifact, try: "off" })).not.toContain("Try it here");
});
