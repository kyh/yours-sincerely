import OpenAI from "openai";
import { ContentFilterFinishReasonError } from "openai/error";
import { zodResponseFormat } from "openai/helpers/zod";
import type { Db } from "@repo/db/drizzle-client";
import { getVercelOidcToken } from "@vercel/oidc";

import { env, MODERATION_ENABLED } from "../env.ts";
import { applyModeration } from "./apply-moderation.ts";
import type { ModerationDependencies } from "./moderation-core.ts";
import {
  MODERATION_SYSTEM_PROMPT,
  moderatePostCore,
  moderationUserMessage,
  moderationVerdict,
  recheckPostCore,
  verdictFromChoice,
} from "./moderation-core.ts";

const AI_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1";

const MODERATION_MODEL = "openai/gpt-6-luna";

/** How long the writer waits for the first check. */
const MODERATION_TIMEOUT_MS = 4000;

/** The second look runs after the response, so nobody is waiting on it. */
const RECHECK_TIMEOUT_MS = 20_000;

const gatewayToken = async () => env.AI_GATEWAY_API_KEY ?? (await getVercelOidcToken());

const classifyWithin = (timeout: number) => async (content: string) => {
  const gateway = new OpenAI({
    apiKey: await gatewayToken(),
    baseURL: AI_GATEWAY_URL,
    maxRetries: 0,
    timeout,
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

const moderationDependencies = (timeout: number) =>
  ({
    classify: MODERATION_ENABLED ? classifyWithin(timeout) : undefined,
    logError: (line) => {
      console.error(line);
    },
  }) satisfies ModerationDependencies;

/** Publish or hold a new letter, asking an OpenAI model through the Vercel AI
    Gateway. Never throws; fails open. See `moderatePostCore`. */
export const moderatePost = async (content: string) =>
  await moderatePostCore(content, moderationDependencies(MODERATION_TIMEOUT_MS));

/** Checks a letter again that published because `moderatePost` could not check
    it, and holds it if the model flags it. Never throws. See `recheckPostCore`. */
export const recheckPost = async (database: Db, postId: string, content: string) => {
  await recheckPostCore(content, {
    ...moderationDependencies(RECHECK_TIMEOUT_MS),
    hold: async (note) => {
      await applyModeration(database, postId, { kind: "modelFlagged", note });
    },
  });
};
