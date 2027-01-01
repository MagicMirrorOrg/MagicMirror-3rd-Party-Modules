#!/usr/bin/env node

import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import process from "node:process";

interface RegistryModule {
  maintainer?: string;
  name?: string;
  url?: string;
}

interface RegistryDuplicate {
  duplicate?: RegistryModule;
  kept?: RegistryModule;
  url?: string;
}

const currentFile = fileURLToPath(import.meta.url);
const projectRoot = path.resolve(path.dirname(currentFile), "..");
const duplicatesPath = path.join(projectRoot, "website/data/registry_duplicates.json");

function isRegistryDuplicate(value: unknown): value is RegistryDuplicate {
  return Boolean(value && typeof value === "object" && "url" in value && "kept" in value && "duplicate" in value);
}

function appendStepSummary(duplicates: RegistryDuplicate[]): void {
  const summaryPath = process.env["GITHUB_STEP_SUMMARY"];
  if (!summaryPath) {
    return;
  }

  const lines = ["## Duplicate registry entries", ""];
  for (const entry of duplicates) {
    const kept = entry.kept?.name ?? "unknown";
    const duplicate = entry.duplicate?.name ?? "unknown";
    lines.push(`- \`${entry.url ?? "unknown"}\`: kept **${kept}**, duplicate **${duplicate}**`);
  }
  lines.push("", "Remove duplicate repository rows from the Wiki or registry source.", "");
  appendFileSync(summaryPath, lines.join("\n"), "utf8");
}

function main(): void {
  let duplicates: unknown;
  try {
    duplicates = JSON.parse(readFileSync(duplicatesPath, "utf8"));
  }
  catch (error) {
    console.error("Failed to read registry_duplicates.json");
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }

  if (!Array.isArray(duplicates) || !duplicates.every(isRegistryDuplicate)) {
    console.error("Invalid registry_duplicates.json format: expected an array of duplicate records");
    process.exit(2);
  }

  if (duplicates.length === 0) {
    console.log("No duplicate registry entries found.");
    return;
  }

  console.error(`VALIDATION FAILED: ${duplicates.length} duplicate registry entries found`);
  for (const entry of duplicates) {
    console.error(`\n${entry.url ?? "Unknown URL"}`);
    console.error(`  kept: ${entry.kept?.name ?? "Unknown module"} (${entry.kept?.maintainer ?? "Unknown maintainer"})`);
    console.error(`  duplicate: ${entry.duplicate?.name ?? "Unknown module"} (${entry.duplicate?.maintainer ?? "Unknown maintainer"})`);
  }
  console.error("\nRemove the duplicate repository entry from the Wiki. The pipeline used the first occurrence only.");
  appendStepSummary(duplicates);
  process.exit(1);
}

main();
