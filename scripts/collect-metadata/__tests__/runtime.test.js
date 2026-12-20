import { deepEqual, equal, ok, rejects } from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, resolve } from "node:path";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import process from "node:process";
import { test } from "node:test";
import { tmpdir } from "node:os";

const currentFile = fileURLToPath(import.meta.url);
const currentDir = resolve(currentFile, "..");
const projectRoot = resolve(currentDir, "..", "..", "..");

test("local-only metadata uses the previous catalogue and discards old findings", async () => {
  const { runCollectMetadata } = await import("../index.ts");
  const module = {
    id: "example/MMM-Local",
    branch: "master",
    name: "MMM-Local",
    maintainer: "example",
    url: "not-a-network-url",
    issues: ["Old finding"],
    lastCommit: "2026-01-01T00:00:00Z"
  };
  const result = await runCollectMetadata({
    localOnly: true,
    previousModulesMap: new Map([[module.url, module]])
  });
  deepEqual(result.modules, [{ ...module, issues: [] }]);
  deepEqual(module.issues, ["Old finding"]);
});

test("local-only metadata fails without a previous catalogue", async () => {
  const { runCollectMetadata } = await import("../index.ts");
  await rejects(runCollectMetadata({ localOnly: true, previousModulesMap: new Map() }), /requires an existing website\/data\/modules\.json/u);
});

test("forced metadata refresh picks up a new commit despite a valid API cache entry", async (context) => {
  const tempRoot = await mkdtemp(join(tmpdir(), "collect-metadata-refresh-test-"));
  context.after(() => rm(tempRoot, { recursive: true, force: true }));
  const cacheDir = join(tempRoot, "website", "data", "cache");
  const cachePath = join(cacheDir, "repository-api-cache.json");
  const repoId = "example/MMM-Refresh";
  const oldCommit = "2026-01-01T00:00:00Z";
  const newCommit = "2026-01-02T00:00:00Z";
  const now = Date.now();
  await mkdir(cacheDir, { recursive: true });
  await writeFile(cachePath, JSON.stringify({
    version: "repository-api/v4",
    generatedAt: new Date(now).toISOString(),
    entries: {
      [repoId]: {
        updatedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + 60_000).toISOString(),
        ttlMs: 60_000,
        value: { lastCommit: oldCommit }
      }
    }
  }));

  const previousCwd = process.cwd();
  const { FORCE_REFRESH: previousRefresh, GITHUB_TOKEN: previousToken } = process.env;
  const fetch = context.mock.method(globalThis, "fetch", (url) => {
    equal(url, "https://api.github.com/graphql");
    return Response.json({ data: { repo0: { defaultBranchRef: { target: { committedDate: newCommit } } } } });
  });
  const markdown = `
### Test
| [MMM-Refresh](https://github.com/example/MMM-Refresh) | [example](https://github.com/example) | Test module |
`;
  process.chdir(tempRoot);
  process.env.GITHUB_TOKEN = "test-token";

  try {
    const moduleUrl = pathToFileURL(join(projectRoot, "scripts", "collect-metadata", "index.ts")).href;
    process.env.FORCE_REFRESH = "false";
    const { runCollectMetadata: runWithoutRefresh } = await import(`${moduleUrl}?forceRefresh=false`);
    const { modules: [cachedModule] } = await runWithoutRefresh({ markdown, previousModulesMap: new Map() });
    equal(cachedModule.lastCommit, oldCommit);
    equal(fetch.mock.callCount(), 0);

    Reflect.set(process.env, "FORCE_REFRESH", "true");
    const { runCollectMetadata: runWithRefresh } = await import(`${moduleUrl}?forceRefresh=true`);
    const { modules: [refreshedModule] } = await runWithRefresh({ markdown, previousModulesMap: new Map() });
    equal(refreshedModule.lastCommit, newCommit);
    equal(fetch.mock.callCount(), 1);

    const persistedCache = JSON.parse(await readFile(cachePath, "utf8"));
    equal(persistedCache.entries[repoId].value.lastCommit, newCommit);
  } finally {
    process.chdir(previousCwd);
    for (const [key, value] of [["FORCE_REFRESH", previousRefresh], ["GITHUB_TOKEN", previousToken]]) {
      if (typeof value === "string") {
        process.env[key] = value;
      } else {
        delete process.env[key];
      }
    }
  }
});

