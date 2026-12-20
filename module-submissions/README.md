# Module Submission System

This directory contains an experimental pull request-based module submission system. Its goal is to replace the wiki-based module list with reviewed submissions.

The system is not yet the editing workflow. During migration, `node --run all` synchronizes the registry from the wiki and the catalogue pipeline reads the resulting registry files.

## Target Model

The registry is the pipeline's operational source for catalogue entries. During migration, `node --run all` first synchronizes it from the wiki; after the switch, a pull request will be the only way to change the registry and merging that pull request will be the approval.

During this transition the wiki remains the single source of truth. The bootstrap updates changed entries and removes entries no longer present in the wiki. Direct registry edits are therefore overwritten by the next full wiki bootstrap and must not be made until the switch. `WIKI_FILE` test runs use a subset and do not prune unrelated registry files.

The current `pending/` directory, submission schema, and issue-to-PR bot are temporary implementation experiments. They will not be part of the target workflow.

The target registry uses one JSON file per module to keep pull requests small and avoid merge conflicts in a single catalogue-sized file. The repository host and owner form the directory hierarchy; the file name identifies the repository:

```text
module-submissions/registry/
  github.com/
    Bee-Mar/
      mmpm.json
    MagicMirrorOrg/
      MMM-Example.json
  gitlab.com/
    group/
      MMM-Example.json
```

A generated combined file is not required during normal development. If a combined artifact is useful, the pipeline must generate it from the per-module entries rather than treating it as editable input.

`module-submissions/registry.schema.json` defines the entry contract. Registry entries live under `module-submissions/registry/` and are validated together to enforce globally unique repository URLs.

## Registry Contract

Each registry file contains exactly one catalogue entry. During migration the wiki bootstrap owns these files; after the switch, an entry becomes active when its registry pull request is merged.

A registry entry contains only catalogue source data:

- `url`: canonical HTTPS repository URL. Supported hosts are GitHub, GitLab, Bitbucket, and Codeberg. URLs must not use `www`, a `.git` suffix, a trailing slash, query parameters, or a fragment.
- `name`: displayed module name.
- `maintainer`: displayed maintainer name.
- `description`: short catalogue description.
- `category`: display category.
- `outdated`: optional reason the module is no longer recommended. Omitting it means the entry is active.

Repository URLs must be unique after case normalization. Module names may repeat because forks and independently maintained repositories can legitimately use the same displayed name. `submittedBy`, submission timestamps, issue numbers, stars, screenshots, checks, and repository metadata are intentionally excluded from the registry.

Use the canonical repository URL as the identity of an entry. To update catalogue text, change the existing entry; to deprecate it, add an `outdated` reason; to remove it, delete the entry in a reviewed change. A repository move is represented by removing the old URL and adding the new one, with the move explained in the pull request.

The per-module schema is versioned by the schema file. A contract change requires an explicit migration. Synchronize the registry from the wiki and validate every entry with:

```bash
node --run registry:bootstrap-wiki
node --run registry:validate
```

The bootstrap is idempotent. A full run creates missing files, overwrites changed content from the wiki, and removes registry JSON files absent from the wiki. The pipeline consumes the resulting registry files, not the parsed wiki payload.

## Submission Workflow After the Switch

During the migration, contributors continue to update the wiki because it remains the single source of truth. The following workflow becomes active only after the registry switch.

The preferred post-switch workflow is a direct pull request that adds or edits one registry file.

### Add a Module

1. Create the registry file from a template and use the canonical repository URL as identity.
2. Add the catalogue name, maintainer, description, and category.
3. Open a pull request to `develop`. The pull request description records the reason for the addition and any exceptional review details.
4. Deterministic checks validate the file, canonical URL, field shape, and repository URL uniqueness across the complete registry.
5. Network checks report repository availability, required files, and license metadata. Temporary host or rate-limit failures are warnings for review, not registry schema errors.
6. A maintainer reviews the repository and the proposed catalogue entry.
7. Merging the pull request approves the module. No second transfer or approval step updates the registry.

### Update or Remove a Module

1. Identify the module by its existing canonical repository URL.
2. Change the same registry file for catalogue text, maintainer, or category updates.
3. Add `outdated` to mark the module inactive, remove it to reactivate the module, or delete the file to remove the module from the catalogue.
4. For a repository move, delete the old file and add a new file under the new host and owner path. Explain the move in the pull request; automated checks must allow an explicit move instead of treating it only as a duplicate.
5. The same deterministic checks and maintainer review apply. Merging is the approval.

