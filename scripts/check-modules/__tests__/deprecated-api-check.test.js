import * as fsPromises from "node:fs/promises";
import { strict as assert } from "node:assert";
import { join } from "node:path";
import { runEslintCheck } from "../eslint-check.ts";
import { test } from "node:test";
import { tmpdir } from "node:os";

test("structured checks report deprecated Date.getYear usage", async (context) => {
  const root = await fsPromises.mkdtemp(join(tmpdir(), "eslint-deprecated-get-year-test-"));
  context.after(() => fsPromises.rm(root, { recursive: true, force: true }));
  await fsPromises.writeFile(join(root, "module.js"), "const date = new Date(); date.getYear();\n");

  const issues = await runEslintCheck(root, false);
  assert.deepEqual(issues.filter((issue) => issue.ruleId === "text-deprecated-getYear").map((issue) => issue.severity), ["warning"]);
});
