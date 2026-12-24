// The website, from the gallery: a page that lists the artifacts, one page for each, and beside it what the app
// downloads (artifact.json and artifact.zip), and where it can be tried. The skills
// have the same: a list, and a page each, which shows all of the skill's text. An artifact's own pages are never put on the
// site as they are: they'd run at its address (src/try.ts).

import { type Artifact, CATEGORIES } from "./artifact.ts";
import { isText, type Skill } from "./skill.ts";

export const SITE = "https://sigmasd.github.io/llama-chat-artifacts/";
export const REPO = "https://github.com/sigmaSd/llama-chat-artifacts";
const APP = "https://sigmasd.github.io/llama-chat/";

export const html = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Opens the app at this artifact (Gallery.kt), or, without the app, where to get it. An intent address, as
 * Chrome and Firefox for Android do nothing with an unknown llamachat: one when the app isn't there.
 */
export const install = (slug: string, kind: "gallery" | "skill" = "gallery") =>
  `intent://${kind}/${slug}#Intent;scheme=llamachat;package=io.github.sigmasd.llamachat;S.browser_fallback_url=${encodeURIComponent(`${APP}#download`)};end`;

/** What stands by every skill that can be installed. */
export const SKILL_WARNING =
  "A skill is instructions your model follows, with every tool you've turned on: your files, email, Termux. Someone else wrote this one, so read it before you install it.";

const chips = (used: string[]) =>
  `<div class="chips" id="categories"><button class="on" data-category="">All</button>${used.map((c) => `<button data-category="${c}">${c}</button>`).join("")}</div>`;

const icon = (a: Artifact) =>
  `<span class="icon" style="background:${a.color}" aria-hidden="true">${html(a.icon || a.name.slice(0, 1).toUpperCase())}</span>`;

const page = (o: {
  title: string;
  description: string;
  root: string;
  image?: string;
  /** More that this page may do (its Content-Security-Policy), its own script, and its body's class. */
  allow?: string;
  script?: string;
  kind?: string;
  body: string;
}) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'${o.allow ? `; ${o.allow}` : ""}" />
    <title>${html(o.title)}</title>
    <meta name="description" content="${html(o.description)}" />
    <meta property="og:title" content="${html(o.title)}" />
    <meta property="og:description" content="${html(o.description)}" />
    ${o.image ? `<meta property="og:image" content="${o.image}" />` : ""}
    <link rel="icon" href="${o.root}icon.png" />
    <link rel="stylesheet" href="${o.root}style.css" />
    <script src="${o.root}${o.script ?? "gallery.js"}" defer></script>
  </head>
  <body${o.kind ? ` class="${o.kind}"` : ""}>
    <header class="top">
      <a class="brand" href="${o.root || "./"}"><img src="${o.root}icon.png" alt="" width="32" height="32" />Artifacts</a>
      <nav><a href="${o.root}skills/">Skills</a><a href="${APP}">Llama Chat</a><a href="${REPO}">GitHub</a></nav>
    </header>
    <main>
${o.body}
    </main>
  </body>
</html>
`;

export function indexPage(all: Artifact[]): string {
  const used = CATEGORIES.filter((c) => all.some((a) => a.category === c));
  const cards = all.map(
    (
      a,
    ) => `        <a class="card" href="a/${a.slug}/" data-category="${a.category}" data-text="${html(`${a.name} ${a.description} ${a.author}`.toLowerCase())}">
          <div class="shot"><img src="a/${a.slug}/${a.screenshots[0]}" alt="" loading="lazy" /></div>
          <div class="head">${icon(a)}<div><h2>${html(a.name)}</h2><p class="by">${html(a.author)}</p></div></div>
          <p class="about">${html(a.description)}</p>
        </a>`,
  );
  return page({
    title: "Artifacts for Llama Chat",
    description:
      "Small apps people made with their AI models in Llama Chat. Install one on your phone, or publish yours.",
    root: "",
    body: `      <section class="intro">
        <h1>Small apps, made by people and their models</h1>
        <p>Each one opens in <a href="${APP}">Llama Chat</a> on Android, limited to its own files. Most can be tried here first. To publish yours: Artifacts, its menu, Publish.</p>
      </section>
${
  all.length
    ? `      <div class="find">
        <input type="search" id="search" placeholder="Search" aria-label="Search" />
        ${chips(used)}
      </div>
      <div class="grid" id="grid">
${cards.join("\n")}
      </div>
      <p class="none" id="none" hidden>No artifact matches.</p>`
    : `      <p class="none">Nothing here yet. The first could be yours.</p>`
}`,
  });
}

export function artifactPage(a: Artifact): string {
  const items = (l: string[], none: string) =>
    l.length ? `<ul>${l.map((x) => `<li>${html(x)}</li>`).join("")}</ul>` : `<p>${none}</p>`;
  return page({
    title: `${a.name}: an artifact for Llama Chat`,
    description: a.description,
    root: "../../",
    image: `${SITE}a/${a.slug}/${a.screenshots[0]}`,
    body: `      <article>
        <div class="title">${icon(a)}<div><h1>${html(a.name)}</h1><p class="by">by <a href="https://github.com/${html(a.author)}">${html(a.author)}</a> · ${html(a.category)} · version ${a.version}, ${html(a.updated)}</p></div></div>
        <p class="lead">${html(a.description)}</p>
        <p class="cta">${a.try === "off" ? "" : `<a class="button" href="try/">Try it here</a>`}<a class="button${a.try === "off" ? "" : " second"}" id="install" href="${html(install(a.slug))}">Install in Llama Chat</a><span class="note" id="phone" hidden>Open this page on your Android phone to install it.</span></p>
        <div class="shots">${a.screenshots.map((s, i) => `<img src="${s}" alt="Screenshot ${i + 1} of ${html(a.name)}" loading="lazy" />`).join("")}</div>
