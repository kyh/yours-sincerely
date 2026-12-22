export const register = async () => {
  // oxlint-disable-next-line node/no-process-env -- Next drops the import below from the edge bundle only when this read is literal
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  const { RESET_EMAIL_WARNING } = await import("@repo/service/env");

  if (RESET_EMAIL_WARNING !== null) {
    console.warn(`[auth] ${RESET_EMAIL_WARNING}`);
  }
};
