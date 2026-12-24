// The toolchain, through Vite+ (`vp`): only for working on the gallery itself, never where a submission is
// handled.
//   vp lint    lint and type-check
//   vp test    the tests (Vitest), tests/*.test.ts
//   vp check   format, lint and type-check: at commit (.vite-hooks/pre-commit)
// The website is written by tools/build.ts, with no bundler.

import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    printWidth: 110,
    ignorePatterns: ["artifacts/**", "skills/**", "dist/**", "pnpm-lock.yaml", "*.md"],
  },
  lint: {
    // people's artifacts are published as they sent them
    ignorePatterns: ["artifacts/**", "skills/**", "dist/**"],
    options: { typeAware: true, typeCheck: true },
    rules: {
      // deliberate here: untyped input (JSON) is cleaned with String(x ?? "")
      "typescript/no-base-to-string": "off",
      "typescript/restrict-template-expressions": "off",
      // deliberate here: [...text] walks code points
      "typescript/no-misused-spread": "off",
    },
  },
  staged: { "*": "vp check --fix" },
  test: { include: ["tests/*.test.ts"] },
});
