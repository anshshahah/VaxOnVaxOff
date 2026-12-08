import z from "zod";
import type { Forecast } from "../advisory.js";
import fetch from "make-fetch-happen";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

const LATITUDE = -37.9113;
const LONGITUDE = 144.7712;
const POINT_COOK_FORECAST_URL =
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
    coordinates: z.tuple([z.literal(LONGITUDE), z.literal(LATITUDE)]).rest(z.number()),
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
  const { properties } = payloadSchema.parse(payload);
  const readings: Forecast["readings"] = [];

  for (const entry of properties.timeseries) {
    const parsed = readingSchema.safeParse(entry);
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

const TRANSIENT_NETWORK_CODES = new Set([
  "EAI_AGAIN", "ENOTFOUND", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT",
  "ESOCKETTIMEDOUT", "ECONNABORTED", "EPIPE",
]);
const TRANSIENT_STATUSES = new Set([408, 500, 502, 503, 504]);

export async function fetchForecast(
  request: typeof fetch = fetch,
  wait: (ms: number) => Promise<unknown> = delay,
  usableFromCache: (forecast: Forecast) => boolean = () => true,
): Promise<Forecast> {
  const contact = process.env.MET_NO_CONTACT?.trim();
  if (!contact) throw new ForecastRequestError("MET_NO_CONTACT missing");

  const options = {
    headers: {
      "User-Agent": `VaxOnVaxOff/0.1 (${contact})`,
      Accept: "application/json",
    },
    cachePath: join(tmpdir(), "overnight-ac-advisor-weather"),
    timeout: 8_000,
    retry: 0,
  };

  let incompleteCache: Forecast | undefined;
  for (let attempt = 1; ; attempt++) {
    let retryable = false;
    let failure: ForecastRequestError;

    try {
      const response = await request(POINT_COOK_FORECAST_URL, {
        ...options,
        cache: incompleteCache ? "no-cache" : "default",
      });
      if (!response.ok) {
        failure = new ForecastRequestError(`HTTP ${response.status}`);
        // Respect a provider-requested wait, including throttling responses.
        retryable = TRANSIENT_STATUSES.has(response.status) && !response.headers.has("retry-after");
      } else if (response.headers.get("x-local-cache-status") === "stale") {
        failure = new ForecastRequestError("cache could not be revalidated");
        retryable = true;
      } else {
        const forecast = parseForecast(await response.json());
        if (!incompleteCache && attempt < 3 && response.headers.get("x-local-cache-status") === "hit"
            && !usableFromCache(forecast)) {
          incompleteCache = forecast;
          continue;
        }
        return forecast;
      }
    } catch (error) {
      const { code, type } = (error ?? {}) as { code?: string; type?: string };
      retryable = TRANSIENT_NETWORK_CODES.has(code ?? "") || type === "request-timeout" || type === "body-timeout";
      failure = new ForecastRequestError(retryable ? "temporary network failure" : "invalid response or request failure");
    }

    if (!retryable || attempt === 3) {
      if (incompleteCache) return incompleteCache;
      throw failure;
    }
    await wait(attempt * 1_000);
  }
}
