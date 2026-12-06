// The pre-hydration theme script and the mounted ThemeToggle must land on the
// same theme for the same URL, storage, and system preference, or the toggle
// reverts the boot theme after hydration. Runs both in a happy-dom browser.
// Run with: bun tools/tests/theme-parity.test.tsx
import assert from "node:assert/strict";
import { runInThisContext } from "node:vm";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "../../src/components/theme/ThemeProvider.tsx";
import { ThemeToggle } from "../../src/components/theme/ThemeToggle.tsx";
import { themeScript } from "../../src/lib/theme-script.ts";

// "write-blocked" storage reads but throws on writes, as in some private modes.
type StorageMode = "ok" | "write-blocked" | "blocked";

type Case = {
  search: string;
  stored: string | null;
  dark: boolean;
  storageMode: StorageMode;
};

function storage({ stored, storageMode }: Case): Storage {
  const values = new Map(stored === null ? [] : [["theme", stored]]);
  const unavailable = () => {
    throw new Error("storage unavailable");
  };
  return {
    getItem(key) {
      if (storageMode === "blocked") unavailable();
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      if (storageMode !== "ok") unavailable();
      values.set(key, String(value));
    },
    removeItem(key) {
      if (storageMode !== "ok") unavailable();
      values.delete(key);
    },
    clear: () => values.clear(),
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
}

function documentTheme() {
  const { classList } = document.documentElement;
  if (classList.contains("dark") && !classList.contains("light")) return "dark";
  if (classList.contains("light") && !classList.contains("dark")) {
    return "light";
  }
  return `ambiguous "${document.documentElement.className}"`;
}

// Boots a fresh page, then mounts the toggle the way RootLayout does.
async function themes(input: Case) {
  GlobalRegistrator.register({
    url: `https://loganpritchett.me/${input.search}`,
  });
  try {
    const browser = {
      localStorage: storage(input),
      matchMedia: (query: string) => ({
        matches: query.includes("dark") && input.dark,
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }),
    };
    for (const target of [globalThis, window]) {
      Object.defineProperties(target, {
        localStorage: { value: browser.localStorage, configurable: true },
        matchMedia: { value: browser.matchMedia, configurable: true },
      });
    }
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

    // The inline <head> script runs as a classic script in page scope.
    runInThisContext(themeScript);
    const boot = documentTheme();

    const root = createRoot(
      document.body.appendChild(document.createElement("div")),
    );
    await act(async () =>
      root.render(
        <ThemeProvider>
          <ThemeToggle />
        </ThemeProvider>,
      ),
    );
    const mounted = documentTheme();
    await act(async () => root.unmount());
    return { boot, mounted };
  } finally {
    await GlobalRegistrator.unregister();
  }
}

for (const search of ["", "?theme=dark", "?theme=light", "?theme=sepia"]) {
  for (const stored of [null, "light", "dark", "system", "sepia"]) {
    for (const dark of [false, true]) {
      for (const storageMode of ["ok", "write-blocked", "blocked"] as const) {
        const input = { search, stored, dark, storageMode };
        const { boot, mounted } = await themes(input);
        assert.match(
          boot,
          /^(light|dark)$/,
          `boot script: ${JSON.stringify(input)}`,
        );
        assert.equal(
          mounted,
          boot,
          `ThemeToggle changed the boot theme for ${JSON.stringify(input)}`,
        );
      }
    }
  }
}

console.log("Theme boot script and mounted ThemeToggle agree.");
