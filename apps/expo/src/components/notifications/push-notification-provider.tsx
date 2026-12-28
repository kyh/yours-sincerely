import { useEffect } from "react";
import type { ReactNode } from "react";
import * as Notifications from "expo-notifications";
import { AppState } from "react-native";
import { noop, onlineManager } from "@tanstack/react-query";

import { ignoreRejection } from "#/lib/ignore-rejection.ts";
import { pushDevice } from "./push-device";
import { getRegisteredPushDevices } from "./push-token-store";
import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";
import { PushNotificationCoordinator } from "./push-notification-registration";

const releaseDevice = async () => {
  if (await pushDevice.release()) {
    await Notifications.unregisterForNotificationsAsync();
  }
};

/**
 * Runs push registration for the signed-in user. Signed out, it keeps
 * retrying the server-side release of a device record that the sign-out could
 * not clear, a registration still unanswered included.
 */
export const PushNotificationProvider = ({ children }: { children: ReactNode }) => {
  const { user, pushCleanupCapability, isPending, isError } = useWorkspaceUser();

  useEffect(() => {
    if (isPending || isError || user !== null || getRegisteredPushDevices().length === 0) {
      return noop;
    }

    const retryCleanup = () => {
      if (getRegisteredPushDevices().length === 0) {
        return;
      }

      void ignoreRejection(releaseDevice());
    };

    retryCleanup();

    const appStateSubscription = AppState.addEventListener("change", (status) => {
      if (status === "active") {
        retryCleanup();
      }
    });

    const onlineSubscription = onlineManager.subscribe((online) => {
      if (online) {
        retryCleanup();
      }
    });

    return () => {
      appStateSubscription.remove();
      onlineSubscription();
    };
  }, [isError, isPending, user]);

  return (
    <PushNotificationCoordinator
      identity={
        user === null || pushCleanupCapability === null
          ? null
          : { pushCleanupCapability, userId: user.id }
      }
    >
      {children}
    </PushNotificationCoordinator>
  );
};
