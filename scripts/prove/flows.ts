import type { Page } from "playwright-core";

/** What a flow gets: a fresh browser with no session, and this run's id. */
interface FlowContext {
  readonly page: Page;
  readonly baseUrl: string;
  readonly stamp: string;
}

/** One feature an agent can reach directly, and the words on screen that prove it worked. */
export interface Flow {
  readonly summary: string;
  readonly route: string;
  readonly files: readonly string[];
  readonly run: (context: FlowContext) => Promise<readonly string[]>;
}

const SEEN_WITHIN_MS = 15_000;

const see = async (page: Page, text: string) => {
  await page
    .getByText(text, { exact: false })
    .filter({ visible: true })
    .first()
    .waitFor({ timeout: SEEN_WITHIN_MS });

  return text;
};

const openHydrated = async (page: Page, url: string) => {
  await page.goto(url, { waitUntil: "networkidle" });
};

const POSTS = "apps/web/src/app/(app)/posts/_components";

/** Every flow `pnpm prove` can drive, by name. `pnpm prove --list` prints this map. */
export const FLOWS = {
  "account-lifecycle": {
    files: [
      "apps/web/src/app/(app)/auth/_components/auth-form.tsx",
      "apps/web/src/app/(app)/settings/_components/settings-form.tsx",
    ],
    route: "/auth/sign-up",
    run: async ({ baseUrl, page, stamp }) => {
      const email = `prove-${stamp}@example.com`;

      await openHydrated(page, `${baseUrl}/auth/sign-up?next=/settings`);
      await page.getByRole("textbox", { name: "Email" }).fill(email);
      await page.getByLabel("Password").fill(`prove-${stamp}-password`);
      await page.getByRole("button", { name: "Sign Up" }).click();
      await page.waitForURL(`${baseUrl}/settings`);
      await page.locator(`input[value="${email}"]`).waitFor({ timeout: SEEN_WITHIN_MS });

      await page.getByRole("button", { name: "Delete account" }).click();
      const confirm = await see(page, "Delete account?");
      await page.getByRole("button", { name: "Delete my account" }).click();
      await page.waitForURL((url) => url.pathname !== "/settings");

      await openHydrated(page, `${baseUrl}/settings`);
      await page.getByRole("link", { name: "Sign in" }).waitFor({ timeout: SEEN_WITHIN_MS });

      return [email, confirm, "Sign in"];
    },
    summary: "Sign up, find the email in Settings, then delete the account",
  },
  "feed-layout": {
    files: [
      "apps/web/src/components/layout/aside-header.tsx",
      "apps/web/src/lib/feed-layout-actions.ts",
      `${POSTS}/post-feed.tsx`,
    ],
    route: "/",
    run: async ({ baseUrl, page }) => {
      const composer = page.locator("#post-input").filter({ visible: true });

      await openHydrated(page, baseUrl);
      await composer.waitFor({ timeout: SEEN_WITHIN_MS });
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.getByRole("menuitem", { name: "Layout" }).click();
      await composer.waitFor({ state: "detached", timeout: SEEN_WITHIN_MS });

      await openHydrated(page, baseUrl);
      await page.getByRole("button", { name: "New Post" }).waitFor({ timeout: SEEN_WITHIN_MS });

      return ["New Post"];
    },
    summary: "Switch the feed from a list to the card stack, and keep it after a reload",
  },
  "write-letter": {
    files: [`${POSTS}/post-form.tsx`, `${POSTS}/post-feed.tsx`],
    route: "/",
    run: async ({ baseUrl, page, stamp }) => {
      const letter = `A letter proved at ${stamp}, written without an account`;

      await openHydrated(page, baseUrl);
      await page.locator("#post-input").filter({ visible: true }).fill(letter);
      await page.getByRole("button", { name: "Publish" }).filter({ visible: true }).click();
      await page.getByRole("article").getByText(letter).waitFor({ timeout: SEEN_WITHIN_MS });

      await openHydrated(page, baseUrl);
      await page.getByRole("article").getByText(letter).waitFor({ timeout: SEEN_WITHIN_MS });

      return [letter];
    },
    summary: "Publish an anonymous letter and find it in the feed after a reload",
  },
  "write-letter-phone": {
    files: [`${POSTS}/post-form.tsx`, "apps/web/src/app/(app)/(home)/page.tsx"],
    route: "/",
    run: async ({ baseUrl, page, stamp }) => {
      const letter = `A letter proved on a phone at ${stamp}, from the dialog`;

      await page.setViewportSize({ height: 844, width: 390 });
      await openHydrated(page, baseUrl);
      await page.getByRole("button", { name: "New Post" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("textbox", { name: "Post content" }).fill(letter);
      await dialog.getByRole("button", { name: "Publish" }).click();
      await page.getByRole("article").getByText(letter).waitFor({ timeout: SEEN_WITHIN_MS });

      return [letter];
    },
    summary: "Publish a letter from the New Post dialog at phone width",
  },
} satisfies Record<string, Flow>;

export type FlowName = keyof typeof FLOWS;
