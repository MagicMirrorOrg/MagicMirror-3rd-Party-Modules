import { mkdtemp, rm, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { tmpdir } from "node:os";

const script = fileURLToPath(new URL("../../validate-archived-modules.ts", import.meta.url));

test("archived module validation reports only modules not marked outdated", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "archived-modules-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "modules.json");
  const modules = [
    { id: "owner/archived", url: "https://github.com/owner/archived", isArchived: true },
    { id: "owner/outdated", url: "https://github.com/owner/outdated", isArchived: true, outdated: "Archived" },
    { id: "owner/active", url: "https://github.com/owner/active", isArchived: false },
    { id: "owner/unknown", url: "https://github.com/owner/unknown", isArchived: null }
  ];
  await writeFile(file, JSON.stringify({ modules }));
  const result = spawnSync(process.execPath, [script, file], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /owner\/archived: https:\/\/github\.com\/owner\/archived/u);
  assert.doesNotMatch(result.stderr, /owner\/outdated|owner\/active|owner\/unknown/u);
  assert.match(result.stderr, /Check for an active fork\. If one exists, update the module entry to use it\./u);
  assert.match(result.stderr, /Otherwise, move the module to the Outdated Modules section and mark it as Abandoned\./u);

  await writeFile(file, JSON.stringify({ modules: modules.slice(1) }));
  const clean = spawnSync(process.execPath, [script, file], { encoding: "utf8" });
  assert.equal(clean.status, 0);
});

test("archived module validation rejects missing or invalid catalogue data", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "invalid-archived-modules-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const contents = ["not json", "{}", JSON.stringify({ modules: [{ id: "owner/repo", url: "https://github.com/owner/repo", isArchived: "true" }] })];
  const files = contents.map((content, index) => join(root, `${index}.json`));
  await Promise.all(files.map((file, index) => writeFile(file, contents[index])));
  for (const file of files) {
    const result = spawnSync(process.execPath, [script, file], { encoding: "utf8" });
    assert.equal(result.status, 2);
    assert.notEqual(result.stderr, "");
  }
  const missing = spawnSync(process.execPath, [script, join(root, "missing.json")], { encoding: "utf8" });
  assert.equal(missing.status, 2);
  assert.notEqual(missing.stderr, "");
});
