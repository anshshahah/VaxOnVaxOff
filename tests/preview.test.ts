import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it.each(["hot", "boundary", "partial", "missing"])("prints the %s fixture without contacting a service", (scenario) => {
  const output = execFileSync(process.execPath, ["--import", "tsx", "src/preview.ts", "--fixture", scenario], {
    encoding: "utf8",
    env: { ...process.env, MET_NO_CONTACT: "" },
  });
  expect(output).toContain("[DEMO — synthetic weather]");
  expect(output).toMatchSnapshot();
});
