import type { PushPlatform } from "@repo/contract/push/push-schema";

import { ignoreRejection } from "#/lib/ignore-rejection.ts";
import type { RegisteredPushDevice } from "./push-token-store.ts";

interface PushDeviceIO {
  deleteRecord: () => Promise<void>;
  isSignedIn: (userId: string) => boolean;
  readRecord: () => RegisteredPushDevice | null;
  register: (input: { platform: PushPlatform; token: string }) => Promise<void>;
  unregister: (input: { capability: string; token: string }) => Promise<void>;
  writeRecord: (device: RegisteredPushDevice) => void;
}

const isRefused = (error: Error) => "code" in error && error.code === "UNAUTHORIZED";

/**
 * Keeps this phone's record in step with its row on the server. The record is
 * written before the server is asked to register, so it exists whenever the
 * server may hold a row, however the answer fares and even if the app is
 * killed first. Requests run one at a time: a release sent while a
 * registration is in flight could reach the server first and clear nothing.
 *
 * `register` rejects when the account signed out while the token was being
 * fetched: the request would carry whichever session came next. `release`
 * rejects on a failure and keeps the record for a later try, unless the server
 * refused the capability: it has expired, so no later try can succeed.
 */
export const createPushDevice = (io: PushDeviceIO) => {
  let lastRequest = Promise.resolve();

  const inTurn = async (request: () => Promise<void>) => {
    const previous = lastRequest;

    const runAfterPrevious = async () => {
      await previous;
      await request();
    };

    const current = runAfterPrevious();
    lastRequest = ignoreRejection(current);
    await current;
  };

  return {
    register: async (platform: PushPlatform, device: RegisteredPushDevice) => {
      await inTurn(async () => {
        if (!io.isSignedIn(device.userId)) {
          throw new Error("The account signed out before this device registered");
        }

        io.writeRecord(device);
        await io.register({ platform, token: device.token });
      });
    },
    release: async () => {
      await inTurn(async () => {
        const device = io.readRecord();

        if (device === null) {
          return;
        }

        try {
          await io.unregister({ capability: device.cleanupCapability, token: device.token });
        } catch (error) {
          if (!(error instanceof Error && isRefused(error))) {
            throw error;
          }
        }

        await io.deleteRecord();
      });
    },
  };
};
