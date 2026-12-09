// Theme boot guardrails for src/routes/__root.tsx, checked on the loaded route
// rather than its source text, so comments and import aliases can't fool them.
// Run with: bun tools/tests/root-document.test.tsx
import assert from "node:assert/strict";
import {
  Children,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToString } from "react-dom/server";
import {
  HeadContent,
  RouterProvider,
  createMemoryHistory,
  createRouter,
} from "@tanstack/react-router";
import { themeScript } from "../../src/lib/theme-script.ts";

type PluginBuild = {
  onResolve(
    options: { filter: RegExp },
    callback: (args: { path: string }) => { path: string; namespace: string },
  ): void;
  onLoad(
    options: { filter: RegExp; namespace?: string },
    callback: () => { contents: string; loader: "js" },
  ): void;
};
declare const Bun: {
  plugin(plugin: { name: string; setup(build: PluginBuild): void }): void;
};

// Vite `?url` assets don't exist outside Vite, and ThemeProvider renders no
// markup of its own, so swap in a marker that shows where it is mounted.
Bun.plugin({
  name: "root-document-test",
  setup(build) {
    build.onResolve({ filter: /\?(url|inline-ssr)$/ }, ({ path }) => ({
      path,
      namespace: "asset-url",
    }));
    build.onLoad({ filter: /.*/, namespace: "asset-url" }, () => ({
      contents: 'export default "/asset"',
      loader: "js",
    }));
    build.onLoad(
      { filter: /\/components\/theme\/ThemeProvider\.tsx$/ },
      () => ({
        contents: `import { createElement } from "react";
export function ThemeProvider({ children }) {
  return createElement("theme-provider-probe", null, children);
}`,
        loader: "js",
      }),
    );
  },
});

type DocumentProps = {
  children?: ReactNode;
  suppressHydrationWarning?: boolean;
  dangerouslySetInnerHTML?: { __html?: string };
};
type DocumentElement = ReactElement<DocumentProps>;
type RootRoute = (typeof import("../../src/routes/__root.tsx"))["Route"];

const elements = (node: ReactNode): DocumentElement[] =>
  Children.toArray(node).filter((child) =>
    isValidElement<DocumentProps>(child),
  );

// The pre-hydration script must be inlined in <head> before <HeadContent />,
// and <html> must suppress the hydration warning the script's class causes.
function shellViolations(route: RootRoute): string[] {
  // SAFETY: createRootRoute stores its shellComponent option on route.options;
  // TanStack only types it on the createRootRoute parameter.
  const { shellComponent } = route.options as {
    shellComponent?: (props: { children: ReactNode }) => ReactNode;
  };
  const html = shellComponent?.({ children: null });
  if (!isValidElement<DocumentProps>(html) || html.type !== "html") {
    return ["RootDocument must render <html>"];
  }
  const violations: string[] = [];
  if (html.props.suppressHydrationWarning !== true) {
    violations.push("<html> lost suppressHydrationWarning");
  }
  const head = elements(html.props.children).find(
    ({ type }) => type === "head",
  );
  if (!head) return [...violations, "<html> has no <head>"];
  const children = elements(head.props.children);
  const boot = children.findIndex(
    ({ type, props }) =>
      type === "script" &&
      props.dangerouslySetInnerHTML?.__html === themeScript,
  );
  const headContent = children.findIndex(({ type }) => type === HeadContent);
  if (boot < 0) violations.push("themeScript is not inlined in <head>");
  if (headContent < 0) violations.push("<head> lost <HeadContent />");
  if (boot > headContent && headContent >= 0) {
    violations.push(
      "themeScript must run before <HeadContent /> to avoid a flash",
    );
  }
  return violations;
}

async function themeProviderViolations(route: RootRoute): Promise<string[]> {
  const router = createRouter({
    routeTree: route,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    isServer: true,
  });
  await router.load();
  const html = renderToString(<RouterProvider router={router} />);
  return /<theme-provider-probe>[\s\S]*class="manual-spine"[\s\S]*<\/theme-provider-probe>/.test(
    html,
  )
    ? []
    : ["RootLayout must keep <ThemeProvider> mounted around the app"];
}

async function violations(route: RootRoute) {
  return [...shellViolations(route), ...(await themeProviderViolations(route))];
}

const { Route } = await import("../../src/routes/__root.tsx");
assert.deepEqual(await violations(Route), []);

// Regression fixtures from review, fixed copies rather than edits of __root.tsx
// so refactoring the real route can't break them: each bypass must fail, and
// renamed imports must pass.
const fixture = async (name: string): Promise<RootRoute> =>
  (await import(`./fixtures/root-document/${name}.tsx`)).Route;
for (const name of [
  "commented-out-boot-script",
  "boot-script-before-head",
  "boot-script-after-head-content",
  "hydration-warning-false",
  "theme-provider-removed",
]) {
  assert.notDeepEqual(
    await violations(await fixture(name)),
    [],
    `${name} should fail`,
  );
}
assert.deepEqual(await violations(await fixture("renamed-imports")), []);

console.log("Root document keeps the theme boot script and ThemeProvider.");
