#!/usr/bin/env node

import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, relative, resolve, sep } from "node:path";
import type { AnySchema, ErrorObject } from "ajv";

export interface RegistryModule {
  category: string;
  description: string;
  maintainer: string;
  name: string;
  outdated?: string;
  url: string;
}

export interface RegistryEntry {
  filePath: string;
  module: RegistryModule;
}

const currentDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(currentDir, "../..");
const defaultRegistryRoot = resolve(projectRoot, "module-submissions/registry");
const schemaPath = resolve(projectRoot, "module-submissions/registry.schema.json");
const require = createRequire(import.meta.url);
const Ajv = require("ajv") as typeof import("ajv").default;
const addFormats = require("ajv-formats") as typeof import("ajv-formats").default;

function listJsonFiles(rootPath: string): string[] {
  return readdirSync(rootPath, { withFileTypes: true })
    .flatMap((entry) => {
      const entryPath = resolve(rootPath, entry.name);
      return entry.isDirectory() ? listJsonFiles(entryPath) : entry.isFile() && entry.name.endsWith(".json") ? [entryPath] : [];
    })
    .sort();
}

function expectedRegistryPath(module: RegistryModule): string {
  const url = new URL(module.url);
  const [owner, repository] = url.pathname.split("/").filter(Boolean);
  if (!owner || !repository) {
    throw new Error(`Cannot derive registry path from ${module.url}`);
  }
  return `${url.hostname}${sep}${owner}${sep}${repository}.json`;
}

export function validateRegistry(rawEntries: { filePath: string; module: unknown }[], rawSchema: AnySchema, registryRoot = ""): RegistryEntry[] {
  const ajv = new Ajv({ allErrors: true, strict: true });
  addFormats(ajv);
  const validate = ajv.compile(rawSchema);
  const entries: RegistryEntry[] = [];
  const urls = new Set<string>();

  for (const rawEntry of rawEntries) {
    if (!validate(rawEntry.module)) {
      const details = (validate.errors ?? [])
        .map((error: ErrorObject) => `${error.instancePath || "/"} ${error.message}`)
        .join("\n");
      throw new Error(`${rawEntry.filePath}: registry schema validation failed:\n${details}`);
    }

    const module = rawEntry.module as RegistryModule;
    const normalizedUrl = module.url.toLowerCase();
    if (urls.has(normalizedUrl)) {
      throw new Error(`${rawEntry.filePath}: duplicate repository URL: ${module.url}`);
    }
    const expectedPath = registryRoot ? relative(registryRoot, resolve(registryRoot, expectedRegistryPath(module))) : expectedRegistryPath(module);
    if (registryRoot && relative(registryRoot, rawEntry.filePath) !== expectedPath) {
      throw new Error(`${rawEntry.filePath}: expected registry path ${expectedPath}`);
    }
    urls.add(normalizedUrl);
    entries.push({ filePath: rawEntry.filePath, module });
  }

  return entries;
}

export function validateRegistryDirectory(registryRoot = defaultRegistryRoot): RegistryEntry[] {
  const schema = JSON.parse(readFileSync(schemaPath, "utf8")) as AnySchema;
  const rawEntries = listJsonFiles(registryRoot).map((filePath) => ({
    filePath,
    module: JSON.parse(readFileSync(filePath, "utf8")) as unknown
  }));
  return validateRegistry(rawEntries, schema, registryRoot);
}

if (import.meta.main) {
  const entries = validateRegistryDirectory();
  console.log(`Registry is valid: ${entries.length} module(s)`);
}
