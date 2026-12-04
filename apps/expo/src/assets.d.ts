declare module "*.svg" {
  import type { ImageProps } from "expo-image";

  const source: NonNullable<ImageProps["source"]>;
  export default source;
}
