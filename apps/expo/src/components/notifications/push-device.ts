import { orpc } from "#/lib/api.tsx";
import { createPushDevice } from "./push-device-core.ts";
import { getRegisteredPushDevices, setRegisteredPushDevices } from "./push-token-store.ts";

const REQUEST_TIMEOUT_MS = 10_000;

// WARNING: Android's native fetch never times out, and these requests queue behind one another: without a limit, one hung request holds every later sign-out.
const requestLimit = () => ({ signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

/** This phone's push registration: the one place that writes its records and
    its server row. */
export const pushDevice = createPushDevice({
  readRecords: getRegisteredPushDevices,
  register: async (input) => {
    await orpc.push.register.call(input, requestLimit());
  },
  unregister: async (input) => {
    await orpc.push.unregister.call(input, requestLimit());
  },
  writeRecords: setRegisteredPushDevices,
});
