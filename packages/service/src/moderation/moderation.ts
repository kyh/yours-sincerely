import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

import { env } from "../env.ts";
import {
  MODERATION_SYSTEM_PROMPT,
  moderatePostCore,
  moderationUserMessage,
  moderationVerdict,
  verdictFromResponse,
} from "./moderation-core.ts";

const MODERATION_MODEL = "claude-haiku-5-5";

const MODERATION_TIMEOUT_MS = 4000;

const client =
  env.ANTHROPIC_API_KEY === undefined
    ? undefined
    : new Anthropic({
        apiKey: env.ANTHROPIC_API_KEY,
        maxRetries: 0,
        timeout: MODERATION_TIMEOUT_MS,
      });

const classifyWith = (anthropic: Anthropic) => async (content: string) => {
  const response = await anthropic.messages.parse({
    max_tokens: 512,
    messages: [{ content: moderationUserMessage(content), role: "user" }],
    model: MODERATION_MODEL,
    output_config: { effort: "low", format: zodOutputFormat(moderationVerdict) },
    system: MODERATION_SYSTEM_PROMPT,
    thinking: { type: "disabled" },
  });

  return verdictFromResponse(response);
};

/** Publish or hold a new letter. Never throws; fails open. See `moderatePostCore`. */
export const moderatePost = async (content: string) =>
  await moderatePostCore(content, {
    classify: client === undefined ? undefined : classifyWith(client),
    logError: (line) => {
      console.error(line);
    },
  });
