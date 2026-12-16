import { execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const dist = new URL("dist/", root);
const tsc = fileURLToPath(new URL("node_modules/typescript/bin/tsc", root));

rmSync(dist, { recursive: true, force: true });
execFileSync(process.execPath, [tsc, "--project", "tsconfig.json"], { cwd: root, stdio: "inherit" });

const entry = 'export * from "./index.js";\n';
writeFileSync(new URL("index.mjs", dist), entry);
writeFileSync(new URL("index.d.mts", dist), entry);
