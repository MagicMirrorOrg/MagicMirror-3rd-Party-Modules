import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { tmpdir } from "node:os";

test("skipped module validation reports appropriate remediation", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "skipped-modules-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const scriptDir = join(root, "scripts");
  const dataDir = join(root, "website", "data");
  await Promise.all([mkdir(scriptDir), mkdir(dataDir, { recursive: true })]);
  const script = join(scriptDir, "validate-skipped-modules.ts");
  await Promise.all([
    copyFile(fileURLToPath(new URL("../../validate-skipped-modules.ts", import.meta.url)), script),
    writeFile(join(dataDir, "skipped_modules.json"), JSON.stringify([
      { name: "MMM-Test", url: "https://github.com/example/MMM-Test", reason: "Not found", metadata: { category: "NOT_FOUND" } }
    ]))
  ]);
  const result = spawnSync(process.execPath, [script], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /MMM-Test \(https:\/\/github\.com\/example\/MMM-Test\)/u);
  assert.match(result.stdout, /Resolve temporary network or access errors/u);
  assert.match(result.stdout, /permanently unavailable repository, check for an active fork\. If one exists, update the module entry to use it\./u);
  assert.match(result.stdout, /Otherwise, move the module to the Outdated Modules section and mark it as Abandoned\./u);
});
