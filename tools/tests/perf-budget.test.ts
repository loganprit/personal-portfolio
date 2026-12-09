// Regression tests for the deterministic performance budget parser and checks.
// Run with: bun tools/tests/perf-budget.test.ts
import assert from "node:assert/strict";
import {
  auditDocument,
  auditVercelHeaders,
  extractHeroStaggerStartOpacity,
  parseCssAnimationDelaysMs,
} from "../check-perf-budget.mjs";

const GOOD_CSS = `
@font-face{font-family:"Space Grotesk";src:url(/assets/space.woff2)format("woff2")}
@font-face{font-family:"Courier Prime";src:url(/assets/courier.woff2)format("woff2")}
@media screen and (prefers-reduced-motion: no-preference){
  .manual-copy>*,.manual-portrait{animation:hero-stagger .42s cubic-bezier(.22,.8,.25,1) both}
  .manual-copy>:nth-child(2){animation-delay:40ms}
  .manual-copy>:nth-child(6){animation-delay:.2s}
}
@keyframes hero-stagger{from{opacity:.001;transform:translateY(12px)}to{opacity:1;transform:none}}
`;

const GOOD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <link rel="preload" as="image" imageSrcSet="/images/profile-280.webp 280w, /images/profile-560.webp 560w" fetchPriority="high" />
  <link rel="modulepreload" href="/assets/index.js" />
  <link rel="preload" href="/assets/space.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
  <link rel="preload" href="/assets/courier.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
  <style id="app-styles">${GOOD_CSS}</style>
</head>
<body>
  <img src="/images/profile-560.webp" srcset="/images/profile-280.webp 280w, /images/profile-560.webp 560w" width="560" height="560" fetchpriority="high" />
  <img src="/logos/floqast.webp" width="53" height="53" loading="lazy" />
  <script type="module" async src="/assets/index.js"></script>
</body>
</html>`;

const GOOD_HEADERS = {
  "cache-control":
    "public, max-age=0, s-maxage=31536000, stale-while-revalidate=86400",
  link: '</assets/space.woff2>; rel=preload; as=font; type="font/woff2"; crossorigin',
};

const FILES = new Map<string, Buffer>([
  ["/assets/index.js", Buffer.from("console.log('ok');")],
  ["/assets/space.woff2", Buffer.alloc(18 * 1024)],
  ["/assets/courier.woff2", Buffer.alloc(16 * 1024)],
  ["/images/profile-280.webp", Buffer.alloc(7 * 1024)],
  ["/images/profile-560.webp", Buffer.alloc(18 * 1024)],
  ["/logos/floqast.webp", Buffer.alloc(2 * 1024)],
]);

const readFile = (assetPath: string) => FILES.get(assetPath) ?? null;

// Baseline valid fixture must pass completely.
assert.deepEqual(
  auditDocument({
    html: GOOD_HTML,
    headers: GOOD_HEADERS,
    readPublicFile: readFile,
  }).failures,
  [],
);

// CSS helper parsers
assert.deepEqual(parseCssAnimationDelaysMs(GOOD_CSS), [40, 200]);
assert.equal(extractHeroStaggerStartOpacity(GOOD_CSS), 0.001);

// Regression: render-blocking stylesheet added
{
  const html = GOOD_HTML.replace(
    "</head>",
    '<link rel="stylesheet" href="/assets/globals.css" /></head>',
  );
  const { failures } = auditDocument({
    html,
    headers: GOOD_HEADERS,
    readPublicFile: readFile,
  });
  assert(
    failures.some((msg) => msg.includes("External stylesheets")),
    "must flag external stylesheet",
  );
}

// Regression: hero portrait animation delay stalled above 200ms
{
  const html = GOOD_HTML.replace(
    "animation-delay:.2s",
    "animation-delay:450ms",
  );
  const { failures } = auditDocument({
    html,
    headers: GOOD_HEADERS,
    readPublicFile: readFile,
  });
  assert(
    failures.some((msg) => msg.includes("Max CSS animation-delay")),
    "must flag hero animation delay > 200ms",
  );
}

// Regression: hero-stagger opacity: 0 blocks WebKit LCP
{
  const html = GOOD_HTML.replace("opacity:.001", "opacity:0");
  const { failures } = auditDocument({
    html,
    headers: GOOD_HEADERS,
    readPublicFile: readFile,
  });
  assert(
    failures.some((msg) => msg.includes("hero-stagger start opacity")),
    "must flag opacity:0 in hero-stagger",
  );
}

// Regression: PostHog SDK leaked into initial modulepreloaded bundle
{
  const leakyRead = (assetPath: string) =>
    assetPath === "/assets/index.js"
      ? Buffer.from("class PostHogPersistence {}")
      : readFile(assetPath);
  const { failures } = auditDocument({
    html: GOOD_HTML,
    headers: GOOD_HEADERS,
    readPublicFile: leakyRead,
  });
  assert(
    failures.some((msg) => msg.includes("Eager analytics/telemetry SDK")),
    "must flag leaked PostHog SDK in initial bundle",
  );
}

// Regression: deferred streaming fallback returned in HTML
{
  const html = GOOD_HTML.replace(
    "</body>",
    '<section aria-busy="true">Loading...</section></body>',
  );
  const { failures } = auditDocument({
    html,
    headers: GOOD_HEADERS,
    readPublicFile: readFile,
  });
  assert(
    failures.some((msg) => msg.includes("Deferred streaming fallbacks")),
    "must flag streaming fallback markup",
  );
}

// Regression: missing edge Cache-Control s-maxage
{
  const { failures } = auditDocument({
    html: GOOD_HTML,
    headers: {
      ...GOOD_HEADERS,
      "cache-control": "public, max-age=0, must-revalidate",
    },
    readPublicFile: readFile,
  });
  assert(
    failures.some((msg) => msg.includes("HTML Cache-Control")),
    "must flag missing edge s-maxage",
  );
}

// Regression: vercel.json immutable/edge headers
assert.deepEqual(
  auditVercelHeaders({
    headers: [
      {
        source: "/assets/(.*)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/(images|logos)/(.*)",
        headers: [
          {
            key: "Cache-Control",
            value:
              "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=86400",
          },
        ],
      },
    ],
  }).failures,
  [],
);
assert.equal(auditVercelHeaders({ headers: [] }).failures.length, 2);

console.log("Performance budget unit tests pass.");
