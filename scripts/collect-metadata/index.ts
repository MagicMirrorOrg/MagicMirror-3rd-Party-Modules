/* Unified metadata collector for stage 1+2 */

import {
  getRepositoryApiMetrics,
  resetRepositoryApiMetrics
} from "../repository-api/api.ts";
import { enrichModules } from "../repository-api/enrich.ts";
import { getRepositoryId } from "../repository-api/helpers.ts";
import { createHttpClient } from "../shared/http-client.ts";
import { createLogger } from "../shared/logger.ts";
import { createPersistentCache } from "../shared/persistent-cache.ts";
import { createRateLimiter } from "../shared/rate-limiter.ts";
import fs from "node:fs";
import { loadPreviousModules } from "../shared/module-list.ts";
import { parseModuleList } from "./parser.ts";
import type { ParsedModuleEntry } from "./parser.ts";
import { validateRegistryDirectory } from "../module-submission/validate-registry.ts";
import path from "node:path";
import process from "node:process";

type EnrichedModule = ParsedModuleEntry;

interface RunCollectMetadataOptions {
  localOnly?: boolean;
  markdown?: string;
  previousModulesMap?: Map<string, EnrichedModule>;
  registryRoot?: string;
}

interface RunCollectMetadataResult {
  modules: EnrichedModule[];
}

const logger = createLogger({ name: "collect-metadata" });

const REPOSITORY_CACHE_PATH = path.join("website", "data", "cache", "repository-api-cache.json");
const REPOSITORY_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 3; // 3 days
const FORCE_REFRESH = process.env.FORCE_REFRESH === "true";

const rateLimiter = createRateLimiter({
  tokensPerInterval: 2,
  intervalMs: 1000
});

const httpClient = createHttpClient({ rateLimiter });

const repositoryCache = createPersistentCache({
  filePath: REPOSITORY_CACHE_PATH,
  defaultTtlMs: REPOSITORY_CACHE_TTL_MS,
  version: "repository-api/v4"
});

function toCollectedModule(module: ReturnType<typeof validateRegistryDirectory>[number]["module"]): EnrichedModule {
  const repositoryId = getRepositoryId(module.url);
  if (!repositoryId) {
    throw new Error(`Cannot derive repository identity from ${module.url}`);
  }
  const parsedUrl = new URL(module.url);
  const owner = parsedUrl.pathname.split("/").filter(Boolean)[0];
  const collectedModule: EnrichedModule = {
    category: module.category,
    description: module.description,
    id: repositoryId,
    issues: [],
    maintainer: module.maintainer,
    maintainerURL: `${parsedUrl.origin}/${owner}`,
    name: module.name,
    url: module.url
  };
  if (module.outdated) {
    collectedModule.outdated = module.outdated;
  }
  return collectedModule;
}

export async function runCollectMetadata({
  localOnly = false,
  markdown,
  previousModulesMap = loadPreviousModules<EnrichedModule>(),
  registryRoot
}: RunCollectMetadataOptions = {}): Promise<RunCollectMetadataResult> {
  if (localOnly) {
    if (previousModulesMap.size === 0) {
      throw new Error("--local-only requires an existing website/data/modules.json catalogue. Run the normal pipeline first.");
    }
    logger.info(`Local-only mode: using ${previousModulesMap.size} modules from the previous catalogue without fetching metadata.`);
    return {
      modules: Array.from(previousModulesMap.values(), module => ({ ...module, issues: [] }))
    };
  }

  logger.info("Starting unified metadata collection...");
  resetRepositoryApiMetrics();

  if (FORCE_REFRESH) {
    logger.info("Refreshing repository metadata without using cached API responses.");
  }

  if (!process.env.GITHUB_TOKEN) {
    logger.warn("GITHUB_TOKEN is not set. Rate limits will be strict and processing may be slow.");
  }

  let modules: EnrichedModule[];
  if (typeof markdown === "string") {
    modules = parseModuleList(markdown).modules;
  }
  else {
    modules = validateRegistryDirectory(registryRoot).map(({ module }) => toCollectedModule(module));
    logger.info(`Loaded ${modules.length} modules from registry.`);
  }

  if (process.env.WIKI_FILE && typeof markdown !== "string") {
    const selectedIds = new Set(parseModuleList(fs.readFileSync(process.env.WIKI_FILE, "utf8")).modules.map(module => module.id));
    modules = modules.filter(module => selectedIds.has(module.id));
    logger.info(`Selected ${modules.length} registry modules from WIKI_FILE.`);
  }
  if (modules.length === 0) {
    throw new Error("Registry is empty; refusing to publish an incomplete catalogue.");
  }

  await repositoryCache.load();

  const enrichedModules = await enrichModules(modules, previousModulesMap, {
    client: httpClient,
    forceRefresh: FORCE_REFRESH,
    logger,
    repositoryCache
  });
  const currentModuleIds = new Set(enrichedModules.map(module => getRepositoryId(module.url)).filter(Boolean));
  const cachedEntries = repositoryCache.getAllKeys();
  let prunedCount = 0;

  for (const cachedId of cachedEntries) {
    if (!currentModuleIds.has(cachedId)) {
      repositoryCache.delete(cachedId);
      prunedCount += 1;
    }
  }

  if (prunedCount > 0) {
    logger.info(`Pruned ${prunedCount} orphaned cache entries for modules no longer in the Wiki`);
  }

  await repositoryCache.flush();
  logger.info("Repository API diagnostics", getRepositoryApiMetrics());
  logger.info(`Collected ${enrichedModules.length} modules.`);

  return {
    modules: enrichedModules
  };
}
