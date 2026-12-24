import type { PushPlatform } from "@repo/contract/push/push-schema";

import { ignoreRejection } from "#/lib/ignore-rejection.ts";
import type { RegisteredPushDevice } from "./push-token-store.ts";

interface PushDeviceIO {
  readRecords: () => RegisteredPushDevice[];
  register: (input: { capability: string; platform: PushPlatform; token: string }) => Promise<void>;
  unregister: (input: { capability: string; token: string }) => Promise<void>;
  writeRecords: (devices: RegisteredPushDevice[]) => void;
}

const isRefused = (error: Error) => "code" in error && error.code === "UNAUTHORIZED";

/**
 * Keeps this phone's records in step with its row on the server: one record for
 * each account that may own the row, holding the capability that clears it. A
 * record is written before the server is asked to register, and the server
 * writes the row only for the account of the capability it is sent, so whatever
 * row it holds has its record, however the answer fares and even if the app is
 * killed first. Requests run one at a time: a release sent while a registration
 * is in flight could reach the server first and clear nothing.
 *
 * `register` moves a token's row to the new account, so an earlier account that
 * could not be released does not hold it up: that record goes once the server
 * confirms the move. `release` answers whether every account but `except` was
 * released. One that was not keeps its record for a later try, unless the server
 * refused the capability: it has expired, so no later try can succeed.
 */
export const createPushDevice = (io: PushDeviceIO) => {
  let lastRequest = Promise.resolve();

  const inTurn = async <T>(request: () => Promise<T>) => {
    const previous = lastRequest;

    const runAfterPrevious = async () => {
      await previous;

      return await request();
    };

    const current = runAfterPrevious();
    lastRequest = ignoreRejection(current);

    return await current;
  };

  const isReleased = async ({ cleanupCapability, token }: RegisteredPushDevice) => {
    try {
      await io.unregister({ capability: cleanupCapability, token });

      return true;
    } catch (error) {
      return error instanceof Error && isRefused(error);
    }
  };

  return {
    register: async (platform: PushPlatform, device: RegisteredPushDevice) => {
      await inTurn(async () => {
        const others = io
          .readRecords()
          .filter(({ token, userId }) => token !== device.token || userId !== device.userId);

        io.writeRecords([...others, device]);
        await io.register({ capability: device.cleanupCapability, platform, token: device.token });
        io.writeRecords([...others.filter(({ token }) => token !== device.token), device]);
      });
    },
    release: async ({ except = null }: { except?: string | null } = {}) =>
      await inTurn(async () => {
        const devices = io.readRecords();
        const leaving = devices.filter(({ userId }) => userId !== except);
        const released = await Promise.all(leaving.map(isReleased));
        const stuck = leaving.filter((_, index) => released[index] !== true);
        io.writeRecords([...devices.filter(({ userId }) => userId === except), ...stuck]);

        return stuck.length === 0;
      }),
  };
};
