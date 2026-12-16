import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "formflow-core-verify-"));
const checkout = join(scratch, "checkout");
const consumer = join(scratch, "consumer");
const environment = { ...process.env, npm_config_cache: process.env.npm_config_cache ?? join(scratch, "cache") };

function run(command, args, cwd, capture = false) {
  console.log(`> ${command} ${args.join(" ")}`);
  return execFileSync(command, args, {
    cwd,
    env: environment,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });
}

function node(args, cwd, capture = false) {
  return run(process.execPath, args, cwd, capture);
}

try {
  mkdirSync(checkout);
  for (const entry of [
    "src", "__tests__", "scripts", "package.json", "package-lock.json", "tsconfig.json",
    "tsconfig.test.json", "jest.config.js", "README.md", "LICENSE", "CHANGELOG.md", "MIGRATION.md",
  ]) {
    cpSync(join(root, entry), join(checkout, entry), { recursive: true });
  }
  run("npm", ["ci", "--no-audit", "--no-fund"], checkout);
  run("npm", ["run", "typecheck"], checkout);
  run("npm", ["test", "--", "--runInBand"], checkout);
  run("npm", ["run", "build"], checkout);
  const [pack] = JSON.parse(run("npm", ["pack", "--ignore-scripts", "--json"], checkout, true));
  const shipped = new Set(pack.files.map(({ path }) => path));
  assert(shipped.has("LICENSE"), "The tarball must include the MIT license");
  assert(![...shipped].some((path) => path.includes("modern-rule-builder") || path.includes("engine-rule-factory")));
  console.log(`Tarball ${pack.filename}, ${pack.entryCount} files, ${pack.size} B packed, ${pack.unpackedSize} B unpacked`);

  mkdirSync(consumer);
  writeFileSync(join(consumer, "package.json"), '{"name":"core-consumer","private":true,"type":"module"}\n');
  run("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", join(checkout, pack.filename)], consumer);

  const installed = join(consumer, "node_modules/@form-flow/core");
  const files = readdirSync(join(installed, "dist"), { recursive: true });
  for (const path of files.filter((name) => /\.d\.(m?ts)$/.test(name))) {
    assert(!readFileSync(join(installed, "dist", path), "utf8").includes("json-logic-js"), path);
  }

  const readme = readFileSync(join(checkout, "README.md"), "utf8");
  const snippet = readme.match(/<!-- quick-start -->\s*```ts\n([\s\S]+?)\n```\s*<!-- \/quick-start -->/)?.[1];
  assert(snippet, "The README quick start must contain an executable snippet");
  writeFileSync(join(consumer, "quickstart.ts"), snippet + "\n");
  writeFileSync(join(consumer, "require.cts"),
    'import core = require("@form-flow/core");\nconst form: core.FormFlowDefinition = { formId: "example", fields: [] };\nconsole.log(core.FormFlowRuleEvaluator.evaluateDefinition(form, {}));\n');

  const tsc = join(checkout, "node_modules/typescript/bin/tsc");
  node([tsc, "--strict", "--target", "es2020", "--module", "NodeNext", "quickstart.ts", "require.cts"], consumer);
  node([tsc, "--noEmit", "--strict", "--target", "es2020", "--module", "ESNext",
    "--moduleResolution", "Bundler", "quickstart.ts"], consumer);

  const output = node(["quickstart.js"], consumer, true);
  assert.match(output, /visible: true, required: false, disabled: false, readonly: false/);
  node(["--no-experimental-require-module", "require.cjs"], consumer);
  node(["--no-experimental-require-module", "-e", `
    const assert = require("node:assert/strict");
    const core = require("@form-flow/core");
    assert.equal(typeof core.createRuleBuilderHelpers().createState().rootGroup.groupId, "string");
    assert.throws(() => require("@form-flow/core/dist/rule/modern-rule-builder-engine"), {code:"ERR_PACKAGE_PATH_NOT_EXPORTED"});
    assert.equal(core.FormFlowRuleMapper, undefined);
    assert.equal(core.FormFlowEngineRuleFactory, undefined);
  `], consumer);

  writeFileSync(join(consumer, "index.html"), '<!doctype html><meta charset="utf-8"><script type="module" src="/quickstart.ts"></script>');
  node([join(checkout, "node_modules/vite/bin/vite.js"), "build"], consumer);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
