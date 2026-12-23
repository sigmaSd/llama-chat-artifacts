// The microphone's sound on its way to an artifact being tried, piece by piece from one audio thread to the other:
// "listen" runs in the page around (try.js), "speak" in the artifact's frame (try-frame.js). Each is first handed its
// end of the line between them.
"use strict";

class Listen extends AudioWorkletProcessor {
  constructor() {
    super();
    this.port.onmessage = ({ data }) => (this.line = data.line);
  }
  process([[sound]]) {
    if (this.line && sound) this.line.postMessage(sound.slice());
    return true;
  }
}

class Speak extends AudioWorkletProcessor {
  constructor() {
    super();
    this.waiting = [];
    this.playing = false;
    this.port.onmessage = ({ data }) => {
      data.line.onmessage = (e) => {
        this.waiting.push(e.data);
        // fell behind (a busy phone): what's said now matters more than what was
        if (this.waiting.length > 0.4 * PIECES)
          this.waiting.splice(0, this.waiting.length - Math.ceil(0.05 * PIECES));
      };
    };
  }
  process(_, [[sound]]) {
    // a little is kept ahead, so an uneven line isn't heard
    if (!this.playing) this.playing = this.waiting.length >= 0.03 * PIECES;
    const next = this.playing ? this.waiting.shift() : null;
    if (next) sound.set(next.length > sound.length ? next.subarray(0, sound.length) : next);
    else this.playing = false;
    return true;
  }
}

/** Pieces in a second. */
const PIECES = sampleRate / 128;
registerProcessor("listen", Listen);
registerProcessor("speak", Speak);
