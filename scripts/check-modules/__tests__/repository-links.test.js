import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { analyzeModule } from "../module-analyzer.ts";
import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { tmpdir } from "node:os";

test("analyzer reports stale master links to the module repository", async (context) => {
  const moduleRoot = await mkdtemp(join(tmpdir(), "repository-links-test-"));
  context.after(() => rm(moduleRoot, { recursive: true, force: true }));
  const readmePath = join(moduleRoot, "README.md");
  await writeFile(readmePath, [
    "[own source](https://github.com/example/MMM-Test/blob/master/MMM-Test.js)",
    "[external source](https://github.com/other/project/blob/master/file.js)"
  ].join("\n"));

  const moduleUrl = "https://github.com/example/MMM-Test";
  const mainResult = await analyzeModule(moduleRoot, "MMM-Test", moduleUrl, [readmePath], "main");
  const masterResult = await analyzeModule(moduleRoot, "MMM-Test", moduleUrl, [readmePath], "master");
  const staleLinkIssues = mainResult.issues.filter((issue) => issue.ruleId === "repo-recommend-stale-master-link");

  assert.equal(staleLinkIssues.length, 1);
  assert.match(staleLinkIssues[0].message, /old `master` branch while the default branch is `main`/u);
  assert.equal(masterResult.issues.filter((issue) => issue.ruleId === "repo-recommend-stale-master-link").length, 0);
});
