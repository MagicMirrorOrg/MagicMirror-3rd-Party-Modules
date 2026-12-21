import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Node } from "estree";
import type { Rule } from "eslint";
import { getRuleById } from "./rule-registry.ts";

const HTTP_IMPORT_RULE_IDS = new Map([
  ["request", "text-deprecated-request"],
  ["request-promise", "text-deprecated-request-promise"],
  ["native-request", "text-deprecated-native-request"],
  ["node-fetch", "text-recommend-node-fetch"],
  ["fetch", "text-recommend-require-fetch"],
  ["axios", "text-recommend-axios"]
]);
const DECLARATION_CHECK_PACKAGES = new Set([
  ...Array.from(HTTP_IMPORT_RULE_IDS.keys()).filter(packageName => !["fetch", "axios"].includes(packageName)),
  "ical",
  "valid-url",
  "digest-fetch"
]);
const NON_RUNTIME_PATH_SEGMENTS = new Set(["coverage", "debug", "dist", "docs", "examples", "test", "tests", "__tests__", "vendor"]);
const DEPENDENCY_SECTIONS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const;
const dependencyCache = new Map<string, { declared: Set<string> | null; modifiedAt: number }>();

function loadDeclaredDependencies(cwd: string): Set<string> | null {
  const packagePath = path.join(cwd, "package.json");
  try {
    const modifiedAt = statSync(packagePath).mtimeMs;
    const cached = dependencyCache.get(cwd);
    if (cached?.modifiedAt === modifiedAt) {
      return cached.declared;
    }
    const packageData = JSON.parse(readFileSync(packagePath, "utf8")) as Record<string, unknown>;
    const declared = new Set<string>();
    for (const section of DEPENDENCY_SECTIONS) {
      const dependencies = packageData[section];
      if (dependencies && typeof dependencies === "object" && !Array.isArray(dependencies)) {
        for (const packageName of Object.keys(dependencies)) {
          declared.add(packageName);
        }
      }
    }
    dependencyCache.set(cwd, { declared, modifiedAt });
    return declared;
  }
  catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return new Set();
    }
    return null;
  }
}

export const httpImportsRule: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: Object.fromEntries([
      ...Array.from(HTTP_IMPORT_RULE_IDS.values(), id => [id, `{{packageName}}: ${getRuleById(id)!.description}`]),
      ["pkg-error-undeclared-http-dependency", "{{packageName}} is imported but not declared in `package.json`."]
    ])
  },
  create(context) {
    const hasPhysicalFile = path.isAbsolute(context.physicalFilename);
    const declaredDependencies = hasPhysicalFile ? loadDeclaredDependencies(context.cwd) : null;
    const relativePath = hasPhysicalFile ? path.relative(context.cwd, context.filename) : context.filename;
    const isRuntimeFile = !relativePath.split(path.sep).some(segment => NON_RUNTIME_PATH_SEGMENTS.has(segment));

    function checkSource(source: Node | null | undefined) {
      if (source?.type !== "Literal" || typeof source.value !== "string") {
        return;
      }

      const packageName = source.value.split("/")[0];
      const isUndeclaredRuntimeDependency = Boolean(
        DECLARATION_CHECK_PACKAGES.has(packageName)
        && declaredDependencies
        && !declaredDependencies.has(packageName)
        && isRuntimeFile
      );
      if (isUndeclaredRuntimeDependency) {
        context.report({
          node: source,
          messageId: "pkg-error-undeclared-http-dependency",
          data: { packageName }
        });
      }

      const messageId = HTTP_IMPORT_RULE_IDS.get(packageName);
      if (messageId) {
        context.report({ node: source, messageId, data: { packageName: source.value } });
      }
    }

    return {
      ImportDeclaration(node) {
        checkSource(node.source);
      },
      ExportNamedDeclaration(node) {
        checkSource(node.source);
      },
      ExportAllDeclaration(node) {
        checkSource(node.source);
      },
      ImportExpression(node) {
        checkSource(node.source);
      },
      CallExpression(node) {
        if (node.callee.type !== "Identifier" || node.callee.name !== "require" || node.arguments.length !== 1) {
          return;
        }

        let scope = context.sourceCode.getScope(node);
        while (scope) {
          if (scope.set.get("require")?.defs.length) {
            return;
          }
          if (!scope.upper) {
            break;
          }
          scope = scope.upper;
        }
        checkSource(node.arguments[0]);
      }
    };
  }
};
