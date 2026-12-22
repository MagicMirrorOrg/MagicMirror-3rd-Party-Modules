import * as fsPromises from "node:fs/promises";
import { analyzeModule } from "../../check-modules/module-analyzer.ts";
import { analyzeModule as analyzeWorkerModule } from "../../workers/module-analysis.ts";
import { strict as assert } from "node:assert";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { tmpdir } from "node:os";

test("analyzer reports committed node_modules without scanning its contents", async (context) => {
  const moduleRoot = await fsPromises.mkdtemp(join(tmpdir(), "node-modules-analyzer-test-"));
  context.after(() => fsPromises.rm(moduleRoot, { recursive: true, force: true }));
  const nodeModulesPath = join(moduleRoot, "node_modules");
  const packagePath = join(moduleRoot, "package.json");
  await fsPromises.mkdir(nodeModulesPath);
  await fsPromises.writeFile(packagePath, "{}\n");

  const result = await analyzeModule(
    moduleRoot,
    "MMM-Test",
    "https://github.com/example/MMM-Test",
    [packagePath, nodeModulesPath]
  );

  assert.deepEqual(result.issues.filter((issue) => issue.ruleId === "structure-warning-node-modules"), [{
    category: "Warning",
    message: "Found directory `node_modules`. This shouldn't be uploaded. Add `node_modules/`to `.gitignore`.",
    ruleId: "structure-warning-node-modules",
    severity: "warning"
  }]);
});

test("worker scanner preserves a node_modules marker", async (context) => {
  const modulesDir = await fsPromises.mkdtemp(join(tmpdir(), "node-modules-worker-test-"));
  context.after(() => fsPromises.rm(modulesDir, { recursive: true, force: true }));
  const moduleRoot = join(modulesDir, "MMM-Test-----Alice");
  await fsPromises.mkdir(join(moduleRoot, "node_modules", "example"), { recursive: true });
  await fsPromises.writeFile(join(moduleRoot, "package.json"), "{}\n");
  await fsPromises.writeFile(join(moduleRoot, "node_modules", "example", "index.js"), "require('request');\n");
  const allIssues = [];

  await analyzeWorkerModule({
    id: "Alice/MMM-Test",
    issues: [],
    maintainer: "Alice",
    name: "MMM-Test",
    url: "https://github.com/Alice/MMM-Test"
  }, {
    analysisConfig: { deep: false, eslint: false, ncu: false, npmDeprecatedCheck: false },
    cacheEnabled: false,
    imagesDir: modulesDir,
    modulesDir,
    modulesTempDir: modulesDir,
    projectRoot: process.cwd()
  }, allIssues);

  assert.equal(allIssues.filter((issue) => issue.ruleId === "structure-warning-node-modules").length, 1);
  assert.equal(allIssues.some((issue) => issue.ruleId === "pkg-error-undeclared-http-dependency"), false);
});
