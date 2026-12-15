import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { getVercelOidcToken } from "@vercel/oidc";

import { env, MODERATION_ENABLED } from "../env.ts";
import {
  MODERATION_SYSTEM_PROMPT,
  moderatePostCore,
  moderationUserMessage,
  moderationVerdict,
  verdictFromResponse,
} from "./moderation-core.ts";

const AI_GATEWAY_URL = "https://ai-gateway.vercel.sh";

const MODERATION_MODEL = "anthropic/claude-haiku-5.5";

const MODERATION_TIMEOUT_MS = 4000;

const gatewayToken = async () => env.AI_GATEWAY_API_KEY ?? (await getVercelOidcToken());

const classify = async (content: string) => {
  const gateway = new Anthropic({
    apiKey: await gatewayToken(),
    baseURL: AI_GATEWAY_URL,
    maxRetries: 0,
    timeout: MODERATION_TIMEOUT_MS,
  });

  const response = await gateway.messages.parse({
    max_tokens: 512,
    messages: [{ content: moderationUserMessage(content), role: "user" }],
    model: MODERATION_MODEL,
    output_config: { effort: "low", format: zodOutputFormat(moderationVerdict) },
    system: MODERATION_SYSTEM_PROMPT,
    thinking: { type: "disabled" },
  });

  return verdictFromResponse(response);
};

/** Publish or hold a new letter, asking Claude Haiku through the Vercel AI
    Gateway. Never throws; fails open. See `moderatePostCore`. */
export const moderatePost = async (content: string) =>
  await moderatePostCore(content, {
    classify: MODERATION_ENABLED ? classify : undefined,
    logError: (line) => {
      console.error(line);
    },
  });
