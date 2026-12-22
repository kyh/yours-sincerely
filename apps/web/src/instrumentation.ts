export const register = async () => {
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
