import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractClient } from "@repo/contract";
import { SESSION_COOKIE_NAME } from "@repo/contract/auth/auth-schema";

/** How long one request to the app may take. */
export const deadline = () => AbortSignal.timeout(15_000);

/**
 * One visitor of a running app: a typed API client and the cookies its answers set.
 * `deleteOwnUser` removes the user the visit made, letters included, if it made one
 * that is still there.
 */
export const openAppSession = (
  baseUrl: string,
  startingCookies: readonly (readonly [string, string])[] = [],
) => {
  const cookies = new Map<string, string>(startingCookies);

  const rememberCookies = (response: Response) => {
    for (const setCookie of response.headers.getSetCookie()) {
      const [pair = ""] = setCookie.split(";");
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator);
      const value = pair.slice(separator + 1);

      if (value === "") {
        cookies.delete(name);
      } else {
        cookies.set(name, value);
      }
    }
  };

  const cookieHeader = () => [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");

  const link = new RPCLink({
    fetch: async (request, init) => {
      const response = await fetch(request, { ...init, signal: deadline() });

      rememberCookies(response);

      return response;
    },
    headers: () => ({ cookie: cookieHeader(), origin: baseUrl }),
    origin: baseUrl,
    url: "/api/orpc",
  });

  const client: ContractClient = createORPCClient(link);

  const isSignedIn = () => cookies.has(SESSION_COOKIE_NAME);

  const deleteOwnUser = async () => {
    if (!isSignedIn()) {
      return;
    }

    const { user } = await client.auth.workspace();

    if (user !== null) {
      await client.user.deleteUser();
    }
  };

  return { client, cookieHeader, cookies, deleteOwnUser, isSignedIn };
};

/** One visitor of a running app. */
export type AppSession = ReturnType<typeof openAppSession>;
