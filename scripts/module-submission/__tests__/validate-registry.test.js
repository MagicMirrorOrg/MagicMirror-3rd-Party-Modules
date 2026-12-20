import { describe, it } from "node:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { validateRegistry, validateRegistryDirectory } from "../validate-registry.ts";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";

const schema = JSON.parse(readFileSync(new URL("../../../module-submissions/registry.schema.json", import.meta.url), "utf8"));

function createModule (overrides = {}) {
  return {
    category: "Utilities",
    description: "A useful module.",
    maintainer: "Example",
    name: "MMM-Example",
    url: "https://github.com/example/MMM-Example",
    ...overrides
  };
}

function createRawEntry (module, filePath = "entry.json") {
  return { filePath, module };
}

describe("module registry contract", () => {
  it("validates the checked-in registry", () => {
    assert.ok(validateRegistryDirectory().length > 0);
  });

  it("accepts canonical entries and optional outdated reasons", () => {
    const entry = createRawEntry(createModule({ outdated: "Repository is archived." }));
    assert.equal(validateRegistry([entry], schema).length, 1);
  });

  it("rejects unsupported or non-canonical repository URLs", () => {
    for (const url of [
      "https://example.com/owner/MMM-Example",
      "https://www.github.com/owner/MMM-Example",
      "https://github.com/owner/MMM-Example.git",
      "https://github.com/owner/MMM-Example/"
    ]) {
      assert.throws(
        () => validateRegistry([createRawEntry(createModule({ url }))], schema),
        /registry schema validation failed/u
      );
    }
  });

  it("rejects duplicate repository URLs case-insensitively", () => {
    assert.throws(
      () => validateRegistry([
        createRawEntry(createModule()),
        createRawEntry(createModule({ name: "MMM-Example-Copy", url: "https://github.com/EXAMPLE/mmm-example" }), "copy.json")
      ], schema),
      /duplicate repository URL/u
    );
  });

  it("allows duplicate module names for different repositories", () => {
    const entries = validateRegistry([
      createRawEntry(createModule()),
      createRawEntry(createModule({ name: "mmm-example", url: "https://github.com/example/MMM-Other" }), "other.json")
    ], schema);
    assert.equal(entries.length, 2);
  });

  it("requires the file path to match host, owner, and repository", async (context) => {
    const registryRoot = await mkdtemp(join(tmpdir(), "module-registry-"));
    context.after(() => rm(registryRoot, { recursive: true, force: true }));
    const wrongPath = join(registryRoot, "github.com", "wrong-owner", "MMM-Example.json");
    await mkdir(join(registryRoot, "github.com", "wrong-owner"), { recursive: true });
    await writeFile(wrongPath, JSON.stringify(createModule()), "utf8");

    assert.throws(
      () => validateRegistryDirectory(registryRoot),
      /expected registry path .*github\.com.*example.*MMM-Example\.json/u
    );

    const expectedPath = join(registryRoot, "github.com", "example", "MMM-Example.json");
    await mkdir(join(registryRoot, "github.com", "example"), { recursive: true });
    await writeFile(expectedPath, await readFile(wrongPath, "utf8"), "utf8");
    await rm(wrongPath);
    assert.equal(validateRegistryDirectory(registryRoot).length, 1);
  });
});
