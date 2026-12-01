// Mac self-updater (no Apple Developer ID needed).
//
// Standard Electron auto-update on macOS requires a paid code-signing
// certificate. Instead: download the new LectureLab-Mac.zip from the latest
// GitHub release in the background, check its SHA-512 against the release's
// latest-mac.yml, unpack it with `ditto`, and when the student restarts (or
// quits), a tiny script swaps the app in /Applications and reopens it.
// Courses and progress live outside the app bundle, so they're untouched.

const { spawn, execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

/** /Applications/LectureLab.app (from …/Contents/MacOS/LectureLab). */
function currentBundle(app) {
  return path.resolve(app.getPath("exe"), "..", "..", "..");
}

/** Can we replace the app in place? Not when run from the disk image or a translocated (quarantined) copy. */
function canSelfUpdate(app) {
  const bundle = currentBundle(app);
  if (!bundle.endsWith(".app") || bundle.includes("/AppTranslocation/") || bundle.startsWith("/Volumes/")) return false;
  try {
    fs.accessSync(path.dirname(bundle), fs.constants.W_OK);
    fs.accessSync(bundle, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** Minimal reader for electron-builder's latest-mac.yml (version + the zip's url/sha512/size). */
function parseLatestYml(text) {
  const version = /^version:\s*['"]?([^'"\n]+)/m.exec(text)?.[1]?.trim();
  const files = [];
  const re = /-\s+url:\s*(\S+)\s*\n\s+sha512:\s*(\S+)\s*\n\s+size:\s*(\d+)/g;
  for (let m; (m = re.exec(text)); ) files.push({ url: m[1], sha512: m[2], size: Number(m[3]) });
  const zip = files.find((f) => f.url.endsWith(".zip"));
  return version && zip ? { version, zip } : null;
}

async function download(url, dest, size, onProgress) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
  const out = fs.createWriteStream(dest);
  const hash = crypto.createHash("sha512");
  let got = 0;
  for await (const chunk of res.body) {
    hash.update(chunk);
    got += chunk.length;
    if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
    onProgress?.(size ? got / size : 0);
  }
  await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
  return hash.digest("base64");
}

/**
 * Check GitHub for a newer version; if there is one, download and unpack it.
 * Resolves to { version, install(relaunch) } when ready, or null when up to date.
 */
async function prepareMacUpdate({ app, repo, newer, onProgress, log }) {
  const res = await fetch(`https://github.com/${repo}/releases/latest/download/latest-mac.yml`, { redirect: "follow", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Couldn't read the latest release (${res.status})`);
  const info = parseLatestYml(await res.text());
  if (!info) throw new Error("The latest release has no Mac update file.");
  if (!newer(info.version, app.getVersion())) return null;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lecturelab-update-"));
  const zipPath = path.join(dir, "update.zip");
  const url = /^https?:/.test(info.zip.url) ? info.zip.url : `https://github.com/${repo}/releases/download/v${info.version}/${info.zip.url}`;
  log?.(`Downloading LectureLab ${info.version}`);
  const sha = await download(url, zipPath, info.zip.size, onProgress);
  if (sha !== info.zip.sha512) throw new Error("The downloaded update was damaged (checksum mismatch). It will be tried again later.");
  const unpacked = path.join(dir, "unpacked");
  fs.mkdirSync(unpacked);
  execFileSync("/usr/bin/ditto", ["-x", "-k", zipPath, unpacked]);
  fs.rmSync(zipPath, { force: true });
  const newApp = fs.readdirSync(unpacked).find((f) => f.endsWith(".app"));
  if (!newApp) throw new Error("The update didn't contain the app.");

  let installed = false;
  return {
    version: info.version,
    /** Swap the app once this one has quit, then (optionally) reopen it. */
    install(relaunch = true) {
      if (installed) return;
      installed = true;
      const target = currentBundle(app);
      const script = path.join(dir, "swap.sh");
      fs.writeFileSync(
        script,
        `#!/bin/bash
# LectureLab update: wait for the app to quit, swap it, reopen it.
while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; done
TARGET=${JSON.stringify(target)}
NEW=${JSON.stringify(path.join(unpacked, newApp))}
OLD=${JSON.stringify(path.join(dir, "previous.app"))}
if mv "$TARGET" "$OLD" && mv "$NEW" "$TARGET"; then
  xattr -dr com.apple.quarantine "$TARGET" 2>/dev/null
  rm -rf "$OLD"
else
  [ -d "$OLD" ] && [ ! -d "$TARGET" ] && mv "$OLD" "$TARGET"
fi
${relaunch ? 'open "$TARGET"' : ""}
rm -rf ${JSON.stringify(dir)}
`,
        { mode: 0o755 },
      );
      spawn("/bin/bash", [script], { detached: true, stdio: "ignore" }).unref();
    },
  };
}

module.exports = { prepareMacUpdate, canSelfUpdate, parseLatestYml };
