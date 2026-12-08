// Headless render:  node render.mjs --props p.json --out out.mp4 [--kind still] [--format square]
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const inputProps = JSON.parse(fs.readFileSync(args.props, "utf8"));
const browserExecutable = process.env.BROWSER_EXECUTABLE || null;
const chromeMode = process.env.CHROME_MODE || "headless-shell";
// Remotion refuses more tabs than there are cores
const concurrency = Math.max(1, Math.min(Number(process.env.RENDER_CONCURRENCY) || 1, os.cpus().length));

// 3D graphics need WebGL in headless Chrome: "angle" uses your GPU, "swangle" draws in software
const chromiumOptions = { gl: process.env.REMOTION_GL || "angle" };

console.log("Bundling");
const serveUrl = await bundle({ entryPoint: path.join(here, "src/video/index.ts"), publicDir: null });
const id = "Reel"; // the size comes from the project (props.project.format)
const composition = await selectComposition({ serveUrl, id, inputProps, browserExecutable, chromeMode, chromiumOptions });
const common = { serveUrl, composition, inputProps, browserExecutable, chromeMode, chromiumOptions, timeoutInMilliseconds: 120000 };

if (args.kind === "still") {
  await renderStill({ ...common, output: args.out, frame: composition.durationInFrames - 2 });
} else {
  let last = -1;
  await renderMedia({
    ...common,
    codec: "h264",
    crf: 16,
    imageFormat: "jpeg",
    pixelFormat: "yuv420p",
    audioBitrate: "192k",
    outputLocation: args.out,
    concurrency,
    offthreadVideoCacheSizeInBytes: 512 * 1024 * 1024,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 100);
      if (p !== last) console.log("PROGRESS " + (last = p) / 100);
    },
  });
}
console.log("Done " + args.out);
process.exit(0);
