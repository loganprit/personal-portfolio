import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, type Plugin } from "vite";

const INLINE_SSR_SUFFIX = "?inline-ssr";
const INLINE_SSR_PREFIX = "\0inline-ssr:";
const INLINE_SSR_EXT = ".js";

function inlineProdStyles(): Plugin {
  let isBuild = false;
  return {
    name: "inline-prod-styles",
    enforce: "pre",
    configResolved(config) {
      isBuild = config.command === "build";
    },
    async resolveId(id, importer, options) {
      if (!id.endsWith(INLINE_SSR_SUFFIX)) return null;
      const basePath = id.slice(0, -INLINE_SSR_SUFFIX.length);
      const resolved = await this.resolve(basePath, importer, {
        ...options,
        skipSelf: true,
      });
      if (!resolved) return null;
      return `${INLINE_SSR_PREFIX}${resolved.id}${INLINE_SSR_EXT}`;
    },
    load(id) {
      if (!id.startsWith(INLINE_SSR_PREFIX) || !id.endsWith(INLINE_SSR_EXT)) {
        return null;
      }
      if (isBuild && this.environment.name === "ssr") {
        const target = id.slice(
          INLINE_SSR_PREFIX.length,
          -INLINE_SSR_EXT.length,
        );
        return `import css from ${JSON.stringify(`${target}?inline`)};\nexport default css;`;
      }
      return 'export default "";';
    },
  };
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
    inlineProdStyles(),
    tanstackStart(),
    nitro(),
    viteReact(),
    tailwindcss(),
  ],
});
