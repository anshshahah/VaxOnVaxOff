import * as z from "zod/mini";
import type { Forecast } from "../advisory.js";

const LATITUDE = -37.9111;
const LONGITUDE = 144.7709;
export const POINT_COOK_FORECAST_URL =
  "https://api.met.no/weatherapi/locationforecast/2.0/compact" +
  `?lat=${LATITUDE}&lon=${LONGITUDE}`;

const timestampSchema = z.iso.datetime({ offset: true });
const readingSchema = z.object({
  time: timestampSchema,
  data: z.object({
    instant: z.object({
      details: z.object({ air_temperature: z.number() }),
    }),
  }),
});
const payloadSchema = z.object({
  geometry: z.object({
    type: z.literal("Point"),
    coordinates: z.tuple([z.literal(LONGITUDE), z.literal(LATITUDE)], z.number()),
  }),
  properties: z.object({
    meta: z.object({
      updated_at: timestampSchema,
      units: z.object({ air_temperature: z.literal("celsius") }),
    }),
    timeseries: z.array(z.unknown()),
  }),
});

export function parseForecast(payload: unknown): Forecast {
  const { properties } = payloadSchema.parse(payload, { jitless: true });
  const readings: Forecast["readings"] = [];

  for (const entry of properties.timeseries) {
    const parsed = readingSchema.safeParse(entry, { jitless: true });
    if (!parsed.success) continue;
    readings.push({
      timestamp: Date.parse(parsed.data.time),
      tempDegC: parsed.data.data.instant.details.air_temperature,
    });
  }

  return { issuedAtMs: Date.parse(properties.meta.updated_at), readings };
}

export class ForecastRequestError extends Error {
  constructor(readonly code: string) {
    super(`MET Norway forecast: ${code}`);
  }
}

export const TRANSIENT_STATUSES = new Set([408, 500, 502, 503, 504]);
export const REQUEST_TIMEOUT_SECONDS = 8;
export const MAX_ATTEMPTS = 3;
