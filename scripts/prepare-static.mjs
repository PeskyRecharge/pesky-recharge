import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const output = resolve("dist");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const name of ["css", "javascript", "img"]) {
  await cp(resolve(name), resolve(output, name), { recursive: true });
}

for (const name of await readdir(".")) {
  if (
    name.endsWith(".html") ||
    ["manifest.json", "sitemap.xml", "sw.js"].includes(name)
  ) {
    await cp(resolve(name), resolve(output, name));
  }
}
