// Root-document fixture: the boot script sits before <head>, which has attributes.
import type { ReactNode } from "react";
import { HeadContent, Outlet, createRootRoute } from "@tanstack/react-router";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { themeScript } from "@/lib/theme-script";

export const Route = createRootRoute({
  component: () => (
    <ThemeProvider>
      <div className="manual-spine" />
      <Outlet />
    </ThemeProvider>
  ),
  notFoundComponent: () => null,
  shellComponent: ({ children }: { children: ReactNode }) => (
    <html lang="en" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      <head data-x="1">
        <HeadContent />
      </head>
      <body>{children}</body>
    </html>
  ),
});
