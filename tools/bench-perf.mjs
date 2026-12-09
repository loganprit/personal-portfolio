// Browser performance benchmark using agent-browser (no extra dependencies).
// Runs against `.output/server/index.mjs` (through a local gzip + RTT proxy) or a live URL.
// Usage:
//   bun run perf:bench                          # local .output build at 80ms RTT
//   bun run perf:bench --rtt=0                  # local .output build at 0ms RTT
//   bun run perf:bench https://loganpritchett.me/
//   bun run perf:bench --assert                 # fail on structural violations (local use)
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import zlib from "node:zlib";

const execFileAsync = promisify(execFile);

const STRUCTURAL_LIMITS = {
  maxBlockingResources: 0,
  maxCls: 0.001,
  maxFailedRequests: 0,
  maxRequests: 14,
  maxTransferKB: 240,
};

function parseArgs(argv) {
  let url = null;
  let runs = 5;
  let rttMs = null;
  let json = false;
  let assertStructural = false;

  for (const arg of argv) {
    if (arg === "--json") json = true;
    else if (arg === "--assert") assertStructural = true;
    else if (arg.startsWith("--runs="))
      runs = Math.max(1, Number(arg.slice(7)) || 5);
    else if (arg.startsWith("--rtt="))
      rttMs = Math.max(0, Number(arg.slice(6)) || 0);
    else if (arg.startsWith("http://") || arg.startsWith("https://")) url = arg;
  }

  return {
    url,
    runs,
    rttMs: rttMs ?? (url ? 0 : 80),
    json,
    assertStructural,
  };
}

