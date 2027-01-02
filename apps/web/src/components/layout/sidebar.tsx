"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { buttonVariants } from "@repo/ui/components/button";
import { noop, useQuery } from "@tanstack/react-query";
import type { AnimationItem } from "lottie-web/build/player/lottie_light";
import { ShieldIcon } from "lucide-react";

import { useCurrentYear } from "#/lib/use-current-year.ts";
import { useKeyboardOpen } from "#/lib/use-keyboard-open.ts";
import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";
import { orpc } from "#/orpc/browser.ts";

const navLinkClassName = buttonVariants({
  className: "[--icon-blank:2.5px] md:-ml-[calc(var(--pad-label)+var(--edge)+var(--icon-blank))]",
  variant: "ghost",
});

const loadLottie = async () => {
  const { default: lottie } = await import("lottie-web/build/player/lottie_light");

  return lottie;
};

const useLottieIcon = (path: string) => {
  const containerRef = useRef<HTMLSpanElement>(null);
  const animationRef = useRef<AnimationItem>(null);

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return noop;
    }

    let animation: AnimationItem | undefined;
    let cancelled = false;

    const mount = async () => {
      const lottie = await loadLottie();

      if (cancelled) {
        return;
      }

      animation = lottie.loadAnimation({
        autoplay: false,
        container,
        loop: false,
        path,
        renderer: "svg",
      });
      animation.addEventListener("complete", () => animation?.goToAndStop(0, true));
      animationRef.current = animation;
    };

    void mount();

    return () => {
      cancelled = true;
      animation?.destroy();
      animationRef.current = null;
    };
  }, [path]);

  const handleMouseEnter = () => {
    if (window.matchMedia("(hover: hover)").matches) {
      animationRef.current?.play();
    }
  };

  return [containerRef, handleMouseEnter] as const;
};

export const Sidebar = () => {
  const user = useWorkspaceUser();
  const year = useCurrentYear();

  const unread = useQuery({
    ...orpc.notification.unreadCount.queryOptions(),
    enabled: user !== null,
    refetchInterval: 60_000,
    refetchOnWindowFocus: "always",
  });

  const unreadCount = user === null ? 0 : (unread.data?.count ?? 0);
  const isAdmin = user?.isAdmin === true;

  const adminOverview = useQuery({
    ...orpc.admin.overview.queryOptions(),
    enabled: isAdmin,
    refetchInterval: 60_000,
    refetchOnWindowFocus: "always",
  });

  const reviewCount = adminOverview.data?.reviewCount ?? 0;
  const keyboardOpen = useKeyboardOpen();

  const iconClassName = "block size-6 dark:invert";
  const [homeIconRef, handleHomeMouseEnter] = useLottieIcon("/icons/home-icon.json");
  const [bellIconRef, handleBellMouseEnter] = useLottieIcon("/icons/bell-icon.json");
  const [userIconRef, handleUserMouseEnter] = useLottieIcon("/icons/user-icon.json");

  return (
    <section className="area-nav" data-keyboard-open={keyboardOpen ? "" : undefined}>
      <nav className="bg-background flex w-full items-start justify-around gap-1 px-2 pb-2 md:w-auto md:flex-col md:px-0 md:py-5">
        <Link href="/" className={navLinkClassName} onMouseEnter={handleHomeMouseEnter}>
          <span ref={homeIconRef} className={iconClassName} aria-hidden="true" />
          <span className="sr-only md:not-sr-only">Home</span>
        </Link>
        <Link
          href="/notifications"
          className={navLinkClassName}
          onMouseEnter={handleBellMouseEnter}
        >
          <span className="relative">
            <span ref={bellIconRef} className={iconClassName} aria-hidden="true" />
            {unreadCount > 0 && (
              <span className="bg-destructive animate-in fade-in zoom-in absolute -top-0.5 -right-0.5 size-1.5 rounded-full" />
            )}
          </span>
          <span className="sr-only md:not-sr-only">Notifications</span>
        </Link>
        <Link
          href={user ? `/profile/${user.id}` : `/auth/sign-up`}
          className={navLinkClassName}
          onMouseEnter={handleUserMouseEnter}
        >
          <span ref={userIconRef} className={iconClassName} aria-hidden="true" />
          <span className="sr-only md:not-sr-only">Profile</span>
        </Link>
        {isAdmin && (
          <Link href="/admin" className={navLinkClassName}>
            <span className="relative">
              <ShieldIcon className="size-6" aria-hidden="true" />
              {reviewCount > 0 && (
                <span className="bg-destructive text-background absolute -top-1.5 -right-2 min-w-4 rounded-full px-1 text-center text-2xs leading-4 font-medium tabular-nums">
                  {reviewCount}
                </span>
              )}
            </span>
            <span className="sr-only md:not-sr-only">Admin</span>
            {reviewCount > 0 && <span className="sr-only">, {reviewCount} to review</span>}
          </Link>
        )}
      </nav>
      <footer className="border-t-border mt-auto hidden flex-col gap-2 border-t py-4 text-xs md:flex">
        <div>
          ©{year}, Made with{" "}
          <a
            className="hover:underline"
            href="https://github.com/kyh/yours-sincerely"
            target="_blank"
            rel="noreferrer"
          >
            💻
          </a>
        </div>
        <div className="flex gap-2">
          <Link href="/about" className="inline-block hover:underline">
            About
          </Link>
          <Link href="/contact" className="sr-only" prefetch={false} tabIndex={-1}>
            Contact
          </Link>
          <Link href="/privacy" className="inline-block hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="inline-block hover:underline">
            Terms
          </Link>
        </div>
      </footer>
    </section>
  );
};
