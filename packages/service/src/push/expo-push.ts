import { and, eq, lt } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { pushToken } from "@repo/db/drizzle-schema";
import { Expo } from "expo-server-sdk";

import { env } from "../env.ts";
import { getPushTokenIdleCutoff, sendPushToUserCore } from "./expo-push-core.ts";
import type { PushMessage } from "./expo-push-core.ts";

const expo = new Expo({ accessToken: env.EXPO_ACCESS_TOKEN });

/**
 * The user's tokens still worth sending to. Rows idle past the cut-off are
 * deleted on the way, so a dead device stops costing a send the first time it
 * would have been paid for.
 */
export const findLivePushTokens = async (userId: string) => {
  await db
    .delete(pushToken)
    .where(and(eq(pushToken.userId, userId), lt(pushToken.lastSeenAt, getPushTokenIdleCutoff())));

  const rows = await db
    .select({ token: pushToken.token })
    .from(pushToken)
    .where(eq(pushToken.userId, userId));

  return rows.map((row) => row.token);
};

/** Best-effort, never throws. See `sendPushToUserCore`. */
export const sendPushToUser = async (message: PushMessage) =>
  await sendPushToUserCore(message, {
    chunkSize: Expo.pushNotificationChunkSizeLimit,
    deleteToken: async (token) => {
      await db.delete(pushToken).where(eq(pushToken.token, token));
    },
    findTokens: findLivePushTokens,
    isExpoPushToken: (token) => Expo.isExpoPushToken(token),
    logError: (line) => {
      console.error(line);
    },
    sendChunk: async (messages) => await expo.sendPushNotificationsAsync(messages),
  });