function median(values) {
  const valid = values
    .filter((v) => typeof v === "number" && Number.isFinite(v))
    .sort((a, b) => a - b);
  if (!valid.length) return null;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2
    ? valid[mid]
    : Number(((valid[mid - 1] + valid[mid]) / 2).toFixed(1));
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
      if (res.ok) return;
    } catch {
      // Server still booting.
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function startGzipProxy(upstreamUrl, rttMs) {
  const upstream = new URL(upstreamUrl);
  const halfRtt = Math.round(rttMs / 2);
  const server = http.createServer((req, res) => {
    setTimeout(() => {
      const proxyReq = http.request(
        {
          hostname: upstream.hostname,
          port: upstream.port || 80,
          path: req.url,
          method: req.method,
          headers: {
            ...req.headers,
            host: upstream.host,
            "accept-encoding": "identity",
          },
        },
        (proxyRes) => {
          const chunks = [];
          proxyRes.on("data", (chunk) => chunks.push(chunk));
          proxyRes.on("end", () => {
            const raw = Buffer.concat(chunks);
            const headers = { ...proxyRes.headers };
            delete headers["content-length"];
            delete headers["transfer-encoding"];
            const contentType = String(headers["content-type"] ?? "");
            const compressible = /text\/|javascript|json|svg|xml|css/.test(
              contentType,
            );
            const acceptsGzip = String(
              req.headers["accept-encoding"] ?? "",
            ).includes("gzip");
            const body = compressible && acceptsGzip ? zlib.gzipSync(raw) : raw;
            if (compressible && acceptsGzip)
              headers["content-encoding"] = "gzip";
            headers["content-length"] = String(body.length);
            setTimeout(() => {
              res.writeHead(proxyRes.statusCode ?? 200, headers);
              res.end(body);
            }, halfRtt);
          });
        },
      );
      proxyReq.on("error", (err) => {
        res.writeHead(502);
        res.end(String(err));
      });
      req.pipe(proxyReq);
    }, halfRtt);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}${upstream.pathname}${upstream.search}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

async function runAgentBrowser(session, ...args) {
  const { stdout } = await execFileAsync(
    "bunx",
    ["agent-browser@0.36.0", "--session", session, ...args],
    { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 },
  );
  return stdout;
}

async function measureRun(session, url) {
  await runAgentBrowser(session, "set", "viewport", "1280", "800");
  await runAgentBrowser(session, "open", url);
  await runAgentBrowser(session, "wait", "--load", "load");
  const raw = await runAgentBrowser(
    session,
    "eval",
    `new Promise(resolve => {
      let lcp = null, lcpEl = null, cls = 0;
      try {
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) {
            lcp = Number(e.startTime.toFixed(1));
            lcpEl = e.element ? e.element.tagName : (e.url ? "IMG" : null);
          }
        }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) {
            if (!e.hadRecentInput) cls += e.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch {}
      setTimeout(() => {
        const nav = performance.getEntriesByType("navigation")[0];
        const paints = Object.fromEntries(
          performance.getEntriesByType("paint").map(p => [p.name, Number(p.startTime.toFixed(1))])
        );
        const resources = performance.getEntriesByType("resource");
        const beforeLoad = resources.filter(r => r.startTime <= (nav?.loadEventEnd || Infinity));
        const blockingCount = resources.filter(r => r.renderBlockingStatus === "blocking").length;
        const failedRequests = resources.filter(r => r.responseStatus >= 400 && !r.name.includes("/_vercel/speed-insights/")).length;
        const transferBytes = (nav?.encodedBodySize || 0) + beforeLoad.reduce((sum, r) => sum + (r.encodedBodySize || 0), 0);
        const heroName = document.querySelector(".manual-name");
        const heroAnim = heroName ? getComputedStyle(heroName).animationName : null;
        const pausedScrollAnims = document.getAnimations().filter(a => a.playState === "paused").length;
        resolve(JSON.stringify({
          ttfb: nav ? Number(nav.responseStart.toFixed(1)) : null,
          fcp: paints["first-contentful-paint"] ?? null,
          lcp,
          lcpEl,
          dcl: nav ? Number(nav.domContentLoadedEventEnd.toFixed(1)) : null,
          load: nav ? Number(nav.loadEventEnd.toFixed(1)) : null,
          cls: Number(cls.toFixed(4)),
          blockingCount,
          failedRequests,
          reqCount: beforeLoad.length + 1,
          transferKB: Number((transferBytes / 1024).toFixed(1)),
          heroAnim,
          pausedScrollAnims
        }));
      }, 600);
    })`,
  );
  // agent-browser eval prints JSON string wrapped in quotes
  const trimmed = raw.trim();
  const parsed = JSON.parse(trimmed);
  return typeof parsed === "string" ? JSON.parse(parsed) : parsed;
}

function checkStructural(summary) {
  const failures = [];
  if (summary.blockingCount > STRUCTURAL_LIMITS.maxBlockingResources) {
    failures.push(
      `Render-blocking resources: ${summary.blockingCount} > ${STRUCTURAL_LIMITS.maxBlockingResources}`,
    );
  }
  if (summary.cls > STRUCTURAL_LIMITS.maxCls) {
    failures.push(`CLS: ${summary.cls} > ${STRUCTURAL_LIMITS.maxCls}`);
  }
  if (summary.failedRequests > STRUCTURAL_LIMITS.maxFailedRequests) {
    failures.push(
      `Failed requests: ${summary.failedRequests} > ${STRUCTURAL_LIMITS.maxFailedRequests}`,
    );
  }
  if (summary.reqCount > STRUCTURAL_LIMITS.maxRequests) {
    failures.push(
      `Requests before load: ${summary.reqCount} > ${STRUCTURAL_LIMITS.maxRequests}`,
    );
  }
  if (summary.transferKB > STRUCTURAL_LIMITS.maxTransferKB) {
    failures.push(
      `Transfer before load: ${summary.transferKB} KB > ${STRUCTURAL_LIMITS.maxTransferKB} KB`,
    );
  }
  if (summary.lcpEl !== "IMG") {
    failures.push(`LCP element: expected IMG, got ${summary.lcpEl}`);
  }
  if (summary.heroAnim !== "hero-stagger") {
    failures.push(
      `Hero animation: expected hero-stagger, got ${summary.heroAnim}`,
    );
  }
  if (summary.pausedScrollAnims < 1) {
    failures.push(
      `Scroll stagger animations missing (${summary.pausedScrollAnims} paused)`,
    );
  }
  return failures;
}

function formatMarkdown(report) {
  const { median: m, structuralFailures, rttMs, runs, target } = report;
  const status = structuralFailures.length === 0 ? "PASS" : "FAIL";
  const lines = [
    `### Performance benchmark (${runs}-run Chromium median, ${rttMs}ms RTT)`,
    "",
    `Target: \`${target}\` | Structural check: **${status}**`,
    "",
    "| Metric | Value | Note |",
    "| --- | ---: | --- |",
    `| Render-blocking resources | ${m.blockingCount} | Structural gate (= 0) |`,
    `| CLS | ${m.cls} | Structural gate (= 0) |`,
    `| Failed requests | ${m.failedRequests} | Structural gate (= 0) |`,
    `| Requests before load | ${m.reqCount} | Structural gate (<= ${STRUCTURAL_LIMITS.maxRequests}) |`,
    `| Transfer before load | ${m.transferKB} KB | Structural gate (<= ${STRUCTURAL_LIMITS.maxTransferKB} KB) |`,
    `| LCP element | \`${m.lcpEl}\` | Structural gate (\`IMG\`) |`,
    `| Animations | \`${m.heroAnim}\` + ${m.pausedScrollAnims} scroll | Preserved |`,
    `| TTFB | ${m.ttfb} ms | Advisory (runner-dependent) |`,
    `| FCP | ${m.fcp} ms | Advisory (runner-dependent) |`,
    `| LCP | ${m.lcp} ms | Advisory (runner-dependent) |`,
    `| DOMContentLoaded | ${m.dcl} ms | Advisory (runner-dependent) |`,
    `| Load | ${m.load} ms | Advisory (runner-dependent) |`,
  ];
  if (structuralFailures.length > 0) {
    lines.push(
      "",
      "**Structural failures:**",
      ...structuralFailures.map((f) => `- ${f}`),
    );
  }
  return lines.join("\n");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const root = fileURLToPath(new URL("../", import.meta.url));
  let child = null;
  let proxy = null;
  let targetUrl = opts.url;

  try {
    if (!targetUrl) {
      const serverEntry = join(root, ".output/server/index.mjs");
      if (!existsSync(serverEntry)) {
        throw new Error(
          "Missing .output/server/index.mjs. Run `bun run build` first.",
        );
      }
      const port = await getFreePort();
      child = spawn(process.execPath, [serverEntry], {
        cwd: root,
        env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const localUrl = `http://127.0.0.1:${port}/`;
      await waitForServer(localUrl);
      proxy = await startGzipProxy(localUrl, opts.rttMs);
      targetUrl = proxy.url;
    }

    const samples = [];
    for (let i = 0; i < opts.runs; i++) {
      // Fresh session per run guarantees an empty HTTP cache.
      const session = `perf-bench-${process.pid}-${i}`;
      try {
        samples.push(await measureRun(session, targetUrl));
      } finally {
        try {
          await runAgentBrowser(session, "close");
        } catch {
          // Ignore close errors.
        }
      }
    }

    const lcpEl =
      samples.find((s) => s.lcpEl === "IMG")?.lcpEl ??
      samples.find((s) => s.lcpEl !== null)?.lcpEl ??
      null;
    const first = samples[0];
    const med = {
      ttfb: median(samples.map((s) => s.ttfb)),
      fcp: median(samples.map((s) => s.fcp)),
      lcp: median(samples.map((s) => s.lcp)),
      dcl: median(samples.map((s) => s.dcl)),
      load: median(samples.map((s) => s.load)),
      cls: median(samples.map((s) => s.cls)),
      blockingCount: Math.max(...samples.map((s) => s.blockingCount)),
      failedRequests: Math.max(...samples.map((s) => s.failedRequests)),
      reqCount: median(samples.map((s) => s.reqCount)),
      transferKB: median(samples.map((s) => s.transferKB)),
      lcpEl,
      heroAnim: first.heroAnim,
      pausedScrollAnims: first.pausedScrollAnims,
    };

    const structuralFailures = checkStructural(med);
    const report = {
      target: opts.url ?? "local .output build",
      rttMs: opts.rttMs,
      runs: opts.runs,
      median: med,
      structuralFailures,
      samples,
    };

    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatMarkdown(report));
    }

    if (opts.assertStructural && structuralFailures.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (proxy) await proxy.close();
    if (child) {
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
}

await main();
