/**
 * Native app icons from Logos/New Logo/LogoNoBox.png.
 * Pads that reel to a square, writes assets/icon-only.png, then runs
 * @capacitor/assets for iOS + Android. Does not change the splash.
 */
import { mkdirSync, copyFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const sourcePath = path.join(root, "Logos/New Logo/LogoNoBox.png");
const assetsDir = path.join(root, "assets");
const iconOnlyPath = path.join(assetsDir, "icon-only.png");
const ICON_PX = 1024;
const BG = "#000000";

mkdirSync(assetsDir, { recursive: true });

const meta = await sharp(sourcePath).metadata();
const side = Math.max(meta.width, meta.height);
const left = Math.floor((side - meta.width) / 2);
const right = side - meta.width - left;
const top = Math.floor((side - meta.height) / 2);
const bottom = side - meta.height - top;

const squared = await sharp(sourcePath)
  .extend({
    top,
    bottom,
    left,
    right,
    background: BG,
  })
  .flatten({ background: BG })
  .png()
  .toBuffer();

await sharp(squared)
  .resize(ICON_PX, ICON_PX, { fit: "fill" })
  .png()
  .toFile(iconOnlyPath);
console.log("Wrote", path.relative(root, iconOnlyPath), `(${ICON_PX}×${ICON_PX})`);

await sharp(iconOnlyPath)
  .resize(512, 512)
  .png()
  .toFile(path.join(assetsDir, "play-icon-512.png"));
console.log("Wrote assets/play-icon-512.png (512×512)");

const args = [
  "@capacitor/assets",
  "generate",
  "--ios",
  "--android",
  "--iconBackgroundColor",
  BG,
  "--iconBackgroundColorDark",
  BG,
];
const run = spawnSync("npx", args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
if (run.status !== 0) {
  process.exit(run.status ?? 1);
}

/** Adaptive icons (API 26+) use foreground + background; sync foreground from full icon. */
const androidRes = path.join(root, "android", "app", "src", "main", "res");
for (const dir of readdirSync(androidRes)) {
  if (!dir.startsWith("mipmap-")) continue;
  const launcher = path.join(androidRes, dir, "ic_launcher.png");
  const foreground = path.join(androidRes, dir, "ic_launcher_foreground.png");
  try {
    copyFileSync(launcher, foreground);
  } catch {
    /* density may omit foreground */
  }
}

console.log("Capacitor iOS + Android icon assets updated.");
