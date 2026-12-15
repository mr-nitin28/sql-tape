import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { createHash } from "node:crypto";

let template: Uint8Array;
let filename: string;
export default defineConfig({
  base: "./",
  plugins: [
    react(),
    tailwind(),
    {
      name: "workbench-offline",
      apply: "build",
      async config() {
        // Build an empty, version-matched cluster. No workspace data enters this process.
        const { PGlite } = await import("@electric-sql/pglite");
        const db = await PGlite.create();
        try {
          template = new Uint8Array(
            await (await db.dumpDataDir("gzip")).arrayBuffer(),
          );
          filename =
            "assets/empty-" +
            createHash("sha256").update(template).digest("hex").slice(0, 16) +
            ".tar.gz";
          return {
            define: {
              __EMPTY_CLUSTER__: JSON.stringify(filename.split("/")[1]),
            },
          };
        } finally {
          await db.close();
        }
      },
      generateBundle(_, bundle) {
        this.emitFile({ type: "asset", fileName: filename, source: template });
        const assets = [
          "./",
          ...new Set(
            [...Object.keys(bundle), filename].map((name) => `./${name}`),
          ),
        ];
        const version = createHash("sha256")
          .update("2\n" + assets.join("\n"))
          .digest("hex")
          .slice(0, 16);
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `
            const scope = self.registration.scope;
            const prefix = "sql-lab-" + scope + "-";
            const cacheName = prefix + ${JSON.stringify(version)};
            const precache = new Set(${JSON.stringify(assets)}.map(asset => new URL(asset, scope).href));
            self.addEventListener("install", event => {
              event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(${JSON.stringify(assets)})));
            });
            self.addEventListener("activate", event => {
              event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));
            });
            self.addEventListener("fetch", event => {
              const url = new URL(event.request.url);
              if (event.request.method !== "GET" || url.origin !== location.origin) return;
              event.respondWith(caches.open(cacheName).then(async cache => {
                if (event.request.mode === "navigate") {
                  try {
                    const fresh = await fetch(event.request);
                    if (fresh.ok) return fresh;
                  } catch {
                    /* Offline fallback handled below. */
                  }
                  return await cache.match(new URL("./", scope).href, { ignoreVary: true }) || fetch(event.request);
                }
                if (!precache.has(url.href)) return fetch(event.request);
                return await cache.match(event.request, { ignoreVary: true }) || fetch(event.request);
              }));
            });`,
        });
      },
    },
  ],
  worker: { format: "es" },
  assetsInclude: ["**/*.data"],
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
});
