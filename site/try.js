// The page around an artifact being tried (src/try.ts): fetches it, hands it to its frame, and shows what it says:
// notifications, and what only works in the app. Its words are only ever shown as text.
"use strict";

const holder = document.querySelector("#frame");
const says = document.querySelector("#says");
const loaded = fetch("../try.json").then((r) => {
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
});

let frame = null;
let told = new Set();

function show(title, text) {
  const box = document.createElement("div");
  box.className = title ? "say notification" : "say";
  if (title)
    box.append(Object.assign(document.createElement("strong"), { textContent: title.slice(0, 100) }));
  box.append(Object.assign(document.createElement("span"), { textContent: text.slice(0, 300) }));
  says.append(box);
  while (says.children.length > 3) says.firstChild.remove();
  setTimeout(() => box.remove(), 6000);
}

function start() {
  told = new Set();
  says.replaceChildren();
  frame?.remove();
  frame = document.createElement("iframe");
  frame.title = holder.dataset.name;
  // no allow-same-origin, ever: it has no address of its own, so nothing of the website's
  frame.setAttribute("sandbox", "allow-scripts allow-forms allow-modals");
  frame.src = "../files/_try.html";
  holder.append(frame);
}

addEventListener("message", (e) => {
  if (!frame || e.source !== frame.contentWindow || !e.data) return;
  const { ready, note, notify } = e.data;
  if (ready)
    loaded.then(
      (data) => frame.contentWindow.postMessage(data, "*"),
      () => show("", "It couldn't be loaded. Check your connection, then start over."),
    );
  // once each: a page may ask again and again
  else if (typeof note === "string" && !told.has(note) && told.size < 20) {
    told.add(note);
    show("", note);
  } else if (notify) show(String(notify.title || holder.dataset.name), String(notify.text));
});

// installing is for the phone
if (!/Android/i.test(navigator.userAgent)) document.querySelector("#install").hidden = true;
document.querySelector("#again").addEventListener("click", start);
start();
