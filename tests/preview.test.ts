import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it.each([
  ["hot", "leave ON"],
  ["boundary", "leave OFF"],
  ["partial", "leave ON"],
  ["missing", "manual check"],
])("prints the %s fixture without contacting a service", (scenario, subject) => {
  const output = execFileSync(process.execPath, ["--import", "tsx", "src/preview.ts", "--fixture", scenario], {
    encoding: "utf8",
    env: { ...process.env, MET_NO_CONTACT: "" },
  });
  expect(output).toContain("[DEMO — synthetic weather]");
  expect(output).toContain("Subject: Fridge-room AC tonight — " + subject);
});
