import type { PermissionStatus } from "expo-notifications";

type Permission = `${PermissionStatus}`;

/**
 * Where this device's registration stands. `retrying` is an attempt in flight
 * after one failed, so the banner keeps offering a retry while it runs.
 */
type RegistrationPhase = "idle" | "registering" | "retrying" | "failed";

/** Push registration state for one account. The coordinator holding it stays
    mounted across account changes, so a registration still in flight for the
    previous account must not write into the next one's state. */
interface PushSession {
  userId: string | null;
  /** The token the server last confirmed: a stored record alone may be unanswered. */
  expoPushToken: string | null;
  permission: Permission | null;
  registration: RegistrationPhase;
}

type AccountEvent =
  | { type: "permissionRead"; userId: string; permission: Permission }
  | { type: "permissionCheckFailed"; userId: string }
  | { type: "registrationStarted"; userId: string }
  | { type: "alreadyRegistered"; userId: string }
  | { type: "tokenUnavailable"; userId: string; permission: Permission }
  | { type: "registered"; userId: string; token: string }
  | { type: "registrationFailed"; userId: string };

/** Every event but `accountChanged` names the account it is for, and lands
    only while that account still owns the session. */
type PushSessionEvent = { type: "accountChanged"; userId: string | null } | AccountEvent;

export const createPushSession: (userId: string | null) => PushSession = (userId) => ({
  expoPushToken: null,
  permission: null,
  registration: "idle",
  userId,
});

const afterStart: Record<RegistrationPhase, RegistrationPhase> = {
  failed: "retrying",
  idle: "registering",
  registering: "registering",
  retrying: "retrying",
};

const afterFailedCheck: Record<RegistrationPhase, RegistrationPhase> = {
  failed: "failed",
  idle: "failed",
  registering: "retrying",
  retrying: "retrying",
};

const afterReuse: Record<RegistrationPhase, RegistrationPhase> = {
  failed: "idle",
  idle: "idle",
  registering: "registering",
  retrying: "registering",
};

const applyEvent: (session: PushSession, event: AccountEvent) => PushSession = (session, event) => {
  if (event.type === "permissionRead") {
    return { ...session, permission: event.permission };
  }

  if (event.type === "permissionCheckFailed") {
    return { ...session, registration: afterFailedCheck[session.registration] };
  }

  if (event.type === "registrationStarted") {
    return { ...session, registration: afterStart[session.registration] };
  }

  if (event.type === "alreadyRegistered") {
    return { ...session, permission: "granted", registration: afterReuse[session.registration] };
  }

  if (event.type === "tokenUnavailable") {
    return {
      ...session,
      permission: event.permission,
      registration: event.permission === "granted" ? "failed" : "idle",
    };
  }

  if (event.type === "registered") {
    return { ...session, expoPushToken: event.token, permission: "granted", registration: "idle" };
  }

  return { ...session, expoPushToken: null, registration: "failed" };
};

export const pushSessionReducer: (session: PushSession, event: PushSessionEvent) => PushSession = (
  session,
  event,
) => {
  if (event.type === "accountChanged") {
    return event.userId === session.userId ? session : createPushSession(event.userId);
  }

  return event.userId === session.userId ? applyEvent(session, event) : session;
};

const promptAction = {
  denied: "openSettings",
  granted: "retry",
  undetermined: "enable",
} as const satisfies Record<Permission, string>;

/** What the registration banner offers, or `null` while it stays hidden:
    before the permission is known, and once a granted device has registered. */
export const getPushPrompt = ({
  permission,
  registration,
}: Pick<PushSession, "permission" | "registration">) => {
  const failed = registration === "failed" || registration === "retrying";

  if (permission === null || (permission === "granted" && !failed)) {
    return null;
  }

  return {
    action: promptAction[permission],
    busy: registration === "registering" || registration === "retrying",
  };
};
