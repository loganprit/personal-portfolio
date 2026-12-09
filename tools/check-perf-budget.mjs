// Deterministic production performance budget gate.
// Runs against the built `.output/` with no browser or wall-clock timings.
// Run with: bun run perf:budget
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import net from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

export const BUDGETS = {
  maxExternalStylesheets: 0,
  expectedInlineStyleCount: 1,
  maxInlineCssRawKB: 40,
  maxHtmlGzipKB: 20,
  maxInitialJsGzipKB: 130,
  maxEntryJsGzipKB: 122,
  maxFontPreloads: 2,
  maxFontFileKB: 25,
  maxReferencedImageKB: 25,
  maxPublicImageFileKB: 65,
  maxHeroAnimationDelayMs: 200,
};

const KB = 1024;
const EAGER_SDK_MARKERS = [
  "PostHogPersistence",
  "$pageview",
  "speed-insights/script.js",
];

function kb(bytes) {
  return Number((bytes / KB).toFixed(2));
}

function getAttr(tag, name) {
  const re = new RegExp(
    `\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  );
  const match = tag.match(re);
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? "";
}

function hasAttr(tag, name) {
  return new RegExp(`\\b${name}(?:\\s*=|[\\s/>])`, "i").test(tag);
}

export function extractTags(html, tagName) {
  const re = new RegExp(`<${tagName}\\b[^>]*>`, "gi");
  return html.match(re) ?? [];
}

export function extractInlineStyleBlocks(html) {
  const blocks = [];
  const re = /<style\b([^>]*)>([\s\S]*?)<\/style>/gi;
  let match = re.exec(html);
  while (match) {
    blocks.push({
      attrs: match[1] ?? "",
      id: getAttr(`<style${match[1] ?? ""}>`, "id"),
      css: match[2] ?? "",
    });
    match = re.exec(html);
  }
  return blocks;
}

export function parseCssAnimationDelaysMs(css) {
  const delays = [];
  const re = /animation-delay\s*:\s*([0-9]*\.?[0-9]+)\s*(ms|s)\b/gi;
  let match = re.exec(css);
  while (match) {
    const value = Number.parseFloat(match[1]);
    const unit = match[2].toLowerCase();
    delays.push(unit === "s" ? value * 1000 : value);
    match = re.exec(css);
  }
  return delays;
}

export function extractHeroStaggerStartOpacity(css) {
  const keyframeMatch = css.match(
    /@keyframes\s+hero-stagger\s*\{([\s\S]*?)\}\s*\}/i,
  );
  if (!keyframeMatch) return null;
  const body = keyframeMatch[1];
  const fromMatch = body.match(/(?:^|[}\s])(?:from|0%)\s*\{([^}]*)\}/i);
  if (!fromMatch) return null;
  const opacityMatch = fromMatch[1].match(/opacity\s*:\s*([0-9]*\.?[0-9]+)/i);
  if (!opacityMatch) return null;
  return Number.parseFloat(opacityMatch[1]);
}

export function auditDocument({ html, headers, readPublicFile }) {
  const failures = [];
  const rows = [];
  const record = (name, measured, budget, pass) => {
    rows.push({ name, measured, budget, pass });
    if (!pass) failures.push(`${name}: measured ${measured}, budget ${budget}`);
  };

  // 1. Stylesheets & inlined CSS
  const links = extractTags(html, "link");
  const externalStylesheets = links.filter(
    (tag) => (getAttr(tag, "rel") ?? "").toLowerCase() === "stylesheet",
  );
  record(
    "External stylesheets",
    String(externalStylesheets.length),
    `<= ${BUDGETS.maxExternalStylesheets}`,
    externalStylesheets.length <= BUDGETS.maxExternalStylesheets,
  );

  const styleBlocks = extractInlineStyleBlocks(html);
  const appStyle = styleBlocks.find((block) => block.id === "app-styles");
  const appStyleRawKB = appStyle
    ? kb(Buffer.byteLength(appStyle.css, "utf8"))
    : 0;
  record(
    "Inline #app-styles blocks",
    String(styleBlocks.filter((block) => block.id === "app-styles").length),
    `= ${BUDGETS.expectedInlineStyleCount}`,
    Boolean(appStyle) &&
      styleBlocks.filter((block) => block.id === "app-styles").length ===
        BUDGETS.expectedInlineStyleCount,
  );
  record(
    "Inline CSS raw size",
    `${appStyleRawKB} KB`,
    `<= ${BUDGETS.maxInlineCssRawKB} KB`,
    appStyleRawKB > 0 && appStyleRawKB <= BUDGETS.maxInlineCssRawKB,
  );

  // 2. Render-blocking external scripts
  const scripts = extractTags(html, "script");
  const blockingScripts = scripts.filter((tag) => {
    const src = getAttr(tag, "src");
    if (!src) return false;
    const type = (getAttr(tag, "type") ?? "").toLowerCase();
    return (
      type !== "module" && !hasAttr(tag, "async") && !hasAttr(tag, "defer")
    );
  });
  record(
    "Render-blocking <script src>",
    String(blockingScripts.length),
    "= 0",
    blockingScripts.length === 0,
  );

  const eagerTelemetryScripts = scripts.filter((tag) => {
    const src = (getAttr(tag, "src") ?? "").toLowerCase();
    return src.includes("posthog") || src.includes("speed-insights");
  });
  record(
    "Eager telemetry <script src>",
    String(eagerTelemetryScripts.length),
    "= 0",
    eagerTelemetryScripts.length === 0,
  );

  // 3. HTML gzip size
  const htmlGzipKB = kb(zlib.gzipSync(Buffer.from(html, "utf8")).length);
  record(
    "SSR HTML + inline CSS (gzip)",
    `${htmlGzipKB} KB`,
    `<= ${BUDGETS.maxHtmlGzipKB} KB`,
    htmlGzipKB <= BUDGETS.maxHtmlGzipKB,
  );

  // 4. Initial JS chunks (modulepreload + module script src)
  const initialJsPaths = new Set();
  for (const tag of links) {
    if ((getAttr(tag, "rel") ?? "").toLowerCase() === "modulepreload") {
      const href = getAttr(tag, "href");
      if (href?.endsWith(".js")) initialJsPaths.add(href);
    }
  }
  for (const tag of scripts) {
    const src = getAttr(tag, "src");
    if (src?.startsWith("/") && src.endsWith(".js")) initialJsPaths.add(src);
  }

  let totalJsGzipBytes = 0;
  let maxChunkGzipBytes = 0;
  const leakedSdkChunks = [];
  const missingJsChunks = [];
  for (const assetPath of initialJsPaths) {
    const buf = readPublicFile(assetPath);
    if (!buf) {
      missingJsChunks.push(assetPath);
      continue;
    }
    const gz = zlib.gzipSync(buf).length;
    totalJsGzipBytes += gz;
    if (gz > maxChunkGzipBytes) maxChunkGzipBytes = gz;
    const source = buf.toString("utf8");
    for (const marker of EAGER_SDK_MARKERS) {
      if (source.includes(marker)) {
        leakedSdkChunks.push(`${assetPath} (${marker})`);
      }
    }
  }
  record(
    "Missing initial JS chunks",
    String(missingJsChunks.length),
    "= 0",
    missingJsChunks.length === 0 && initialJsPaths.size > 0,
  );
  record(
    "Initial JS total (gzip)",
    `${kb(totalJsGzipBytes)} KB`,
    `<= ${BUDGETS.maxInitialJsGzipKB} KB`,
    kb(totalJsGzipBytes) <= BUDGETS.maxInitialJsGzipKB,
  );
  record(
    "Largest initial JS chunk (gzip)",
    `${kb(maxChunkGzipBytes)} KB`,
    `<= ${BUDGETS.maxEntryJsGzipKB} KB`,
    kb(maxChunkGzipBytes) <= BUDGETS.maxEntryJsGzipKB,
  );
  record(
    "Eager analytics/telemetry SDK in initial JS",
    leakedSdkChunks.length ? leakedSdkChunks.join(", ") : "none",
    "none",
    leakedSdkChunks.length === 0,
  );

  // 5. Fonts
  const fontPreloads = links.filter(
    (tag) =>
      (getAttr(tag, "rel") ?? "").toLowerCase() === "preload" &&
      (getAttr(tag, "as") ?? "").toLowerCase() === "font",
  );
  record(
    "Preloaded fonts",
    String(fontPreloads.length),
    `1..${BUDGETS.maxFontPreloads}`,
    fontPreloads.length >= 1 && fontPreloads.length <= BUDGETS.maxFontPreloads,
  );

  let maxFontKB = 0;
  const invalidFonts = [];
  for (const tag of fontPreloads) {
    const href = getAttr(tag, "href") ?? "";
    const hasCrossorigin = hasAttr(tag, "crossorigin");
    const buf = readPublicFile(href);
    if (!href.endsWith(".woff2") || !hasCrossorigin || !buf) {
      invalidFonts.push(href || "(missing href)");
      continue;
    }
    const sizeKB = kb(buf.length);
    if (sizeKB > maxFontKB) maxFontKB = sizeKB;
  }
  const inlineCssText = appStyle?.css ?? "";
  const cssLegacyWoff = /url\([^)]*\.woff["')?\s]/i.test(inlineCssText);
  const cssWoff2Urls = [
    ...inlineCssText.matchAll(/url\((["']?)(\/assets\/[^"')]+\.woff2)\1\)/gi),
  ].map((m) => m[2]);
  const missingCssFonts = cssWoff2Urls.filter((u) => !readPublicFile(u));
  record(
    "Valid WOFF2 font preloads & @font-face",
    invalidFonts.length || missingCssFonts.length || cssLegacyWoff
      ? `invalid=${invalidFonts.length} missingCss=${missingCssFonts.length} legacyWoff=${cssLegacyWoff}`
      : "all valid",
    "all valid",
    invalidFonts.length === 0 && missingCssFonts.length === 0 && !cssLegacyWoff,
  );
  record(
    "Largest preloaded font",
    `${maxFontKB} KB`,
    `<= ${BUDGETS.maxFontFileKB} KB`,
    maxFontKB > 0 && maxFontKB <= BUDGETS.maxFontFileKB,
  );

  // 6. Images (LCP + below-the-fold)
  const imgs = extractTags(html, "img");
  const lcpImgs = imgs.filter(
    (tag) => (getAttr(tag, "fetchpriority") ?? "").toLowerCase() === "high",
  );
  const lcpImg = lcpImgs[0] ?? null;
  const lcpSrc = lcpImg ? (getAttr(lcpImg, "src") ?? "") : "";
  const lcpModern = /\.(webp|avif)$/i.test(lcpSrc);
  const lcpHasDims = Boolean(
    lcpImg && getAttr(lcpImg, "width") && getAttr(lcpImg, "height"),
  );
  const lcpPreloaded = links.some(
    (tag) =>
      (getAttr(tag, "rel") ?? "").toLowerCase() === "preload" &&
      (getAttr(tag, "as") ?? "").toLowerCase() === "image" &&
      (getAttr(tag, "fetchpriority") ?? "").toLowerCase() === "high",
  );
  record(
    "LCP hero <img> contract",
    lcpImgs.length === 1 && lcpModern && lcpHasDims && lcpPreloaded
      ? lcpSrc
      : `count=${lcpImgs.length} modern=${lcpModern} dims=${lcpHasDims} preload=${lcpPreloaded}`,
    "1 modern preloaded img with dims",
    lcpImgs.length === 1 && lcpModern && lcpHasDims && lcpPreloaded,
  );

  const nonLcpImgs = imgs.filter((tag) => tag !== lcpImg);
  const badBelowFoldImgs = nonLcpImgs.filter((tag) => {
    const lazy = (getAttr(tag, "loading") ?? "").toLowerCase() === "lazy";
    const dims = Boolean(getAttr(tag, "width") && getAttr(tag, "height"));
    return !lazy || !dims;
  });
  record(
    "Non-LCP images lazy + sized",
    badBelowFoldImgs.length === 0
      ? `${nonLcpImgs.length} ok`
      : `${badBelowFoldImgs.length} bad`,
    "all lazy with width/height",
    badBelowFoldImgs.length === 0,
  );

  const referencedImagePaths = new Set();
  for (const tag of imgs) {
    const src = getAttr(tag, "src");
    if (src?.startsWith("/")) referencedImagePaths.add(src);
    const srcset = getAttr(tag, "srcset");
    if (srcset) {
      for (const part of srcset.split(",")) {
        const candidate = part.trim().split(/\s+/)[0];
        if (candidate?.startsWith("/")) referencedImagePaths.add(candidate);
      }
    }
  }
  let maxRefImageKB = 0;
  const missingRefImages = [];
  for (const imgPath of referencedImagePaths) {
    const buf = readPublicFile(imgPath);
    if (!buf) {
      missingRefImages.push(imgPath);
      continue;
    }
    const sizeKB = kb(buf.length);
    if (sizeKB > maxRefImageKB) maxRefImageKB = sizeKB;
  }
  record(
    "Largest referenced image on /",
    missingRefImages.length
      ? `missing: ${missingRefImages.join(", ")}`
      : `${maxRefImageKB} KB`,
    `<= ${BUDGETS.maxReferencedImageKB} KB`,
    missingRefImages.length === 0 &&
      maxRefImageKB <= BUDGETS.maxReferencedImageKB,
  );

  // 7. No streaming fallbacks in initial HTML
  const hasStreamingFallback =
    /<template\b/i.test(html) ||
    html.includes("$RC(") ||
    /aria-busy\s*=\s*"true"/i.test(html);
  record(
    "Deferred streaming fallbacks",
    hasStreamingFallback ? "present" : "none",
    "none",
    !hasStreamingFallback,
  );

  // 8. Hero animation preserved & LCP-safe
  const delays = parseCssAnimationDelaysMs(inlineCssText);
  const maxDelay = delays.length ? Math.max(...delays) : 0;
  const startOpacity = extractHeroStaggerStartOpacity(inlineCssText);
  const hasScreenHeroStagger =
    /@media\s+screen\s+and\s+\(prefers-reduced-motion:\s*no-preference\)/i.test(
      inlineCssText,
    ) && inlineCssText.includes("hero-stagger");
  record(
    "Hero stagger animation preserved",
    hasScreenHeroStagger ? "present" : "missing",
    "present (screen + no-preference)",
    hasScreenHeroStagger,
  );
  record(
    "Max CSS animation-delay",
    `${maxDelay} ms`,
    `<= ${BUDGETS.maxHeroAnimationDelayMs} ms`,
    maxDelay <= BUDGETS.maxHeroAnimationDelayMs,
  );
  record(
    "hero-stagger start opacity",
    startOpacity === null ? "missing" : String(startOpacity),
    "> 0",
    startOpacity !== null && startOpacity > 0,
  );

  // 9. Response cache & early-hint headers
  const cacheControl = (headers["cache-control"] ?? "").toLowerCase();
  const hasEdgeCache =
    cacheControl.includes("s-maxage=") &&
    cacheControl.includes("stale-while-revalidate=") &&
    !cacheControl.includes("no-store");
  record(
    "HTML Cache-Control edge caching",
    cacheControl || "(missing)",
    "s-maxage + stale-while-revalidate (no no-store)",
    hasEdgeCache,
  );

  const linkHeader = headers["link"] ?? "";
  const hasFontLinkHeader =
    linkHeader.includes("rel=preload") && linkHeader.includes(".woff2");
  record(
    "HTML Link early-hint font preload",
    hasFontLinkHeader ? "present" : "(missing)",
    "rel=preload for .woff2",
    hasFontLinkHeader,
  );

  return { rows, failures };
}

export function auditVercelHeaders(vercelConfig) {
  const failures = [];
  const rows = [];
  const rules = Array.isArray(vercelConfig?.headers)
    ? vercelConfig.headers
    : [];
  const findHeader = (sourceFragment, key) => {
    const rule = rules.find(
      (entry) =>
        typeof entry?.source === "string" &&
        entry.source.includes(sourceFragment),
    );
    const header = rule?.headers?.find(
      (h) => String(h?.key ?? "").toLowerCase() === key.toLowerCase(),
    );
    return header?.value ?? "";
  };

  const assetsCache = findHeader("/assets/", "cache-control");
  const assetsOk =
    assetsCache.includes("max-age=31536000") &&
    assetsCache.includes("immutable");
  rows.push({
    name: "vercel.json /assets/* Cache-Control",
    measured: assetsCache || "(missing)",
    budget: "max-age=31536000, immutable",
    pass: assetsOk,
  });
  if (!assetsOk) {
    failures.push(`vercel.json /assets/* Cache-Control missing immutable rule`);
  }

  const mediaCache = findHeader("(images|logos)", "cache-control");
  const mediaOk = mediaCache.includes("s-maxage=");
  rows.push({
    name: "vercel.json /(images|logos)/* Cache-Control",
    measured: mediaCache || "(missing)",
    budget: "s-maxage present",
    pass: mediaOk,
  });
  if (!mediaOk) {
    failures.push(
      `vercel.json /(images|logos)/* Cache-Control missing s-maxage`,
    );
  }

  return { rows, failures };
}

function auditPublicImageDirectory(root) {
  const failures = [];
  let maxFileKB = 0;
  let largestFile = "";
  for (const subdir of ["public/images", "public/logos"]) {
    const dirPath = join(root, subdir);
    if (!existsSync(dirPath)) continue;
    for (const file of readdirSync(dirPath)) {
      const fullPath = join(dirPath, file);
      if (!statSync(fullPath).isFile()) continue;
      const sizeKB = kb(statSync(fullPath).size);
      if (sizeKB > maxFileKB) {
        maxFileKB = sizeKB;
        largestFile = `${subdir}/${file}`;
      }
      if (sizeKB > BUDGETS.maxPublicImageFileKB) {
        failures.push(
          `${subdir}/${file} is ${sizeKB} KB (budget <= ${BUDGETS.maxPublicImageFileKB} KB)`,
        );
      }
    }
  }
  return {
    rows: [
      {
        name: "Largest public image/logo file",
        measured: largestFile ? `${maxFileKB} KB (${largestFile})` : "0 KB",
        budget: `<= ${BUDGETS.maxPublicImageFileKB} KB`,
        pass: failures.length === 0,
      },
    ],
    failures,
  };
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Could not allocate port")));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // Server still booting.
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function runCli() {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const serverEntry = join(root, ".output/server/index.mjs");
  const publicDir = join(root, ".output/public");
  if (!existsSync(serverEntry)) {
    throw new Error(
      "Missing .output/server/index.mjs. Run `bun run build` first.",
    );
  }

  const port = await getFreePort();
  const child = spawn(process.execPath, [serverEntry], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  try {
    const response = await waitForServer(`http://127.0.0.1:${port}/`);
    const html = await response.text();
    const headers = Object.fromEntries(
      [...response.headers.entries()].map(([k, v]) => [k.toLowerCase(), v]),
    );

    const readPublicFile = (assetPath) => {
      const normalized = assetPath.replace(/^\/+/, "");
      const fullPath = join(publicDir, normalized);
      return existsSync(fullPath) ? readFileSync(fullPath) : null;
    };

    const docAudit = auditDocument({ html, headers, readPublicFile });
    const vercelConfig = JSON.parse(
      readFileSync(join(root, "vercel.json"), "utf8"),
    );
    const vercelAudit = auditVercelHeaders(vercelConfig);
    const publicAudit = auditPublicImageDirectory(root);

    const allRows = [
      ...docAudit.rows,
      ...vercelAudit.rows,
      ...publicAudit.rows,
    ];
    const allFailures = [
      ...docAudit.failures,
      ...vercelAudit.failures,
      ...publicAudit.failures,
    ];

    console.log("\nPerformance budget check (deterministic):");
    for (const row of allRows) {
      const icon = row.pass ? "PASS" : "FAIL";
      console.log(
        `  [${icon}] ${row.name.padEnd(42)} ${String(row.measured).padEnd(28)} (budget: ${row.budget})`,
      );
    }

    if (allFailures.length > 0) {
      console.error("\nPerformance budget violations:");
      for (const failure of allFailures) {
        console.error(`  - ${failure}`);
      }
      process.exitCode = 1;
      return;
    }

    console.log(
      `\nAll ${allRows.length} deterministic performance budget checks passed.`,
    );
  } catch (error) {
    if (stderr) console.error(stderr);
    throw error;
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      child.once("exit", resolve);
      setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, 2000);
    });
  }
}

if (import.meta.main) {
  await runCli();
}
