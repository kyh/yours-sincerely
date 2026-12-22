import type { Locator, Page } from "playwright";

import type { AppSession } from "../app-session.ts";

/** What a flow gets: the visitor's page and API session, someone else's session, and the run's id. */
interface FlowContext {
  readonly baseUrl: string;
  readonly page: Page;
  readonly stamp: string;
  readonly stranger: AppSession;
  /** Its user is deleted after the run, so a flow that logs out puts that session here first. */
  readonly visitor: AppSession;
}

/** One feature an agent can reach directly, and the words on screen that prove it worked. */
export interface Flow {
  readonly files: readonly string[];
  readonly route: string;
  readonly run: (context: FlowContext) => Promise<readonly string[]>;
  /** Writes what the flow needs through the API and answers with the path to open. */
  readonly start: (context: FlowContext) => Promise<string>;
  readonly summary: string;
  /** A guest has no session yet; a member has just signed up. */
  readonly visitor: "guest" | "member";
}

const SEEN_WITHIN_MS = 30_000;

const see = async (locator: Locator) => {
  const shown = locator.filter({ visible: true }).first();

  await shown.waitFor({ timeout: SEEN_WITHIN_MS });

  const words = await shown.allInnerTexts();

  return words.join(" ").replaceAll(/\s+/gu, " ").trim();
};

const write = async (author: AppSession, content: string, parentId?: string) => {
  const { post } = await author.client.post.createPost({
    content,
    createdBy: "Proving Stranger",
    parentId,
  });

  if (post === undefined) {
    throw new Error("post.createPost returned no row");
  }

  return post.id;
};

const letterText = (stamp: string) => `A letter written to prove a change, run ${stamp}.`;

const commentText = (stamp: string) => `A reply written to prove a change, run ${stamp}.`;

const publish = async (page: Page, content: string, form: Locator = page.locator("body")) => {
  await form.getByRole("textbox", { name: "Post content" }).fill(content);
  await form.getByRole("button", { name: "Publish" }).click();

  return await see(page.getByText("Your love letter has been published"));
};

const article = (page: Page, content: string) =>
  page.getByRole("article").getByText(content, { exact: true });

const chooseFromMenu = async (page: Page, item: string) => {
  await page.getByRole("button", { name: "Post settings" }).click();
  await page.getByRole("menuitem", { name: item }).click();
};

const fillCredentials = async (page: Page, email: string, password: string) => {
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Password").fill(password);
};

const APP = "apps/web/src/app/(app)";
const POSTS = `${APP}/posts/_components`;

