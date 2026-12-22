import { createRuleIssue, formatIssue, normalizeIssues, type Issue, type IssueCategory, type IssueSeverity } from "./issue.ts";
import { RULE_REGISTRY } from "./rule-registry.ts";
import type { ProcessedModule } from "../shared/module.ts";

export interface ResultMarkdownStats {
  issueCounter: number;
  lastUpdate: string;
  maintainer: Record<string, number>;
  moduleCounter: number;
  modulesWithIssuesCounter: number;
  repositoryHoster: Record<string, number>;
}

export interface IssueSummary {
  issues: Issue[];
  maintainer: string;
  name: string;
  url?: string | undefined;
}

export interface RuleSummary {
  category: IssueCategory;
  description: string;
  findingCount: number;
  moduleCount: number;
  registered: boolean;
  ruleId: string;
  scope: string;
  severity: IssueSeverity;
}

type ProcessedModuleLike = Partial<Omit<ProcessedModule, "issues">> & { issues?: unknown };

function isGitHubUrl(url: unknown): boolean {
  if (typeof url !== "string" || url.length === 0) {
    return false;
  }

  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "github.com" || host === "www.github.com";
  }
  catch {
    return false;
  }
}

export function normalizeIssuesInput(issues: unknown): Issue[] {
  return normalizeIssues(issues);
}

function collectModuleIssues(module: ProcessedModuleLike): Issue[] {
  if (module.outdated) {
    return [];
  }

  const issues = normalizeIssuesInput(module.issues);
  const watcherIssue = isGitHubUrl(module.url) && module.watchersCount === 0
    ? createRuleIssue("repo-warning-no-watchers", "GitHub reports 0 subscribers (Watch); maintainer notifications may be missed.")
    : null;

  return watcherIssue ? [...issues, watcherIssue] : issues;
}

export function collectIssueSummaries(modules: unknown[]): IssueSummary[] {
  return modules.flatMap((module): IssueSummary[] => {
    if (!module || typeof module !== "object") {
      return [];
    }

    const stageModule = module as ProcessedModuleLike;
    const issues = collectModuleIssues(stageModule);
    if (issues.length === 0 || typeof stageModule.name !== "string" || typeof stageModule.maintainer !== "string") {
      return [];
    }

    return [{
      issues,
      maintainer: stageModule.maintainer,
      name: stageModule.name,
      url: typeof stageModule.url === "string" ? stageModule.url : undefined
    }];
  });
}

export function collectRuleSummaries(modules: unknown[]): RuleSummary[] {
  const summaries = new Map<string, RuleSummary>();
  const modulesByRule = new Map<string, Set<number>>();

  for (const rule of RULE_REGISTRY) {
    summaries.set(rule.id, {
      category: rule.category,
      description: rule.description,
      findingCount: 0,
      moduleCount: 0,
      registered: true,
      ruleId: rule.id,
      scope: rule.scope,
      severity: rule.severity
    });
    modulesByRule.set(rule.id, new Set());
  }

  modules.forEach((module, moduleIndex) => {
    if (!module || typeof module !== "object") {
      return;
    }

    for (const issue of collectModuleIssues(module as ProcessedModuleLike)) {
      const existing = summaries.get(issue.ruleId);
      if (existing) {
        existing.findingCount++;
      }
      else {
        summaries.set(issue.ruleId, {
          category: issue.category ?? "ESLint",
          description: "Reported by an external analyzer.",
          findingCount: 1,
          moduleCount: 0,
          registered: false,
          ruleId: issue.ruleId,
          scope: "external",
          severity: issue.severity
        });
      }
      const affectedModules = modulesByRule.get(issue.ruleId) ?? new Set<number>();
      affectedModules.add(moduleIndex);
      modulesByRule.set(issue.ruleId, affectedModules);
    }
  });

  for (const summary of summaries.values()) {
    summary.moduleCount = modulesByRule.get(summary.ruleId)?.size ?? 0;
  }

  return [...summaries.values()].sort((left, right) =>
    right.findingCount - left.findingCount || left.ruleId.localeCompare(right.ruleId)
  );
}

export function buildResultMarkdown(stats: ResultMarkdownStats, summaries: IssueSummary[], ruleSummaries: RuleSummary[] = []): string {
  const lines: string[] = [];
  lines.push("# Result of the module analysis", "");
  lines.push(`Last update: ${stats.lastUpdate}`, "");
  lines.push("## General notes", "");
  lines.push(
    "* This is an automated analysis of the modules. It is not perfect and can contain errors. If you have any questions or suggestions, please open an issue on GitHub."
  );
  lines.push(
    "* Some issues are opinionated recommendations. Please feel free to ignore them.",
    ""
  );

  lines.push("## Statistics", "");
  lines.push("|                      | number   |");
  lines.push("|:---------------------|:--------:|");
  lines.push(
    `| modules analyzed     | ${String(stats.moduleCounter).padStart(6, " ")}   |`
  );
  lines.push(
    `| maintainers          | ${String(Object.keys(stats.maintainer).length).padStart(6, " ")}   |`
  );
  lines.push(
    `| modules with issues  | ${String(stats.modulesWithIssuesCounter).padStart(6, " ")}   |`
  );
  lines.push(
    `| issues               | ${String(stats.issueCounter).padStart(6, " ")}   |`
  );

  for (const [hoster, count] of Object.entries(stats.repositoryHoster)) {
    lines.push(
      `| modules at ${hoster.padEnd(9, " ")} | ${String(count).padStart(6, " ")}   |`
    );
  }

  lines.push("", "## Modules with issues");

  for (const summary of summaries) {
    lines.push(
      "",
      `### [${summary.name} by ${summary.maintainer}](${summary.url})`,
      ""
    );
    normalizeIssues(summary.issues).forEach((issue, index) => {
      lines.push(`${index + 1}. ${formatIssue(issue)}`);
    });
  }

  if (ruleSummaries.length > 0) {
    lines.push("", "## Check frequency");
    lines.push("", "Registered checks with zero findings are candidates for review or removal.", "");
    lines.push("| Rule | Source | Scope | Category | Severity | Findings | Modules |");
    lines.push("|:-----|:-------|:------|:---------|:---------|---------:|--------:|");
    for (const summary of ruleSummaries) {
      lines.push(
        `| \`${summary.ruleId}\` | ${summary.registered ? "catalogue" : "external"} | ${summary.scope} | ${summary.category} | ${summary.severity} | ${summary.findingCount} | ${summary.moduleCount} |`
      );
    }
  }

  return `${lines.join("\n")}\n`;
}