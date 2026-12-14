import { adminRouter } from "./admin/admin-router.ts";
import { authRouter } from "./auth/auth-router.ts";
import { blockRouter } from "./block/block-router.ts";
import { flagRouter } from "./flag/flag-router.ts";
import { likeRouter } from "./like/like-router.ts";
import { notificationRouter } from "./notification/notification-router.ts";
import { os } from "./orpc.ts";
import { postRouter } from "./post/post-router.ts";
import { promptRouter } from "./prompt/prompt-router.ts";
import { pushRouter } from "./push/push-router.ts";
import { userRouter } from "./user/user-router.ts";

/** Checked against `@repo/contract`: a router missing from here, or one wired to
    the wrong key, is a type error rather than a 404 in production. */
export const appRouter = os.router({
  admin: adminRouter,
  auth: authRouter,
  block: blockRouter,
  flag: flagRouter,
  like: likeRouter,
  notification: notificationRouter,
  post: postRouter,
  prompt: promptRouter,
  push: pushRouter,
  user: userRouter,
});
