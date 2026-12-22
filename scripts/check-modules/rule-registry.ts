import { WORKFLOW_VERSION_POLICY } from "./workflow-version-policy.ts";

type RuleSeverity = "info" | "warning" | "error";
type RuleCategory = "Deprecated" | "Error" | "Information" | "Outdated" | "Typo" | "Recommendation" | "Warning";
type RuleScope = "text" | "package-json" | "package-lock" | "module-structure" | "module-analysis";

interface RuleCategoryInfo {
  defaultSeverity: RuleSeverity;
  description: string;
  title: string;
}

interface RuleDefinition {
  autoFixable?: boolean;
  category: RuleCategory;
  description?: string;
  documentation?: string | null;
  examples?: string[];
  id: string;
  pattern?: string;
  patterns?: string[];
  scope: RuleScope;
  severity?: RuleSeverity;
  stages?: string | string[];
}

interface RuleRecord {
  autoFixable: boolean;
  category: RuleCategory;
  description: string;
  id: string;
  patterns: readonly string[];
  primaryPattern: string;
  references: Readonly<{
    documentation: string | null;
    examples: readonly string[];
  }>;
  scope: RuleScope;
  severity: RuleSeverity;
  stages: readonly string[];
}

const RULE_SEVERITIES = Object.freeze(["info", "warning", "error"] as const);
const RULE_CATEGORY_METADATA: Readonly<Record<RuleCategory, RuleCategoryInfo>> = Object.freeze({
  Deprecated: Object.freeze({
    title: "Deprecated usage",
    description:
      "APIs or practices that have been superseded and should be updated soon.",
    defaultSeverity: "warning"
  }),
  Error: Object.freeze({
    title: "Blocking error",
    description: "A concrete issue that is expected to prevent the module from working correctly.",
    defaultSeverity: "error"
  }),
  Information: Object.freeze({
    title: "Information",
    description: "Useful operational information that does not require an immediate change.",
    defaultSeverity: "info"
  }),
  Outdated: Object.freeze({
    title: "Outdated guidance",
    description:
      "References that still work but point to stale repositories, scripts, or tooling.",
    defaultSeverity: "info"
  }),
  Typo: Object.freeze({
    title: "Typos & wording",
    description: "Branding or documentation typos that should be corrected.",
    defaultSeverity: "info"
  }),
  Recommendation: Object.freeze({
    title: "Modernization hint",
    description: "Suggestions that improve quality of life but are not mandatory.",
    defaultSeverity: "info"
  }),
  Warning: Object.freeze({
    title: "Warning",
    description: "A concrete warning that should be reviewed before publishing or releasing.",
    defaultSeverity: "warning"
  })
});

const PIPELINE_CHECK_STAGE_IDS = Object.freeze({
  MODERN: "check-modules"
});

const DEFAULT_STAGE_ID = PIPELINE_CHECK_STAGE_IDS.MODERN;

function normalizePatterns(rawPatterns: string | string[] | undefined, id: string): readonly string[] {
  if (Array.isArray(rawPatterns)) {
    const normalized = rawPatterns
      .filter(pattern => typeof pattern === "string" && pattern.length > 0)
      .map(pattern => pattern);
    if (normalized.length > 0) {
      return Object.freeze(normalized);
    }
  }

  if (typeof rawPatterns === "string" && rawPatterns.length > 0) {
    return Object.freeze([rawPatterns]);
  }

  throw new Error(`Rule ${id} must declare at least one pattern.`);
}

function resolveSeverity(definition: RuleDefinition): RuleSeverity {
  if (typeof definition.severity === "string") {
    if (!RULE_SEVERITIES.includes(definition.severity)) {
      throw new Error(`Rule ${definition.id} references unknown severity '${definition.severity}'.`);
    }
    return definition.severity;
  }

  const categoryMetadata = RULE_CATEGORY_METADATA[definition.category];
  return categoryMetadata?.defaultSeverity ?? "info";
}

