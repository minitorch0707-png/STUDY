// Copies third-party runtime assets into public/vendor so the app works fully
// offline (no CDN): KaTeX's stylesheet and maths fonts, and the sketch pad's
// (Excalidraw) stylesheet and handwriting fonts. They're linked as plain files
// rather than imported, which also keeps the dev server from reloading in a loop.
// Runs automatically before `npm run dev`, `npm run build`, the demo and the
// desktop build. public/vendor is generated, not committed.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "public", "vendor");

const fontsSrc = path.join(root, "node_modules", "@excalidraw", "excalidraw", "dist", "prod", "fonts");
const fontsDst = path.join(out, "excalidraw", "fonts");
if (fs.existsSync(fontsSrc)) {
  fs.mkdirSync(fontsDst, { recursive: true });
  for (const family of fs.readdirSync(fontsSrc)) {
    if (family === "Xiaolai") continue; // Chinese/Japanese handwriting font (13 MB); falls back to system fonts
    fs.cpSync(path.join(fontsSrc, family), path.join(fontsDst, family), { recursive: true });
  }
}
const katexSrc = path.join(root, "node_modules", "katex", "dist");
if (fs.existsSync(katexSrc)) {
  const dst = path.join(out, "katex");
  fs.mkdirSync(dst, { recursive: true });
  fs.copyFileSync(path.join(katexSrc, "katex.min.css"), path.join(dst, "katex.min.css"));
  fs.cpSync(path.join(katexSrc, "fonts"), path.join(dst, "fonts"), { recursive: true });
}
const exCss = path.join(root, "node_modules", "@excalidraw", "excalidraw", "dist", "prod", "index.css");
if (fs.existsSync(exCss)) fs.copyFileSync(exCss, path.join(out, "excalidraw", "index.css"));

console.log("› Vendor assets ready (public/vendor)");
