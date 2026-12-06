// Render the sky animation of one star to assets/<name>.gif via headless Chrome + ffmpeg.
//   node scripts/animate.ts <source_id> [frames=48] [mode=orbit] [out=assets/wobble.gif]
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";

const [id, framesArg = "48", mode = "orbit", out = "assets/wobble.gif"] = process.argv.slice(2);
const frames = Number(framesArg);
const dir = "/tmp/wobble-frames";
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
for (let k = 0; k < frames; k++) {
  const t = (k + 1) / frames;
  execFileSync("node", ["scripts/screenshot.ts", `${dir}/f${String(k).padStart(3, "0")}.png`, `${id}`, "640", "560", `t=${t.toFixed(4)}&mode=${mode}&embed`], { stdio: "ignore" });
}
// Two-pass palette for a clean GIF; hold the last frame for a moment.
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "8", "-i", `${dir}/f%03d.png`, "-vf",
  "tpad=stop_mode=clone:stop_duration=2,scale=560:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4",
  out]);
console.log(`wrote ${out}`);
