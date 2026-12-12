import { mkdirSync, readFileSync, readdirSync, writeFileSync, statSync } from "node:fs";
import JSZip from "jszip";
const zip = new JSZip();
for (const name of readdirSync("dist", { recursive: true })) {
  const path = name.replaceAll("\\", "/");
  if (statSync("dist/" + name).isDirectory()) continue;
  if (path !== "index.html" && !path.startsWith("assets/")) throw new Error("Unexpected entry " + path);
  zip.file(path, readFileSync("dist/" + name));
}
mkdirSync("release", { recursive: true });
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
writeFileSync("release/Timefall-CF-v" + version + ".zip", await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
