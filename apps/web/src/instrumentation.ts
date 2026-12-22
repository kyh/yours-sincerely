export const register = async () => {
  // oxlint-disable-next-line node/no-process-env -- Next drops the import below from the edge bundle only when this read is literal
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  const { EMAIL_WARNING, MODERATION_WARNING } = await import("@repo/service/env");

  if (EMAIL_WARNING !== null) {
    console.warn(`[email] ${EMAIL_WARNING}`);
  }

  if (MODERATION_WARNING !== null) {
    console.warn(`[moderation] ${MODERATION_WARNING}`);
  }
};
