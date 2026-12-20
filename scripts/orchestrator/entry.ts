#!/usr/bin/env node

import { bootstrapWikiRegistry } from "../module-submission/bootstrap-wiki-registry.ts";
import { parsePipelineOptions, runPipeline } from "./index.ts";
import process from "node:process";

export function shouldBootstrapWiki(args: string[]): boolean {
  return !parsePipelineOptions(args).localOnly;
}

export async function runAll(args = process.argv.slice(2)): Promise<void> {
  const options = parsePipelineOptions(args);
  if (shouldBootstrapWiki(args)) {
    await bootstrapWikiRegistry();
  }
  await runPipeline(options);
}

if (import.meta.main) {
  try {
    await runAll();
  }
  catch (error) {
    console.error(`\nPipeline execution failed: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