function normalizeStages(rawStages: string | string[] | undefined, id: string): readonly string[] {
  if (Array.isArray(rawStages)) {
    const normalized = Array.from(new Set(rawStages.filter(stage => typeof stage === "string" && stage.length > 0)));
    if (normalized.length > 0) {
      return Object.freeze(normalized);
    }
  }

  if (typeof rawStages === "string" && rawStages.length > 0) {
    return Object.freeze([rawStages]);
  }

  throw new Error(`Rule ${id} must declare at least one stage.`);
}

function createRule(definition: RuleDefinition): Readonly<RuleRecord> {
  if (!definition?.id) {
    throw new Error("Rule definition missing id.");
  }

  if (!definition.scope) {
    throw new Error(`Rule ${definition.id} must declare a scope.`);
  }

  if (!RULE_CATEGORY_METADATA[definition.category]) {
    throw new Error(`Rule ${definition.id} references unknown category '${definition.category}'.`);
  }

  const patterns = normalizePatterns(
    definition.patterns ?? definition.pattern,
    definition.id
  );
  const severity = resolveSeverity(definition);
  const stages = normalizeStages(
    definition.stages ?? DEFAULT_STAGE_ID,
    definition.id
  );

  return Object.freeze({
    id: definition.id,
    scope: definition.scope,
    patterns,
    primaryPattern: patterns[0],
    category: definition.category,
    description: definition.description ?? "",
    stages,
    severity,
    autoFixable: Boolean(definition.autoFixable),
    references: Object.freeze({
      documentation: definition.documentation ?? null,
      examples: Object.freeze(definition.examples ?? [])
    })
  });
}