test("full metadata collection reads the synchronized registry", async (context) => {
  const tempRoot = await mkdtemp(join(tmpdir(), "collect-metadata-registry-test-"));
  context.after(() => rm(tempRoot, { recursive: true, force: true }));
  const registryRoot = join(tempRoot, "module-submissions", "registry");
  const entryDir = join(registryRoot, "github.com", "example");
  await mkdir(entryDir, { recursive: true });
  await writeFile(join(entryDir, "MMM-Registry.json"), `${JSON.stringify({
    category: "Utilities",
    description: "From the registry",
    maintainer: "Example",
    name: "MMM-Registry",
    url: "https://github.com/example/MMM-Registry"
  })}\n`, "utf8");

  const previousCwd = process.cwd();
  const previousToken = process.env.GITHUB_TOKEN;
  process.chdir(tempRoot);
  process.env.GITHUB_TOKEN = "test-token";
  context.mock.method(globalThis, "fetch", () => Response.json({
    data: {
      repo0: {
        defaultBranchRef: { target: { committedDate: "2026-01-01T00:00:00Z" } },
        hasIssuesEnabled: true,
        isArchived: false,
        isDisabled: false,
        licenseInfo: { spdxId: "MIT" },
        pushedAt: "2026-01-01T00:00:00Z",
        stargazerCount: 2,
        watchers: { totalCount: 3 }
      }
    }
  }));

  try {
    const moduleUrl = `${pathToFileURL(join(projectRoot, "scripts", "collect-metadata", "index.ts")).href}?registry=${Date.now()}`;
    const { runCollectMetadata } = await import(moduleUrl);
    const { modules } = await runCollectMetadata({ previousModulesMap: new Map(), registryRoot });
    equal(modules.length, 1);
    equal(modules[0].name, "MMM-Registry");
    equal(modules[0].description, "From the registry");
  } finally {
    process.chdir(previousCwd);
    if (typeof previousToken === "string") {
      process.env.GITHUB_TOKEN = previousToken;
    } else {
      delete process.env.GITHUB_TOKEN;
    }
  }
});

test("runCollectMetadata retries repositories even when a stale negative cache entry exists", async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), "collect-metadata-runtime-test-"));
  const cacheDir = join(tempRoot, "website", "data", "cache");
  const cachePath = join(cacheDir, "repository-api-cache.json");
  const repoId = "MagicMirrorOrg/MagicMirror";
  const cachePayload = {
    version: "repository-api/v2",
    generatedAt: "2026-06-24T00:00:00.000Z",
    entries: {
      [repoId]: {
        updatedAt: "2026-06-24T00:00:00.000Z",
        expiresAt: "2026-06-27T00:00:00.000Z",
        ttlMs: 259200000,
        value: {
          isFailed: true,
          error: "API Error: 404 "
        }
      }
    }
  };

  await mkdir(cacheDir, { recursive: true });
  await writeFile(cachePath, `${JSON.stringify(cachePayload, null, 2)}\n`, "utf8");

  const previousCwd = process.cwd();
  const previousToken = process.env.GITHUB_TOKEN;
  delete process.env.GITHUB_TOKEN;
  process.chdir(tempRoot);

  try {
    const moduleUrl = `${pathToFileURL(join(projectRoot, "scripts", "collect-metadata", "index.ts")).href}?test=${Date.now()}`;
    const { runCollectMetadata } = await import(moduleUrl);
    const markdown = `
### Test
| [MagicMirror](https://github.com/MagicMirrorOrg/MagicMirror) | [MagicMirrorOrg](https://github.com/MagicMirrorOrg) | core repo |
`;

    const { modules } = await runCollectMetadata({ markdown, previousModulesMap: new Map() });
    equal(modules.length, 1);
    equal(modules[0].name, "MagicMirror");
    equal("notFound" in modules[0], false);
    ok(modules[0].lastCommit, "expected live metadata fetch to populate lastCommit");

    const persistedCache = JSON.parse(await (await import("node:fs/promises")).readFile(cachePath, "utf8"));
    deepEqual("isFailed" in persistedCache.entries[repoId].value, false);
  } finally {
    process.chdir(previousCwd);
    if (typeof previousToken === "string") {
      process.env.GITHUB_TOKEN = previousToken;
    }
  }
});
