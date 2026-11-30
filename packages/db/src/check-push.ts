import { execFileSync } from "node:child_process";
import { z } from "zod";

const output = execFileSync("drizzle-kit", ["push", "--explain", "--output", "json"], {
  encoding: "utf-8",
  stdio: ["ignore", "pipe", "inherit"],
});

const report = z
  .object({ status: z.string() })
  .parse(JSON.parse(output.trim().split("\n").at(-1) ?? "null"));

if (report.status === "no_changes") {
  console.log("Schema push is idempotent: a second push changes nothing.");
} else {
  console.error(`A second schema push would not be a no-op. What it planned:\n${output}`);
  process.exitCode = 1;
}
