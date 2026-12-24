import { type } from "@orpc/contract";

import {
  requestPasswordResetInput,
  setPasswordInput,
  signInWithPasswordInput,
  signUpInput,
} from "./auth-schema.ts";
import { publicBase, signInBase, signOutBase } from "../base.ts";

/** What a client is told about its own account. `sessionEpoch` and the raw
    `role` live on the server's session user and never reach the wire. */
export interface Viewer {
  disabled: boolean | null;
  displayImage: string | null;
  displayName: string | null;
  email: string | null;
  id: string;
  /** Shows the Admin link. The admin router checks the role itself. */
  isAdmin: boolean;
}

export const authContract = {
  requestPasswordReset: publicBase
    .input(requestPasswordResetInput)
    .output(type<{ success: boolean }>()),
  setPassword: signInBase.input(setPasswordInput).output(type<{ success: boolean }>()),
  signInWithPassword: signInBase.input(signInWithPasswordInput).output(type<{ user: Viewer }>()),
  signOut: signOutBase.output(type<{ user: null }>()),
  signOutEverywhere: signOutBase.output(type<{ user: null }>()),
  signUp: signInBase.input(signUpInput).output(type<{ user: Viewer }>()),
  workspace: publicBase.output(
    type<{
      /** Lets a device unregister its push token after sign-out; see
          `packages/service/src/auth/push-cleanup-capability.ts`. */
      pushCleanupCapability: string | null;
      user: Viewer | null;
    }>(),
  ),
};
