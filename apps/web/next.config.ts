import type { NextConfig } from "next";

// WARNING: frame-ancestors stays the only CSP directive: a strict script-src needs a per-request nonce on every inline script Next emits.
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
];

const config: NextConfig = {
  agentRules: false,
  headers: () => [{ headers: SECURITY_HEADERS, source: "/:path*" }],
};

export default config;
