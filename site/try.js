// The page around an artifact being tried (src/try.ts): fetches it, hands it to its frame, and shows what it says:
// notifications, and what only works in the app. Its words are only ever shown as text.
// It also does for it what a frame without an address can't, each time after asking: the camera, the microphone,
// the location, opening links and other apps, saving files.
// The browser remembers a yes to those for the whole website, so the question that counts is the one here.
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

// --- what's asked before the artifact gets it
const name = holder.dataset.name;
const phone = /Android|iPhone|iPad/i.exec(navigator.userAgent)?.[0] ?? "";
let asking = Promise.resolve();
let answer = null;
let refused = 0;
const refusal = () => new DOMException("The user said no.", "NotAllowedError");

/**
 * Asks for a yes, one question at a time. [link]: where the yes leads, as a link's properties; [act]: what's done
 * as it's tapped (what a browser only does then).
 */
function ask({ title, text, yes, link, act }) {
  const from = frame;
  const next = asking.then(
    () =>
      new Promise((ok) => {
        // (asked again and again, it could wear a no down)
        if (from !== frame || refused >= 3) return ok(false);
        const box = document.createElement("dialog");
        box.className = "ask";
        const since = Date.now();
        const button = (label, value, to) => {
          const b = Object.assign(document.createElement(to ? "a" : "button"), { textContent: label }, to);
          b.addEventListener("click", (e) => {
            // a tap meant for the artifact, as the question came up under it
            if (Date.now() - since < 500) return e.preventDefault();
            if (value) act?.();
            answer(value);
          });
          return b;
        };
        const buttons = document.createElement("p");
        buttons.append(button("Not now", false), button(yes, true, link));
        buttons.lastChild.className = "button";
        box.append(
          Object.assign(document.createElement("h2"), { textContent: title }),
          Object.assign(document.createElement("p"), { textContent: text }),
          buttons,
        );
        answer = (value) => {
          answer = null;
          box.remove();
          refused = value ? 0 : refused + 1;
          if (refused === 3) show("", "It won't ask for anything more. Start over to let it.");
          ok(value);
        };
        box.addEventListener("close", () => answer?.(false));
        document.body.append(box);
        box.showModal();
      }),
  );
  asking = next;
  return next;
}

// --- the camera and the microphone, opened here and handed to the frame: pictures one by one, and sound from one
// audio thread to the other (site/try-frame.js, site/try-sound.js)
const running = new Set();
const NAMES = { video: "camera", audio: "microphone" };
const GIVES = {
  video: "sees what the camera shows",
  audio: "hears what the microphone does",
  place: "sees where you are",
};
const allowed = new Set();
const KEYS = {
  video:
    "facingMode width height frameRate aspectRatio torch zoom focusMode focusDistance exposureCompensation".split(
      " ",
    ),
  audio: "echoCancellation noiseSuppression autoGainControl".split(" "),
};
/** What it may ask of the camera or the microphone: not which one, by a name that would tell them apart. */
const wanted = (kind, o) => {
  const only = (x) => Object.fromEntries(Object.entries(x ?? {}).filter(([k]) => KEYS[kind].includes(k)));
  return { ...only(o), ...(Array.isArray(o?.advanced) ? { advanced: o.advanced.map(only) } : {}) };
};
const known = (o) => {
  const rest = { ...o };
  delete rest.deviceId;
  delete rest.groupId;
  return rest;
};

/** Whether it may have [kinds] (GIVES), asked for those it hasn't a yes for. */
async function may(kinds) {
  const more = kinds.filter((k) => !allowed.has(k));
  if (!more.length) return true;
  const title = more.includes("place")
    ? `Let ${name} see your location?`
    : `Let ${name} use the ${more.map((k) => NAMES[k]).join(" and ")}?`;
  const text = `Someone else made this app: it ${more.map((k) => GIVES[k]).join(" and ")} until you start over or leave this page.`;
  if (!(await ask({ title, text, yes: "Allow" }))) return false;
  for (const k of more) allowed.add(k);
  return true;
}

