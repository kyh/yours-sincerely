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
  const resting = restingHeightAtWidth.get(innerWidth);

  restingHeightAtWidth.set(
    innerWidth,
    takesText(document.activeElement) && resting !== undefined
      ? Math.max(resting, innerHeight)
      : innerHeight,
  );
};

const subscribe = (onChange: () => void) => {
  const onResize = () => {
    measure();
    onChange();
  };

  measure();
  window.addEventListener("resize", onResize);
  document.addEventListener("focusin", onChange);
  document.addEventListener("focusout", onChange);

  return () => {
    window.removeEventListener("resize", onResize);
    document.removeEventListener("focusin", onChange);
    document.removeEventListener("focusout", onChange);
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
