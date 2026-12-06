// Root-document fixture: RootLayout no longer mounts ThemeProvider.
import type { ReactNode } from "react";
import { HeadContent, Outlet, createRootRoute } from "@tanstack/react-router";
import { themeScript } from "@/lib/theme-script";

export const Route = createRootRoute({
  component: () => (
    <>
      <div className="manual-spine" />
      <Outlet />
    </>
  ),
  notFoundComponent: () => null,
  shellComponent: ({ children }: { children: ReactNode }) => (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <HeadContent />
      </head>
      <body>{children}</body>
    </html>
  ),
});
