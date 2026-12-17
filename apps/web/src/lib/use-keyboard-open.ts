import { useSyncExternalStore } from "react";

/** How far the page must shrink below its tallest height at this width to count as a keyboard. */
export const KEYBOARD_SHRINK = 0.85;

const NON_TEXT_INPUTS = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** Whether an element takes typed text, so focusing it raises an on-screen keyboard. */
export const takesText = (element: Element | null) => {
  if (element instanceof HTMLTextAreaElement) {
    return true;
  }

  if (element instanceof HTMLInputElement) {
    return !NON_TEXT_INPUTS.has(element.type);
  }

  return element instanceof HTMLElement && element.isContentEditable;
};

/** A keyboard is open while a text field has focus and the page has shrunk well below its tallest. */
export const keyboardOpen = (view: { editing: boolean; height: number; tallest: number }) =>
  view.editing && view.height < view.tallest * KEYBOARD_SHRINK;

const seen = { tallest: 0, width: 0 };

const measure = () => {
  if (window.innerWidth !== seen.width) {
    seen.width = window.innerWidth;
    seen.tallest = 0;
  }

  seen.tallest = Math.max(seen.tallest, window.innerHeight);
};

const subscribe = (onChange: () => void) => {
  const handle = () => {
    measure();
    onChange();
  };

  measure();
  window.addEventListener("resize", handle);
  document.addEventListener("focusin", handle);
  document.addEventListener("focusout", handle);

  return () => {
    window.removeEventListener("resize", handle);
    document.removeEventListener("focusin", handle);
    document.removeEventListener("focusout", handle);
  };
};

const read = () =>
  keyboardOpen({
    editing: takesText(document.activeElement),
    height: window.innerHeight,
    tallest: seen.tallest,
  });

const readOnServer = () => false;

/**
 * Whether the on-screen keyboard is resizing the page (`interactive-widget=resizes-content`).
 * Needs both signals: focus alone stays true after the keyboard is dismissed, and a short
 * viewport alone is also split screen.
 */
export const useKeyboardOpen = () => useSyncExternalStore(subscribe, read, readOnServer);
