import z from "zod";
import type { Forecast } from "../advisory";
import fetch from "make-fetch-happen";
import { join } from "node:path";
import { tmpdir } from "node:os";

const metNorwayPayloadSchema = z.object({
  properties: z.object({
    meta: z.object({
      updated_at: z.iso.datetime(),
      units: z.object({
        air_temperature: z.literal("celsius"),
      }),
    }),
    timeseries: z.array(
      z.object({
        time: z.iso.datetime(),
        data: z.object({
          instant: z.object({
            details: z.object({
              air_temperature: z.number(),
            }),
          }),
        }),
      }),
    ).min(1),
  }),
});

export function parseForecast(payload: unknown): Forecast {
  const { properties } = metNorwayPayloadSchema.parse(payload);

  return {
    issuedAtMs: Date.parse(properties.meta.updated_at),
    readings: properties.timeseries.map((entry) => ({
      timestamp: Date.parse(entry.time),
      tempDegC: entry.data.instant.details.air_temperature,
    })),
  };
}

const POINT_COOK_FORECAST_URL =
  "https://api.met.no/weatherapi/locationforecast/2.0/compact" +
  "?lat=-37.9113&lon=144.7712";

export async function fetchForecast(): Promise<Forecast> {
  const contact = process.env.MET_NO_CONTACT?.trim();

  if (!contact) {
    throw new Error("Set MET_NO_CONTACT to a maintainer email or project URL.");
  }

  const response = await fetch(POINT_COOK_FORECAST_URL, {
    headers: {
      "User-Agent": `OvernightACAdvisor/0.1 (${contact})`,
      Accept: "application/json",
    },
    cachePath: join(tmpdir(), "overnight-ac-advisor-weather"),
    timeout: 10_000,
    retry: 0,
  });

  if (!response.ok) {
    throw new Error(`MET Norway forecast request failed: HTTP ${response.status}`);
  }

  if (response.headers.get("x-local-cache-status") === "stale") {
    throw new Error("The cached forecast could not be revalidated.");
  }

  const payload: unknown = await response.json();
  return parseForecast(payload);
}