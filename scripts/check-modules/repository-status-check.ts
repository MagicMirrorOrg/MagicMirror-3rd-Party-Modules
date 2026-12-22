import { isRepositoryType } from "../repository-api/helpers.ts";
import { createRuleIssue, type Issue } from "./issue.ts";

interface RepositoryStatusInput {
  branch?: string | null;
  hasGithubIssues?: boolean | null;
  isArchived?: boolean | null;
  url: string;
}

export function getRepositoryStatusIssues(module: RepositoryStatusInput): Issue[] {
  const issues: Issue[] = [];
  if (module.branch === "master") {
    issues.push(createRuleIssue("repo-recommend-default-branch-master", "The repository's default branch is still named `master`. Consider renaming it to `main`."));
  }
  if (!isRepositoryType(module.url, "github")) {
    return issues;
  }

  if (module.hasGithubIssues === false) {
    issues.push(createRuleIssue("repo-warning-issues-disabled", "Issues are not enabled in the GitHub repository. So users cannot report bugs. Please enable issues in your repo."));
  }
  if (module.isArchived === true) {
    issues.push(createRuleIssue("repo-warning-archived", "This GitHub repository is archived and read-only. It may no longer receive fixes or updates."));
  }
  return issues;
}
