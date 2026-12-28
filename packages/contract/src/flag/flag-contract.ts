import { type } from "@orpc/contract";

import { mintingBase } from "../base.ts";
import { createFlagInput, reportPostInput } from "./flag-schema.ts";

export const flagContract = {
  /**
   * Only the key comes back: the stored row would tell whoever is minting
   * identities which of them carry moderation authority (`countsTowardHide`).
   */
  createFlag: mintingBase.input(createFlagInput).output(type<{ flag: { postId: string } }>()),
  /**
   * A flag with a reason, details and an optional contact address, emailed to
   * whoever moderates. A repeat report from the same identity replaces its
   * earlier one and reopens it. Answers like `createFlag`, for the same reason.
   */
  reportPost: mintingBase.input(reportPostInput).output(type<{ flag: { postId: string } }>()),
};
