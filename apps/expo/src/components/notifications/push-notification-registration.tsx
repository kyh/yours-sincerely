import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from "react";
import type { ReactNode } from "react";
import { AppState, Linking, Platform, View } from "react-native";
import { useRouter } from "expo-router";
import { notificationTargetData } from "@repo/contract/notification/notification-schema";
import type { PushPlatform } from "@repo/contract/push/push-schema";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { noop, onlineManager, useMutation } from "@tanstack/react-query";
import { toast } from "sonner-native";

import { Button } from "#/components/ui/button.tsx";
import { Text } from "#/components/ui/text.tsx";
import { orpc } from "#/lib/api.tsx";
import { appConfig } from "#/lib/app-config.ts";
import { ignoreRejection } from "#/lib/ignore-rejection.ts";
import { resolveNotificationTarget } from "./notification-target";
import {
  deleteRegisteredPushDevice,
  getRegisteredPushDevice,
  setRegisteredPushDevice,
} from "./push-token-store";
import { afterNotificationsChanged } from "#/lib/query-policies.ts";
import { createPushSession, getPushPrompt, pushSessionReducer } from "./push-session";
import { usePushDeviceCleanup } from "./use-push-device-cleanup";

Notifications.setNotificationHandler({
  handleNotification: async () =>
    await Promise.resolve({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
});

const ANDROID_CHANNEL_ID = "default";

const pushPlatform = Platform.select<PushPlatform>({ android: "android", ios: "ios" });

const acquireExpoPushToken = async () => {
  if (!Device.isDevice || pushPlatform === undefined) {
    return null;
  }

  if (pushPlatform === "android") {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      importance: Notifications.AndroidImportance.DEFAULT,
      name: "Replies",
    });
  }

  const current = await Notifications.getPermissionsAsync();

  const { status } =
    current.status === Notifications.PermissionStatus.GRANTED
      ? current
      : await Notifications.requestPermissionsAsync();

  if (status !== Notifications.PermissionStatus.GRANTED) {
    return null;
  }

  try {
    const { data } = await Notifications.getExpoPushTokenAsync({
      projectId: appConfig.easProjectId,
    });

    return { platform: pushPlatform, token: data };
  } catch (error) {
    if (__DEV__) {
      console.error("[push] Could not fetch an Expo push token", error);
    }

    return null;
  }
};

interface PushRegistrationContextValue {
  prompt: ReturnType<typeof getPushPrompt>;
  register: () => Promise<void>;
}

const PushRegistrationContext = createContext<PushRegistrationContextValue | null>(null);

const ReleasePushIdentityContext = createContext<() => Promise<void>>(async () => {
  await Promise.resolve();
});

export const useReleasePushIdentity = () => useContext(ReleasePushIdentityContext);

const promptLabel = {
  enable: "Enable notifications",
  openSettings: "Open Settings",
  retry: "Retry",
} as const;

export const PushNotificationRegistration = () => {
  const registration = useContext(PushRegistrationContext);

  if (registration === null) {
    return null;
  }

  const { prompt, register } = registration;

  if (prompt === null) {
    return null;
  }

  return (
    <View className="bg-card border-border mb-3 gap-3 rounded-xl border p-4">
      <View className="gap-1">
        <Text className="font-semibold">Never miss a reply</Text>
        <Text className="text-muted-foreground text-sm">
          {prompt.action === "retry"
            ? "Notifications are allowed, but this device still needs to register."
            : "Get a quiet notification when someone responds to your letter."}
        </Text>
      </View>
      <Button
        size="sm"
        variant="outline"
        onPress={() => {
          void (async () => {
            try {
              await (prompt.action === "openSettings" ? Linking.openSettings() : register());
            } catch {
              toast.error("Could not enable notifications. Please try again.");
            }
          })();
        }}
        loading={prompt.busy}
      >
        {promptLabel[prompt.action]}
      </Button>
    </View>
  );
};

interface PushIdentity {
  pushCleanupCapability: string;
  userId: string;
}

