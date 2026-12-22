import { WEB_ORIGIN } from "@repo/contract/site/site";
import Constants from "expo-constants";

import { apiPort, apiUrl } from "./env";

/**
 * Dev builds talk to the local web dev server (`pnpm dev:web`) over LAN —
 * the host is derived from the Metro server URI. Production builds hit
 * the live site.
 */
export const getBaseUrl = () => {
  const override = apiUrl();

  if (override !== undefined) {
    return override;
  }

  if (!__DEV__) {
    return WEB_ORIGIN;
  }

  const host = Constants.expoConfig?.hostUri?.split(":")[0];

  if (host === undefined || host === "") {
    return WEB_ORIGIN;
  }

  return `http://${host}:${apiPort() ?? "3000"}`;
};
