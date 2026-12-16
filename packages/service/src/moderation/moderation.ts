import OpenAI from "openai";
import { ContentFilterFinishReasonError } from "openai/error";
import { zodResponseFormat } from "openai/helpers/zod";
import { getVercelOidcToken } from "@vercel/oidc";

import { env, MODERATION_ENABLED } from "../env.ts";
import {
  MODERATION_SYSTEM_PROMPT,
  moderatePostCore,
  moderationUserMessage,
  moderationVerdict,
  verdictFromChoice,
} from "./moderation-core.ts";

const AI_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1";

const MODERATION_MODEL = "openai/gpt-6-luna";

const MODERATION_TIMEOUT_MS = 4000;

const gatewayToken = async () => env.AI_GATEWAY_API_KEY ?? (await getVercelOidcToken());

const classify = async (content: string) => {
  const gateway = new OpenAI({
    apiKey: await gatewayToken(),
    baseURL: AI_GATEWAY_URL,
    maxRetries: 0,
    timeout: MODERATION_TIMEOUT_MS,
  });

  try {
    const completion = await gateway.chat.completions.parse({
      max_completion_tokens: 1024,
      messages: [
        { content: MODERATION_SYSTEM_PROMPT, role: "system" },
        { content: moderationUserMessage(content), role: "user" },
      ],
      model: MODERATION_MODEL,
      reasoning_effort: "low",
      response_format: zodResponseFormat(moderationVerdict, "moderation_verdict"),
    });

    const [choice] = completion.choices;

    if (choice === undefined) {
      throw new Error("moderation answer had no choices");
    }

    return verdictFromChoice(choice);
  } catch (error) {
    if (error instanceof ContentFilterFinishReasonError) {
      return verdictFromChoice({
        finish_reason: "content_filter",
        message: { parsed: null, refusal: null },
      });
    }

    throw error;
  }
};

/** Publish or hold a new letter, asking an OpenAI model through the Vercel AI
    Gateway. Never throws; fails open. See `moderatePostCore`. */
export const moderatePost = async (content: string) =>
  await moderatePostCore(content, {
    classify: MODERATION_ENABLED ? classify : undefined,
    logError: (line) => {
      console.error(line);
    },
  });