const RULE_DEFINITIONS: RuleDefinition[] = [
  {
    id: "text-deprecated-node-api",
    scope: "module-analysis",
    patterns: ["eslint-plugin-n/no-deprecated-api"],
    category: "Deprecated",
    description: "Replace deprecated Node.js APIs with their supported alternatives."
  },
  {
    id: "text-deprecated-fs-F_OK",
    scope: "module-analysis",
    patterns: ["fs.F_OK"],
    category: "Deprecated",
    description: "Replace it with `fs.constants.F_OK`."
  },
  {
    id: "text-deprecated-fs-R_OK",
    scope: "module-analysis",
    patterns: ["fs.R_OK"],
    category: "Deprecated",
    description: "Replace it with `fs.constants.R_OK`."
  },
  {
    id: "text-deprecated-fs-W_OK",
    scope: "module-analysis",
    patterns: ["fs.W_OK"],
    category: "Deprecated",
    description: "Replace it with `fs.constants.W_OK`."
  },
  {
    id: "text-deprecated-fs-X_OK",
    scope: "module-analysis",
    patterns: ["fs.X_OK"],
    category: "Deprecated",
    description: "Replace it with `fs.constants.X_OK`."
  },
  {
    id: "text-typo-magic-mirror",
    scope: "text",
    patterns: ["Magic Mirror"],
    category: "Typo",
    description: "Replace it with `MagicMirror²`."
  },
  {
    id: "text-typo-magicmirror2",
    scope: "text",
    patterns: ["MagicMirror2"],
    category: "Typo",
    description: "Replace it with `MagicMirror²`."
  },
  {
    id: "text-typo-magicmirror-brackets",
    scope: "text",
    patterns: ["[MagicMirror]"],
    category: "Typo",
    description: "Replace it with `[MagicMirror²]`."
  },
  {
    id: "text-typo-html-sub2",
    scope: "text",
    patterns: ["<sub>2</sub>"],
    category: "Typo",
    description: "Replace it with `²`."
  },
  {
    id: "text-deprecated-request",
    scope: "module-analysis",
    patterns: ["require(\"request\")", "require('request')"],
    category: "Deprecated",
    description:
      "Replace it with built-in fetch ([documentation](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch); [example module with fetch implemented](https://github.com/KristjanESPERANTO/MMM-ApothekenNotdienst/blob/main/node_helper.js))."
  },
  {
    id: "text-deprecated-request-promise",
    scope: "module-analysis",
    patterns: ["require(\"request-promise\")", "require('request-promise')"],
    category: "Deprecated",
    description:
      "Replace it with built-in fetch ([documentation](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch); [example module with fetch implemented](https://github.com/KristjanESPERANTO/MMM-ApothekenNotdienst/blob/main/node_helper.js))."
  },
  {
    id: "text-deprecated-native-request",
    scope: "module-analysis",
    patterns: ["require(\"native-request\")"],
    category: "Deprecated",
    description:
      "Replace it with built-in fetch ([documentation](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch); [example module with fetch implemented](https://github.com/KristjanESPERANTO/MMM-ApothekenNotdienst/blob/main/node_helper.js))."
  },
  {
    id: "text-recommend-http-module",
    scope: "module-analysis",
    patterns: ["require(\"http\")", "require('http')"],
    category: "Recommendation",
    description: "Replace `http` with the scoped import `node:http`."
  },
  {
    id: "text-recommend-https-module",
    scope: "module-analysis",
    patterns: ["require(\"https\")", "require('https')"],
    category: "Recommendation",
    description: "Replace `https` with the scoped import `node:https`."
  },
  {
    id: "text-recommend-node-fetch",
    scope: "module-analysis",
    patterns: ["'node-fetch'", "\"node-fetch\""],
    category: "Recommendation",
    description: "Replace it with built-in fetch ([documentation](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch); [example module with fetch implemented](https://github.com/KristjanESPERANTO/MMM-ApothekenNotdienst/blob/main/node_helper.js))."
  },
  {
    id: "text-recommend-require-fetch",
    scope: "module-analysis",
    patterns: ["require(\"fetch\")", "require('fetch')"],
    category: "Recommendation",
    description: "Use the global fetch API instead of requiring a shim."
  },
  {
    id: "text-recommend-axios",
    scope: "module-analysis",
    patterns: ["axios"],
    category: "Recommendation",
    description: "Replace it with built-in fetch ([documentation](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch); [example module with fetch implemented](https://github.com/KristjanESPERANTO/MMM-ApothekenNotdienst/blob/main/node_helper.js))."
  },
  {
    id: "text-deprecated-omxplayer",
    scope: "text",
    patterns: ["omxplayer"],
    category: "Deprecated",
    description:
      "Replace OMXPlayer usage with maintained alternatives such as mplayer or VLC."
  },
  {
    id: "text-recommend-xmlhttprequest",
    scope: "module-analysis",
    patterns: ["XMLHttpRequest"],
    category: "Recommendation",
    description: "Replace it with built-in fetch ([documentation](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch); [example module with fetch implemented](https://github.com/KristjanESPERANTO/MMM-ApothekenNotdienst/blob/main/node_helper.js))."
  },
  {
    id: "repo-recommend-default-branch-master",
    scope: "module-analysis",
    patterns: ["default branch master"],
    category: "Recommendation",
    description: "Consider renaming the `master` default branch to `main`."
  },
  {
    id: "repo-recommend-stale-master-link",
    scope: "module-analysis",
    patterns: ["repository link to old master branch"],
    category: "Recommendation",
    description: "Update own repository links that still reference `master` after the default branch changed."
  },
  {
    id: "text-recommend-actions-checkout",
    scope: "module-analysis",
    patterns: [`actions/checkout@vN where N < ${WORKFLOW_VERSION_POLICY.actions["actions/checkout"].currentMajor}`],
    category: "Recommendation",
    description: `Upgrade workflows to use actions/checkout@v${WORKFLOW_VERSION_POLICY.actions["actions/checkout"].currentMajor}.`
  },
  {
    id: "text-recommend-actions-setup-node",
    scope: "module-analysis",
    patterns: [`actions/setup-node@vN where N < ${WORKFLOW_VERSION_POLICY.actions["actions/setup-node"].currentMajor}`],
    category: "Recommendation",
    description: `Upgrade workflows to use actions/setup-node@v${WORKFLOW_VERSION_POLICY.actions["actions/setup-node"].currentMajor}.`
  },
  {
    id: "text-deprecated-node-version",
    scope: "module-analysis",
    patterns: [`node-version below v${WORKFLOW_VERSION_POLICY.node.currentMajor}`],
    category: "Deprecated",
    description: `Update CI workflows to target Node.js v${WORKFLOW_VERSION_POLICY.node.currentMajor} or newer.`
  },
  {
    id: "text-recommend-npm-run",
    scope: "text",
    patterns: ["npm run"],
    category: "Recommendation",
    description: "Prefer `node --run` over invoking npm run directly."
  },
  {
    id: "text-recommend-jshint",
    scope: "text",
    patterns: ["jshint"],
    category: "Recommendation",
    description: "Suggest migrating from JSHint to ESLint."
  },
  {
    id: "text-deprecated-getYear",
    scope: "module-analysis",
    patterns: ["getYear()"],
    category: "Deprecated",
    description: "Replace `getYear()` with `getFullYear()`."
  },
  {
    id: "text-outdated-michmich",
    scope: "text",
    patterns: ["MichMich/MagicMirror"],
    category: "Outdated",
    description: "Replace it by `MagicMirrorOrg/MagicMirror`."
  },
  {
    id: "text-outdated-husky",
    scope: "text",
    patterns: ["/_/husky.sh"],
    category: "Outdated",
    description: "Modern Husky setups do not require sourcing husky.sh."
  },
  {
    id: "text-deprecated-electron-rebuild-command",
    scope: "text",
    patterns: ["npm install electron-rebuild"],
    category: "Deprecated",
    description: "Install `@electron/rebuild` instead of the deprecated package."
  },
  {
    id: "text-deprecated-openweathermap",
    scope: "text",
    patterns: ["api.openweathermap.org/data/2.5"],
    category: "Deprecated",
    description: "OpenWeather API 2.5 is deprecated - upgrade integrations to v3."
  },
  {
    id: "text-recommend-cdn-cdnjs",
    scope: "text",
    patterns: ["https://cdnjs.cloudflare.com"],
    category: "Recommendation",
    description: "Prefer bundling dependencies via npm instead of CDN references."
  },
  {
    id: "text-recommend-cdn-jsdelivr",
    scope: "text",
    patterns: ["https://cdn.jsdelivr.net"],
    category: "Recommendation",
    description: "Prefer bundling dependencies via npm instead of CDN references."
  },
  {
    id: "text-recommend-eslint-dot",
    scope: "text",
    patterns: ["eslint .", "eslint --fix ."],
    category: "Recommendation",
    description: "Drop the trailing '.' when invoking ESLint v9 or newer."
  },
  {
    id: "text-recommend-git-checkout",
    scope: "text",
    patterns: ["git checkout"],
    category: "Recommendation",
    description: "Replace it with `git switch`. It's not a drop-in replacement, so make sure to check the documentation."
  },
  {
    id: "pkg-error-undeclared-http-dependency",
    scope: "module-analysis",
    patterns: ["runtime dependency imported but not declared"],
    category: "Error",
    description: "Declare imported runtime dependencies in the module's package.json."
  },
  {
    id: "pkg-deprecated-electron-rebuild",
    scope: "module-analysis",
    patterns: ["\"electron-rebuild\""],
    category: "Deprecated",
    description: "Use `@electron/rebuild` instead."
  },
  {
    id: "pkg-deprecated-eslint-config-airbnb",
    scope: "module-analysis",
    patterns: ["eslint-config-airbnb"],
    category: "Deprecated",
    description: "Replace the preset with a maintained ESLint configuration."
  },
  {
    id: "pkg-recommend-eslint-plugin-json",
    scope: "module-analysis",
    patterns: ["\"eslint-plugin-json\"", "\"eslint-plugin-jsonc\""],
    category: "Recommendation",
    description: "Suggest adopting `@eslint/json` for JSON linting."
  },
  {
    id: "pkg-deprecated-grunt",
    scope: "module-analysis",
    patterns: ["\"grunt\""],
    category: "Deprecated",
    description: "Grunt is effectively unmaintained. Move on to something modern."
  },
  {
    id: "pkg-outdated-husky-install",
    scope: "module-analysis",
    patterns: ["husky install"],
    category: "Outdated",
    description: "Husky v9 no longer needs manual install scripts."
  },
  {
    id: "pkg-recommend-needle",
    scope: "module-analysis",
    patterns: ["\"needle\""],
    category: "Recommendation",
    description: "Replace it with built-in fetch ([documentation](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch); [example module with fetch implemented](https://github.com/KristjanESPERANTO/MMM-ApothekenNotdienst/blob/main/node_helper.js))."
  },
  {
    id: "pkg-deprecated-rollup-banner",
    scope: "module-analysis",
    patterns: ["rollup-plugin-banner"],
    category: "Deprecated",
    description: "Use Rollup's built-in banner support."
  },
  {
    id: "pkg-deprecated-stylelint-config-prettier",
    scope: "module-analysis",
    patterns: ["stylelint-config-prettier"],
    category: "Deprecated",
    description: "Remove `stylelint-config-prettier` in modern Stylelint setups."
  },
  {
    id: "size-recommend-large-file",
    scope: "module-analysis",
    patterns: ["file is unusually large"],
    category: "Recommendation",
    severity: "warning",
    description: "Keep generated or unusually large files out of the module repository."
  },
  {
    id: "size-recommend-large-repository",
    scope: "module-analysis",
    patterns: ["repository is larger than 10 MiB"],
    category: "Recommendation",
    severity: "warning",
    description: "Reduce non-media repository contents or exclude generated files."
  },
  {
    id: "size-warning-very-large-repository",
    scope: "module-analysis",
    patterns: ["repository is larger than 25 MiB"],
    category: "Warning",
    description: "Reduce non-media repository contents or exclude generated files."
  },
  {
    id: "lint-recommend-migrate-eslintignore",
    scope: "module-analysis",
    patterns: [".eslintignore"],
    category: "Recommendation",
    severity: "warning",
    description: "Move `.eslintignore` patterns to the `ignores` property of the ESLint flat configuration."
  },
  {
    id: "lint-recommend-stylelint-prettier",
    scope: "module-analysis",
    patterns: ["prettier/prettier"],
    category: "Recommendation",
    severity: "warning",
    description: "Use `stylelint-prettier/recommended` for a cleaner Stylelint configuration."
  },
  {
    id: "lint-recommend-eslint-dependency",
    scope: "package-json",
    patterns: ["ESLint dependency"],
    category: "Recommendation",
    severity: "warning",
    description: "Declare ESLint when an ESLint flat configuration is present."
  },
  {
    id: "lint-recommend-lint-script",
    scope: "package-json",
    patterns: ["lint script"],
    category: "Recommendation",
    severity: "warning",
    description: "Add a lint script to package.json."
  },
  {
    id: "lint-recommend-eslint-script",
    scope: "package-json",
    patterns: ["lint script invoking ESLint"],
    category: "Recommendation",
    severity: "warning",
    description: "Use ESLint from the package lint script."
  },
  {
    id: "json-error-invalid-file",
    scope: "module-analysis",
    patterns: ["invalid JSON file"],
    category: "Error",
    description: "Fix invalid JSON in package.json or package-lock.json."
  },
  {
    id: "lint-recommend-define-config",
    scope: "module-analysis",
    patterns: ["defineConfig"],
    category: "Recommendation",
    severity: "warning",
    description: "Use `defineConfig` in the ESLint flat configuration."
  },
  {
    id: "readme-recommend-update-section",
    scope: "module-analysis",
    patterns: ["README update section"],
    category: "Recommendation",
    severity: "warning",
    description: "Document how users update the module."
  },
  {
    id: "readme-recommend-install-section",
    scope: "module-analysis",
    patterns: ["README install section"],
    category: "Recommendation",
    severity: "warning",
    description: "Document how users install the module."
  },
  {
    id: "readme-recommend-remove-modules-array",
    scope: "module-analysis",
    patterns: ["README modules array"],
    category: "Recommendation",
    severity: "warning",
    description: "Remove unnecessary MagicMirror modules arrays from README examples."
  },
  {
    id: "readme-recommend-config-example",
    scope: "module-analysis",
    patterns: ["README config example"],
    category: "Recommendation",
    severity: "warning",
    description: "Include a complete module configuration example."
  },
  {
    id: "readme-recommend-trailing-comma",
    scope: "module-analysis",
    patterns: ["README config trailing comma"],
    category: "Recommendation",
    severity: "warning",
    description: "End the configuration object with a trailing comma."
  },
  {
    id: "readme-recommend-clone-instructions",
    scope: "module-analysis",
    patterns: ["README clone instructions"],
    category: "Recommendation",
    severity: "warning",
    description: "Document cloning the module into the MagicMirror modules directory."
  },
  {
    id: "readme-recommend-valid-clone-url",
    scope: "module-analysis",
    patterns: ["README clone URL"],
    category: "Recommendation",
    severity: "warning",
    description: "Use the canonical repository URL in clone instructions."
  },
  {
    id: "structure-warning-license-file",
    scope: "module-structure",
    patterns: ["missing LICENSE"],
    category: "Warning",
    description: "Include a LICENSE file."
  },
  {
    id: "structure-recommend-changelog",
    scope: "module-structure",
    patterns: ["missing CHANGELOG"],
    category: "Recommendation",
    severity: "warning",
    description: "Include a changelog for notable module changes."
  },
  {
    id: "structure-recommend-code-of-conduct",
    scope: "module-structure",
    patterns: ["missing CODE_OF_CONDUCT"],
    category: "Recommendation",
    severity: "warning",
    description: "Include a code of conduct."
  },
  {
    id: "structure-recommend-dependabot",
    scope: "module-structure",
    patterns: ["missing dependabot config"],
    category: "Recommendation",
    severity: "warning",
    description: "Configure Dependabot for automated dependency updates."
  },
  {
    id: "lint-recommend-flat-config",
    scope: "module-analysis",
    patterns: ["legacy eslintrc"],
    category: "Recommendation",
    severity: "warning",
    description: "Migrate the legacy ESLint configuration to flat config."
  },
  {
    id: "lint-recommend-config",
    scope: "module-structure",
    patterns: ["missing linter config"],
    category: "Recommendation",
    severity: "warning",
    description: "Configure ESLint, XO, or Biome."
  },
  {
    id: "structure-warning-node-modules",
    scope: "module-structure",
    patterns: ["committed node_modules"],
    category: "Warning",
    description: "Exclude node_modules from version control."
  },
  {
    id: "dependency-recommend-module-owned-moment",
    scope: "module-analysis",
    patterns: ["core-provided Moment"],
    category: "Recommendation",
    severity: "warning",
    description: "Declare and import a module-owned Moment dependency."
  },
  {
    id: "schema-recommend-config-schema",
    scope: "module-structure",
    patterns: ["missing config.schema.json"],
    category: "Recommendation",
    severity: "warning",
    description: "Add config.schema.json for validation and editor support."
  },
  {
    id: "schema-warning-read-error",
    scope: "module-analysis",
    patterns: ["config schema read error"],
    category: "Warning",
    description: "Make config.schema.json readable."
  },
  {
    id: "schema-warning-invalid-schema",
    scope: "module-analysis",
    patterns: ["invalid config schema"],
    category: "Warning",
    description: "Make config.schema.json a valid JSON schema."
  },
  {
    id: "integration-information-dependency-updates",
    scope: "module-analysis",
    patterns: ["npm-check-updates"],
    category: "Information",
    description: "Review dependency updates reported by npm-check-updates."
  },
  {
    id: "integration-warning-deprecated-dependencies",
    scope: "module-analysis",
    patterns: ["npm-deprecated-check"],
    category: "Warning",
    description: "Review deprecated dependencies reported by npm-deprecated-check."
  },
  {
    id: "repo-warning-issues-disabled",
    scope: "module-analysis",
    patterns: ["GitHub issues disabled"],
    category: "Warning",
    description: "Enable repository issues so users can report problems."
  },
  {
    id: "repo-warning-archived",
    scope: "module-analysis",
    patterns: ["archived repository"],
    category: "Warning",
    description: "Restore the repository if the module is still actively maintained."
  },
  {
    id: "repo-warning-no-watchers",
    scope: "module-analysis",
    patterns: ["zero GitHub watchers"],
    category: "Warning",
    description: "Review whether maintainer notifications may be missed."
  },
  {
    id: "pipeline-error-files-unreadable",
    scope: "module-analysis",
    patterns: ["module files unreadable"],
    category: "Error",
    description: "Read the checked-out module files before analysis."
  },
  {
    id: "pipeline-error-analysis-failed",
    scope: "module-analysis",
    patterns: ["module analysis failed"],
    category: "Error",
    description: "Resolve the module analysis runtime failure."
  },
  {
    id: "image-warning-missing",
    scope: "module-analysis",
    patterns: ["missing module image"],
    category: "Warning",
    description: "Add an image or screenshot that can represent the module."
  },
  {
    id: "image-error-processing-failed",
    scope: "module-analysis",
    patterns: ["image processing failed"],
    category: "Error",
    description: "Make the module image readable and processable."
  },
  {
    id: "image-error-directory-unreadable",
    scope: "module-analysis",
    patterns: ["image directory unreadable"],
    category: "Error",
    description: "Make the module directory readable during image processing."
  },
  {
    id: "pkg-warning-duplicate-keywords",
    scope: "package-json",
    patterns: ["duplicate package keywords"],
    category: "Warning",
    description: "Remove duplicate package.json keywords."
  },
  {
    id: "pkg-recommend-smart-home-keyword",
    scope: "package-json",
    patterns: ["smarthome keyword"],
    category: "Recommendation",
    severity: "warning",
    description: "Use the canonical `smart home` keyword."
  },
  {
    id: "pkg-warning-nonspecific-keywords",
    scope: "package-json",
    patterns: ["non-specific package keywords"],
    category: "Warning",
    description: "Add meaningful package keywords."
  },
  {
    id: "pkg-warning-package-normalization",
    scope: "package-json",
    patterns: ["package normalization warning"],
    category: "Warning",
    description: "Review warnings from package.json normalization."
  },
  {
    id: "pkg-warning-missing-keywords",
    scope: "package-json",
    patterns: ["missing package keywords"],
    category: "Warning",
    description: "Add package.json keywords."
  },
  {
    id: "pkg-warning-license-mismatch",
    scope: "package-json",
    patterns: ["package and repository license mismatch"],
    category: "Warning",
    description: "Align package.json and repository license declarations."
  },
  {
    id: "pkg-warning-missing-manifest",
    scope: "package-json",
    patterns: ["missing package.json"],
    category: "Warning",
    description: "Add package.json for module metadata."
  },
  {
    id: "pkg-error-manifest-read-failed",
    scope: "package-json",
    patterns: ["package.json read error"],
    category: "Error",
    description: "Make package.json valid and readable."
  },
  {
    id: "pkg-warning-incompatible-license",
    scope: "package-json",
    patterns: ["incompatible package license"],
    category: "Warning",
    description: "Use a compatible package or repository license so catalogue images can be published."
  },
  {
    id: "lock-deprecated-v1",
    scope: "package-lock",
    patterns: ["\"lockfileVersion\": 1"],
    category: "Deprecated",
    description: "Run `npm update` to update to lockfileVersion 3."
  },
  {
    id: "lock-deprecated-v2",
    scope: "package-lock",
    patterns: ["\"lockfileVersion\": 2"],
    category: "Deprecated",
    description: "Run `npm update` to update to lockfileVersion 3."
  },
];


