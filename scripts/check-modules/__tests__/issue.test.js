import { ISSUE_POLICY, createIssue, createRuleIssue, formatIssue, isIssue, mergeUniqueIssues, normalizeIssues, shouldRecommendMissingConfigSchema } from "../issue.ts";
import assert from "node:assert/strict";
import test from "node:test";

test("creates structured issues without embedding category in the message", () => {
  const issue = createIssue("Recommendation", "Add a schema.", { ruleId: "schema-missing" });

  assert.deepEqual(issue, {
    category: "Recommendation",
    message: "Add a schema.",
    ruleId: "schema-missing",
    severity: "warning"
  });
  assert.equal(formatIssue(issue), "Recommendation: Add a schema.");
});

test("creates issues from registry metadata", () => {
  assert.deepEqual(createRuleIssue("repo-recommend-default-branch-master", "Branch is master."), {
    category: "Recommendation",
    message: "Branch is master.",
    ruleId: "repo-recommend-default-branch-master",
    severity: "info"
  });
  assert.throws(() => createRuleIssue("unknown-rule", "Unknown."), /Unknown rule id/u);
});

test("deduplicates structured and legacy issues by rendered text", () => {
  const target = [createIssue("Warning", "Duplicate", { ruleId: "test-duplicate" })];
  mergeUniqueIssues(target, [
    "Warning: Duplicate",
    createIssue("Recommendation", "Keep", { ruleId: "test-keep" })
  ]);

  assert.equal(target.length, 2);
  assert.equal(target[1].category, "Recommendation");
});

test("exposes the shared issue budget policy", () => {
  assert.equal(shouldRecommendMissingConfigSchema(ISSUE_POLICY.maxBeforeDependencyChecks - 1), true);
  assert.equal(shouldRecommendMissingConfigSchema(ISSUE_POLICY.maxBeforeDependencyChecks), false);
});

test("normalizes legacy issue strings for cache and input compatibility", () => {
  const issues = normalizeIssues([
    "Warning: Invalid config schema.",
    "Repository issues are disabled."
  ]);

  assert.ok(issues.every(isIssue));
  assert.deepEqual(issues, [
    { category: "Warning", message: "Invalid config schema.", ruleId: "legacy-unclassified", severity: "warning" },
    { message: "Repository issues are disabled.", ruleId: "legacy-unclassified", severity: "warning" }
  ]);
});
