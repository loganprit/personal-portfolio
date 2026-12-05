// The pre-hydration theme script and ThemeToggle must resolve the same theme for
// the same URL, storage, and system preference, or the toggle reverts the boot
// theme after hydration. Run with: bun tools/tests/theme-parity.test.tsx
import assert from "node:assert/strict";
import vm from "node:vm";
import { themeScript } from "../../src/lib/theme-script.ts";
import { getStoredTheme } from "../../src/components/theme/ThemeToggle.tsx";

type Case = {
  search: string;
  stored: string | null;
  dark: boolean;
  blocked: boolean;
};

function storage({ stored, blocked }: Case) {
  const values = new Map(stored === null ? [] : [["theme", stored]]);
  return {
    getItem(key: string) {
      if (blocked) throw new Error("storage unavailable");
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (blocked) throw new Error("storage unavailable");
      values.set(key, String(value));
    },
    removeItem(key: string) {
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
  vm.runInNewContext(themeScript, {
    ...window,
    window,
    document: { documentElement: root },
    navigator: { platform: "Linux", maxTouchPoints: 0 },
    URLSearchParams,
    setTimeout: () => 0,
  });
  return { theme: classes.has("dark") ? "dark" : "light", window };
}

function toggleTheme(input: Case, window: ReturnType<typeof browser>) {
  // ThemeToggle reads the same browser the boot script just ran in.
  Object.assign(globalThis, {
    window,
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
      for (const blocked of [false, true]) {
        const input = { search, stored, dark, blocked };
        const boot = bootTheme(input);
        assert.equal(
          toggleTheme(input, boot.window),
          boot.theme,
          `ThemeToggle disagrees with the boot script for ${JSON.stringify(input)}`,
        );
      }
    }
  }
}

console.log("Theme boot script and ThemeToggle agree.");
