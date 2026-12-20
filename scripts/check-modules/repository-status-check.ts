import { isRepositoryType } from "../repository-api/helpers.ts";
import { createIssue, type Issue } from "./issue.ts";

interface RepositoryStatusInput {
  branch?: string | null;
  hasGithubIssues?: boolean | null;
  isArchived?: boolean | null;
  url: string;
}

export function getRepositoryStatusIssues(module: RepositoryStatusInput): Issue[] {
  const issues: Issue[] = [];
  if (module.branch === "master") {
    issues.push(createIssue("Recommendation", "The repository's default branch is still named `master`. Consider renaming it to `main`.", { ruleId: "repo-recommend-default-branch-master" }));
  }
  if (!isRepositoryType(module.url, "github")) {
    return issues;
  }

  if (module.hasGithubIssues === false) {
    issues.push(createIssue(undefined, "Issues are not enabled in the GitHub repository. So users cannot report bugs. Please enable issues in your repo."));
  }
  if (module.isArchived === true) {
    issues.push(createIssue(undefined, "This GitHub repository is archived and read-only. It may no longer receive fixes or updates."));
  }
  return issues;
}
