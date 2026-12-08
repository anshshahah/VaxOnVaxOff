import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fetchForecast } from "../src/weather/met-norway.js";
import type fetch from "make-fetch-happen";

const payload = JSON.parse(readFileSync(new URL("./fixtures/point-cook.json", import.meta.url), "utf8"));
const success = {ok:true, headers:new Headers(), json:async () => payload};
afterEach(() => vi.unstubAllEnvs());
it.each(["timeout", "HTTP 503", "stale cache"])("recovers from %s", async kind => {
  vi.stubEnv("MET_NO_CONTACT","maintainer@example.org");
  const request = vi.fn();
  if (kind === "timeout") request.mockRejectedValueOnce({type:"request-timeout"});
  if (kind === "HTTP 503") request.mockResolvedValueOnce({ok:false,status:503,headers:new Headers()});
  if (kind === "stale cache") request.mockResolvedValueOnce({...success,headers:new Headers({"x-local-cache-status":"stale"})});
  request.mockResolvedValue(success);
  expect((await fetchForecast(request as unknown as typeof fetch, vi.fn())).readings).toHaveLength(17);
  expect(request).toHaveBeenCalledTimes(2);
});
it("bounds retries", async () => {
  vi.stubEnv("MET_NO_CONTACT","maintainer@example.org");
  const request = vi.fn().mockRejectedValue({code:"ECONNRESET"});
  await expect(fetchForecast(request as unknown as typeof fetch, vi.fn())).rejects.toThrow("temporary network failure");
  expect(request).toHaveBeenCalledTimes(3);
});
it("revalidates an inadequate cache hit before falling back", async () => {
  vi.stubEnv("MET_NO_CONTACT","maintainer@example.org");
  const incomplete = structuredClone(payload);
  incomplete.properties.timeseries = [];
  const request = vi.fn().mockResolvedValueOnce({
    ...success, headers:new Headers({"x-local-cache-status":"hit"}), json:async () => incomplete,
  }).mockResolvedValueOnce(success);
  const forecast = await fetchForecast(request as unknown as typeof fetch, vi.fn(), f => f.readings.length > 0);
  expect(request.mock.calls[1]?.[1].cache).toBe("no-cache");
  expect(forecast.readings).toHaveLength(17);
});
