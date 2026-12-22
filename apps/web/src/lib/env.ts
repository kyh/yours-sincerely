/** True under `next dev`; Next inlines `NODE_ENV`, so this also holds in the browser bundle. */
export const isDevelopment = process.env.NODE_ENV === "development";
