import * as z from "zod/mini";
import type { Forecast } from "../advisory.js";
import { HOUR_MS } from "../overnight-window.js";
import { ForecastRequestError, MAX_ATTEMPTS, parseForecast, POINT_COOK_FORECAST_URL, REQUEST_TIMEOUT_SECONDS, TRANSIENT_STATUSES } from "../weather/forecast-response.js";

const CACHE_KEY = "forecastCache";
const COOLDOWN_KEY = "forecastRetryAfter";
// The compact representation fits the Script Properties per-value limit for the overnight horizon.
const cacheSchema = z.object({
  expires: z.number(),
  lastModified: z.string(),
  etag: z.optional(z.string()),
  forecast: z.object({ issued: z.number(), readings: z.array(z.tuple([z.number(), z.number()])) }),
});

function readCache(properties: ScriptProperties) {
  try {
    const result = cacheSchema.safeParse(JSON.parse(properties.getProperty(CACHE_KEY) ?? "null"), { jitless: true });
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

function responseHeader(response: AppsScriptHttpResponse) {
  const headers = response.getAllHeaders();
  const names = new Map(Object.keys(headers).map(name => [name.toLowerCase(), name]));
  return (name: string) => {
    const key = names.get(name);
    return key === undefined ? "" : String(headers[key]);
  };
}

function requestForecast(headers: Record<string, string>, properties: ScriptProperties) {
  for (let attempt = 1; ; attempt++) {
    let response: AppsScriptHttpResponse | undefined;
    try {
      response = UrlFetchApp.fetch(POINT_COOK_FORECAST_URL, {
        headers, muteHttpExceptions: true, timeoutSeconds: REQUEST_TIMEOUT_SECONDS,
      });
    } catch {
      if (attempt === MAX_ATTEMPTS) throw new ForecastRequestError("request failed");
    }
    if (response) {
      const status = response.getResponseCode();
      const retryAfter = responseHeader(response)("retry-after");
      if (retryAfter && (status === 429 || TRANSIENT_STATUSES.has(status))) {
        const now = Date.now();
        const until = /^\d+$/.test(retryAfter) ? now + Number(retryAfter) * 1_000 : Date.parse(retryAfter);
        if (Number.isFinite(until) && until > now) properties.setProperty(COOLDOWN_KEY, String(until));
        return response;
      }
      if (!TRANSIENT_STATUSES.has(status) || attempt === MAX_ATTEMPTS) return response;
    }
    Utilities.sleep(attempt * 1_000);
  }
}

export function fetchGoogleForecast(properties: ScriptProperties, contact: string): Forecast {
  const cached = readCache(properties);
  const cachedForecast = cached && {
    issuedAtMs: cached.forecast.issued,
    readings: cached.forecast.readings.map(([timestamp, tempDegC]) => ({ timestamp, tempDegC })),
  };
  const now = Date.now();
  if (cached && cachedForecast && cached.expires > now) return cachedForecast;
  if (Number(properties.getProperty(COOLDOWN_KEY)) > now) {
    throw new ForecastRequestError("provider requested a wait");
  }

  const headers: Record<string, string> = { "User-Agent": `MedicFirstFridge/1.0 (${contact})`, Accept: "application/json" };
  if (cached?.lastModified) headers["If-Modified-Since"] = cached.lastModified;
  if (cached?.etag) headers["If-None-Match"] = cached.etag;

  const response = requestForecast(headers, properties);
  const status = response.getResponseCode();
  const header = responseHeader(response);
  let forecast: Forecast;
  if (status === 304 && cachedForecast) {
    forecast = cachedForecast;
  } else if (status === 200 || status === 203) {
    if (status === 203) console.warn("MET Norway returned HTTP 203. Check the API version.");
    try {
      forecast = parseForecast(JSON.parse(response.getContentText()));
    } catch {
      throw new ForecastRequestError("invalid forecast response");
    }
  } else {
    throw new ForecastRequestError(`HTTP ${status}`);
  }

  const cacheControl = header("cache-control");
  const expires = /\bno-cache\b/i.test(cacheControl) ? 0 : Date.parse(header("expires")) || 0;
  const compact = JSON.stringify({
    expires,
    lastModified: header("last-modified") || (status === 304 ? cached?.lastModified : ""),
    etag: header("etag") || (status === 304 ? cached?.etag : undefined),
    forecast: {
      issued: forecast.issuedAtMs,
      readings: forecast.readings
        .filter(({ timestamp }) => timestamp <= forecast.issuedAtMs + 48 * HOUR_MS)
        .map(({ timestamp, tempDegC }) => [timestamp, tempDegC]),
    },
  });
  // Only ASCII numeric data and provider validators are persisted. Leave room for header values.
  if (!/\bno-store\b/i.test(cacheControl) && compact.length <= 8_000) {
    properties.setProperty(CACHE_KEY, compact);
  } else {
    properties.deleteProperty(CACHE_KEY);
  }
  return forecast;
}
