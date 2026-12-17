import { useSyncExternalStore } from "react";

const KEYBOARD_SHRINK = 0.85;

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

const takesText = (element: Element | null) => {
  if (element instanceof HTMLTextAreaElement) {
    return true;
  }

  if (element instanceof HTMLInputElement) {
    return !NON_TEXT_INPUTS.has(element.type);
  }

  return element instanceof HTMLElement && element.isContentEditable;
};

/** A keyboard is open while a text field has focus and the page has shrunk well below its resting height. */
export const keyboardOpen = (view: { editing: boolean; height: number; resting: number }) =>
  view.editing && view.height < view.resting * KEYBOARD_SHRINK;

const restingHeightAtWidth = new Map<number, number>();

const measure = () => {
  const { innerHeight, innerWidth } = window;

  if (!takesText(document.activeElement) || !restingHeightAtWidth.has(innerWidth)) {
    restingHeightAtWidth.set(innerWidth, innerHeight);
  }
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
    resting: restingHeightAtWidth.get(window.innerWidth) ?? window.innerHeight,
  });

const readOnServer = () => false;

/**
 * Whether the on-screen keyboard is resizing the page (`interactive-widget=resizes-content`).
 * Needs both signals: focus alone stays true after the keyboard is dismissed, and a short
 * viewport alone is also split screen.
 */
export const useKeyboardOpen = () => useSyncExternalStore(subscribe, read, readOnServer);
