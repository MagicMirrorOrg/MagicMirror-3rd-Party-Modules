import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { formatIssues } from "../issue.ts";
import { join } from "node:path";
import { runEslintCheck } from "../eslint-check.ts";
import test from "node:test";
import { tmpdir } from "node:os";

test("runtime HTTP imports must be declared in package.json", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "undeclared-http-dependency-test-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const sourcePath = join(root, "node_helper.js");
  const packagePath = join(root, "package.json");
  await writeFile(sourcePath, "const request = require('request');\nconst fetch = require('node-fetch');\nconst ical = require('ical');\nconst validUrl = require('valid-url');\nconst digestFetch = require('digest-fetch');\n// const ignored = require('axios');\n");
  await writeFile(packagePath, JSON.stringify({ type: "commonjs" }));

  const missingIssues = await runEslintCheck(root, false);
  const missing = formatIssues(missingIssues);
  const undeclared = missingIssues.filter((issue) => issue.ruleId === "pkg-error-undeclared-http-dependency");
  assert.equal(undeclared.length, 5);
  assert.ok(undeclared.every((issue) => issue.category === "Error" && issue.severity === "error"));
  assert.ok(missing.some((issue) => issue.includes("request is imported but not declared")));
  assert.ok(missing.some((issue) => issue.includes("node-fetch is imported but not declared")));
  assert.ok(missing.some((issue) => issue.includes("ical is imported but not declared")));
  assert.ok(missing.some((issue) => issue.includes("valid-url is imported but not declared")));
  assert.ok(missing.some((issue) => issue.includes("digest-fetch is imported but not declared")));
  assert.equal(missingIssues.filter((issue) => issue.ruleId === "text-recommend-node-fetch").length, 1);
  assert.equal(missingIssues.filter((issue) => issue.ruleId === "text-deprecated-request").length, 1);

  await writeFile(packagePath, JSON.stringify({
    type: "commonjs",
    dependencies: {
      "digest-fetch": "^2.0.0",
      "node-fetch": "^3.0.0",
      ical: "^0.8.0",
      request: "^2.88.0",
      "valid-url": "^1.0.9"
    }
  }));
  const declaredIssues = await runEslintCheck(root, false);
  const declared = formatIssues(declaredIssues);
  assert.equal(declared.some((issue) => issue.includes("not declared in `package.json`")), false);
  assert.equal(declaredIssues.filter((issue) => issue.ruleId === "text-recommend-node-fetch").length, 1);
  assert.equal(declaredIssues.filter((issue) => issue.ruleId === "text-deprecated-request").length, 1);

  const testDir = join(root, "tests");
  await mkdir(testDir);
  await writeFile(join(testDir, "fixture.js"), "const fetch = require('node-fetch');\n");
  await writeFile(packagePath, JSON.stringify({ type: "commonjs" }));
  const testOnly = formatIssues(await runEslintCheck(root, false));
  assert.equal(testOnly.filter((issue) => issue.includes("tests/fixture.js") && issue.includes("not declared in `package.json`")).length, 0);
});