async function devices(want, port) {
  const from = frame;
  const no = (e) => port.postMessage({ no: { name: e.name, message: e.message } });
  const kinds = ["video", "audio"].filter((k) => want[k]);
  if (!kinds.length) return no(new TypeError("Neither audio nor video is asked for"));
  const yes = await may(kinds);
  if (from !== frame) return;
  if (!yes) return no(refusal());
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(
      Object.fromEntries(kinds.map((k) => [k, wanted(k, want[k])])),
    );
  } catch (e) {
    return no(e);
  }
  const offs = {};
  const all = () => {
    for (const off of Object.values(offs)) off();
    for (const t of stream.getTracks()) t.stop();
    running.delete(all);
  };
  running.add(all);
  if (from !== frame) return all();
  const told = {};
  const tracks = {};
  let send = null;
  try {
    for (const track of stream.getTracks()) {
      const kind = track.kind;
      tracks[kind] = track;
      const how = await (kind === "video" ? watch(track, port) : listen(track));
      if (kind === "video") await lights(track);
      told[kind] = {
        label: kind === "video" ? "Camera" : "Microphone",
        can: known(track.getCapabilities?.()),
        now: known(track.getSettings()),
      };
      send ??= how.send;
      told[kind].sound = how.sound;
      offs[kind] = () => {
        delete offs[kind];
        track.stop();
        how.off();
        if (!Object.keys(offs).length) running.delete(all);
      };
      track.addEventListener("ended", () => {
        offs[kind]?.();
        port.postMessage({ ended: kind });
      });
    }
  } catch (e) {
    all();
    return no(e);
  }
  if (from !== frame) return all();
  port.onmessage = async ({ data }) => {
    if (Object.hasOwn(offs, data?.stop)) offs[data.stop]();
    else if (data?.next) await send?.();
    else if (Object.hasOwn(tracks, data?.apply))
      try {
        const track = tracks[data.apply];
        await track.applyConstraints(wanted(data.apply, data.to));
        port.postMessage({ now: known(track.getSettings()) });
      } catch (e) {
        no(e);
      }
  };
  port.postMessage({ open: told }, told.audio ? [told.audio.sound.line] : []);
  await send?.();
}

/**
 * Whether the camera has a light. A phone's browser may know a moment after it opened, and pages ask only once: the
 * back camera is given that moment.
 */
async function lights(track) {
  const has = () => !!track.getCapabilities?.().torch;
  if (phone && track.getSettings().facingMode !== "user")
    for (let i = 0; i < 12 && !has(); i++) await new Promise((ok) => setTimeout(ok, 50));
  return has();
}

/** The camera's pictures, each sent once the frame has drawn the last one and there's another. */
async function watch(track, port) {
  let on = true;
  const video = document.createElement("video");
  Object.assign(video, { muted: true, playsInline: true, srcObject: new MediaStream([track]) });
  await video.play();
  const send = async () => {
    await new Promise((ok) => {
      video.requestVideoFrameCallback?.(ok);
      setTimeout(ok, video.requestVideoFrameCallback ? 250 : 40);
    });
    if (!on) return;
    try {
      const picture = await createImageBitmap(video);
      port.postMessage({ picture }, [picture]);
    } catch {
      if (on) setTimeout(send, 100); // no picture yet
    }
  };
  const off = () => {
    on = false;
    video.srcObject = null;
  };
  return { send, off };
}

/** The microphone's sound, and the line it comes on. */
async function listen(track) {
  const audio = new AudioContext();
  const off = () => void audio.close();
  try {
    await audio.audioWorklet.addModule("../../../try-sound.js");
    const { port1, port2 } = new MessageChannel();
    const node = new AudioWorkletNode(audio, "listen", { channelCount: 1, channelCountMode: "explicit" });
    node.port.postMessage({ line: port1 }, [port1]);
    // (what isn't on its way out isn't listened to; it says nothing there)
    audio
      .createMediaStreamSource(new MediaStream([track]))
      .connect(node)
      .connect(audio.destination);
    void audio.resume();
    return { off, sound: { line: port2, rate: audio.sampleRate } };
  } catch (e) {
    off();
    throw e;
  }
}

