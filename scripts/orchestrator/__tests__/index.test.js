import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { parsePipelineOptions, publishCatalogue } from "../index.ts";
import assert from "node:assert/strict";
import { join } from "node:path";
import { shouldBootstrapWiki } from "../entry.ts";
import test from "node:test";
import { tmpdir } from "node:os";

test("parses pipeline options in one place", () => {
  assert.deepEqual(parsePipelineOptions([
    "--workers=3",
    "--local-only",
    "--no-cache"
  ]), {
    cacheDisabled: true,
    localOnly: true,
    workerCount: 3
  });
});

test("rejects invalid numeric pipeline options", () => {
  assert.throws(() => parsePipelineOptions(["--workers=0"]), /positive integer/u);
});

test("bootstraps the wiki only for non-local pipeline runs", () => {
  assert.equal(shouldBootstrapWiki([]), true);
  assert.equal(shouldBootstrapWiki(["--local-only"]), false);
});

test("publishes validated catalogue outputs and markdown without changing unchanged outputs", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "catalogue-publish-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  await mkdir(join(projectRoot, "website", "data"), { recursive: true });
  const events = [];
  const logger = { format: "json", info: (message, details) => events.push(details?.artifactId ?? message) };
  const modules = [{
    category: "Test",
    description: "Test module",
    id: "owner/module-a",
    issues: [{ message: "Add a changelog.", severity: "warning" }],
    maintainer: "Owner",
    maintainerURL: "https://github.com/owner",
    name: "module-a",
    url: "https://github.com/owner/module-a"
  }];

  await publishCatalogue(modules, projectRoot, logger);
  const files = ["data/issues.json", "data/modules.json", "data/modules.min.json", "data/stats.json", "result.md"];
  const outputs = await Promise.all(files.map((file) => readFile(join(projectRoot, "website", file), "utf8")));
  const stats = JSON.parse(outputs[3]);
  assert.match(outputs[4], /Add a changelog\./u);
  assert.ok(outputs[4].includes(`Last update: ${stats.lastUpdate}`));
  assert.deepEqual(events.filter((event) => event.endsWith("-json") || event === "modules-json-min"), [
    "issues-json",
    "modules-json",
    "modules-json-min",
    "stats-json"
  ]);
  assert.ok(events.indexOf("Generating result markdown") > events.indexOf("stats-json"));

  await publishCatalogue(modules, projectRoot, logger);
  assert.deepEqual(await Promise.all(files.map((file) => readFile(join(projectRoot, "website", file), "utf8"))), outputs);
});

test("does not generate markdown when catalogue validation fails", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "catalogue-publish-invalid-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  await mkdir(join(projectRoot, "website", "data"), { recursive: true });
  const resultPath = join(projectRoot, "website", "result.md");
  await writeFile(resultPath, "previous result", "utf8");
  const logger = { format: "json", info: () => null };

  await assert.rejects(publishCatalogue([], projectRoot, logger), /Stage "publish" produced invalid artifact "modules-json"/u);
  assert.equal(await readFile(resultPath, "utf8"), "previous result");
});
