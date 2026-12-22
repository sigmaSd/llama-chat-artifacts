# Artifacts for Llama Chat

The gallery of artifacts for [Llama Chat](https://github.com/sigmaSd/llama-chat): small apps people made with
their AI models, to install on an Android phone.

**[Browse the gallery](https://sigmasd.github.io/llama-chat-artifacts/)**

- **Try one**: most run right on the website, in a sealed frame. Nothing you do there is kept.
- **Install one**: open its page on your phone and tap Install. Llama Chat limits it to its own files, and asks
  before it uses a website, your model or anything of your phone.
- **Publish yours**: in Llama Chat, open Artifacts, then its menu, then Publish. Your model writes the
  description and takes the screenshots with made-up data. You check them, and send a .zip in an issue here.
- Each one is checked by a workflow and read by a person before it's published.

To work on the gallery itself: `pnpm install`, then `pnpm exec vp test`. `node tools/build.ts` writes the website
into `dist/`.

MIT license, the artifacts included.