const RULE_REGISTRY = Object.freeze(RULE_DEFINITIONS.map(createRule)) as readonly Readonly<RuleRecord>[];

const RULES_BY_STAGE: Readonly<Record<string, readonly Readonly<RuleRecord>[]>> = (() => {
  const stageEntries = new Map<string, RuleRecord[]>();
  for (const rule of RULE_REGISTRY) {
    for (const stageId of rule.stages) {
      if (!stageEntries.has(stageId)) {
        stageEntries.set(stageId, []);
      }
      stageEntries.get(stageId)?.push(rule);
    }
  }

  const frozenEntries = Array.from(stageEntries.entries()).map(([stageId, rules]) => [stageId, Object.freeze(rules.slice())]);
  return Object.freeze(Object.fromEntries(frozenEntries));
})();

const EMPTY_RULE_LIST = Object.freeze([]) as readonly Readonly<RuleRecord>[];

const TEXT_RULES = Object.freeze(RULE_REGISTRY.filter(rule => rule.scope === "text" && rule.stages.includes(DEFAULT_STAGE_ID)));

const PACKAGE_JSON_RULES = Object.freeze(RULE_REGISTRY.filter(rule => rule.id.startsWith("pkg-") && rule.stages.includes(DEFAULT_STAGE_ID)));

