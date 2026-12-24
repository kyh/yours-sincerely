import * as SecureStore from "expo-secure-store";
import { z } from "zod";

const PUSH_DEVICES_KEY = "registered-push-devices";

const registeredPushDevice = z.object({
  cleanupCapability: z.string(),
  token: z.string(),
  userId: z.string(),
});

const registeredPushDevices = z.array(registeredPushDevice).catch([]);

export type RegisteredPushDevice = z.infer<typeof registeredPushDevice>;

export const getRegisteredPushDevices = () => {
  const stored = SecureStore.getItem(PUSH_DEVICES_KEY);

  return stored === null ? [] : registeredPushDevices.parse(JSON.parse(stored));
};

export const setRegisteredPushDevices = (devices: RegisteredPushDevice[]) => {
  SecureStore.setItem(PUSH_DEVICES_KEY, JSON.stringify(devices));
};
