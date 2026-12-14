export const register = async () => {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  const { EMAIL_WARNING } = await import("@repo/service/env");

  if (EMAIL_WARNING !== null) {
    console.warn(`[email] ${EMAIL_WARNING}`);
  }
};