const PACKAGE_DEPENDENCY_RULES = new Map([
  ["electron-rebuild", "pkg-deprecated-electron-rebuild"],
  ["eslint-config-airbnb", "pkg-deprecated-eslint-config-airbnb"],
  ["eslint-config-airbnb-base", "pkg-deprecated-eslint-config-airbnb"],
  ["eslint-config-airbnb-typescript", "pkg-deprecated-eslint-config-airbnb"],
  ["eslint-config-airbnb-typescript-base", "pkg-deprecated-eslint-config-airbnb"],
  ["eslint-plugin-json", "pkg-recommend-eslint-plugin-json"],
  ["eslint-plugin-jsonc", "pkg-recommend-eslint-plugin-json"],
  ["grunt", "pkg-deprecated-grunt"],
  ["needle", "pkg-recommend-needle"],
  ["rollup-plugin-banner", "pkg-deprecated-rollup-banner"],
  ["rollup-plugin-banner2", "pkg-deprecated-rollup-banner"],
  ["stylelint-config-prettier", "pkg-deprecated-stylelint-config-prettier"],
  ["stylelint-config-prettier-scss", "pkg-deprecated-stylelint-config-prettier"]
]);

const PACKAGE_LOCK_RULES = Object.freeze(RULE_REGISTRY.filter(rule => rule.scope === "package-lock" && rule.stages.includes(DEFAULT_STAGE_ID)));
const RULE_INDEX = new Map<string, Readonly<RuleRecord>>(RULE_REGISTRY.map(rule => [rule.id, rule]));

export {
  RULE_CATEGORY_METADATA,
  RULES_BY_STAGE,
  RULE_REGISTRY,
  RULE_SEVERITIES,
  PIPELINE_CHECK_STAGE_IDS,
  TEXT_RULES,
  PACKAGE_JSON_RULES,
  PACKAGE_DEPENDENCY_RULES,
  PACKAGE_LOCK_RULES
};
export function getRuleById(ruleId: string): Readonly<RuleRecord> | null {
  return RULE_INDEX.get(ruleId) ?? null;
}
export function getCategoryMetadata(category: string): RuleCategoryInfo | null {
  return category in RULE_CATEGORY_METADATA
    ? RULE_CATEGORY_METADATA[category as RuleCategory]
    : null;
}
export function getRulesForStage(stageId: string): readonly Readonly<RuleRecord>[] {
  if (typeof stageId !== "string" || stageId.length === 0) {
    return EMPTY_RULE_LIST;
  }
  return RULES_BY_STAGE[stageId] ?? EMPTY_RULE_LIST;
}