/** Every flow `pnpm prove` can drive, by name. `pnpm prove --list` prints this map. */
export const FLOWS = {
  account: {
    files: [
      `${APP}/auth/_components/auth-form.tsx`,
      `${APP}/settings/_components/settings-form.tsx`,
    ],
    route: "/auth/sign-up?next=/settings",
    run: async ({ baseUrl, page, stamp, visitor }) => {
      const email = `prove-account-${stamp}@example.com`;
      const password = `prove-${stamp}-password`;
      const logOut = page.getByRole("button", { name: "Log out" });

      await fillCredentials(page, email, password);
      await page.getByRole("button", { name: "Sign Up" }).click();

      const signedUp = await see(logOut);

      for (const { name, value } of await page.context().cookies(baseUrl)) {
        visitor.cookies.set(name, value);
      }

      await logOut.click();
      await page.waitForURL(`${baseUrl}/`, { timeout: SEEN_WITHIN_MS });
      await page.goto(`${baseUrl}/settings`, { waitUntil: "networkidle" });
      await page.getByRole("main").getByRole("link", { name: "Sign in" }).click();
      await fillCredentials(page, email, password);
      await page.getByRole("button", { name: "Login" }).click();

      const signedIn = await see(logOut);
      const shownEmail = await page.getByRole("textbox", { name: "Email" }).inputValue();

      if (shownEmail !== email) {
        throw new Error(`settings shows ${shownEmail}, not the account that signed in`);
      }

      return [`after sign-up: ${signedUp}`, `after sign-in: ${signedIn}`, shownEmail];
    },
    start: async () => await Promise.resolve("/auth/sign-up?next=/settings"),
    summary: "Sign up, log out from settings, and sign back in to the same account",
    visitor: "guest",
  },
  "block-writer": {
    files: [`${POSTS}/more-button.tsx`, `${APP}/settings/_components/blocked-writers.tsx`],
    route: "/posts/<id> → /settings",
    run: async ({ baseUrl, page }) => {
      await chooseFromMenu(page, "Stop seeing content from this user");
      await page.getByRole("button", { exact: true, name: "Block" }).click();

      const blocked = await see(page.getByText("You have blocked this user"));

      await page.goto(`${baseUrl}/settings`, { waitUntil: "networkidle" });

      const listed = await see(page.getByRole("listitem").filter({ hasText: "Proving Stranger" }));

      await page.getByRole("button", { name: "Unblock" }).click();

      return [
        blocked,
        `settings listed: ${listed}`,
        await see(page.getByText("You will see content from this writer again")),
      ];
    },
    start: async ({ stamp, stranger }) => `/posts/${await write(stranger, letterText(stamp))}`,
    summary: "Block a letter's writer from its menu, then unblock them in settings",
    visitor: "member",
  },
  "comment-letter": {
    files: [`${APP}/posts/[postId]/post-page.tsx`, `${POSTS}/post-form.tsx`],
    route: "/posts/<id>",
    run: async ({ page, stamp }) => [
      await publish(page, commentText(stamp)),
      await see(page.getByText("Comments (1)")),
      await see(article(page, commentText(stamp))),
    ],
    start: async ({ stamp, stranger }) => `/posts/${await write(stranger, letterText(stamp))}`,
    summary: "Reply to someone else's letter without an account",
    visitor: "guest",
  },
  "delete-letter": {
    files: [`${POSTS}/more-button.tsx`, "apps/web/src/lib/query-policies.ts"],
    route: "/posts/<id>",
    run: async ({ baseUrl, page }) => {
      const letterUrl = page.url();

      await chooseFromMenu(page, "Delete Post");
      await page.getByRole("button", { name: "Delete Post" }).click();

      const deleted = await see(page.getByText("You have deleted this post"));

      await page.waitForURL(`${baseUrl}/`, { timeout: SEEN_WITHIN_MS });

      const response = await page.goto(letterUrl, { waitUntil: "networkidle" });

      if (response?.status() !== 404) {
        throw new Error(`the deleted letter answers HTTP ${response?.status()}, not 404`);
      }

      return [deleted, `the letter's page: ${await see(page.getByRole("heading"))}`];
    },
    start: async ({ stamp, visitor }) => `/posts/${await write(visitor, letterText(stamp))}`,
    summary: "Delete your own letter, whose page is then gone",
    visitor: "member",
  },
  "delete-account": {
    files: [`${APP}/settings/_components/settings-form.tsx`],
    route: "/settings",
    run: async ({ baseUrl, page }) => {
      await page.getByRole("button", { name: "Delete account" }).click();

      const asked = await see(page.getByText("Delete account?"));

      await page.getByRole("button", { name: "Delete my account" }).click();
      await page.waitForURL((url) => url.pathname !== "/settings", { timeout: SEEN_WITHIN_MS });
      await page.goto(`${baseUrl}/settings`, { waitUntil: "networkidle" });

      const signIn = page.getByRole("main").getByRole("link", { name: "Sign in" });

      return [asked, `settings, signed out: ${await see(signIn)}`];
    },
    start: async () => await Promise.resolve("/settings"),
    summary: "Delete your account from settings, which signs you out",
    visitor: "member",
  },
  "feed-layout": {
    files: [
      "apps/web/src/components/layout/aside-header.tsx",
      "apps/web/src/lib/feed-layout-actions.ts",
      `${POSTS}/post-feed.tsx`,
    ],
    route: "/",
    run: async ({ page }) => {
      const composer = page.locator("#post-input").filter({ visible: true });

      await composer.waitFor({ timeout: SEEN_WITHIN_MS });
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.getByRole("menuitem", { name: "Layout" }).click();
      await composer.waitFor({ state: "detached", timeout: SEEN_WITHIN_MS });
      await page.reload({ waitUntil: "networkidle" });

      return [`after a reload: ${await see(page.getByRole("button", { name: "New Post" }))}`];
    },
    start: async () => await Promise.resolve("/"),
    summary: "Switch the feed from a list to the card stack, and keep it after a reload",
    visitor: "guest",
  },
  "like-letter": {
    files: [`${POSTS}/like-button.tsx`, "packages/contract/src/like/like-cache.ts"],
    route: "/posts/<id>",
    run: async ({ page }) => {
      const [response] = await Promise.all([
        page.waitForResponse((candidate) => candidate.url().endsWith("/like/createLike")),
        page.getByRole("button", { name: "click to like" }).click(),
      ]);

      if (!response.ok()) {
        throw new Error(`like.createLike answered HTTP ${response.status()}`);
      }

      await page.reload({ waitUntil: "networkidle" });

      return [
        `after a reload: ${await see(page.getByRole("button", { name: "click to unlike" }))}`,
      ];
    },
    start: async ({ stamp, stranger }) => `/posts/${await write(stranger, letterText(stamp))}`,
    summary: "Like a letter without an account, and find it still liked after a reload",
    visitor: "guest",
  },
  notifications: {
    files: [
      `${APP}/notifications/notifications-page.tsx`,
      "packages/service/src/notification/notification-router.ts",
    ],
    route: "/notifications",
    run: async ({ page, stamp }) => {
      const row = page.getByRole("link", { name: "replied to your letter" });
      const listed = await see(row);

      await row.click();

      return [
        listed,
        await see(article(page, letterText(stamp))),
        await see(article(page, commentText(stamp))),
      ];
    },
    start: async ({ stamp, stranger, visitor }) => {
      const letterId = await write(visitor, letterText(stamp));

      await write(stranger, commentText(stamp), letterId);

      return "/notifications";
    },
    summary: "Hear about a reply to your letter, and open the letter from it",
    visitor: "member",
  },
  "profile-name": {
    files: [`${APP}/profile/_components/profile-form.tsx`],
    route: "/profile/<id>",
    run: async ({ page, stamp }) => {
      const name = page.getByRole("textbox", { name: "Display name" });

      await name.fill(`Proved ${stamp}`);
      await name.press("Enter");

      const saved = await see(page.getByText("Profile successfully updated"));

      await page.reload({ waitUntil: "networkidle" });

      return [saved, `after a reload: ${await name.inputValue()}`];
    },
    start: async ({ visitor }) => {
      const { user } = await visitor.client.auth.workspace();

      if (user === null) {
        throw new Error("the member's session resolves to no user");
      }

      return `/profile/${user.id}`;
    },
    summary: "Change your display name on your profile",
    visitor: "member",
  },
  "write-letter": {
    files: [`${POSTS}/post-form.tsx`, `${POSTS}/post-feed.tsx`, `${APP}/(home)/page.tsx`],
    route: "/",
    run: async ({ page, stamp }) => {
      const published = await publish(page, letterText(stamp));

      await see(article(page, letterText(stamp)));
      await page.reload({ waitUntil: "networkidle" });

      return [published, `after a reload: ${await see(article(page, letterText(stamp)))}`];
    },
    start: async () => await Promise.resolve("/"),
    summary: "Publish a letter from the home page without an account and find it after a reload",
    visitor: "guest",
  },
  "write-letter-phone": {
    files: [`${POSTS}/post-form.tsx`, `${APP}/(home)/page.tsx`],
    route: "/",
    run: async ({ page, stamp }) => {
      await page.setViewportSize({ height: 844, width: 390 });
      await page.getByRole("button", { name: "New Post" }).click();

      const published = await publish(page, letterText(stamp), page.getByRole("dialog"));

      return [published, await see(article(page, letterText(stamp)))];
    },
    start: async () => await Promise.resolve("/"),
    summary: "Publish a letter from the New Post dialog at phone width",
    visitor: "guest",
  },
} as const satisfies Record<string, Flow>;

/** A flow `pnpm prove` knows. */
export type FlowName = keyof typeof FLOWS;
