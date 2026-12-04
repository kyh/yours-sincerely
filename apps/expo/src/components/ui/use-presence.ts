import { useCallback, useEffect, useReducer, useRef } from "react";

import { presenceReducer } from "./presence";

/**
 * Keeps an overlay mounted through its exit animation. Call `exited` when that
 * animation finishes; `onExitComplete` fires once the overlay has left the
 * screen, however it closed.
 */
export const usePresence = (open: boolean, animate: boolean, onExitComplete?: () => void) => {
  const [phase, dispatch] = useReducer(presenceReducer, open ? "open" : "closed");
  const synced = presenceReducer(phase, { animate, open, type: "sync" });

  if (synced !== phase) {
    dispatch({ animate, open, type: "sync" });
  }

  const visible = synced !== "closed";
  const wasVisible = useRef(visible);

  useEffect(() => {
    if (wasVisible.current && !visible) {
      onExitComplete?.();
    }

    wasVisible.current = visible;
  }, [visible, onExitComplete]);

  const exited = useCallback(() => {
    dispatch({ type: "exited" });
  }, []);

  return { exited, visible };
};
