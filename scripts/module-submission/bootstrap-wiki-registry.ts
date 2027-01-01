#!/usr/bin/env node

import { createHttpClient } from "../shared/http-client.ts";
import { parseModuleList } from "../collect-metadata/parser.ts";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateRegistry, validateRegistryDirectory, type RegistryModule } from "./validate-registry.ts";
import process from "node:process";
import type { AnySchema } from "ajv";

const WIKI_URL = "https://raw.githubusercontent.com/wiki/MagicMirrorOrg/MagicMirror/3rd-Party-Modules.md";
const currentDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(currentDir, "../..");
const defaultRegistryRoot = resolve(projectRoot, "module-submissions/registry");
const defaultDuplicatesPath = resolve(projectRoot, "website/data/registry_duplicates.json");
const schemaPath = resolve(projectRoot, "module-submissions/registry.schema.json");

interface BootstrapOptions {
  duplicatesPath?: string | null;
  markdown?: string;
  prune?: boolean;
  registryRoot?: string;
}

export interface RegistryDuplicate {
  duplicate: RegistryModule;
  kept: RegistryModule;
  url: string;
}

interface BootstrapResult {
  created: number;
  duplicates: RegistryDuplicate[];
  removed: number;
  unchanged: number;
  updated: number;
}

function normalizeRepositoryUrl(url: string): string {
  const parsed = new URL(url);
  const [owner, repository] = parsed.pathname.split("/").filter(Boolean);
  if (!owner || !repository) {
    throw new Error(`Cannot canonicalize repository URL: ${url}`);
  }
  return `https://${parsed.hostname.toLowerCase()}/${owner}/${repository.replace(/\.git$/u, "")}`;
}

function registryPath(registryRoot: string, module: RegistryModule): string {
  const url = new URL(module.url);
  const [owner, repository] = url.pathname.split("/").filter(Boolean);
  return resolve(registryRoot, url.hostname, owner!, `${repository!}.json`);
}

function toRegistryModule(module: ReturnType<typeof parseModuleList>["modules"][number]): RegistryModule {
  const url = normalizeRepositoryUrl(module.url);
  const registryModule: RegistryModule = {
    category: module.category,
    description: module.description,
    maintainer: module.maintainer,
    name: module.name,
    url
  };
  if (module.outdated || module.category === "Outdated Modules") {
    registryModule.outdated = module.outdated ?? "This module is marked as outdated in the official module list.";
  }
  return registryModule;
}

async function listJsonFiles(rootPath: string): Promise<string[]> {
  const entries = await readdir(rootPath, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = resolve(rootPath, entry.name);
    if (entry.isDirectory()) {
      return listJsonFiles(entryPath);
    }
    return entry.isFile() && entry.name.endsWith(".json") ? [entryPath] : [];
  }));
  return nested.flat();
}

async function fetchWikiMarkdown(): Promise<string> {
  if (process.env.WIKI_FILE) {
    return readFile(process.env.WIKI_FILE, "utf8");
  }
  const client = createHttpClient();
  const result = await client.getText(WIKI_URL);
  if (!result.ok) {
    throw new Error(`Failed to fetch Wiki: ${result.status}`);
  }
  return result.data;
}

async function readExisting(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, "utf8");
  }
  catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export async function bootstrapWikiRegistry({
  registryRoot = defaultRegistryRoot,
  duplicatesPath = registryRoot === defaultRegistryRoot ? defaultDuplicatesPath : null,
  markdown,
  prune = !process.env.WIKI_FILE
}: BootstrapOptions = {}): Promise<BootstrapResult> {
  const source = markdown ?? await fetchWikiMarkdown();
  const { modules, issues } = parseModuleList(source);
  if (issues.length > 0) {
    console.warn(`Wiki parser reported ${issues.length} issue(s)`);
  }

  const desiredFiles = new Map<string, string>();
  const desiredEntries: { filePath: string; module: RegistryModule }[] = [];
  const modulesByUrl = new Map<string, RegistryModule>();
  const duplicates: RegistryDuplicate[] = [];
  for (const parsedModule of modules) {
    const module = toRegistryModule(parsedModule);
    const normalizedUrl = module.url.toLowerCase();
    const kept = modulesByUrl.get(normalizedUrl);
    if (kept) {
      duplicates.push({ duplicate: module, kept, url: normalizedUrl });
      continue;
    }
    const filePath = registryPath(registryRoot, module);
    modulesByUrl.set(normalizedUrl, module);
    desiredFiles.set(filePath, `${JSON.stringify(module, null, 2)}\n`);
    desiredEntries.push({ filePath, module });
  }
  const schema = JSON.parse(await readFile(schemaPath, "utf8")) as AnySchema;
  validateRegistry(desiredEntries, schema, registryRoot);

  await mkdir(registryRoot, { recursive: true });
  const existingFiles = await listJsonFiles(registryRoot);
  let created = 0;
  let unchanged = 0;
  let updated = 0;
  let removed = 0;

  if (prune) {
    for (const existingPath of existingFiles) {
      if (!desiredFiles.has(existingPath)) {
        await rm(existingPath);
        removed += 1;
      }
    }
  }

  for (const [filePath, content] of desiredFiles) {
    const existing = await readExisting(filePath);
    if (existing === content) {
      unchanged += 1;
      continue;
    }
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, content, "utf8");
    if (existing === null) {
      created += 1;
    }
    else {
      updated += 1;
    }
  }

  validateRegistryDirectory(registryRoot);
  if (duplicatesPath) {
    await mkdir(dirname(duplicatesPath), { recursive: true });
    await writeFile(duplicatesPath, `${JSON.stringify(duplicates, null, 2)}\n`, "utf8");
  }
  return { created, duplicates, removed, unchanged, updated };
}

if (import.meta.main) {
  const result = await bootstrapWikiRegistry();
  console.log(`Wiki registry sync: +${result.created} ~${result.updated} -${result.removed} =${result.unchanged}; duplicates=${result.duplicates.length}`);
}
