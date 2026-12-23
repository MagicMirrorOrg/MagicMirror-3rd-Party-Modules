#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import process from "node:process";

const defaultPath = fileURLToPath(new URL("../website/data/modules.json", import.meta.url));

function main(): void {
  const inputPath = path.resolve(process.argv[2] ?? defaultPath);
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(inputPath, "utf8")) as unknown;
  }
  catch (error) {
    console.error(`Failed to read catalogue ${inputPath}: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
    return;
  }

  if (!data || typeof data !== "object" || !("modules" in data) || !Array.isArray(data.modules)) {
    console.error("Invalid catalogue: expected an object with a modules array.");
    process.exitCode = 2;
    return;
  }

  const archived: { id: string; url: string }[] = [];
  for (const entry of data.modules as unknown[]) {
    if (!entry || typeof entry !== "object" || !("id" in entry) || typeof entry.id !== "string"
      || !("url" in entry) || typeof entry.url !== "string"
      || ("isArchived" in entry && entry.isArchived !== null && typeof entry.isArchived !== "boolean")
      || ("outdated" in entry && typeof entry.outdated !== "string")) {
      console.error("Invalid catalogue: a module has invalid identification or status fields.");
      process.exitCode = 2;
      return;
    }
    if ("isArchived" in entry && entry.isArchived === true && !("outdated" in entry && entry.outdated)) {
      archived.push({ id: entry.id, url: entry.url });
    }
  }

  if (archived.length > 0) {
    console.error(`Found ${archived.length} archived module(s) not marked outdated:`);
    for (const module of archived) {
      console.error(`- ${module.id}: ${module.url}`);
    }
    console.error("\nAction required for each module:");
    console.error("1. Check for an active fork. If one exists, update the module entry to use it.");
    console.error("2. Otherwise, move the module to the Outdated Modules section and mark it as Abandoned.");
    process.exitCode = 1;
    return;
  }

  console.log("No archived modules are missing an outdated designation.");
}

main();
