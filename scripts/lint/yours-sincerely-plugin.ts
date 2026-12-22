import { definePlugin, defineRule } from "@oxlint/plugins";

const noServerActions = defineRule({
  create(context) {
    return {
      ExpressionStatement(node) {
        if (node.directive === "use server") {
          context.report({ messageId: "serverAction", node });
        }
      },
    };
  },
  meta: {
    docs: { description: "Mutations go through oRPC, never Server Actions." },
    messages: {
      serverAction:
        "No Server Actions: web and native share one typed surface. Add an oRPC procedure (@repo/contract + @repo/service).",
    },
    type: "problem",
  },
});

/** Repo-specific rules, each one a convention a review comment once had to repeat. */
const plugin = definePlugin({
  meta: { name: "yours-sincerely" },
  rules: { "no-server-actions": noServerActions },
});

export default plugin;
