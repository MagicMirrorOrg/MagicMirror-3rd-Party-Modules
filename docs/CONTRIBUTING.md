# Contributing Guide

Welcome! This document bundles the day-to-day tasks contributors perform when working on the MagicMirror² module list. Use it as the single stop for local setup, pipeline execution, and schema validation.

## Local setup

### Prerequisites

- **Node.js**: Node.js 24.15.0 or later is required.
- **Git**: Ensure Git is installed and available in your path.

### Installation

Clone the repository and install dependencies:

```bash
git clone https://github.com/MagicMirrorOrg/MagicMirror-3rd-Party-Modules.git
cd MagicMirror-3rd-Party-Modules
npm install
```

## Running the pipeline

Use the canonical helper scripts from `package.json`. A full run bootstraps the registry from the wiki before the orchestrator reads registry entries; a local-only run skips the bootstrap:

| Scope              | Command                          | Purpose                                                   |
| ------------------ | -------------------------------- | --------------------------------------------------------- |
| Full canonical run | `node --run all`                 | Execute `full-refresh-parallel` end-to-end.               |
| Local recheck      | `node --run all -- --local-only` | Recheck existing clones and regenerate published reports. |

The `parallel-processing` stage is the expensive part of the run: it clones repositories, extracts metadata and screenshots, and performs the deeper checks that produce the analysis payload in memory. The follow-up `publish` stage turns that payload into the JSON catalogue artifacts and the Markdown report.

### Orchestrator execution

The orchestrator is the only pipeline CLI. Use `node --run all` for the full refresh or `node scripts/orchestrator/index.ts` directly; stage modules are pure functions and are not standalone commands.

- **Worker count**: pass `--workers=<number>`.
- **Cache bypass**: pass `--no-cache` to the processing stage.
- **Machine-readable logs**: set `LOG_FORMAT=json`.
- **Debug a small source list**: set `WIKI_FILE=path/to/3rd-Party-Modules.md` before the full run. The registry is updated from that subset without pruning unrelated files, and the pipeline processes only the selected registry entries.

### Stage details

For canonical stage definitions, responsibilities, and data flow, use [docs/architecture.md](architecture.md) as the single source of truth. This avoids drift between contributor instructions and pipeline design docs.

### Testing specific modules

For focused manual runs, point the pipeline at a small local wiki snapshot instead of the full upstream page:

1. Copy [`website/test/3rd-Party-Modules.md`](../website/test/3rd-Party-Modules.md) or prepare your own markdown file in the same table format as the upstream MagicMirror wiki page.
2. Run `WIKI_FILE=path/to/3rd-Party-Modules.md node --run all`.
3. Inspect the generated files under [`website/data/`](../website/data/) just like a full run.

For regression testing, prefer the curated fixtures (`node --run fixtures -- generate`, `node --run fixtures -- validate`, `node --run fixtures -- golden-check`) over ad-hoc subsets.

## Release validation

Schema validation is part of the release gate. After you regenerate the website data, run:

```bash
node --run release:validate
```

The command checks the published artifacts (`issues.json`, `modules.json`, `modules.min.json`, `stats.json`).

The same validation runs in GitHub Actions (`release-validation.yml`) on pushes and pull requests targeting `main`.

### When validation fails

1. Regenerate the curated fixtures to ensure the schemas match the current expectations:
   ```bash
   node --run fixtures -- generate
   node --run fixtures -- validate
   ```
2. Re-run the pipeline with `node --run all` to rebuild the real datasets.
3. Execute `node --run release:validate` again. Keep iterating until the exit code is zero.

Document regressions or schema updates in [`docs/architecture.md`](architecture.md). For tricky cases, open an Issue so downstream consumers are aware of the contract change.

## Maintaining schemas

The checked-in schemas under `dist/schemas/` are the canonical validation artifacts. If the data contract changes, edit the affected schema there and run `node --run release:validate`.

## Running the container locally

To preview the published website bundle without running the full pipeline, use the prebuilt container image:

```bash
docker run --rm -p 8080:8080 ghcr.io/magicmirrororg/magicmirror-3rd-party-modules:main
```

Then open <http://localhost:8080> in a browser.

## Testing

Run all tests with:

```bash
npm test
```

### Unit tests

The shared utilities in `scripts/shared/` have unit tests using Node.js's built-in test runner. Run them with:

```bash
node --run test:unit
```

These tests verify core functionality like logging, rate limiting, and HTTP client behavior. When adding new utilities or modifying existing ones, update the tests in `scripts/shared/__tests__/`.

### Linting and formatting

The project enforces code quality through ESLint and Prettier:

```bash
node --run lint        # Check all files
node --run lint:fix    # Auto-fix issues
```

TypeScript files are included in ESLint checks via `typescript-eslint` v8+. Production scripts
are `.ts` format with type safety enforced via `node --run test:types`.

### Spelling

Spelling is checked with `cspell`:

```bash
node --run test:spelling
```

The repository pre-commit hook also runs this spelling check before each commit.

### Golden artifacts (regression testing)

Golden artifacts are reference outputs stored in `fixtures/golden/` that serve as snapshots for regression testing. They are a narrow contract guard for published artifacts, not a proof that the full pipeline is semantically correct.

The check intentionally compares sanitized, deterministic output only. Volatile live fields such as timestamps, stars, issue counters, and other environment-dependent values are normalized or excluded so the snapshot highlights contract drift instead of operational noise.

**Workflow when modifying pipeline code:**

1. Run `node --run fixtures -- golden-check`.
2. If the check fails, determine whether the output changes are intentional.
3. If they are intentional, run `node --run fixtures -- golden-update`, review `git diff fixtures/golden/`, and include the snapshots in the change.

**When to update golden artifacts:**

- Stage schemas change (added/removed fields)
- Error handling improvements (e.g., new error categories)
- Sorting or formatting changes (e.g., deterministic outputs)
- Bug fixes that alter output structure
- New pipeline features that affect final artifacts

**What they test:**

- Published artifact shape stays stable after deterministic sanitization
- No accidental regressions in committed contract-level output
- Contract changes are explicit and reviewable in PRs

**What they do not test:**

- End-to-end semantic correctness of the full pipeline
- Live repository state, current stars, or other volatile upstream data
- Non-deterministic outputs such as `skipped_modules.json`

## Helpful references

- [`docs/architecture.md`](architecture.md) – current pipeline topology.
- [`fixtures/README.md`](../fixtures/README.md) – curated dataset and validation troubleshooting.

### Troubleshooting

#### Common Issues

**Linting Errors**

The project enforces strict linting rules. If your build fails due to linting:

1.  Run `node --run lint:fix` to automatically fix formatting and simple errors.
2.  Manually resolve any remaining issues reported by the linter.

**Rate Limiting**

The pipeline makes many requests to GitHub/GitLab. If you hit rate limits:

- Ensure you have a valid `GITHUB_TOKEN` in your environment (though the pipeline tries to work without one, a token significantly increases limits).
- The built-in rate limiter handles backoff automatically, but extreme usage might still trigger temporary bans. Wait a few minutes and try again.
