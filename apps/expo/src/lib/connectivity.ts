import { Platform } from "react-native";
import { onlineManager } from "@tanstack/react-query";
import * as Network from "expo-network";

import { getBaseUrl } from "./base-url";
import { createConnectivity } from "./connectivity-core";
import { ignoreRejection } from "./ignore-rejection";

const PROBE_TIMEOUT_MS = 5000;

const connectivity = createConnectivity((online) => {
  onlineManager.setOnline(online);
});

const isOnline = (state: Network.NetworkState) =>
  state.isInternetReachable ?? state.isConnected ?? true;

const probeApiReachability = async () => {
  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, PROBE_TIMEOUT_MS);

  try {
    await fetch(getBaseUrl(), {
      cache: "no-store",
      method: "HEAD",
      signal: controller.signal,
    });

    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
};

/** Manual retry: the OS may still report a captive or flaky link as
    connected, so the button asks the API itself. */
export const refreshConnectivity = async () => await connectivity.probed(probeApiReachability);

const readCurrentState = async () => isOnline(await Network.getNetworkStateAsync());

export const subscribeToNativeConnectivity = () => {
  if (Platform.OS === "web") {
    return () => null;
  }

  const subscription = Network.addNetworkStateListener((state) => {
    connectivity.reported(isOnline(state));
  });

  void ignoreRejection(connectivity.stateRead(readCurrentState));

  return () => {
    subscription.remove();
  };
};
