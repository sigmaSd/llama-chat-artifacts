// What the gallery holds of an artifact, and the checks a submission goes through. The app (Publish.kt in
// sigmaSd/llama-chat) writes the zip; nothing it says is believed: what the page can reach is read from its code.
// The checks can't prove a page harmless: the app limits it (its own files, the websites the user allows), and a
// person reads it before it's merged.

import { safePath } from "./zip.ts";

/** artifacts/<slug>/artifact.json: its files are beside it in files/, its pictures in screenshots/. */
export interface Artifact {
  slug: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  category: Category;
  /** What's new in this version, in its author's words. */
  changes: string;
  /** The GitHub account it came from: only that account (by id, as names change) can update it. */
  author: string;
  authorId: number;
  version: number;
  updated: string;
  license: "MIT";
  /** The page that opens first, and the folder its code expects its files in. */
  page: string;
  folder: string;
  /** Read from its code: the websites it names, and what it uses of the phone and the app. */
  sites: string[];
  uses: string[];
  screenshots: string[];
  /** On the website: opens with its made-up data (sample.json beside it), empty, or can't be tried there. */
  try: Try;
}

export const TRIES = ["sample", "empty", "off"] as const;
export type Try = (typeof TRIES)[number];

/** Made-up data its author's model filled it with for the screenshots: what the page kept, and the files it wrote. */
export interface Sample {
  /** The day it was written: on the website the page goes on from there. */
  day: string;
  storage: Record<string, string>;
  files: Record<string, string>;
}

