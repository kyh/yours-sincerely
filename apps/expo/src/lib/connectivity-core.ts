/** Decides which answer about the network wins, free of React Native so the
    order can be unit-tested. The OS reports each change as it happens, so a
    report outranks an answer to a question asked before it: the first read of
    the state, or a Retry probe that failed. A probe that succeeded always
    counts, because the API did answer. */
export const createConnectivity = (setOnline: (online: boolean) => void) => {
  let lastReport: { online: boolean } | null = null;

  return {
    probed: async (probe: () => Promise<boolean>) => {
      const reportBefore = lastReport;
      const reachable = await probe();

      const online =
        reachable || lastReport === null || lastReport === reportBefore
          ? reachable
          : lastReport.online;

      setOnline(online);

      return online;
    },
    reported: (online: boolean) => {
      lastReport = { online };
      setOnline(online);
    },
    stateRead: async (readState: () => Promise<boolean>) => {
      const online = await readState();

      if (lastReport === null) {
        setOnline(online);
      }
    },
  };
};