// --- what the artifact has done here (please() in site/try-frame.js)
const cut = (text, max) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Opens an address: a website in a tab of its own, or the phone's app for it, with nothing sent or called yet. */
async function visit(url) {
  const { protocol, host, pathname, search } = new URL(url);
  let what = pathname;
  try {
    what = decodeURIComponent(pathname);
  } catch {
    /* shown as it is */
  }
  const theirs = (key) => new URLSearchParams(search).get(key) ?? "";
  const by = `${name} asks for this.`;
  if (protocol === "tel:") {
    if (!/^\+?[\d*#]{2,60}$/.test(what)) throw new Error("That isn't a phone number");
    if (!phone) return show("", `In the app, this calls ${what}.`);
    if (phone !== "Android" && /[*#]/.test(what))
      throw new Error("iPhones don't open codes with * or # from a website.");
  }
  if (!phone && (protocol === "sms:" || protocol === "geo:"))
    return show(
      "",
      protocol === "sms:"
        ? `In the app, this writes a message: ${theirs("body")}`
        : `In the app, this opens a map.`,
    );
  const to = { href: url };
  const asked = {
    "tel:": {
      title: `Call ${what}?`,
      text: `${by} It opens your phone's dialer, where you press call.`,
      yes: "Open the dialer",
    },
    "sms:": {
      title: "Write a message?",
      text: `${by} It opens your messages, where you send it: “${cut(theirs("body") || what, 300)}”`,
      yes: "Open messages",
    },
    "mailto:": {
      title: `Write an email${what ? ` to ${cut(what, 80)}` : ""}?`,
      text: `${by} It opens your email app, where you send it: “${cut([theirs("subject"), theirs("body")].filter(Boolean).join(": "), 300)}”`,
      yes: "Open email",
    },
    "geo:": {
      title: "Open the map?",
      text: `${by} It shows ${cut(theirs("q") || what, 200)}.`,
      yes: "Open the map",
    },
    "https:": { title: `Open ${cut(host, 80)}?`, text: `${by} The address: ${cut(url, 300)}`, yes: "Open" },
  };
  asked["http:"] = asked["https:"];
  if (!Object.hasOwn(asked, protocol)) throw new Error("This kind of address can't be opened here");
  if (protocol.startsWith("http")) Object.assign(to, { target: "_blank", rel: "noopener noreferrer" });
  if (!(await ask({ ...asked[protocol], link: to }))) throw refusal();
}

/** Types a file may keep: opened at this address, any other could run as the website's. */
const FILES =
  /^(?:image\/(?:png|jpeg|webp|gif)|(?:audio|video)\/[\w.+-]+|text\/(?:plain|csv|calendar)|application\/(?:json|pdf|zip))$/;

async function save({ name: called, file }) {
  if (!(file instanceof Blob)) throw new TypeError("Not a file");
  const type = file.type.split(";")[0].trim();
  const as =
    String(called)
      // oxlint-disable-next-line no-control-regex
      .replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/g, " ")
      .trim()
      .slice(-80) || "file";
  const size =
    file.size < 1000
      ? `${file.size} bytes`
      : file.size < 1e6
        ? `${Math.round(file.size / 1000)} KB`
        : `${(file.size / 1e6).toFixed(1)} MB`;
  const href = URL.createObjectURL(
    new Blob([file], { type: FILES.test(type) ? type : "application/octet-stream" }),
  );
  setTimeout(() => URL.revokeObjectURL(href), 10 * 60_000);
  if (
    !(await ask({
      title: `Save ${as}?`,
      text: `${name} made this file (${size}).`,
      yes: "Save",
      link: { href, download: as },
    }))
  )
    throw refusal();
}

async function share({ title, text, url }) {
  if (!navigator.share) throw new DOMException("This browser can't share", "NotSupportedError");
  const what = Object.fromEntries(Object.entries({ title, text, url }).filter(([, v]) => v));
  const sent = [];
  const act = () => sent.push(navigator.share(what));
  const yes = await ask({
    title: "Share this?",
    text: cut(Object.values(what).join(" · "), 300),
    yes: "Share",
    act,
  });
  if (!yes) throw new DOMException("The user said no.", "AbortError");
  await Promise.all(sent);
}

async function locate({ watch, options }, port) {
  if (!navigator.geolocation) throw new Error("There's no location here");
  const from = frame;
  if (!(await may(["place"]))) throw refusal();
  const o = {
    enableHighAccuracy: !!options?.enableHighAccuracy,
    timeout: Number(options?.timeout) || 30_000,
    maximumAge: Number(options?.maximumAge) || 0,
  };
  const told = (p) => {
    const coords = {};
    for (const k of ["latitude", "longitude", "accuracy", "altitude", "altitudeAccuracy", "heading", "speed"])
      coords[k] = p.coords[k];
    return { coords, timestamp: p.timestamp };
  };
  const failed = (e) =>
    new DOMException(
      e.message || "No location",
      ["", "NotAllowedError", "NotFoundError", "TimeoutError"][e.code],
    );
  if (!watch)
    return new Promise((ok, no) =>
      navigator.geolocation.getCurrentPosition(
        (p) => ok(told(p)),
        (e) => no(failed(e)),
        o,
      ),
    );
  if (from !== frame) return;
  const id = navigator.geolocation.watchPosition(
    (p) => port.postMessage({ ok: told(p) }),
    (e) => port.postMessage({ no: { name: failed(e).name, message: e.message } }),
    o,
  );
  const off = () => {
    navigator.geolocation.clearWatch(id);
    running.delete(off);
  };
  running.add(off);
  port.onmessage = off;
  return WATCHING;
}
/** It answers by itself, again and again. */
const WATCHING = Symbol("watching");

/** The flashlight: the camera's own. */
let lit = null;
async function light({ on }) {
  if (!on) return lit?.();
  if (lit) return;
  if (!phone) throw new Error("There's no flashlight here");
  const from = frame;
  if (!(await may(["video"]))) throw refusal();
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
  const off = () => {
    for (const t of stream.getTracks()) t.stop();
    running.delete(off);
    lit = null;
  };
  running.add(off);
  lit = off;
  const [track] = stream.getVideoTracks();
  if (!(await lights(track)) || from !== frame) {
    off();
    throw new Error("This browser can't turn the flashlight on");
  }
  await track.applyConstraints({ advanced: [{ torch: true }] });
}

const DOES = { open: ({ url }) => visit(String(url)), save, share, locate, light };

async function please(what, port) {
  try {
    const ok = await DOES[what.do](what, port);
    if (ok !== WATCHING) port.postMessage({ ok: ok ?? null });
  } catch (e) {
    port.postMessage({ no: { name: e.name, message: e.message } });
  }
}

function start() {
  for (const off of running) off();
  answer?.(false);
  allowed.clear();
  refused = 0;
  told = new Set();
  says.replaceChildren();
  frame?.remove();
  frame = document.createElement("iframe");
  frame.title = name;
  // no allow-same-origin, ever: it has no address of its own, so nothing of the website's
  frame.setAttribute(
    "sandbox",
    "allow-scripts allow-forms allow-modals allow-pointer-lock allow-orientation-lock",
  );
  // (autoplay: the microphone's sound comes through its own audio)
  frame.allow = "autoplay; fullscreen; screen-wake-lock; accelerometer; gyroscope; magnetometer; gamepad";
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
  } else if (notify) show(String(notify.title || name), String(notify.text));
  else if (e.data.devices && e.ports[0]) void devices(e.data.devices, e.ports[0]);
  else if (Object.hasOwn(DOES, e.data.do ?? "") && e.ports[0]) void please(e.data, e.ports[0]);
});

// installing is for the phone
if (!/Android/i.test(navigator.userAgent)) document.querySelector("#install").hidden = true;
document.querySelector("#again").addEventListener("click", start);
start();
