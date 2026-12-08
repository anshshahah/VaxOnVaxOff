import type { Forecast } from "./advisory.js";
import { createClosingAdvisory } from "./create-closing-advisory.js";
import { getOvernightHours } from "./overnight-window.js";

const DEMO_DATE = "2026-12-08";
const DEMO_NOW = Date.parse("2026-12-08T06:00:00Z"); // 5 pm Melbourne

type DemoCase = "hot" | "boundary" | "missing";

function makeDemoForecast(scenario: DemoCase): Forecast {
  const hours = getOvernightHours(DEMO_DATE);

  const readings = hours.map((timestamp, index) => ({
    timestamp,
    tempDegC: index === hours.length - 1 ? 25 : 24,
  }));

  if (scenario === "hot") {
    readings[readings.length - 1]!.tempDegC = 25.1;
  }

  if (scenario === "missing") {
    readings.splice(3, 1);
  }

  return {
    issuedAtMs: DEMO_NOW - 60 * 60 * 1_000,
    readings,
  };
}

async function main(): Promise<void> {
  const [mode, scenario] = process.argv.slice(2);

  if (mode === "--live") {
    const email = await createClosingAdvisory();

    console.log(`Subject: ${email.subject}\n\n${email.body}`);
    console.log("\nWeather data: MET Norway, CC BY 4.0.");
    console.log("https://api.met.no/ | https://creativecommons.org/licenses/by/4.0/");
    return;
  }

  if (
    mode === "--fixture" &&
    (scenario === "hot" || scenario === "boundary" || scenario === "missing")
  ) {
    const email = await createClosingAdvisory(
      async () => makeDemoForecast(scenario),
      DEMO_NOW,
    );

    console.log(`[DEMO — synthetic weather]\nSubject: ${email.subject}\n\n${email.body}`);
    return;
  }

  throw new Error("Use --live or --fixture hot|boundary|missing.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});