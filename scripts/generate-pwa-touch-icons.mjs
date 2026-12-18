/**
 * Resizes the squared reel (assets/icon-only.png) for the install icon.
 * Run `npm run icons:app` first if that 1024 master is missing.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const sourcePath = path.join(root, "assets", "icon-only.png");

const sizes = [
  { file: "apple-touch-icon.png", size: 180 },
  { file: "pwa-icon-192.png", size: 192 },
  { file: "pwa-icon-512.png", size: 512 },
];

for (const { file, size } of sizes) {
  const dest = path.join(root, "public", file);
  await sharp(sourcePath).resize(size, size).png().toFile(dest);
  console.log("Wrote", path.relative(root, dest), `(${size}×${size})`);
}
