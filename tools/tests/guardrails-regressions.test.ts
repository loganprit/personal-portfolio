// Regression cases for the copy and profile guardrails: each false positive
// must pass and each bypass must fail.
// Run with: bun tools/tests/guardrails-regressions.test.ts
import assert from "node:assert/strict";
import {
  canonicalSocials,
  guardrailViolations,
  missingSocials,
} from "./guardrails.test.ts";

const clean = [
  // Identifiers, class names, and comments are not copy.
  'export const bs = cn("bs-tight", "px-4");',
  "// Logan did not complete a bachelor's degree; see education.ts.\nexport const a = 1;",
  "/* Old link: /resume.pdf */\nexport const href = personal.resumeUrl;",
  'export const label = "Chemical Engineering";',
  'export const d = "Studied chemical engineering at UL Lafayette through December 2022.";',
  'export const Badge = () => <span className="bs-tight">CSS</span>;',
];
for (const source of clean) {
  assert.deepEqual(guardrailViolations("src/example.tsx", source), [], source);
}

const degreeClaims = [
  'export const label = "B.S. Chemical Engineering";',
  'export const label = "Undergraduate degree (B.Sc.) in Chemical Engineering";',
  'export const label = "BS in Chemical Engineering";',
  'export const label = "BSc, Chemical Engineering";',
  'export const label = "Bachelor of Science";',
  "export const label = `Earned a degree in ${field}`;",
  "export const Line = () => <p>Chemical engineering degree, 2022</p>;",
  'export const d = "Graduated from UL Lafayette in Chemical Engineering in December 2022";',
  "export const Line = () => <p>UL Lafayette graduate, 2022</p>;",
];
for (const source of degreeClaims) {
  assert.deepEqual(
    guardrailViolations("src/example.tsx", source),
    ["src/example.tsx describes the chemical engineering studies as a degree"],
    source,
  );
}

const resumeLinks = [
  'export const href = "/resume.pdf";',
  'export const href = "/Resume.pdf";',
  'export const Link = () => <a href="https://cdn.example/RESUME.PDF">CV</a>;',
  "export const href = `${origin}/resume.pdf`;",
];
for (const source of resumeLinks) {
  assert.deepEqual(
    guardrailViolations("src/example.tsx", source),
    [
      "src/example.tsx links resume.pdf directly; use personal.resumeUrl (/api/resume)",
    ],
    source,
  );
}
assert.deepEqual(
  guardrailViolations(
    "src/example.css",
    '.a { background: url("/Resume.pdf"); }',
  ),
  [
    "src/example.css links resume.pdf directly; use personal.resumeUrl (/api/resume)",
  ],
);
assert.deepEqual(
  guardrailViolations("src/example.css", "/* resume.pdf */ .a { color: red; }"),
  [],
);
assert.deepEqual(
  guardrailViolations(
    "README.md",
    "<!-- B.S. --> Studied chemical engineering.",
  ),
  [],
);
assert.notDeepEqual(
  guardrailViolations("README.md", "Holds a B.S. in Chemical Engineering."),
  [],
);
assert.deepEqual(
  guardrailViolations("src/routes/api/resume.ts", 'const pdf = "/resume.pdf";'),
  [],
);

// Adding a profile is fine; changing or dropping a canonical one is not.
assert.deepEqual(
  missingSocials([
    ...canonicalSocials,
    { name: "Mastodon", url: "https://example.social/@logan" },
  ]),
  [],
);
assert.deepEqual(
  missingSocials(
    canonicalSocials.map((social) =>
      social.name === "LinkedIn"
        ? { ...social, url: "https://www.linkedin.com/in/someone-else/" }
        : social,
    ),
  ).map(({ name }) => name),
  ["LinkedIn"],
);
assert.deepEqual(
  missingSocials(canonicalSocials.filter(({ name }) => name !== "GitHub")).map(
    ({ name }) => name,
  ),
  ["GitHub"],
);

console.log("Guardrail regression cases pass.");
