import { connectionEnv } from "./env.ts";

const url = connectionEnv().POSTGRES_URL;

if (url === undefined) {
  throw new Error("Missing POSTGRES_URL");
}

const testUrl = new URL(url);

testUrl.pathname = "/test";

console.log(`TEST_POSTGRES_URL='${testUrl.toString()}'`);