### Issue Form After the Switch

An issue form may remain as an optional guided entry for contributors who do not want to edit JSON. It must be clearly described as a request for help, not as an automatic publication mechanism. It can collect the fields needed to prepare a registry pull request, but the final pull request still changes the registry directly. An issue form and bot must not create a second data queue.

## Validation

The target validation workflow runs on every pull request that changes the registry:

| Current script                                   | Target disposition                                                                           |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `scripts/module-submission/validate-registry.ts` | Active per-module, path, schema, and global repository URL validator.                        |
| `scripts/module-submission/check-duplicates.ts`  | Temporary adapter for legacy pending submissions; registry-wide validation is authoritative. |
| `scripts/module-submission/validate.ts`          | Remove with `pending/`.                                                                      |
| `scripts/module-submission/check-repository.ts`  | Keep as a non-deterministic review check with explicit temporary-failure handling.           |
| `scripts/module-submission/quality-check.ts`     | Replace placeholders or remove the check.                                                    |

Deterministic checks must validate all changed registry files and global uniqueness of canonical repository URLs. They should fail the pull request for malformed data or duplicate URLs; repeated module names are allowed. Network checks should distinguish invalid repositories from temporary API failures and rate limits; a temporary failure may require retry or manual review.

Current scripts and workflows still implement the experimental `pending/` model. They remain useful as implementation scaffolding, but must be redirected to registry files or removed during rollout.

## Maintainer Review

Review focuses on decisions that automation cannot make:

1. Confirm that the repository represents a legitimate MagicMirror module.
2. Review the displayed name, description, category, and maintainer relationship.
3. Check for spam, malicious content, misleading metadata, or an inappropriate category.
4. For updates and removals, verify that the submitter has enough context and that the change is justified.
5. Treat automated checks as evidence, not as approval.
6. Merge the pull request to approve the registry change.

Passing automated checks does not replace this review. A failed external API call alone is not evidence that a valid registry entry should be rejected.

## Registry Entry Example

A per-module registry file will contain only catalogue source data:

```json
{
  "url": "https://github.com/username/MMM-ModuleName",
  "name": "MMM-ModuleName",
  "maintainer": "Display Name",
  "description": "Brief description of what the module does",
  "category": "Category name"
}
```

Submitter, issue, and timestamp metadata belong to GitHub's pull request history and are not part of the registry entry.

## Planned Rollout

1. The responsibility transfer is agreed. Until the implementation and comparison tests are accepted, the wiki remains the single source of truth and `all` synchronizes the registry from it. The switch has no fixed date; it happens when the maintainers consider the migration ready.
2. Expand the registry pull-request workflow with repository review checks while keeping deterministic validation a required, blocking check. Keep direct registry edits disabled from the contribution process until the source-of-truth switch.
3. Review every open submission issue and `pending/` entry. Migrate valid cases only at or after the switch, or close them with a documented reason; no submission may be left in the old queue.
4. Remove the empty `pending/` directory, the separate submission schema, and the issue-to-PR bot. Keep a simple issue form only if it remains useful as a guided request.
5. Migrate the wiki entries reproducibly through `registry:bootstrap-wiki`, including categories, descriptions, maintainers, and outdated information. Review duplicates, inaccessible repositories, and lossy source rows explicitly.
6. Preserve the generated registry in Git and keep `node --run all` consuming it after the bootstrap. During migration, direct registry edits are regenerated from the wiki on the next full run. Invalid or empty registry input must stop publication rather than publish a partial catalogue.
7. Compare the catalogue generated from synchronized registry entries with the known wiki output until differences are understood and intentionally resolved.
8. Switch once the results are accepted: remove the bootstrap from `all`, freeze or redirect wiki edits, and keep a tested rollback to wiki synchronization.
9. Announce the new contribution workflow and update all public documentation. Direct registry pull requests remain available; automated checks support but never replace maintainer review.

## Workflows

- `.github/workflows/validate-module-registry.yml`: validates registry entries, paths, and global repository URL uniqueness for direct registry pull requests.
- `.github/workflows/module-submission-bot.yml`: creates `pending/` pull requests from issues; experimental and not part of the target model.
- `.github/workflows/validate-module-submission.yml`: validates `pending/` files; temporary and must be removed during rollout.

See the [pipeline architecture](../docs/architecture.md) for the current and planned data flows.
