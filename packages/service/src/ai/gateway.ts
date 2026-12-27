import OpenAI from "openai";
import { getVercelOidcToken } from "@vercel/oidc";

import { env } from "../env.ts";

const AI_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1";

export const LETTER_MODEL = "openai/gpt-6-luna";

/** An OpenAI client pointed at the Vercel AI Gateway, built per request because
    the deployment's OIDC token rotates. */
export const createGatewayClient = async (timeout: number) =>
  new OpenAI({
    apiKey: env.AI_GATEWAY_API_KEY ?? (await getVercelOidcToken()),
    baseURL: AI_GATEWAY_URL,
    maxRetries: 0,
    timeout,
  });
