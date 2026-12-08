import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DateTime } from "luxon";
import { getOvernightHours } from "../src/overnight-window.js";
import { createClosingAdvisory } from "../src/create-closing-advisory.js";
import { parseForecast } from "../src/weather/met-norway.js";

const raw = JSON.parse(readFileSync(new URL("./fixtures/point-cook.json", import.meta.url), "utf8"));
const now = Date.parse("2026-12-08T06:07Z");
const hours = getOvernightHours("2026-12-08");
function preview(peak: number, gaps: number[] = [], at = 0) {
  const readings = hours.map((timestamp, i) => ({ timestamp, tempDegC: i === at ? peak : 20 }))
    .filter((_, i) => !gaps.includes(i)).reverse();
  return createClosingAdvisory(async () => ({ issuedAtMs: now, readings }), now);
}

describe("closing email", () => {
  it.each([[24.9,"OFF"], [25,"OFF"], [25.1,"ON"]] as const)("classifies %s°C", async (t, action) => {
    const email = await preview(t, [], hours.length - 1);
    expect(email.subject).toContain(action);
    expect(email.body).toContain(t + "°C at Wed 9 Dec, 8:00 am");
  });
  it("keeps a supported ON across a gap", async () => {
    const email = await preview(31, [3,4]);
    expect(email.subject).toContain("ON");
    expect(email.body).toContain("The forecast predicts a high of 31°C at Tue 8 Dec, 6:00 pm AEDT.");
    expect(email.body).toMatch(/unavailable for: .*9:00 pm.*10:00 pm/);
  });
  it.each([[0],[14],[3],[4,5,6]].map(gaps => ({ gaps })))("requires review for missing $gaps", async ({ gaps }) => {
    const email = await preview(24, gaps);
    expect(email.subject).toContain("manual check");
    expect(email.body).toContain("The available temperature readings are 25°C or below, but gaps in data are inconclusive.");
  });
  it("uses real Celsius values and ignores unrelated fields and hours", async () => {
    const sample = structuredClone(raw);
    sample.properties.timeseries[0].data.instant.details.air_temperature = 100;
    delete sample.properties.timeseries[1].data.next_1_hours;
    sample.properties.timeseries.push(sample.properties.timeseries[1], {time:"invalid"});
    const email = await createClosingAdvisory(async () => parseForecast(sample), now);
    expect(email.subject).toContain("OFF");
    expect(email.body).toContain("14.9°C at Tue 8 Dec, 6:00 pm");
  });
  it.each(["null","conflict","empty","stale","future","wrong location","wrong units"])("handles %s", async kind => {
    const sample = structuredClone(raw);
    const p = sample.properties;
    if (kind === "null") p.timeseries[1].data.instant.details.air_temperature = null;
    if (kind === "empty") p.timeseries = [];
    if (kind === "stale") p.meta.updated_at = "2026-12-07T06:00:00Z";
    if (kind === "future") p.meta.updated_at = "2026-12-09T06:00:00Z";
    if (kind === "wrong location") sample.geometry.coordinates.reverse();
    if (kind === "wrong units") p.meta.units.air_temperature = "fahrenheit";
    if (kind === "conflict") {
      const copy = structuredClone(p.timeseries[1]);
      copy.data.instant.details.air_temperature++;
      p.timeseries.push(copy);
    }
    expect((await createClosingAdvisory(async () => parseForecast(sample), now)).subject).toContain("manual check");
  });
});

it.each([["2026-12-11",18,15],["2026-12-13",16,17],["2026-04-04",16,18],["2026-10-03",16,16]] as const)(
  "uses Melbourne hours on %s", (date,start,count) => {
    const window = getOvernightHours(date);
    const local = (i:number) => DateTime.fromMillis(window.at(i)!, {zone:"Australia/Melbourne"});
    expect(local(0).hour).toBe(start);
    expect(local(-1).hour).toBe(8);
    expect(window.length).toBe(count);
  });
