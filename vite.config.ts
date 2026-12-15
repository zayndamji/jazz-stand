import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";
import saveRecordings from "./scripts/save-recordings.mjs";
import { renderWorker, type PrecacheFile } from "./src/pwa/precache";
import { isArchivedChart } from "./src/archive";

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

/** Writes sw.js into the build with the list of files to keep for offline use. */
function pwa(): Plugin {
  let publicDir = "";
  return {
    name: "jazz-stand-pwa",
    apply: "build",
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      const files: PrecacheFile[] = Object.values(bundle).map((item) => ({
        path: item.fileName,
        content: item.type === "chunk" ? item.code : Buffer.from(item.source).toString("base64"),
      }));
      if (publicDir) {
        for (const file of walk(publicDir)) {
          // Vercel reads vercel.json from the uploaded dist/ and may not serve it, and one missing file fails the whole precache.
          if (relative(publicDir, file) === "vercel.json") continue;
          files.push({ path: relative(publicDir, file).split("\\").join("/"), content: readFileSync(file, "base64") });
        }
      }
      const template = readFileSync(join(import.meta.dirname, "src/pwa/sw.js"), "utf8");
      this.emitFile({ type: "asset", fileName: "sw.js", source: renderWorker(template, files) });
    },
  };
}

/**
 * The temporary archive (src/archive.ts): every file the site imports from an archived tune (its chart, lead sheet and
 * performance) loads as nothing, on the dev server and in builds, so none of it ships and the library doesn't list it.
 * `JAZZ_STAND_ARCHIVE=1` turns this off for a run; tests always see everything.
 */
const SHOW_ALL = process.env.JAZZ_STAND_ARCHIVE === "1" || !!process.env.VITEST;
function archive(): Plugin {
  const archived = (dir: string) => {
    try {
      return isArchivedChart(JSON.parse(readFileSync(join(dir, "chart.json"), "utf8")));
    } catch {
      return false;
    }
  };
  return {
    name: "jazz-stand-archive",
    enforce: "pre",
    load(id) {
      if (SHOW_ALL) return null;
      const m = /^(.*[/\\]tunes[/\\][^/\\]+)[/\\](chart\.json|head\.musicxml|performance\.json)(\?.*)?$/.exec(id);
      if (!m || !archived(m[1])) return null;
      // JSON goes on through Vite's JSON plugin (a chart or performance of null); a lead sheet, read raw, is empty.
      return m[2].endsWith(".json") ? "null" : 'export default ""';
    },
  };
}

export default defineConfig({
  plugins: [react(), saveRecordings(), archive(), pwa()],
  define: { __SHOW_ARCHIVE__: JSON.stringify(SHOW_ALL) },
  // Agent worktrees live in .claude/worktrees: their tests are theirs to run, and a file
  // written there (an index.html) must not reload the page. Nor must a saved recording.
  server: { watch: { ignored: ["**/.claude/worktrees/**", "**/tunes/*/analysis/**"] } },
  // Some style tests play long takes over many seeds (2 s alone), slower under a full parallel run.
  test: { exclude: [...configDefaults.exclude, ".claude/**"], testTimeout: 15000 },
});
