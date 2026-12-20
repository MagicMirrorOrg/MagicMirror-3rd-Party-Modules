import { describe, it } from "node:test";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { bootstrapWikiRegistry } from "../bootstrap-wiki-registry.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";

const firstWiki = `
### Utilities
| [MMM-One](https://github.com/example/MMM-One) | [Example](https://github.com/example) | First module |
| [MMM-Two](https://gitlab.com/example/MMM-Two) | Example | Second module |
`;

async function createRegistryRoot (context) {
  const root = await mkdtemp(join(tmpdir(), "wiki-registry-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

describe("wiki registry bootstrap", () => {
  it("creates and idempotently preserves registry entries", async (context) => {
    const registryRoot = await createRegistryRoot(context);

    assert.deepEqual(await bootstrapWikiRegistry({ markdown: firstWiki, registryRoot }), {
      created: 2,
      removed: 0,
      unchanged: 0,
      updated: 0
    });
    const firstPath = join(registryRoot, "github.com", "example", "MMM-One.json");
    const firstEntry = JSON.parse(await readFile(firstPath, "utf8"));
    assert.deepEqual(firstEntry, {
      category: "Utilities",
      description: "First module",
      maintainer: "Example",
      name: "MMM-One",
      url: "https://github.com/example/MMM-One"
    });

    assert.deepEqual(await bootstrapWikiRegistry({ markdown: firstWiki, registryRoot }), {
      created: 0,
      removed: 0,
      unchanged: 2,
      updated: 0
    });
  });

  it("updates changed wiki entries and removes entries absent from the wiki", async (context) => {
    const registryRoot = await createRegistryRoot(context);
    await bootstrapWikiRegistry({ markdown: firstWiki, registryRoot });
    const updatedWiki = `
### Utilities
| [MMM-One](https://github.com/example/MMM-One) | [Renamed](https://github.com/example) | Updated module |
`;

    assert.deepEqual(await bootstrapWikiRegistry({ markdown: updatedWiki, registryRoot }), {
      created: 0,
      removed: 1,
      unchanged: 0,
      updated: 1
    });
    const firstEntry = JSON.parse(await readFile(join(registryRoot, "github.com", "example", "MMM-One.json"), "utf8"));
    assert.equal(firstEntry.maintainer, "Renamed");
    assert.equal(firstEntry.description, "Updated module");
    await assert.rejects(readFile(join(registryRoot, "gitlab.com", "example", "MMM-Two.json"), "utf8"), { code: "ENOENT" });
  });

  it("rejects duplicate wiki URLs instead of overwriting the same registry file", async (context) => {
    const registryRoot = await createRegistryRoot(context);
    const duplicateWiki = `
### Utilities
| [MMM-One](https://github.com/example/MMM-One) | Example | First module |
| [MMM-One Again](https://github.com/example/MMM-One) | Example | Duplicate module |
`;

    await assert.rejects(
      bootstrapWikiRegistry({ markdown: duplicateWiki, registryRoot }),
      /Duplicate Wiki repository URL/u
    );
  });

  it("allows duplicate module names for different repositories", async (context) => {
    const registryRoot = await createRegistryRoot(context);
    const duplicateNameWiki = `
### Utilities
| [MMM-Same](https://github.com/example/MMM-Same) | Example | First module |
| [MMM-Same](https://github.com/example/MMM-Other) | Other example | Second module |
`;

    const result = await bootstrapWikiRegistry({ markdown: duplicateNameWiki, registryRoot });
    assert.equal(result.created, 2);
    assert.equal(await readdir(registryRoot, { recursive: true }).then((entries) => entries.filter((entry) => entry.endsWith(".json")).length), 2);
  });

  it("keeps unrelated registry files during subset test imports when pruning is disabled", async (context) => {
    const registryRoot = await createRegistryRoot(context);
    const unrelatedPath = join(registryRoot, "codeberg.org", "example", "MMM-Unrelated.json");
    await mkdir(join(registryRoot, "codeberg.org", "example"), { recursive: true });
    await writeFile(unrelatedPath, `${JSON.stringify({
      category: "Utilities",
      description: "Unrelated module",
      maintainer: "Example",
      name: "MMM-Unrelated",
      url: "https://codeberg.org/example/MMM-Unrelated"
    })}\n`, "utf8");

    const result = await bootstrapWikiRegistry({ markdown: firstWiki, prune: false, registryRoot });
    assert.equal(result.removed, 0);
    assert.equal(await readFile(unrelatedPath, "utf8").then(Boolean), true);
  });
});