export const PushNotificationCoordinator = ({
  children,
  identity,
}: {
  children: ReactNode;
  identity: PushIdentity | null;
}) => {
  const router = useRouter();
  const userId = identity?.userId ?? null;
  const pushCleanupCapability = identity?.pushCleanupCapability ?? null;
  const [storedSession, dispatch] = useReducer(pushSessionReducer, userId, createPushSession);
  const session = pushSessionReducer(storedSession, { type: "accountChanged", userId });

  if (session !== storedSession) {
    dispatch({ type: "accountChanged", userId });
  }

  const { expoPushToken, permission, registration } = session;
  const cleanupStoredDevice = usePushDeviceCleanup();

  const { mutateAsync: registerPushToken } = useMutation(
    orpc.push.register.mutationOptions({ networkMode: "always" }),
  );

  const register = useCallback(async () => {
    if (userId === null || pushCleanupCapability === null) {
      return;
    }

    const previousDevice = getRegisteredPushDevice();

    if (
      expoPushToken !== null &&
      previousDevice !== null &&
      previousDevice.userId === userId &&
      previousDevice.token === expoPushToken &&
      previousDevice.cleanupCapability === pushCleanupCapability
    ) {
      dispatch({ type: "alreadyRegistered", userId });

      return;
    }

    dispatch({ type: "registrationStarted", userId });

    try {
      if (previousDevice !== null && previousDevice.userId !== userId) {
        await cleanupStoredDevice(previousDevice).catch(async () => {
          await deleteRegisteredPushDevice();
        });
      }

      const acquired = await acquireExpoPushToken();

      if (acquired === null) {
        const { status } = await Notifications.getPermissionsAsync();
        dispatch({ permission: status, type: "tokenUnavailable", userId });
      } else {
        await registerPushToken(acquired);
        setRegisteredPushDevice({
          cleanupCapability: pushCleanupCapability,
          token: acquired.token,
          userId,
        });
        dispatch({ token: acquired.token, type: "registered", userId });
      }
    } catch (error) {
      dispatch({ type: "registrationFailed", userId });
      throw error;
    }
  }, [cleanupStoredDevice, expoPushToken, pushCleanupCapability, registerPushToken, userId]);

  useEffect(() => {
    if (userId === null) {
      return noop;
    }

    const refreshPermission = async () => {
      try {
        const { status } = await Notifications.getPermissionsAsync();
        dispatch({ permission: status, type: "permissionRead", userId });

        if (status === Notifications.PermissionStatus.GRANTED) {
          await register();
        }
      } catch {
        dispatch({ type: "permissionCheckFailed", userId });
      }
    };

    void refreshPermission();

    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") {
        void refreshPermission();
      }
    });

    const onlineSubscription = onlineManager.subscribe((online) => {
      if (online) {
        void refreshPermission();
      }
    });

    return () => {
      subscription.remove();
      onlineSubscription();
    };
  }, [register, userId]);

  const releasePushIdentity = useCallback(async () => {
    if (userId === null || pushCleanupCapability === null) {
      return;
    }

    const storedDevice = getRegisteredPushDevice();
    const token = expoPushToken ?? (storedDevice?.userId === userId ? storedDevice.token : null);

    if (token === null) {
      return;
    }

    const device =
      storedDevice?.userId === userId
        ? storedDevice
        : { cleanupCapability: pushCleanupCapability, token, userId };

    await ignoreRejection(cleanupStoredDevice(device));
    await ignoreRejection(Notifications.unregisterForNotificationsAsync());
  }, [cleanupStoredDevice, expoPushToken, pushCleanupCapability, userId]);

  const registrationContext = useMemo(
    () =>
      userId === null ? null : { prompt: getPushPrompt({ permission, registration }), register },
    [permission, register, registration, userId],
  );

  useEffect(() => {
    if (userId === null) {
      return noop;
    }

    const openNotification = (response: Notifications.NotificationResponse) => {
      Notifications.clearLastNotificationResponse();
      const target = notificationTargetData.safeParse(response.notification.request.content.data);

      if (target.success) {
        router.push(resolveNotificationTarget(target.data));
      }
    };

    const received = Notifications.addNotificationReceivedListener(() => {
      void ignoreRejection(afterNotificationsChanged());
    });

    const responded = Notifications.addNotificationResponseReceivedListener(openNotification);

    const launchResponse = Notifications.getLastNotificationResponse();

    if (launchResponse !== null) {
      openNotification(launchResponse);
    }

    return () => {
      received.remove();
      responded.remove();
    };
  }, [router, userId]);

  return (
    <ReleasePushIdentityContext.Provider value={releasePushIdentity}>
      <PushRegistrationContext.Provider value={registrationContext}>
        {children}
      </PushRegistrationContext.Provider>
    </ReleasePushIdentityContext.Provider>
  );
};
