import OpenAI from "openai";
import { ContentFilterFinishReasonError } from "openai/error";
import { zodResponseFormat } from "openai/helpers/zod";
import type { Db } from "@repo/db/drizzle-client";
import { getVercelOidcToken } from "@vercel/oidc";

import { env, MODERATION_ENABLED } from "../env.ts";
import { applyModeration } from "./apply-moderation.ts";
import { DESCRIBE_HIDDEN_PROMPT, learningClassifier } from "./learning-core.ts";
import type { ModerationDependencies } from "./moderation-core.ts";
import {
  isDeclined,
  moderatePostCore,
  moderationUserMessage,
  moderationVerdict,
  noteFromVerdict,
  recheckPostCore,
  verdictFromChoice,
} from "./moderation-core.ts";
import { findUndescribed, loadReviews, saveDescription } from "./reviews.ts";

const AI_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1";

const MODERATION_MODEL = "openai/gpt-6-luna";

const MODERATION_TIMEOUT_MS = 4000;

const RECHECK_TIMEOUT_MS = 20_000;

const gatewayToken = async () => env.AI_GATEWAY_API_KEY ?? (await getVercelOidcToken());

const askWithin = (timeout: number) => async (systemPrompt: string, content: string) => {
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
        { content: systemPrompt, role: "system" },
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

const logError = (line: string) => {
  console.error(line);
};

const moderationDependencies = (database: Db, timeout: number) =>
  ({
    classify: MODERATION_ENABLED
      ? learningClassifier({
          ask: askWithin(timeout),
          loadReviews: async () => await loadReviews(database),
          logError,
        })
      : undefined,
    logError,
  }) satisfies ModerationDependencies;

/**
 * Publish or hold a new letter, asking an OpenAI model through the Vercel AI
 * Gateway and taking past admin reviews into account. Never throws; fails open.
 * See `moderatePostCore` and `learningClassifier`.
 */
export const moderatePost = async (database: Db, content: string) =>
  await moderatePostCore(content, moderationDependencies(database, MODERATION_TIMEOUT_MS));

/**
 * Checks a letter again that published because `moderatePost` could not check
 * it, and holds it if the model flags it. Answers whether it is still
 * published. Never throws. See `recheckPostCore`.
 */
export const recheckPost = async (database: Db, postId: string, content: string) =>
  await recheckPostCore(content, {
    ...moderationDependencies(database, RECHECK_TIMEOUT_MS),
    hold: async (note) => {
      await applyModeration(database, postId, { kind: "modelFlagged", note });
    },
  });

/**
 * Has the model put into words why an admin hid a letter it had let through, so
 * that hide teaches the check too. Does nothing for a letter whose hold already
 * said why, or one the model was never sent. Never throws: without a
 * description the letter stays hidden and simply teaches nothing.
 */
export const describeHiddenPost = async (database: Db, postId: string) => {
  if (!MODERATION_ENABLED) {
    return;
  }

  try {
    const content = await findUndescribed(database, postId);

    if (content === null) {
      return;
    }

    const verdict = await askWithin(RECHECK_TIMEOUT_MS)(DESCRIBE_HIDDEN_PROMPT, content);

    if (!verdict.allowed && !isDeclined(verdict)) {
      await saveDescription(database, postId, noteFromVerdict(verdict));
    }
  } catch (error) {
    logError(
      `[moderation] a hidden letter was not described: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
};
