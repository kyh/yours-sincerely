import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";

import type { ContractClient } from "@repo/contract";
import { isDevelopment } from "#/lib/env.ts";
import { persistLegacySession } from "./persist-legacy-session.ts";

const getBaseUrl = () => {
  if (typeof window === "undefined") {
    throw new TypeError(
      "RPCLink called during SSR: the query was not prefetched in the page's server component (#/orpc/server.tsx), or its prefetch failed before the page dehydrated.",
    );
  }

  return window.location.origin;
};

const link = new RPCLink({
  fetch: async (url, init) => {
    const response = await fetch(url, init);
    await persistLegacySession();

    return response;
  },
  headers: () => ({ "x-orpc-source": "nextjs-react" }),
  interceptors: [
    async (options) => {
      try {
        return await options.next();
      } catch (error) {
        const aborted = error instanceof Error && error.name === "AbortError";

        if (!aborted && isDevelopment) {
          console.error(error);
        }

        throw error;
      }
    },
  ],
  origin: () => getBaseUrl(),
  url: "/api/orpc",
});

const client: ContractClient = createORPCClient(link);

/**
 * Typesafe query/mutation option builders — use with TanStack Query hooks:
 * `useQuery(orpc.post.getPost.queryOptions({ input: { postId } }))`.
 *
 * A plain module export rather than a React context: oRPC's utils are built
 * from the client, and the browser only ever has one.
 */
export const orpc = createTanstackQueryUtils(client);
