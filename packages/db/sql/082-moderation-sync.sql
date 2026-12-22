-- Reports hold a letter through `Post."status"`, like the moderation model does.
--
-- `post.createPost`, `flag.createFlag` and `flag.reportPost` move a letter to
-- `HELD` the moment its counting flags pass the threshold (`nextModerationState`
-- in `packages/service/src/moderation/moderation-state.ts`, `FLAG_HIDE_THRESHOLD`
-- = 3). Before that, the Feed view and `postVisibleTo` hid a letter by reading
-- `flagCount > 3` directly. They now read `status` alone, so this statement holds
-- every letter the old rule hid, with the same 3.
--
-- On the fourth run it is a no-op: an admin's restore clears `countsTowardHide`
-- on every flag of the letter (`admin.restorePost`), so a restored letter sits at
-- `flagCount = 0` and is never matched again. All it ever catches after the first
-- run is a letter that passed the threshold without the app seeing it, such as
-- one flagged by the previous deploy between this push and the new deploy.
--
-- Runs after `080-reconcile.sql`, so it reads corrected counts; before
-- `085-triggers.sql`, so its scan is not time writers spend blocked on that
-- file's locks; and before `090-views.sql`, so the new Feed never shows a letter
-- the old one hid.
UPDATE "public"."Post"
SET "status" = 'HELD', "heldBy" = 'REPORTS'
WHERE "flagCount" > 3
  AND "status" = 'PUBLISHED';
