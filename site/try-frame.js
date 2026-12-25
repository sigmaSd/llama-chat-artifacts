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
    /** Asks the page around for something of the phone's: the line it answers on. */
    const line = (what) => {
      const { port1, port2 } = new MessageChannel();
      parent.postMessage(what, "*", [port2]);
      return port1;
    };
    /** Has the page around do [what] (DOES in try.js), once they say yes. */
    const please = (what, details) =>
      new Promise((ok, no) => {
        line({ do: what, ...details }).onmessage = ({ data }) =>
          data.no ? no(new DOMException(data.no.message, data.no.name)) : ok(data.ok);
      });
    const plain = (o) => JSON.parse(JSON.stringify(o ?? {}));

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
      read_contacts: "Your contacts",
      read_notifications: "Reading your notifications",
      ping: "Pinging",
      web_search: "Searching the web",
      read_page: "Reading websites",
      set_alarm: "Setting an alarm",
    };
    const e = encodeURIComponent;
    const str = (x) => String(x ?? "").trim();
    /** The phone's number in [to]; a contact's name is only known to the app. */
    const number = (to) => (/^\+?[\d*#\s().-]{2,60}$/.test(str(to)) ? str(to).replace(/[\s().-]/g, "") : "");
    const TOOLS = {
      copy_text: (a) => copy(str(a.text)).then(() => "Copied."),
      call: async (a) => {
        if (!number(a.to)) note(`In the app, this calls ${str(a.to) || "a number"}.`);
        else await go(`tel:${e(number(a.to))}`);
        return "Opened the dialer; the user presses call.";
      },
      open_url: async (a) => {
        const url = /^https?:/i.test(str(a.url)) ? str(a.url) : `https://${str(a.url)}`;
        await go(url);
        return `Opened ${url} in the browser.`;
      },
      directions: async (a) => {
        const place = str(a.destination);
        const agent = navigator.userAgent;
        await go(
          /Android/i.test(agent)
            ? `geo:0,0?q=${e(place)}`
            : /iPhone|iPad/i.test(agent)
              ? `https://maps.apple.com/?q=${e(place)}`
              : `https://www.openstreetmap.org/search?query=${e(place)}`,
        );
        return `Opened ${place} in the maps app; the user starts directions there.`;
      },
      draft_message: async (a) => {
        const to = number(a.to);
        if (a.app === "whatsapp") await go(`https://wa.me/${to.replace(/\D/g, "")}?text=${e(str(a.text))}`);
        else
          await go(`sms:${to}${/iPhone|iPad/i.test(navigator.userAgent) ? "?&" : "?"}body=${e(str(a.text))}`);
        return "Opened the draft; the user sends it.";
      },
      draft_email: async (a) => {
        const mails = (x) =>
          str(x)
            .split(/[,;]/)
            .map((m) => m.trim())
            .filter((m) => /^[^\s@]+@[^\s@]+$/.test(m))
            .map(e)
            .join(",");
        const cc = mails(a.cc);
        await go(
          `mailto:${mails(a.to)}?subject=${e(str(a.subject))}&body=${e(str(a.body))}${cc ? `&cc=${cc}` : ""}`,
        );
        return "Opened the draft; the user sends it.";
      },
      get_location: async () => {
        const { coords: c } = await please("locate", {});
        return `Latitude ${c.latitude.toFixed(3)}, longitude ${c.longitude.toFixed(3)} (within about ${Math.round(c.accuracy)} m). Time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}.`;
      },
      flashlight: async (a) => {
        await please("light", { on: !!a.on });
        return `The flashlight is ${a.on ? "on" : "off"}.`;
      },
      add_calendar_event: async (a) => {
        await please("save", { name: `${str(a.title) || "Event"}.ics`, file: event(a) });
        return "Gave the event as a file; the user opens it to add it to their calendar.";
      },
      set_timer: async (a) => {
        const seconds = Number(a.seconds);
        if (!(seconds > 0)) throw new Error("seconds must be a number over 0");
        ring({ at: Date.now() + seconds * 1000, text: str(a.label) || "Time's up" });
        note("Here, its timers and reminders show only while this page is open.");
        return "Timer started.";
      },
      remind: async (a) => {
        const given = Array.isArray(a.reminders) && a.reminders.length ? a.reminders : [a];
        const more = given.map((x) => ({
          at: +new Date(x.at),
          text: str(x.text),
          ring: !!(x.alarm ?? a.alarm),
        }));
        if (more.some((x) => !(x.at > 0))) throw new Error("at must be a time, as YYYY-MM-DDTHH:MM");
        remind([...reminders, ...more]);
        return `Set ${more.length} reminder${more.length > 1 ? "s" : ""}.`;
      },
      calculate: async (a) => {
        // oxlint-disable-next-line no-eval -- it's the tool: the page's own script, in its own frame
        const value = (0, eval)(String(a.code ?? ""));
        return typeof value === "string" ? value : (JSON.stringify(value) ?? String(value));
      },
    };
    const tool = async (called, args) => {
      // (as in the app, what it's given are plain values)
      if (Object.hasOwn(TOOLS, called)) return TOOLS[called](plain(args));
      return no(DATA[called] ?? "This");
    };
    /** An event as a calendar's file, in the time of where it's opened. */
    const event = (a) => {
      const time = (t) => {
        const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d))?/.exec(str(t));
        return m && { day: m[1] + m[2] + m[3], clock: m[4] ? `T${m[4]}${m[5]}00` : "" };
      };
      const start = time(a.start);
      if (!start) throw new Error("start must be a time, as YYYY-MM-DDTHH:MM");
      const end = time(a.end);
      const at = (key, t) => `${key}${t.clock ? "" : ";VALUE=DATE"}:${t.day}${t.clock}`;
      const text = (key, x) =>
        str(x)
          ? [
              `${key}:${str(x)
                .replace(/[\\;,]/g, "\\$&")
                .replace(/\r?\n/g, "\\n")}`,
            ]
          : [];
      const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Llama Chat//Artifacts//EN",
        "BEGIN:VEVENT",
        `UID:${crypto.randomUUID()}`,
        `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`,
        at("DTSTART", start),
        ...(end ? [at("DTEND", end)] : start.clock ? ["DURATION:PT1H"] : []),
        ...text("SUMMARY", a.title),
        ...text("LOCATION", a.location),
        ...text("DESCRIPTION", a.notes),
        "END:VEVENT",
        "END:VCALENDAR",
      ];
      return new Blob([`${lines.join("\r\n")}\r\n`], { type: "text/calendar" });
    };
    /** Opens an address outside: a website, the dialer, a message to write, a map. */
    const go = async (to) => {
      const url = new URL(to, here).href;
      // (its pages aren't on the website: src/try.ts)
      if (url.startsWith(here)) return no("Going to its other pages");
      await please("open", { url });
    };
    /** Gives them a file the page made. */
    const save = async (href, called) => {
      const file = await self.fetch(href).then((x) => x.blob());
      await please("save", { name: called || "file", file });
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
    let rings = [];
    const [soon, never] = [self.setTimeout.bind(self), self.clearTimeout.bind(self)];
    const ring = (what) => {
      const wait = what.at - Date.now();
      return wait >= 0 && wait < 2 ** 31 ? soon(() => notify(name, what.text), wait) : 0;
    };
    /** Its reminders from now on, each said when its time comes, while the page is open. */
    const remind = (list) => {
      for (const t of rings) never(t);
      reminders = list;
      rings = list.map(ring);
      if (list.length)
        later("In the app, its reminders ring on your phone. Here, they show while this page is open.");
    };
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
      fetch: () => no("Reaching devices on your network"),
      notify,
      unlock: () => (note("On the phone, this asks for your fingerprint."), Promise.resolve(true)),
      hidden: false,
      onWake: () => {},
      onShare: () => {},
      wake: { daily: wake, weekly: wake, status: () => null },
      reminders: {
        list: () => reminders,
        replace: (l) => {
          remind(
            (l ?? []).map((r) => ({
              at: +new Date(r.at),
              text: String(r.text ?? ""),
              ring: !!(r.ring || r.alarm),
            })),
          );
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
    // --- the camera and the microphone: no browser gives them to a frame without an address. The page around opens
    // them, once they say yes, and hands them over: pictures, drawn here one by one on a canvas, and sound, played
    // into a stream. The artifact gets those streams' tracks, which answer for the real ones.
    const listening = async (sound) => {
      const audio = new AudioContext({ sampleRate: sound.rate });
      // (it may only start once they've touched the artifact)
      const wake = () => void audio.resume();
      for (const type of ["pointerup", "keydown"]) addEventListener(type, wake, true);
      wake();
      await audio.audioWorklet.addModule(new URL("../../../try-sound.js", here).href);
      const speak = new AudioWorkletNode(audio, "speak", { numberOfInputs: 0, outputChannelCount: [1] });
      speak.port.postMessage({ line: sound.line }, [sound.line]);
      const out = new MediaStreamAudioDestinationNode(audio, { channelCount: 1 });
      speak.connect(out);
      const off = () => {
        for (const type of ["pointerup", "keydown"]) removeEventListener(type, wake, true);
        void audio.close();
      };
      return { track: out.stream.getAudioTracks()[0], off };
    };
    const devices = async (want) => {
      const port = line({ devices: want });
      const canvas = document.createElement("canvas");
      const pen = canvas.getContext("2d");
      const draw = (picture) => {
        if (canvas.width !== picture.width) canvas.width = picture.width;
        if (canvas.height !== picture.height) canvas.height = picture.height;
        pen.drawImage(picture, 0, 0);
        picture.close();
        port.postMessage({ next: true });
      };
      const asked = [];
      const ended = {};
      let opened = null;
      // (a camera is open once there's a picture)
      await new Promise((ok, no) => {
        port.onmessage = ({ data }) => {
          if (data.no) (asked.shift()?.no ?? no)(new DOMException(data.no.message, data.no.name));
          else if (data.now) asked.shift()?.ok(data.now);
          else if (data.open) {
            opened = data.open;
            if (!opened.video) ok();
          } else if (data.picture) {
            draw(data.picture);
            ok();
          } else if (data.ended) ended[data.ended]?.();
        };
      });
      const tracks = [];
      const give = (kind, track, off) => {
        const { label, can } = opened[kind];
        let { now } = opened[kind];
        const stop = () => {
          MediaStreamTrack.prototype.stop.call(track);
          off?.();
        };
        ended[kind] = () => {
          stop();
          track.dispatchEvent(new Event("ended"));
        };
        define(track, "stop", () => {
          if (track.readyState === "ended") return;
          port.postMessage({ stop: kind });
          stop();
        });
        define(track, "getCapabilities", () => plain(can));
        define(track, "getSettings", () => plain(now));
        define(track, "applyConstraints", (c) =>
          new Promise((ok, no) => {
            asked.push({ ok, no });
            port.postMessage({ apply: kind, to: plain(c) });
          }).then((is) => void (now = is)),
        );
        Object.defineProperty(track, "label", { value: label });
        tracks.push(track);
      };
      if (opened.audio)
        try {
          const { track, off } = await listening(opened.audio.sound);
          give("audio", track, off);
        } catch (e) {
          for (const kind of ["audio", "video"]) port.postMessage({ stop: kind });
          throw e;
        }
      if (opened.video) give("video", canvas.captureStream().getVideoTracks()[0]);
      return new MediaStream(tracks);
    };
    if (navigator.mediaDevices) {
      define(navigator.mediaDevices, "getUserMedia", (want) => {
        const kinds = ["audio", "video"].filter((k) => want?.[k]);
        if (!kinds.length) return Promise.reject(new TypeError("Neither audio nor video is asked for"));
        return devices(Object.fromEntries(kinds.map((k) => [k, want[k] === true ? {} : plain(want[k])])));
      });
      define(navigator.mediaDevices, "enumerateDevices", () =>
        Promise.resolve(
          ["audioinput", "videoinput"].map((kind) => ({ kind, deviceId: "", groupId: "", label: "" })),
        ),
      );
    }

    // --- where they are
    const denied = (e) => ({
      code: e.name === "NotAllowedError" ? 1 : e.name === "TimeoutError" ? 3 : 2,
      message: e.message,
      PERMISSION_DENIED: 1,
      POSITION_UNAVAILABLE: 2,
      TIMEOUT: 3,
    });
    const watches = new Map();
    let lastWatch = 0;
    define(navigator, "geolocation", {
      getCurrentPosition: (ok, no, options) =>
        void please("locate", { options: plain(options) }).then(ok, (e) => no?.(denied(e))),
      watchPosition(ok, no, options) {
        const port = line({ do: "locate", watch: true, options: plain(options) });
        port.onmessage = ({ data }) => (data.no ? no?.(denied(data.no)) : ok(data.ok));
        watches.set(++lastWatch, port);
        return lastWatch;
      },
      clearWatch(id) {
        watches.get(id)?.postMessage({ stop: true });
        watches.delete(id);
      },
    });

    // --- what else a browser has, and refuses a frame without an address
    if (navigator.clipboard) define(navigator.clipboard, "writeText", (text) => copy(String(text)));
    define(navigator, "canShare", (what) => !!what && !what.files?.length);
    define(navigator, "share", (what) => {
      const { title = "", text = "", url = "" } = what ?? {};
      if (what?.files?.length) return Promise.reject(new TypeError("Files can't be shared here"));
      return please("share", { title: String(title), text: String(text), url: String(url) });
    });
    if (navigator.permissions) {
      const real = navigator.permissions.query.bind(navigator.permissions);
      const asks = {
        camera: "prompt",
        microphone: "prompt",
        geolocation: "prompt",
        notifications: "granted",
      };
      define(navigator.permissions, "query", (what) =>
        Object.hasOwn(asks, what?.name)
          ? Promise.resolve(
              Object.assign(new EventTarget(), { name: what.name, state: asks[what.name], onchange: null }),
            )
          : real(what),
      );
    }
    define(self, "open", (url) => {
      if (url) go(String(url)).catch(() => {});
      return null;
    });
    // a link made only to be clicked, never put on the page: the listener below wouldn't hear of it
    const follow = (a) => {
      if (a.hasAttribute("download"))
        return void save(a.href, a.download).catch(
          (e) => e.name === "NotAllowedError" || note("The file couldn't be saved."),
        );
      go(a.href).catch(() => {});
    };
    const link = HTMLAnchorElement.prototype;
    // oxlint-disable-next-line typescript/unbound-method -- called with the link as this
    const { click, dispatchEvent: dispatch } = link;
    define(link, "click", function () {
      return this.isConnected || !this.href ? click.call(this) : follow(this);
    });
    define(link, "dispatchEvent", function (event) {
      if (this.isConnected || !this.href || event.type !== "click") return dispatch.call(this, event);
      follow(this);
      return true;
    });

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
        if (!a || a.getAttribute("href").startsWith("#") || a.protocol === "javascript:") return;
        // the frame would be left with nothing in it
        e.preventDefault();
        follow(a);
      },
      true,
    );
    document.write(scrub(html));
    document.close();
    if (!document.title) document.title = name;
  }
})();
