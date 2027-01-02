#!/usr/bin/env node
import path from "node:path";
import { cp, copyFile, mkdir, rm, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = path.join(ROOT, "next-app-dist");
const OUTPUT = path.join(ROOT, "cloudflare-production", "public");

async function assertFile(filePath, label) {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error(label + " is not a file.");
  } catch (_) {
    throw new Error("Required Cloudflare production asset is missing: " + label);
  }
}

async function main() {
  await assertFile(path.join(BUILD, "index.html"), "next-app-dist/index.html");
  await assertFile(path.join(ROOT, "sermon-preview", "index.html"), "sermon-preview/index.html");
  await assertFile(path.join(ROOT, "sermon", "cloud-sync.js"), "sermon/cloud-sync.js");

  await rm(OUTPUT, { recursive: true, force: true });
  await mkdir(OUTPUT, { recursive: true });
  await cp(BUILD, OUTPUT, { recursive: true });
  await cp(
    path.join(ROOT, "sermon-preview"),
    path.join(OUTPUT, "sermon-preview"),
    { recursive: true }
  );
  await copyFile(
    path.join(ROOT, "sermon", "cloud-sync.js"),
    path.join(OUTPUT, "sermon-preview", "cloud-sync.js")
  );

  process.stdout.write(JSON.stringify({
    output: path.relative(ROOT, OUTPUT),
    application: "next-app-dist/index.html",
    kerygma: "sermon-preview/index.html",
    kerygmaCloudSync: "sermon-preview/cloud-sync.js"
  }, null, 2) + "\n");
}

main().catch(error => {
  process.stderr.write((error && error.stack) || String(error));
  process.stderr.write("\n");
  process.exitCode = 1;
});
