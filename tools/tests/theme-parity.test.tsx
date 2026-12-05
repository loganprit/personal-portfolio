// The pre-hydration theme script and ThemeToggle must resolve the same theme for
// the same URL, storage, and system preference, or the toggle reverts the boot
// theme after hydration. Run with: bun tools/tests/theme-parity.test.tsx
import assert from "node:assert/strict";
import vm from "node:vm";
import { themeScript } from "../../src/lib/theme-script.ts";
import { getStoredTheme } from "../../src/components/theme/ThemeToggle.tsx";

// "write-blocked" storage reads but throws on writes, as in some private modes.
type StorageMode = "ok" | "write-blocked" | "blocked";

type Case = {
  search: string;
  stored: string | null;
  dark: boolean;
  storageMode: StorageMode;
};

function storage({ stored, storageMode }: Case) {
  const values = new Map(stored === null ? [] : [["theme", stored]]);
  const unavailable = () => {
    throw new Error("storage unavailable");
  };
  return {
    getItem(key: string) {
      if (storageMode === "blocked") unavailable();
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (storageMode !== "ok") unavailable();
      values.set(key, String(value));
    },
    removeItem(key: string) {
      if (storageMode !== "ok") unavailable();
      values.delete(key);
    },
  };
}

function browser(input: Case) {
  const location = {
    search: input.search,
    href: `https://loganpritchett.me/${input.search}`,
  };
  return {
    localStorage: storage(input),
    location,
    history: { state: null, replaceState() {} },
    innerHeight: 800,
    matchMedia: () => ({ matches: input.dark }),
    addEventListener() {},
  };
}

function bootTheme(input: Case) {
  const classes = new Set<string>();
  const window = browser(input);
  const root = {
    classList: {
      add: (...names: string[]) => names.forEach((name) => classes.add(name)),
      remove: (...names: string[]) =>
        names.forEach((name) => classes.delete(name)),
    },
    getAttributeNames: () => [],
    removeAttribute() {},
    style: { colorScheme: "", setProperty() {} },
  };
  const document = { documentElement: root };
  vm.runInNewContext(themeScript, {
    ...window,
    window,
    document,
    navigator: { platform: "Linux", maxTouchPoints: 0 },
    URLSearchParams,
    setTimeout: () => 0,
  });
  return { theme: classes.has("dark") ? "dark" : "light", window, document };
}

function toggleTheme(input: Case, boot: ReturnType<typeof bootTheme>) {
  // ThemeToggle reads the same browser and document the boot script ran in.
  const { window, document } = boot;
  Object.assign(globalThis, {
    window,
    document,
    localStorage: window.localStorage,
    location: window.location,
  });
  const theme = getStoredTheme();
  if (theme !== "system") return theme;
  return input.dark ? "dark" : "light";
}

for (const search of ["", "?theme=dark", "?theme=light", "?theme=sepia"]) {
  for (const stored of [null, "light", "dark", "system", "sepia"]) {
    for (const dark of [false, true]) {
      for (const storageMode of ["ok", "write-blocked", "blocked"] as const) {
        const input = { search, stored, dark, storageMode };
        const boot = bootTheme(input);
        assert.equal(
          toggleTheme(input, boot),
          boot.theme,
          `ThemeToggle disagrees with the boot script for ${JSON.stringify(input)}`,
        );
      }
    }
  }
}

console.log("Theme boot script and ThemeToggle agree.");
