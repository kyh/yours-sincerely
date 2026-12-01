import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/inter";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import type { ErrorBoundaryProps } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Pressable, Text as NativeText, useColorScheme, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Toaster } from "sonner-native";

import { BalloonsProvider } from "#/components/animations/balloons.tsx";
import { ConnectivityBanner } from "#/components/connectivity-banner.tsx";
import { FeedLayoutProvider } from "#/components/feed-layout-provider.tsx";
import { PushNotificationProvider } from "#/components/notifications/push-notification-provider.tsx";
import { SessionReconciler } from "#/components/session-reconciler.tsx";
import { DrawerBackdropProvider } from "#/components/ui/bottom-drawer.tsx";
import { AppShell } from "#/components/layout/app-shell.tsx";
import { GestureHandlerRootView } from "#/lib/css-interop.ts";
import { isDarkTheme, ThemeProvider, useTheme } from "#/components/theme-provider.tsx";
import { useThemeColors } from "#/components/theme-colors.ts";
import { queryClient } from "#/lib/api.tsx";
import { subscribeToNativeConnectivity } from "#/lib/connectivity.ts";
import { ignoreRejection } from "#/lib/ignore-rejection.ts";
import { palettes } from "#/lib/theme-palette.ts";

import "../styles.css";

export const unstable_settings = { initialRouteName: "(tabs)" };

void ignoreRejection(SplashScreen.preventAutoHideAsync());

export const ErrorBoundary = ({ retry }: ErrorBoundaryProps) => {
  const colors = palettes[useColorScheme() === "dark" ? "dark" : "light"];

  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: colors.background,
        flex: 1,
        gap: 16,
        justifyContent: "center",
        paddingHorizontal: 32,
      }}
    >
      <NativeText style={{ color: colors.foreground, fontSize: 24, fontWeight: "700" }}>
        This letter hit a snag
      </NativeText>
      <NativeText style={{ color: colors.mutedForeground, fontSize: 14, textAlign: "center" }}>
        Try opening the page again. If the problem persists, please try again later.
      </NativeText>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          void retry();
        }}
        style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: 20 }}
      >
        <NativeText style={{ color: colors.foreground, fontSize: 16, fontWeight: "600" }}>
          Try again
        </NativeText>
      </Pressable>
    </View>
  );
};

const RootStack = () => {
  const { resolvedTheme, isReady } = useTheme();
  const colors = useThemeColors();

  useEffect(() => {
    if (isReady) {
      void ignoreRejection(SplashScreen.hideAsync());
    }
  }, [isReady]);

  return (
    <>
      <AppShell>
        <Stack
          screenOptions={{
            contentStyle: { backgroundColor: colors.background },
            headerShown: false,
          }}
        />
      </AppShell>
      <Toaster
        theme={isDarkTheme(resolvedTheme) ? "dark" : "light"}
        toastOptions={{
          descriptionStyle: { color: colors.mutedForeground, fontFamily: "Inter_400Regular" },
          style: { backgroundColor: colors.card, borderColor: colors.border },
          titleStyle: { color: colors.cardForeground, fontFamily: "Inter_500Medium" },
        }}
      />
      <ConnectivityBanner />
      <StatusBar style={isDarkTheme(resolvedTheme) ? "light" : "dark"} />
    </>
  );
};

const RootLayout = () => {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  const fontsReady = fontsLoaded || fontError !== null;

  useEffect(() => subscribeToNativeConnectivity(), []);

  if (!fontsReady) {
    return null;
  }

  return (
    <GestureHandlerRootView className="flex-1">
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <SessionReconciler />
          <ThemeProvider>
            <PushNotificationProvider>
              <FeedLayoutProvider>
                <BalloonsProvider>
                  <DrawerBackdropProvider>
                    <RootStack />
                  </DrawerBackdropProvider>
                </BalloonsProvider>
              </FeedLayoutProvider>
            </PushNotificationProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
};

export default RootLayout;
