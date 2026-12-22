import { buildResultMarkdown, collectIssueSummaries, collectRuleSummaries } from "../result-markdown.ts";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

describe("result-markdown", () => {
  it("collects issue summaries from processed modules", () => {
    const summaries = collectIssueSummaries([
      {
        name: "MMM-Example",
        maintainer: "Alice",
        url: "https://github.com/example/MMM-Example",
        issues: ["Issue one", "Issue two"]
      },
      {
        name: "MMM-Clean",
        maintainer: "Bob",
        issues: []
      },
      {
        name: "MMM-Boolean",
        maintainer: "Carol",
        issues: true
      },
      {
        name: "MMM-Quiet",
        maintainer: "Dana",
        url: "https://github.com/example/MMM-Quiet",
        watchersCount: 0
      },
      {
        name: "MMM-NotGitHub",
        maintainer: "Erin",
        url: "https://gitlab.com/example/MMM-NotGitHub",
        watchersCount: 0
      },
      {
        name: "MMM-Outdated",
        maintainer: "Frank",
        outdated: "This module is marked as outdated in the official module list.",
        issues: ["Developer hint that should be hidden"]
      }
    ]);

    assert.deepStrictEqual(summaries, [
      {
        name: "MMM-Example",
        maintainer: "Alice",
        url: "https://github.com/example/MMM-Example",
        issues: [
          { message: "Issue one", ruleId: "legacy-unclassified", severity: "warning" },
          { message: "Issue two", ruleId: "legacy-unclassified", severity: "warning" }
        ]
      },
      {
        name: "MMM-Quiet",
        maintainer: "Dana",
        url: "https://github.com/example/MMM-Quiet",
        issues: [{
          category: "Warning",
          message: "GitHub reports 0 subscribers (Watch); maintainer notifications may be missed.",
          ruleId: "repo-warning-no-watchers",
          severity: "warning"
        }]
      }
    ]);
  });

  it("collects registered and external rule frequencies", () => {
    const summaries = collectRuleSummaries([
      {
        id: "owner/one",
        issues: [
          { category: "Recommendation", message: "First", ruleId: "readme-recommend-update-section", severity: "warning" },
          { category: "Recommendation", message: "Second", ruleId: "readme-recommend-update-section", severity: "warning" },
          { category: "ESLint", message: "Unused", ruleId: "no-unused-vars", severity: "error" }
        ]
      },
      {
        id: "owner/two",
        issues: [
          { category: "Recommendation", message: "Third", ruleId: "readme-recommend-update-section", severity: "warning" }
        ]
      }
    ]);

    const registered = summaries.find((summary) => summary.ruleId === "readme-recommend-update-section");
    assert.deepStrictEqual(registered, {
      category: "Recommendation",
      description: "Document how users update the module.",
      findingCount: 3,
      moduleCount: 2,
      registered: true,
      ruleId: "readme-recommend-update-section",
      scope: "module-analysis",
      severity: "warning"
    });
    assert.ok(summaries.some((summary) => summary.ruleId === "repo-recommend-stale-master-link" && summary.findingCount === 0));
    assert.deepStrictEqual(summaries.find((summary) => summary.ruleId === "no-unused-vars"), {
      category: "ESLint",
      description: "Reported by an external analyzer.",
      findingCount: 1,
      moduleCount: 1,
      registered: false,
      ruleId: "no-unused-vars",
      scope: "external",
      severity: "error"
    });
  });

  it("renders markdown with stats timestamp and issue details", () => {
    const markdown = buildResultMarkdown(
      {
        issueCounter: 2,
        lastUpdate: "2026-03-22T05:08:24.251Z",
        maintainer: { Alice: 1 },
        moduleCounter: 1,
        modulesWithIssuesCounter: 1,
        repositoryHoster: { github: 1 }
      },
      [
        {
          name: "MMM-Example",
          maintainer: "Alice",
          url: "https://github.com/example/MMM-Example",
          issues: ["Issue one", "Issue two"]
        }
      ],
      [{
        category: "Recommendation",
        description: "Document how users update the module.",
        findingCount: 0,
        moduleCount: 0,
        registered: true,
        ruleId: "readme-recommend-update-section",
        scope: "module-analysis",
        severity: "warning"
      }]
    );

    assert.ok(markdown.includes("Last update: 2026-03-22T05:08:24.251Z"));
    assert.ok(markdown.includes("## Check frequency"));
    assert.ok(markdown.includes("| `readme-recommend-update-section` | catalogue | module-analysis | Recommendation | warning | 0 | 0 |"));
    assert.ok(markdown.includes("## General notes"));
    assert.ok(markdown.includes("### [MMM-Example by Alice](https://github.com/example/MMM-Example)"));
    assert.ok(markdown.indexOf("## Check frequency") > markdown.indexOf("### [MMM-Example by Alice]"));
    assert.ok(markdown.includes("1. Issue one"));
    assert.ok(markdown.includes("2. Issue two"));
  });
});
