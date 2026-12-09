import { useEffect, type ReactNode } from "react";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router";
import { initializeAnalytics, scheduleAfterLoad } from "@/lib/analytics";
import { PageTransition } from "@/components/shared/PageTransition";
import { NotFound } from "@/components/shared/NotFound";
import { SiteNav } from "@/components/shared/SiteNav";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { themeScript } from "@/lib/theme-script";
import sansFontUrl from "../styles/fonts/SpaceGroteskLatin.woff2?url";
import courierPrimeFontUrl from "@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2?url";
import inlineStyles from "../styles/globals.css?inline-ssr";

export const Route = createRootRoute({
  ssr: true,
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1.0, viewport-fit=cover",
      },
      { name: "darkreader-lock", content: "" },
      { name: "color-scheme", content: "light dark" },
      {
        name: "description",
        content: "Personal portfolio and professional experience",
      },
      { title: "Logan Pritchett - Software Engineer" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon-source.svg" },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      {
        rel: "preload",
        href: sansFontUrl,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      {
        rel: "preload",
        href: courierPrimeFontUrl,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      ...(import.meta.env.DEV
        ? [{ rel: "stylesheet", href: "/src/styles/globals.css" }]
        : []),
    ],
  }),
  headers: () => ({
    Link: [
      `<${sansFontUrl}>; rel=preload; as=font; type="font/woff2"; crossorigin`,
      `<${courierPrimeFontUrl}>; rel=preload; as=font; type="font/woff2"; crossorigin`,
    ].join(", "),
  }),
  component: RootLayout,
  notFoundComponent: NotFound,
  shellComponent: RootDocument,
});

function RootLayout() {
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    return scheduleAfterLoad(() => {
      void initializeAnalytics();
      void import("@vercel/speed-insights")
        .then(({ injectSpeedInsights }) => {
          injectSpeedInsights({ framework: "tanstack-start" });
        })
        .catch(() => undefined);
    });
  }, []);

  return (
    <ThemeProvider>
      <SiteNav />
      <PageTransition>
        <Outlet />
      </PageTransition>
    </ThemeProvider>
  );
}

const INLINE_STYLE_HTML = {
  __html:
    import.meta.env.SSR || !("document" in globalThis)
      ? inlineStyles
      : (document.getElementById("app-styles")?.textContent ?? ""),
};

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <HeadContent />
        {!import.meta.env.DEV && (
          <style
            id="app-styles"
            suppressHydrationWarning
            dangerouslySetInnerHTML={INLINE_STYLE_HTML}
          />
        )}
      </head>
      <body className="antialiased">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