export const CATEGORIES = [
  "Games",
  "Health",
  "Learning",
  "Money",
  "Productivity",
  "Religion",
  "Tools",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Beside the files in the zip the app makes. */
const INFO = "llamachat-artifact.json";
const SCREENSHOTS = "llamachat-screenshots/";
const SAMPLE = "llamachat-sample.json";
const MAX_SAMPLE = 500_000;

const TYPES = new Set(
  "html htm js mjs css json svg txt md csv png jpg jpeg webp gif woff woff2 mp3 ogg wav wasm".split(" "),
);
const TEXT = new Set("html htm js mjs css json svg txt md csv".split(" "));

export interface Submission {
  artifact: Omit<Artifact, "slug" | "author" | "authorId" | "version" | "updated" | "try">;
  /** Undefined from an app that doesn't ask yet: as it was, or empty. */
  try?: Try;
  sample: Sample | null;
  files: Map<string, Buffer>;
  screenshots: Map<string, Buffer>;
  /** What the person merging it should look at. */
  notes: string[];
}

/** Its address in the gallery, from its name ("Water tracker" → "water-tracker"); "" when nothing is left of it. */
export function slugOf(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

export const ext = (path: string) => path.slice(path.lastIndexOf(".") + 1).toLowerCase();

/** One line of plain text: no control characters, nor those that turn the writing's direction around. */
export const plain = (x: unknown, max: number) =>
  (typeof x === "string" ? x : "")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .trim()
    .slice(0, max);

/** The made-up data, or null when it isn't any: only text, by name. */
export function sampleOf(json: string): Sample | null {
  let s: Record<string, unknown>;
  try {
    s = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
  const texts = (o: unknown): o is Record<string, string> =>
    typeof o === "object" &&
    o !== null &&
    !Array.isArray(o) &&
    Object.values(o).every((v) => typeof v === "string");
  const { day, storage = {}, files = {} } = s ?? {};
  if (typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day) || !texts(storage) || !texts(files))
    return null;
  if (!Object.keys(files).every((p) => safePath(p))) return null;
  return { day, storage, files };
}

/** A submission from its zip's files, or every reason it can't be taken. */
export function read(zipped: Map<string, Buffer>): Submission | { errors: string[] } {
  const errors: string[] = [];
  const tops = new Set([...zipped.keys()].map((p) => (p.includes("/") ? p.slice(0, p.indexOf("/")) : "")));
  const top = [...tops][0];
  if (tops.size !== 1 || !top)
    return { errors: ["This .zip wasn't made by Llama Chat's Publish: its files should be in one folder."] };
  const all = new Map([...zipped].map(([p, b]) => [p.slice(top.length + 1), b]));
  let info: Record<string, unknown>;
  try {
    info = JSON.parse(all.get(INFO)!.toString()) as Record<string, unknown>;
  } catch {
    return { errors: [`This .zip wasn't made by Llama Chat's Publish: it has no ${INFO}.`] };
  }
  all.delete(INFO);
  const sampled = all.get(SAMPLE);
  all.delete(SAMPLE);

  const name = plain(info.name, 40);
  if (!slugOf(name))
    errors.push("The name needs a few letters from a to z (they make its address in the gallery).");
  const description = plain(info.description, 600);
  if (description.length < 20) errors.push("The description is missing, or under 20 characters.");
  const category = CATEGORIES.find((c) => c === info.category);
  if (!category) errors.push(`The category should be one of: ${CATEGORIES.join(", ")}.`);
  if (info.license !== "MIT") errors.push("It isn't shared under the MIT license.");
  const color = String(info.color ?? "");
  const icon = plain(info.icon, 16);

  const screenshots = new Map<string, Buffer>();
  const files = new Map<string, Buffer>();
  for (const [path, data] of all) {
    if (path.startsWith(SCREENSHOTS)) {
      const type = picture(data);
      if (!type) errors.push(`${path} isn't a JPEG, PNG or WebP picture.`);
      else if (data.length > 1_000_000) errors.push(`${path} is over 1 MB.`);
      else screenshots.set(`${screenshots.size + 1}.${type}`, data);
    } else if (!TYPES.has(ext(path))) errors.push(`${path}: this type of file isn't taken.`);
    else files.set(path, data);
  }
  if (screenshots.size < 1 || screenshots.size > 4) errors.push("It needs 1 to 4 screenshots.");
  const page = String(info.page ?? "");
  if (!files.has(page) || !/\.html?$/i.test(page)) errors.push("Its first page isn't in the .zip.");
  // A page made in a chat has only the chat's own folder (.chats/…), which says nothing: it goes without, and
  // the app does the same (Outside.folder).
  const made = String(info.folder ?? "");
  const folder = safePath(made) ? made : "";

  const code = [...files]
    .filter(([p]) => TEXT.has(ext(p)))
    .map(([path, b]) => ({ path, text: b.toString() }));
  for (const { path, text } of code) errors.push(...refusals(path, text));

  let tried = TRIES.find((t) => t === info.try);
  let sample = sampled && tried === "sample" ? sampleOf(sampled.toString()) : null;
  const notes: string[] = [];
  if (sampled && tried === "sample") {
    if (sampled.length > MAX_SAMPLE) errors.push(`Its made-up data is over ${MAX_SAMPLE / 1000} KB.`);
    else if (!sample) errors.push("Its made-up data can't be read.");
    else {
      const text = [...Object.values(sample.storage), ...Object.values(sample.files)].join("\n");
      errors.push(...refusals("Its made-up data", text));
      notes.push(...remarks("Its made-up data", text));
    }
  }
  if (tried === "sample" && !sample) tried = "empty";
  // the frame shows one page
  if (tried !== "off" && [...files.keys()].filter((p) => /\.html?$/i.test(p)).length > 1) {
    tried = "off";
    sample = null;
    notes.push("It has several pages: it can't be tried on the website.");
  }
  if (errors.length || !category) return { errors };

  return {
    artifact: {
      name,
      icon,
      color: /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : "#3f51b5",
      description,
      category,
      changes: plain(info.changes, 400),
      license: "MIT",
      page,
      folder,
      sites: sitesIn(code.map((c) => c.text).join("\n")),
      uses: usesIn(code.map((c) => c.text).join("\n")),
      screenshots: [...screenshots.keys()],
    },
    try: tried,
    sample,
    files,
    screenshots,
    notes: [
      ...notes,
      ...code.flatMap(({ path, text }) => remarks(path, text)),
      ...[...files.keys()]
        .filter((p) => ext(p) === "wasm")
        .map((p) => `${p} is compiled code: it can't be read.`),
    ],
  };
}

function picture(b: Buffer): "jpg" | "png" | "webp" | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8) return "jpg";
  if (b.subarray(1, 4).toString() === "PNG") return "png";
  return b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" ? "webp" : null;
}

