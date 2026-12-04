/**
 * Whether an overlay is on screen. `closing` is the exit animation: the
 * overlay was dismissed but stays mounted until the animation reports done.
 */
export type PresencePhase = "open" | "closing" | "closed";

export type PresenceEvent = { type: "sync"; open: boolean; animate: boolean } | { type: "exited" };

/**
 * `sync` follows the `open` prop (and the Reduce Motion setting, which skips
 * the exit animation, even one already running); `exited` ends that animation.
 * A late `exited` from an exit the user interrupted by reopening is ignored.
 */
export const presenceReducer: (phase: PresencePhase, event: PresenceEvent) => PresencePhase = (
  phase,
  event,
) => {
  if (event.type === "exited") {
    return phase === "closing" ? "closed" : phase;
  }

  if (event.open) {
    return "open";
  }

  return phase !== "closed" && event.animate ? "closing" : "closed";
};
