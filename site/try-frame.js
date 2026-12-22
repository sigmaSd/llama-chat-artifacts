// Inside the frame that shows an artifact on the website (src/try.ts): takes its page from the one around it
// (try.js), puts the stand-ins for what Llama Chat gives a page (window.llamachat, Files.kt in the app) in place,
// and writes it. Only in a frame without an address of its own: anywhere else, a page given here would run as the
// website's.
"use strict";

(() => {
  if (self.origin !== "null" || parent === self) return;
  const say = (m) => parent.postMessage(m, "*");
  let started = false;
  addEventListener("message", (e) => {
    if (started || e.source !== parent || typeof e.data?.html !== "string") return;
    started = true;
    start(e.data);
  });
  say({ ready: true });

  function start({ name, folder, html, files, sample }) {
    const define = (o, key, value) =>
      Object.defineProperty(o, key, { value, configurable: true, writable: true });
    const note = (text) => say({ note: text });
    // what a page sets up by itself as it opens isn't worth a word: only once they've touched it
    const later = (text) => navigator.userActivation?.hasBeenActive && note(text);
    const inApp = (what) => note(`${what} works in the Llama Chat app.`);

    // --- its storage: in memory (a frame without an address has none, and says so with an error)
    const storage = (start) => {
      const kept = new Map(Object.entries(start));
      const api = {
        getItem: (k) => kept.get(String(k)) ?? null,
        setItem: (k, v) => void kept.set(String(k), String(v)),
        removeItem: (k) => void kept.delete(String(k)),
        clear: () => kept.clear(),
        key: (i) => [...kept.keys()][i] ?? null,
      };
      return new Proxy(api, {
        get: (t, k) => (k === "length" ? kept.size : typeof k === "symbol" || k in t ? t[k] : kept.get(k)),
        set: (_, k, v) => (kept.set(String(k), String(v)), true),
        deleteProperty: (_, k) => (kept.delete(String(k)), true),
        has: (t, k) => k in t || kept.has(k),
        ownKeys: () => [...kept.keys()],
        getOwnPropertyDescriptor: (_, k) =>
          kept.has(k)
            ? { value: kept.get(k), enumerable: true, configurable: true, writable: true }
            : undefined,
      });
    };
    define(self, "localStorage", storage(sample?.storage ?? {}));
    define(self, "sessionStorage", storage({}));
    let cookie = "";
    Object.defineProperty(document, "cookie", {
      get: () => cookie,
      set(v) {
        cookie = String(v);
      },
      configurable: true,
    });

    // --- the day its made-up data was written, so "today" has some; the clock goes on from there
    const day = /^(\d{4})-(\d\d)-(\d\d)$/.exec(sample?.day ?? "");
    if (day) {
      const Real = Date;
      const now = new Real();
      const then = new Real(now);
      then.setFullYear(+day[1], +day[2] - 1, +day[3]);
      const back = now - then;
      const fake = () => Real.now() - back;
      self.Date = new Proxy(Real, {
        construct: (T, args, N) => Reflect.construct(T, args.length ? args : [fake()], N),
        apply: () => new Real(fake()).toString(),
        get: (T, k) => (k === "now" ? fake : Reflect.get(T, k)),
      });
      Real.prototype.constructor = self.Date;
    }

    // --- its files: those it came with, and what it writes, until it's closed
    const mine = new Map(Object.entries({ ...files, ...sample?.files }));
    const at = (path) => {
      const p = String(path).replace(/^(?:\.?\/)+/, "");
      return folder && p.startsWith(`${folder}/`) ? p.slice(folder.length + 1) : p;
    };
    const realFetch = self.fetch.bind(self);
    const here = new URL(".", location.href).href;
    self.fetch = (what, o) => {
      const url = typeof what === "string" || what instanceof URL ? new URL(what, here).href : null;
      const path = url?.startsWith(here)
        ? at(decodeURIComponent(url.slice(here.length).split(/[?#]/)[0]))
        : null;
      if (path !== null && mine.has(path)) return Promise.resolve(new Response(mine.get(path)));
      return realFetch(what, o);
    };

    // --- what only the app has
    const no = (what) => (
      inApp(what),
      Promise.reject(new Error(`${what} works in the Llama Chat app, not here`))
    );
    const DATA = {
      read_calendar: "Your calendar",
      add_calendar_event: "Your calendar",
      read_contacts: "Your contacts",
      read_notifications: "Reading your notifications",
      get_location: "Your location",
      ping: "Pinging",
    };
    const tool = (name, args = {}) => {
      if (name === "copy_text") return copy(String(args.text ?? "")).then(() => "Copied.");
      if (name === "call")
        return (note(`In the app, this calls ${args.to ?? "a number"}.`), Promise.resolve("Done."));
      if (name === "open_url")
        return (note(`In the app, this opens ${args.url ?? "a website"}.`), Promise.resolve("Done."));
      return no(DATA[name] ?? "This");
    };
    const copy = async (text) => {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.cssText = "position:fixed;opacity:0";
      document.body.append(area);
      area.select();
      const done = document.execCommand("copy");
      area.remove();
      if (!done) throw new Error("couldn't copy");
    };
    const notify = (title, text) => (
      say({ notify: { title: String(title ?? ""), text: String(text ?? "") } }),
      true
    );
    let reminders = [];
    const wake = () => (
      later("In the app, it can run by itself at the times it sets."),
      Promise.resolve(true)
    );
    define(self, "llamachat", {
      read: (p) => mine.get(at(p)) ?? null,
      write: (p, t) => (mine.set(at(p), String(t)), true),
      list: () =>
        JSON.stringify(
          [...mine].map(([p, t]) => ({
            path: folder ? `${folder}/${p}` : p,
            size: t.length,
            updated: Date.now(),
          })),
        ),
      remove: (p) => mine.delete(at(p)),
      ask: () => no("Asking the AI"),
      model: () => Promise.resolve(null),
      tool,
      ping: () => no("Pinging"),
      notify,
      unlock: () => (note("On the phone, this asks for your fingerprint."), Promise.resolve(true)),
      hidden: false,
      onWake: () => {},
      wake: { daily: wake, weekly: wake, status: () => null },
      reminders: {
        list: () => reminders,
        replace: (l) => {
          reminders = (l ?? []).map((r) => ({
            at: +new Date(r.at),
            text: String(r.text ?? ""),
            ring: !!(r.ring || r.alarm),
          }));
          if (reminders.length) later("In the app, its reminders ring on your phone.");
          return Promise.resolve(reminders.length);
        },
      },
    });
    define(
      self,
      "Notification",
      Object.assign(
        class {
          constructor(title, o) {
            notify(title, o?.body);
          }
        },
        { permission: "granted", requestPermission: (f) => (f?.("granted"), Promise.resolve("granted")) },
      ),
    );
    if (navigator.mediaDevices)
      define(
        navigator.mediaDevices,
        "getUserMedia",
        () => (
          inApp("The camera and microphone"),
          Promise.reject(new DOMException("Not here", "NotAllowedError"))
        ),
      );
    // (XSLT could write a frame past the policy below)
    for (const k of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "XSLTProcessor"])
      try {
        delete self[k];
      } catch {
        /* not there */
      }

    // --- no frames inside it (framePage in src/try.ts): everything it writes passes here
    const scrub = (text) => String(text).replace(/srcdoc/gi, "data-no");
    self.trustedTypes?.createPolicy("default", {
      createHTML: (text, _, sink) => (/srcdoc/i.test(sink) ? "" : scrub(text)),
      createScript: (text) => text,
      createScriptURL: (url) => url,
    });
    // where the browser has no Trusted Types, the usual ways at least
    Object.defineProperty(HTMLIFrameElement.prototype, "srcdoc", { get: () => "", set() {} });

    document.open(); // (takes the listeners away: ours come after)
    document.addEventListener(
      "click",
      (e) => {
        const a = e.target.closest?.("a[href]");
        if (!a || a.getAttribute("href").startsWith("#") || a.protocol === "javascript:" || a.download)
          return;
        // the frame would be left with nothing in it
        e.preventDefault();
        note(`In the app, this opens ${/^https?:$/.test(a.protocol) ? a.hostname : a.href.slice(0, 80)}.`);
      },
      true,
    );
    document.write(scrub(html));
    document.close();
    if (!document.title) document.title = name;
  }
})();
