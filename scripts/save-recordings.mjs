// Dev-server endpoint for scripts/record-site.js and scripts/record-fast.js: saves a recording of what the
// site plays (and its timing) to tunes/<id>/analysis/, so
// the toolkit's analyze-profile can measure our band exactly like a reference track.
// POST /__recording?tune=<id>&name=<name>.webm|json saves the body as it is. With &pcm=f32le&rate=<Hz>&channels=<n>
// the body is raw interleaved 32-bit float samples (an offline render), which ffmpeg encodes into <name>: .webm as
// Opus at 256 kbps (what MediaRecorder records), .flac or .wav losslessly.
// Only active under `npm run dev`.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CODECS = { ".webm": ["-c:a", "libopus", "-b:a", "256k"], ".flac": ["-c:a", "flac"], ".wav": ["-c:a", "pcm_f32le"] };

export default function saveRecordings() {
  return {
    name: "save-recordings",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__recording", (req, res) => {
        const url = new URL(req.url ?? "", "http://localhost");
        const tune = url.searchParams.get("tune") ?? "";
        const name = url.searchParams.get("name") ?? "";
        const pcm = url.searchParams.get("pcm");
        const rate = Number(url.searchParams.get("rate"));
        const channels = Number(url.searchParams.get("channels") ?? 2);
        const fail = (message) => {
          res.statusCode = 400;
          res.end(message);
        };
        if (req.method !== "POST" || !/^[a-z0-9-]+$/.test(tune) || !/^[a-z0-9-]+\.(webm|json|flac|wav)$/.test(name)) {
          return fail("POST /__recording?tune=<id>&name=<name>.webm|json (raw PCM: &pcm=f32le&rate=<Hz>&channels=<n>, to .webm|flac|wav)");
        }
        if (pcm !== null && (pcm !== "f32le" || !(rate > 0) || !(channels > 0) || name.endsWith(".json"))) return fail("pcm=f32le needs rate, channels and an audio name");
        if (pcm === null && /\.(flac|wav)$/.test(name)) return fail(".flac and .wav are written from pcm=f32le only");
        const dir = path.resolve("tunes", tune, "analysis");
        const file = path.join(dir, name);
        const saved = path.join("tunes", tune, "analysis", name);
        fs.mkdirSync(dir, { recursive: true });
        if (pcm === null) {
          const chunks = [];
          req.on("data", (c) => chunks.push(c));
          req.on("end", () => {
            fs.writeFileSync(file, Buffer.concat(chunks));
            res.end(saved);
          });
          return;
        }
        const args = ["-hide_banner", "-loglevel", "error", "-y", "-f", "f32le", "-ar", String(rate), "-ac", String(channels), "-i", "pipe:0"];
        const ffmpeg = spawn("ffmpeg", [...args, ...CODECS[path.extname(name)], file]);
        let errors = "";
        ffmpeg.stderr.on("data", (d) => (errors += d));
        ffmpeg.on("error", (e) => fail(`ffmpeg: ${e.message}`));
        ffmpeg.on("close", (code) => {
          if (code === 0) res.end(saved);
          else fail(`ffmpeg exited ${code}: ${errors}`);
        });
        req.pipe(ffmpeg.stdin);
      });
    },
  };
}
