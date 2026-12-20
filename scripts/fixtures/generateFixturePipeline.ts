#!/usr/bin/env node

import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";

const FILE_URL = fileURLToPath(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(FILE_URL), "..", "..");

interface SeedModule {
  category: string;
  description: string;
  id: string;
  issues?: unknown;
  maintainer: string;
  maintainerURL?: string;
  name: string;
  outdated?: string;
  url: string;
  [key: string]: unknown;
}

interface SeedData {
  lastUpdate: string;
  modules: SeedModule[];
}

interface ModuleMetadataEntry {
  defaultSortWeight: number;
  image?: string;
  issuesFinal?: boolean;
  issuesStage4?: string[];
  lastCommit: string;
  license?: string | null;
  outdated?: string;
  packageJson?: Record<string, unknown>;
  stars: number;
  tags?: string[];
}

interface ModulesMetadata {
  modules: Record<string, ModuleMetadataEntry>;
}

interface StagePipelineModule extends SeedModule {
  defaultSortWeight?: number;
  image?: string;
  issues: string[];
  lastCommit?: string;
  license?: string | null;
  packageJson?: Record<string, unknown>;
  stars?: number;
  tags?: string[];
  maintainerURL: string;
}

interface FinalModuleEntry {
  category: string;
  defaultSortWeight: number;
  description: string;
  id: string;
  image?: string;
  issues: boolean;
  lastCommit: string;
  license: string | null;
  maintainer: string;
  maintainerURL: string;
  name: string;
  outdated?: string;
  stars: number;
  tags?: string[];
  url: string;
}

interface StatsData {
  issueCounter: number;
  lastUpdate: string;
  maintainer: Record<string, number>;
  moduleCounter: number;
  modulesWithImageCounter: number;
  modulesWithIssuesCounter: number;
  repositoryHoster: Record<string, number>;
}

function readJson<T>(relativePath: string): T {
  const filePath = path.join(ROOT_DIR, relativePath);
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw) as T;
}

function writeJson(relativePath: string, data: unknown, options: { minified?: boolean } = {}): void {
  const { minified = false } = options;
  const filePath = path.join(ROOT_DIR, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const serialized = minified
    ? JSON.stringify(data)
    : JSON.stringify(data, null, 2);
  fs.writeFileSync(filePath, `${serialized}\n`, "utf8");
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function ensureMetadata(id: string, metadata: ModulesMetadata): ModuleMetadataEntry {
  const info = metadata.modules[id];
  if (!info) {
    throw new Error(`Missing metadata entry for module id ${id}`);
  }
  return info;
}

function deriveMaintainerUrl(module: SeedModule): string {
  const raw = (module.maintainerURL ?? "").trim();
  if (raw.length > 0) {
    return raw;
  }

  if (module.url) {
    try {
      const repoUrl = new URL(module.url);
      const segments = repoUrl.pathname.split("/").filter(Boolean);
      if (module.maintainer) {
        return `${repoUrl.origin}/${module.maintainer}`;
      }
      if (segments.length > 0) {
        return `${repoUrl.origin}/${segments[0]}`;
      }
      return repoUrl.origin;
    }
    catch {
      // Fall through to GitHub fallback.
    }
  }

  if (module.maintainer) {
    return `https://github.com/${module.maintainer}`;
  }

  throw new Error(`Unable to derive maintainer URL for module ${module.id ?? module.name ?? "<unknown>"}`);
}

function normalizeStage1Module(module: SeedModule): StagePipelineModule {
  const entry = clone(module) as StagePipelineModule;
  entry.maintainerURL = deriveMaintainerUrl(entry);

  if (Array.isArray(entry.issues)) {
    entry.issues = [...entry.issues];
  }
  else {
    entry.issues = [];
  }

  return entry;
}

function sortModulesById<TModule extends { id: string }>(modules: TModule[]): TModule[] {
  return [...modules].sort((a, b) => a.id.localeCompare(b.id));
}

function buildFinalEntry(stage1Module: StagePipelineModule, info: ModuleMetadataEntry): FinalModuleEntry {
  const entry: FinalModuleEntry = {
    name: stage1Module.name,
    category: stage1Module.category,
    url: stage1Module.url,
    id: stage1Module.id,
    maintainer: stage1Module.maintainer,
    maintainerURL: stage1Module.maintainerURL,
    description: stage1Module.description,
    issues: Boolean(info.issuesFinal),
    stars: info.stars,
    license: info.license ?? null,
    defaultSortWeight: info.defaultSortWeight,
    lastCommit: info.lastCommit
  };

  const outdated = stage1Module.outdated ?? info.outdated;
  if (outdated !== undefined) {
    entry.outdated = outdated;
  }

  if (Array.isArray(info.tags) && info.tags.length > 0) {
    entry.tags = clone(info.tags);
  }

  if (info.image) {
    entry.image = info.image;
  }

  return entry;
}

function hostKeyFromUrl(url: string): string {
  try {
    const { hostname } = new URL(url);
    const cleaned = hostname.toLowerCase().replace(/^www\./u, "");
    const [firstSegment] = cleaned.split(".");
    return firstSegment || "unknown";
  }
  catch {
    return "unknown";
  }
}

function buildStats(seed: SeedData, metadata: ModulesMetadata, finalModules: FinalModuleEntry[]): StatsData {
  const moduleCounter = finalModules.length;
  const modulesWithImageCounter = finalModules.filter(module => typeof module.image === "string" && module.image.length > 0).length;
  const modulesWithIssuesCounter = finalModules.filter(module => module.issues === true).length;
  const issueCounter = seed.modules.reduce((sum, module) => {
    const info = ensureMetadata(module.id, metadata);
    const issues = Array.isArray(info.issuesStage4) ? info.issuesStage4.length : 0;
    return sum + issues;
  }, 0);

  const repositoryHoster = finalModules.reduce<Record<string, number>>((accumulator, module) => {
    const key = hostKeyFromUrl(module.url);
    accumulator[key] = (accumulator[key] ?? 0) + 1;
    return accumulator;
  }, {});

  const maintainer = finalModules.reduce<Record<string, number>>((accumulator, module) => {
    accumulator[module.maintainer] = (accumulator[module.maintainer] ?? 0) + 1;
    return accumulator;
  }, {});

  return {
    moduleCounter,
    modulesWithImageCounter,
    modulesWithIssuesCounter,
    issueCounter,
    lastUpdate: seed.lastUpdate,
    repositoryHoster,
    maintainer
  };
}

function main() {
  const seed = readJson<SeedData>("fixtures/modules.seed.json");
  const metadata = readJson<ModulesMetadata>("fixtures/modules.metadata.json");

  const normalizedStage1Modules = sortModulesById(seed.modules.map(normalizeStage1Module));
  const stage1 = {
    lastUpdate: seed.lastUpdate,
    modules: normalizedStage1Modules
  };
  const finalModules = normalizedStage1Modules.map((module) => {
    const info = ensureMetadata(module.id, metadata);
    return buildFinalEntry(module, info);
  });
  const sortedFinalModules = sortModulesById(finalModules);
  writeJson(path.join("fixtures", "data", "modules.json"), { modules: sortedFinalModules });

  writeJson(path.join("fixtures", "data", "modules.min.json"), { modules: sortedFinalModules }, { minified: true });

  const stats = buildStats(stage1, metadata, sortedFinalModules);
  writeJson(path.join("fixtures", "data", "stats.json"), stats);

  console.log(`Generated fixture pipeline for ${sortedFinalModules.length} modules.`);
}

main();
