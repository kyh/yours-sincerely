import { type } from "@orpc/contract";

import { mintingBase } from "../base.ts";
import { reportPostInput } from "./flag-schema.ts";

export const flagContract = {
  /**
   * A flag with a reason, details and an optional contact address, emailed to
   * whoever moderates. A repeat report from the same identity replaces its
   * earlier one and reopens it. Only the key comes back: the stored row would tell
   * whoever is minting identities which of them carry moderation authority
   * (`countsTowardHide`).
   */
  reportPost: mintingBase.input(reportPostInput).output(type<{ flag: { postId: string } }>()),
};
