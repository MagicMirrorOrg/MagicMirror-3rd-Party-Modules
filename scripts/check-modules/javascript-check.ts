import type { Rule } from "eslint";
import type { Node } from "estree";
import { httpImportsRule } from "./http-import-check.ts";
import { getRuleById } from "./rule-registry.ts";
import { workflowYamlRule } from "./workflow-yaml-check.ts";
import nodePlugin from "eslint-plugin-n";

const XMLHttpRequest_RULE_ID = "text-recommend-xmlhttprequest";
const NODE_PROTOCOL_RULE_IDS = new Map([
  ["http", "text-recommend-http-module"],
  ["https", "text-recommend-https-module"]
]);
const nodeProtocolRule: Rule.RuleModule = nodePlugin.rules!["prefer-node-protocol"];
const httpNodeProtocolRule: Rule.RuleModule = {
  meta: {
    ...nodeProtocolRule.meta,
    messages: Object.fromEntries(Array.from(NODE_PROTOCOL_RULE_IDS, ([moduleName, id]) => [id, `${moduleName}: ${getRuleById(id)!.description}`]))
  },
  create(context) {
    return nodeProtocolRule.create(Object.create(context, {
      report: {
        value(descriptor: Rule.ReportDescriptor) {
          const source = ("node" in descriptor ? descriptor.node : null) as Node | null;
          if (source?.type !== "Literal" || typeof source.value !== "string") {
            return;
          }
          const messageId = NODE_PROTOCOL_RULE_IDS.get(source.value);
          if (!messageId) {
            return;
          }

          const parent = context.sourceCode.getAncestors(source).at(-1);
          if (parent?.type === "CallExpression" && parent.callee.type === "Identifier" && parent.callee.name === "require") {
            let scope: ReturnType<typeof context.sourceCode.getScope> | null = context.sourceCode.getScope(source);
            while (scope) {
              if (scope.set.get("require")?.defs.length) {
                return;
              }
              scope = scope.upper;
            }
          }
          context.report({ node: source, messageId, fix: descriptor.fix });
        }
      }
    }));
  }
};
const xmlHttpRequestRule: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: {
      [XMLHttpRequest_RULE_ID]: getRuleById(XMLHttpRequest_RULE_ID)!.description
    }
  },
  create(context) {
    function isShadowed(node: Node, name: string): boolean {
      let scope: ReturnType<typeof context.sourceCode.getScope> | null = context.sourceCode.getScope(node);
      while (scope) {
        if (scope.set.get(name)?.defs.length) {
          return true;
        }
        scope = scope.upper;
      }
      return false;
    }

    return {
      NewExpression(node) {
        if (node.callee.type === "Identifier" && node.callee.name === "XMLHttpRequest" && !isShadowed(node, "XMLHttpRequest")) {
          context.report({ node: node.callee, messageId: XMLHttpRequest_RULE_ID });
          return;
        }
        if (node.callee.type === "MemberExpression" && !node.callee.computed && node.callee.property.type === "Identifier" && node.callee.property.name === "XMLHttpRequest" && node.callee.object.type === "Identifier" && ["window", "self", "globalThis"].includes(node.callee.object.name) && !isShadowed(node, node.callee.object.name)) {
          context.report({ node: node.callee.property, messageId: XMLHttpRequest_RULE_ID });
        }
      }
    };
  }
};
export const MAGICMIRROR_PLUGIN = {
  rules: {
    "prefer-native-fetch": httpImportsRule,
    "no-xmlhttprequest": xmlHttpRequestRule,
    "workflow-yaml": workflowYamlRule
  }
};

export const ESLINT_NODE_PLUGIN = {
  ...nodePlugin,
  rules: {
    ...nodePlugin.rules,
    "prefer-node-protocol": httpNodeProtocolRule
  }
};