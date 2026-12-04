import { ProcedureContract } from "@orpc/contract";
import type { RouterContract } from "@orpc/contract";

import { readSessionEffect } from "../base.ts";
import { contract } from "../index.ts";

const collectSessionPaths: (node: RouterContract, path: string) => string[] = (node, path) => {
  if (node instanceof ProcedureContract) {
    return readSessionEffect(node) === undefined ? [] : [path];
  }

  return Object.entries(node).flatMap(([key, child]) =>
    collectSessionPaths(child, path === "" ? key : `${path}/${key}`),
  );
};

/** Every procedure whose answer can set or clear the session cookie, as
    `<router>/<procedure>` paths: the ones the contract declares with
    `mintingBase`, `signInBase` or `signOutBase`. Two of them in flight at once
    race for the cookie, so a client runs them one at a time and holds every
    other call until they land (Expo's `fetchWithSession`; web's identity
    mutation scope covers the minting half). */
export const SESSION_PROCEDURE_PATHS: readonly string[] = collectSessionPaths(contract, "");