${a.changes ? `        <h2>What's new</h2>\n        <p>${html(a.changes)}</p>\n` : ""}        <div class="facts">
          <section><h2>Websites in its code</h2>${items(a.sites, "None.")}</section>
          <section><h2>What it can ask to use</h2>${items(a.uses, "Nothing.")}</section>
        </div>
        <p class="note">Read from its code. Llama Chat asks you before it uses any of these, and gives it no other files than its own.</p>
        <p class="links"><a href="${REPO}/tree/master/artifacts/${a.slug}/files">Its code</a><a href="artifact.zip">Download the .zip</a><a href="${REPO}/issues/new?title=${encodeURIComponent(`Problem with ${a.name}`)}">Report a problem</a></p>
        <p class="note">Shared under the MIT license.</p>
      </article>`,
  });
}

export function skillsPage(all: Skill[]): string {
  const used = CATEGORIES.filter((c) => all.some((s) => s.category === c));
  const cards = all.map(
    (s) =>
      `        <a class="card" href="../s/${s.slug}/" data-category="${s.category}" data-text="${html(`${s.slug} ${s.description} ${s.author}`.toLowerCase())}">
          <div class="head"><div><h2>${html(s.slug)}</h2><p class="by">${html(s.author)}</p></div></div>
          <p class="about">${html(s.description)}</p>
        </a>`,
  );
  return page({
    title: "Skills for Llama Chat",
    description: "Instructions people wrote with their AI models, for yours to follow in Llama Chat.",
    root: "../",
    body: `      <section class="intro">
        <h1>Skills, for your model to follow</h1>
        <p>A skill tells your model how to do one kind of thing. Once it's in <a href="${APP}">Llama Chat</a>, ask for it, or type / and its name. To publish yours, open Skills in the app and tap Publish on it.</p>
      </section>
${
  all.length
    ? `      <p class="warning">A skill runs with every tool you've turned on, and other people wrote these. Read one before you install it.</p>
      <div class="find">
        <input type="search" id="search" placeholder="Search" aria-label="Search" />
        ${chips(used)}
      </div>
      <div class="grid" id="grid">
${cards.join("\n")}
      </div>
      <p class="none" id="none" hidden>No skill matches.</p>`
    : `      <p class="none">Nothing here yet. The first could be yours.</p>`
}`,
  });
}

/** A skill, with all of its text: what's there is what the model is told. */
export function skillPage(s: Skill, files: Map<string, Buffer>): string {
  const shown = s.files
    .map((path) => {
      const data = files.get(path)!;
      const body = isText(path)
        ? `<pre>${html(data.toString())}</pre>`
        : `<p>${Math.ceil(data.length / 1000)} KB, not text.</p>`;
      return `        <h2 class="file">${html(path)}</h2>\n        ${body}`;
    })
    .join("\n");
  return page({
    title: `${s.slug}: a skill for Llama Chat`,
    description: s.description,
    root: "../../",
    body: `      <article>
        <h1>${html(s.slug)}</h1>
        <p class="by">by <a href="https://github.com/${html(s.author)}">${html(s.author)}</a> · ${html(s.category)} · version ${s.version}, ${html(s.updated)}</p>
        <p class="lead">${html(s.description)}</p>
        <p class="warning">${SKILL_WARNING}</p>
        <p class="cta"><a class="button" id="install" href="${html(install(s.slug, "skill"))}">Install in Llama Chat</a><span class="note" id="phone" hidden>Open this page on your Android phone to install it.</span></p>
${s.changes ? `        <h2>What's new</h2>\n        <p>${html(s.changes)}</p>\n` : ""}${s.sites.length ? `        <h2>Websites it names</h2>\n        <p>${html(s.sites.join(", "))}</p>\n` : ""}${shown}
        <p class="links"><a href="skill.zip">Download the .zip</a><a href="${REPO}/issues/new?title=${encodeURIComponent(`Problem with the skill ${s.slug}`)}">Report a problem</a></p>
        <p class="note">Shared under the MIT license.</p>
      </article>`,
  });
}

/** The artifact, running in its frame. */
export function tryPage(a: Artifact): string {
  return page({
    title: `Try ${a.name}`,
    description: a.description,
    root: "../../../",
    image: `${SITE}a/${a.slug}/${a.screenshots[0]}`,
    allow: "connect-src 'self'; frame-src 'self'",
    script: "try.js",
    kind: "trying",
    body: `      <div class="bar">
        <a class="back" href="../" aria-label="Back to ${html(a.name)}">‹</a>${icon(a)}<h1>${html(a.name)}</h1>
        <button id="again">Start over</button><a class="button" id="install" href="${html(install(a.slug))}">Install</a>
      </div>
      <p class="note">${a.try === "sample" ? "With made-up data. " : ""}Nothing you do here is kept, so don't type anything private.</p>
      <div class="phone"><div id="frame" data-name="${html(a.name)}"></div><div id="says" role="status"></div></div>`,
  });
}
