// Repository guardrails that replaced prose formerly in AGENTS.md, CONTEXT.md,
// PRODUCT.md, and DESIGN.md. Copy checks read string literals and JSX text from
// the parsed source, so comments and identifiers never count.
// Run with: bun tools/tests/guardrails.test.ts
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Visitor, parseSync } from "oxc-parser";
import { education } from "../../src/data/education.ts";
import { personal } from "../../src/data/personal.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

// The text a source file can render or link: string literals, template text,
// and JSX text. CSS keeps its declarations without comments.
export function copyOf(path: string, source: string): string[] {
  if (path.endsWith(".css")) return [source.replace(/\/\*[\s\S]*?\*\//g, "")];
  if (path.endsWith(".md")) return [source.replace(/<!--[\s\S]*?-->/g, "")];
  const { program, errors } = parseSync(path, source);
  assert.equal(errors.length, 0, `${path} failed to parse`);
  const copy: string[] = [];
  new Visitor({
    // Raw source text: string literals keep their quotes, which no check needs.
    Literal: ({ raw }) => void copy.push(raw ?? ""),
    JSXText: ({ value }) => void copy.push(value),
    TemplateElement: ({ value }) => void copy.push(value.raw),
  }).visit(program);
  return copy;
}

// Linking resume.pdf directly, in any case, instead of personal.resumeUrl.
export const directResumeLink = /resume\.pdf/i;

// Describing the chemical engineering studies, or anything else, as a degree.
// Abbreviations are case-sensitive so class names like `bs-tight` stay clear.
export const degreeClaims = [
  /\bbachelor/i,
  /\b(?:undergraduate|engineering|college|university)\s+degree\b/i,
  /\bdegree\s+(?:in|from)\b/i,
  /\bB\.\s?Sc?\b\.?/,
  /\bBSc\b/,
  /\bBS\b(?=\.?,?\s*(?:in\b|of\b|Chem|degree))/,
  // "Graduated from UL Lafayette", "Lafayette graduate", "graduated in chemical engineering".
  /\bgraduat\w*\b[^.\n]{0,80}\b(?:Lafayette|ULL?|chemical engineering)\b/i,
  /\b(?:Lafayette|ULL?|chemical engineering)\b[^.\n]{0,80}\bgraduat/i,
];

export function guardrailViolations(path: string, source: string): string[] {
  const copy = copyOf(path, source).join("\n");
  const violations: string[] = [];
  // The redirect route owns the PDF URL; README.md may describe it.
  const linksResume =
    path.startsWith("src/") && path !== "src/routes/api/resume.ts";
  if (linksResume && directResumeLink.test(copy)) {
    violations.push(
      `${path} links resume.pdf directly; use personal.resumeUrl (/api/resume)`,
    );
  }
  if (degreeClaims.some((claim) => claim.test(copy))) {
    violations.push(
      `${path} describes the chemical engineering studies as a degree`,
    );
  }
  return violations;
}

export const canonicalSocials = [
  { name: "GitHub", url: "https://github.com/loganprit" },
  { name: "LinkedIn", url: "https://www.linkedin.com/in/logan-pritchett/" },
  { name: "Email", url: "mailto:contact@loganpritchett.me" },
];

// Each canonical profile must stay exactly as listed; extra profiles are fine.
export function missingSocials(socials: { name: string; url: string }[]) {
  return canonicalSocials.filter(
    ({ name, url }) =>
      !socials.some((social) => social.name === name && social.url === url),
  );
}

if (import.meta.main) {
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
  // Logan studied chemical engineering at UL Lafayette through December 2022 but
  // did not complete a degree. Label it "Chemical Engineering", never as a degree.
  assert.equal(personal.resumeUrl, "/api/resume");
  const lafayette = education.find(({ institution }) =>
    institution.includes("Lafayette"),
  );
  assert.equal(lafayette?.degree, "Chemical Engineering");
  assert.equal(lafayette?.field, undefined);
  const violations = [...sources, "README.md"].flatMap((path) =>
    guardrailViolations(path, read(path)),
  );
  assert.deepEqual(violations, []);

  // Fixed identity and canonical profiles; more profiles may be added.
  assert.equal(personal.name, "Logan Pritchett");
  assert.equal(personal.email, "contact@loganpritchett.me");
  assert.deepEqual(missingSocials(personal.socials), []);
  const { Route: home } = await import("../../src/routes/index.tsx");
  // SAFETY: the home route's head() reads none of its context argument; if it
  // starts to, the empty object makes this call throw instead of passing.
  const head = await home.options.head?.({} as never);
  const canonical = head?.links?.filter((link) => link?.rel === "canonical");
  assert.deepEqual(
    canonical,
    [{ rel: "canonical", href: "https://loganpritchett.me/" }],
    "the home route's canonical link must be https://loganpritchett.me/",
  );

  console.log(`Guardrail checks pass (${sources.length} source files).`);
}
