import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getRepositoryStatusIssues } from "../../check-modules/repository-status-check.ts";

describe("repository status issues", () => {
  it("reports archived GitHub repositories", () => {
    const issues = getRepositoryStatusIssues({
      id: "SVendittelli/MMM-fitbit",
      isArchived: true,
      url: "https://github.com/SVendittelli/MMM-fitbit"
    });

    assert.deepStrictEqual(issues, [{
      category: "Warning",
      message: "This GitHub repository is archived and read-only. It may no longer receive fixes or updates.",
      ruleId: "repo-warning-archived",
      severity: "warning"
    }]);
  });

  it("does not report archive status for active repositories", () => {
    const issues = getRepositoryStatusIssues({
      id: "example/MMM-example",
      isArchived: false,
      url: "https://github.com/example/MMM-example"
    });

    assert.deepStrictEqual(issues, []);
  });

  it("recommends changing the default master branch", () => {
    const issues = getRepositoryStatusIssues({
      branch: "master",
      url: "https://github.com/example/MMM-example"
    });

    assert.deepStrictEqual(issues, [{
      category: "Recommendation",
      message: "The repository's default branch is still named `master`. Consider renaming it to `main`.",
      ruleId: "repo-recommend-default-branch-master",
      severity: "info"
    }]);
  });

  it("accepts main and any other default branch name", () => {
    for (const branch of ["main", "develop", "trunk", "production"]) {
      assert.deepStrictEqual(getRepositoryStatusIssues({
        branch,
        url: "https://codeberg.org/example/MMM-example"
      }), []);
    }
  });
});
