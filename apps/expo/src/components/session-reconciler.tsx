import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { orpc } from "#/lib/api.tsx";
import { finalizeLegacySessionMigration } from "#/lib/legacy-session-migration.ts";
import { ignoreRejection } from "#/lib/ignore-rejection.ts";

/**
 * Reconciles the stored session with what the server says, once per
 * workspace result. Mounted a single time at the root so the side effects
 * run once per result instead of once per `useWorkspaceUser` caller.
 */
export const SessionReconciler = () => {
  const { data } = useQuery(orpc.auth.workspace.queryOptions());

  useEffect(() => {
    if (data === undefined) {
      return;
    }

    if (data.user !== null) {
      void ignoreRejection(finalizeLegacySessionMigration(true));
    }
  }, [data]);

  return null;
};
