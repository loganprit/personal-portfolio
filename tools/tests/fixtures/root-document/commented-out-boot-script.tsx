// Root-document fixture: the boot script is commented out.
import type { ReactNode } from "react";
import { HeadContent, Outlet, createRootRoute } from "@tanstack/react-router";
import { ThemeProvider } from "@/components/theme/ThemeProvider";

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
      <head>
        {/* <script dangerouslySetInnerHTML={{ __html: themeScript }} /> */}
        <HeadContent />
      </head>
      <body>{children}</body>
    </html>
  ),
});
