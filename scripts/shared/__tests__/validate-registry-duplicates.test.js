import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { tmpdir } from "node:os";

test("registry duplicate validation reports the retained and ignored entries", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "registry-duplicates-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const scriptDir = join(root, "scripts");
  const dataDir = join(root, "website", "data");
  const summaryPath = join(root, "summary.md");
  await Promise.all([mkdir(scriptDir), mkdir(dataDir, { recursive: true })]);
  const script = join(scriptDir, "validate-registry-duplicates.ts");
  await Promise.all([
    copyFile(fileURLToPath(new URL("../../validate-registry-duplicates.ts", import.meta.url)), script),
    writeFile(join(dataDir, "registry_duplicates.json"), JSON.stringify([{
      duplicate: { maintainer: "Other", name: "MMM-Duplicate", url: "https://github.com/EXAMPLE/mmm-one" },
      kept: { maintainer: "Example", name: "MMM-One", url: "https://github.com/example/MMM-One" },
      url: "https://github.com/example/mmm-one"
    }]))
  ]);

  const result = spawnSync(process.execPath, [script], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_STEP_SUMMARY: summaryPath }
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /VALIDATION FAILED: 1 duplicate registry entries/u);
  assert.match(result.stderr, /kept: MMM-One/u);
  assert.match(result.stderr, /duplicate: MMM-Duplicate/u);
  assert.match(await readFile(summaryPath, "utf8"), /Duplicate registry entries/u);
});
