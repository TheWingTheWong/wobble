// Render the sky animation of one star to a GIF via headless Chrome + ffmpeg.
//   node scripts/animate.ts <source_id> [frames=48] [modes=full,loop,orbit] [out=assets/wobble.gif]
// With several modes, each gets the full 66 months and the clips are joined.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";

const [id, framesArg = "48", modesArg = "full,loop,orbit", out = "assets/wobble.gif"] = process.argv.slice(2);
const modes = modesArg.split(",");
const frames = Number(framesArg);
const dir = "/tmp/wobble-frames";
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
let n = 0;
for (const mode of modes) {
  for (let k = 0; k < frames; k++) {
    const t = (k + 1) / frames;
    const file = `${dir}/f${String(n++).padStart(3, "0")}.png`;
    execFileSync("node", ["scripts/screenshot.ts", file, `${id}`, "640", "560", `t=${t.toFixed(4)}&mode=${mode}&embed`], { stdio: "ignore" });
    // hold the completed path for a few frames before the next view
    if (k === frames - 1) for (let h = 0; h < 6; h++) execFileSync("cp", [file, `${dir}/f${String(n++).padStart(3, "0")}.png`]);
  }
}
// Two-pass palette for a clean GIF; hold the last frame for a moment.
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "8", "-i", `${dir}/f%03d.png`, "-vf",
  "scale=560:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4",
  out]);
console.log(`wrote ${out}`);
