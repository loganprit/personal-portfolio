// Repository guardrails that replaced prose formerly in AGENTS.md, CONTEXT.md,
// PRODUCT.md, and DESIGN.md. Run with: bun tools/tests/guardrails.test.ts
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { education } from "../../src/data/education.ts";
import { personal } from "../../src/data/personal.ts";

const root = new URL("../../", import.meta.url).pathname;
const read = (path: string) => readFileSync(join(root, path), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

const sources = sourceFiles("src").filter(
  (path) => path !== "src/routeTree.gen.ts",
);

// Bun is the only package manager; another lockfile means someone substituted one.
assert(existsSync(join(root, "bun.lock")), "bun.lock is missing");
for (const lockfile of ["package-lock.json", "yarn.lock", "pnpm-lock.yaml"]) {
  assert(
    !existsSync(join(root, lockfile)),
    `${lockfile} found: install dependencies with Bun only`,
  );
}

// React and TanStack stay on exact versions (see docs/performance-security-audit.md).
const { dependencies } = JSON.parse(read("package.json"));
for (const name of [
  "@tanstack/react-router",
  "@tanstack/react-start",
  "react",
  "react-dom",
]) {
  assert.match(
    dependencies[name],
    /^\d+\.\d+\.\d+$/,
    `${name} must be pinned to an exact version`,
  );
}

// Resume links go through /api/resume, which redirects to the hosted PDF.
assert.equal(personal.resumeUrl, "/api/resume");
for (const path of sources) {
  if (path === "src/routes/api/resume.ts") continue;
  assert(
    !read(path).includes("resume.pdf"),
    `${path} links resume.pdf directly; use personal.resumeUrl (/api/resume)`,
  );
}

// Theme boot: the pre-hydration script must run in <head> before HeadContent,
// and <html> must suppress the hydration warning the script's class causes.
const rootRoute = read("src/routes/__root.tsx");
const htmlTag = rootRoute.match(/<html\b[^>]*>/)?.[0] ?? "";
assert(
  htmlTag.includes("suppressHydrationWarning"),
  "<html> in __root.tsx lost suppressHydrationWarning",
);
const bootScript = rootRoute.indexOf("__html: themeScript");
const headContent = rootRoute.indexOf("<HeadContent");
assert(
  bootScript > rootRoute.indexOf("<head>") && bootScript < headContent,
  "themeScript must be inlined in <head> before <HeadContent /> to avoid a theme flash",
);

// Fixed identity and canonical profiles.
assert.equal(personal.name, "Logan Pritchett");
assert.equal(personal.email, "contact@loganpritchett.me");
assert.deepEqual(
  Object.fromEntries(personal.socials.map(({ name, url }) => [name, url])),
  {
    GitHub: "https://github.com/loganprit",
    LinkedIn: "https://www.linkedin.com/in/logan-pritchett/",
    Email: "mailto:contact@loganpritchett.me",
  },
);
assert(read("src/routes/index.tsx").includes('"https://loganpritchett.me/"'));

// Logan studied chemical engineering at UL Lafayette through December 2022 but
// did not complete a degree. Label it "Chemical Engineering", never as a degree.
const lafayette = education.find(({ institution }) =>
  institution.includes("Lafayette"),
);
assert.equal(lafayette?.degree, "Chemical Engineering");
assert.equal(lafayette?.field, undefined);
for (const path of [...sources, "README.md"]) {
  assert.doesNotMatch(
    read(path),
    /\bB\.?\s?S\.?\b|bachelor|chemical engineering degree|degree in chemical/i,
    `${path} describes the chemical engineering studies as a degree`,
  );
}

console.log(`Guardrail checks pass (${sources.length} source files).`);
