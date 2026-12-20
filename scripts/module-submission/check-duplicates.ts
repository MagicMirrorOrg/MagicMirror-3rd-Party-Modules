#!/usr/bin/env node

/**
 * Checks for duplicate module submissions
 * Usage: node scripts/module-submission/check-duplicates.ts
 */

import { resolve } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { validateRegistryDirectory } from "./validate-registry.ts";
import process from "node:process";

interface SubmissionEntry {
  name: string;
  url: string;
}

interface DuplicateRecord {
  existingName: string;
  existingUrl: string;
  field: "url";
  name: string;
}

interface DuplicateCheckResults {
  duplicates: DuplicateRecord[];
}

// Get files to check from environment variable
const changedFiles = process.env.CHANGED_FILES?.split(" ") || [];

const results: DuplicateCheckResults = {
  duplicates: []
};

// Load the complete, validated registry.
const existingModules = new Map<string, SubmissionEntry>();
const registry = validateRegistryDirectory();

for (const { module } of registry) {
  existingModules.set(module.url.toLowerCase(), module);
}

// Check each new submission
for (const file of changedFiles) {
  if (!file.endsWith(".json")) {
    continue;
  }

  try {
    const filePath = resolve(process.cwd(), file);
    const submission = JSON.parse(readFileSync(filePath, "utf8")) as SubmissionEntry;

    // Check for URL duplicate
    const urlDuplicate = existingModules.get(submission.url.toLowerCase());
    if (urlDuplicate) {
      results.duplicates.push({
        name: submission.name,
        field: "url",
        existingUrl: urlDuplicate.url,
        existingName: urlDuplicate.name
      });
    }

  }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error checking ${file}:`, message);
  }
}

// Write results
writeFileSync("validation-results/duplicates.json", `${JSON.stringify(results, null, 2)}\n`);

// Report
if (results.duplicates.length > 0) {
  console.log("⚠️  Potential duplicates found:");
  results.duplicates.forEach((dup) => {
    console.log(`  - ${dup.name} (${dup.field}): matches existing ${dup.existingName}`);
  });
}
else {
  console.log("✅ No duplicates found");
}

process.exit(0);
