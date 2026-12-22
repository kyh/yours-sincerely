import { postgresUrl } from "./env.ts";

const url = postgresUrl();

if (url === undefined) {
  throw new Error("Missing POSTGRES_URL");
}

const testUrl = new URL(url);

testUrl.pathname = "/test";

console.log(`TEST_POSTGRES_URL='${testUrl.toString()}'`);
