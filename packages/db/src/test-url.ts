const url = process.env.POSTGRES_URL;

if (url === undefined || url === "") {
  throw new Error("Missing POSTGRES_URL");
}

const testUrl = new URL(url);

testUrl.pathname = "/test";

console.log(`TEST_POSTGRES_URL='${testUrl.toString()}'`);