/** What can't be published: code that comes from elsewhere (it could change after the review), and keys. */
export function refusals(path: string, text: string): string[] {
  const out: string[] = [];
  if (
    /<script\b[^>]*\bsrc\s*=\s*["']?\s*(?:https?:)?\/\//i.test(text) ||
    /\bimport\s*(?:[\w*{}\s,$]+\bfrom\s*)?\(?\s*["'`](?:https?:)?\/\//.test(text) ||
    /\bimportScripts\s*\(\s*["'`](?:https?:)?\/\//.test(text)
  )
    out.push(
      `${path} runs a script from a website: put it in the artifact instead, as it could change after the review.`,
    );
  const key =
    /\b(?:sk-[\w-]{20,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|AIza[\w-]{30,}|AKIA[A-Z0-9]{16}|xox[baprs]-[\w-]{10,})/.exec(
      text,
    );
  if (key)
    out.push(
      `${path} holds what looks like a private key (${key[0].slice(0, 6)}…): take it out, and replace that key, as you sent it here.`,
    );
  return out;
}

/** What the reviewer should look at: hidden or built code, and what may be personal. */
export function remarks(path: string, text: string): string[] {
  const out: string[] = [];
  const say = (found: boolean, what: string) => found && out.push(`${path} ${what}`);
  say(
    /\beval\s*\(|\bnew\s+Function\s*\(|\bset(?:Timeout|Interval)\s*\(\s*["'`]/.test(text),
    "runs code it builds itself (eval).",
  );
  say(
    /\batob\s*\(|String\.fromCharCode\s*\(|\\x[0-9a-f]{2}\\x[0-9a-f]{2}\\x/i.test(text),
    "decodes hidden text (atob, fromCharCode).",
  );
  say(
    /[\u202a-\u202e\u2066-\u2069]/.test(text),
    "has characters that turn the writing around: the code may not be what it looks like.",
  );
  say(
    text.split("\n").some((l) => l.length > 2000 && !/data:(?:image|font|audio)\//.test(l)),
    "has very long lines (minified?): hard to read.",
  );
  say(/<iframe\b/i.test(text), "shows another page in a frame.");
  say(/<a\b[^>]*\bhref\s*=\s*["']?https?:/i.test(text), "links to a website.");
  const mail = /[\w.+-]+@[\w-]+\.[a-z]{2,}/i.exec(text);
  say(mail !== null, `has an email address (${mail?.[0]}).`);
  say(/(?:\+|\b00)\d{2,3}[ .-]?\d(?:[ .-]?\d){6,}/.test(text), "has what looks like a phone number.");
  return out;
}

/** The websites its code names, without those it only links to: as the app finds them (Outside.sites). */
export function sitesIn(code: string): string[] {
  const found = new Set<string>();
  const site = /\b(?:https|wss):\/\/((?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d{1,5})?)(?=[/"'`?#\s)\\$<,;]|$)/gi;
  for (const m of code.replace(/<a\b[^>]*>/gi, "").matchAll(site)) {
    const host = m[1]!.toLowerCase().replace(/:443$/, "");
    if (host !== "appassets.androidplatform.net" && !host.endsWith(".invalid")) found.add(host);
  }
  // Hugging Face sends big files from here. The app (up to 0.4.15) holds a page to the names it's given, and can't
  // tell the user of this one: the browser says only where the page asked.
  if (found.has("huggingface.co")) found.add("us.aws.cdn.hf.co");
  return [...found].toSorted();
}

const USES: [string, RegExp][] = [
  ["your model", /\bllamachat\s*\.\s*ask\b/],
  ["the camera or microphone", /\bgetUserMedia\b/],
  ["notifications", /\bllamachat\s*\.\s*(?:notify|reminders)\b|\bnew\s+Notification\b/],
  ["pinging addresses", /\bllamachat\s*\.\s*ping\b/],
  ["devices on your network", /\bllamachat\s*\.\s*fetch\b/],
  ["running by itself on a schedule", /\bllamachat\s*\.\s*(?:wake|onWake)\b/],
  ["what you share to it from other apps", /\bllamachat\s*\.\s*onShare\b/],
];
const TOOLS: Record<string, string> = {
  read_calendar: "your calendar",
  add_calendar_event: "your calendar",
  read_contacts: "your contacts",
  read_notifications: "your phone's notifications",
  get_location: "your location",
  ping: "pinging addresses",
};

/** The code with the app's object under its own name: pages often keep it in a variable (const LC = window.llamachat). */
function named(code: string): string {
  const names = [...code.matchAll(/([\w$]+)\s*=(?!=)[^;\n]*?\bllamachat\b(?!\s*\??\.)/g)].map((m) => m[1]!);
  let out = code.replace(/\bllamachat\s*\?\./g, "llamachat.");
  for (const name of new Set(names))
    out = out.replace(new RegExp(`(?<![\\w$.])${name.replaceAll("$", "\\$")}\\s*\\??\\.`, "g"), "llamachat.");
  return out;
}

/** What it uses of the phone and the app, in words. */
export function usesIn(text: string): string[] {
  const code = named(text);
  const uses = new Set(USES.filter(([, r]) => r.test(code)).map(([u]) => u));
  for (const m of code.matchAll(/\bllamachat\s*\.\s*tool\s*\(\s*(["'`])(\w+)\1/g))
    uses.add(TOOLS[m[2]!] ?? `the ${m[2]!.replaceAll("_", " ")} tool`);
  // A name put together while it runs can't be read here.
  if (/\bllamachat\s*\.\s*tool\s*\(\s*[^"'`\s]/.test(code)) uses.add("tools it chooses while running");
  return [...uses];
}
