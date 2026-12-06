// Root-document fixture: a valid shell whose imports are renamed. It must pass.
import type { ReactNode } from "react";
import {
  HeadContent as Head,
  Outlet,
  createRootRoute,
} from "@tanstack/react-router";
import { ThemeProvider as Theme } from "@/components/theme/ThemeProvider";
import { themeScript as inlineBoot } from "@/lib/theme-script";

export const Route = createRootRoute({
  component: () => (
    <Theme>
      <div className="manual-spine" />
      <Outlet />
    </Theme>
  ),
  notFoundComponent: () => null,
  shellComponent: ({ children }: { children: ReactNode }) => (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: inlineBoot }} />
        <Head />
      </head>
      <body>{children}</body>
    </html>
  ),
});
