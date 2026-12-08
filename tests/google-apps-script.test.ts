import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { DateTime } from "luxon";
import { beforeAll, expect, it, vi } from "vitest";
import { buildGoogleScript } from "../scripts/build-google.ts";
import { createClosingAdvisory } from "../src/create-closing-advisory.js";
import { getOvernightHours, HOUR_MS, MELBOURNE_ZONE } from "../src/overnight-window.js";
import { parseForecast } from "../src/weather/forecast-response.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/point-cook.json", import.meta.url), "utf8"));
const sender = "medicfirstfridge@gmail.com";
const recipient = "info@medicfirst.com.au";
const testRecipient = "test@example.com";
const weekday = "2026-12-08T17:07";
let source: string;

beforeAll(async () => { source = await buildGoogleScript(); });

function atMelbourne(iso: string) {
  return DateTime.fromISO(iso, { zone: MELBOURNE_ZONE }).toMillis();
}

function response(status: number, body: unknown = fixture, headers: Record<string, string> = {}) {
  return {
    getResponseCode: () => status,
    getAllHeaders: () => headers,
    getContentText: () => JSON.stringify(body),
  };
}

function runGoogle(initialTime = weekday) {
  let now = atMelbourne(initialTime);
  let account = sender;
  const properties = new Map<string, string>();
  const triggers: { getHandlerFunction(): string }[] = [];
  const fetch = vi.fn<(_url: string, _options: { headers: Record<string, string> }) => ReturnType<typeof response>>()
    .mockImplementation(() => response(200));
  const send = vi.fn();
  const logs = { log: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const sleep = vi.fn();
  const lock = { tryLock: vi.fn(() => true), waitLock: vi.fn(), releaseLock: vi.fn() };
  const createTrigger = vi.fn((name: string) => ({
    timeBased: () => ({ everyMinutes: (minutes: number) => ({
      create: () => {
        expect(minutes).toBe(5);
        triggers.push({ getHandlerFunction: () => name });
      },
    }) }),
  }));
  const services = {
    Date: new Proxy(Date, {
      construct(target, args) { return Reflect.construct(target, args.length ? args : [now]); },
      get(target, property, receiver) { return property === "now" ? () => now : Reflect.get(target, property, receiver); },
    }),
    Session: { getEffectiveUser: () => ({ getEmail: () => account }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (key: string) => properties.get(key) ?? null,
      setProperty: (key: string, value: string) => properties.set(key, value),
      deleteProperty: (key: string) => properties.delete(key),
    }) },
    LockService: { getScriptLock: () => lock },
    ScriptApp: { getProjectTriggers: () => triggers, newTrigger: createTrigger },
    UrlFetchApp: { fetch },
    MailApp: { sendEmail: send },
    Utilities: { sleep },
    console: logs,
  };
  const context = createContext(services, { codeGeneration: { strings: false, wasm: false } });
  runInContext(source, context);
  return {
    run: (handler: string) => runInContext(`${handler}();`, context),
    setTime: (iso: string) => { now = atMelbourne(iso); },
    setSender: (email: string) => { account = email; },
    fetch, send, properties, createTrigger, lock, logs, sleep,
  };
}

it.each([
  { time: weekday, peak: 25, missing: [], age: 1 },
  { time: "2026-06-10T17:07", peak: 26, missing: [], age: 1 },
  { time: "2026-04-04T15:07", peak: 26, missing: [9, 10, 13], age: 1 },
  { time: "2026-10-03T15:07", peak: 25, missing: [8, 9, 12], age: 1 },
  { time: weekday, peak: 26, missing: [], age: 13 },
])("sends the shared advisory for $time, $peak°C, gaps $missing and forecast age $age", async ({ time, peak, missing, age }) => {
  const now = atMelbourne(time);
  const hours = getOvernightHours(time.slice(0, 10));
  const payload = structuredClone(fixture);
  payload.properties.meta.updated_at = new Date(now - age * HOUR_MS).toISOString();
  payload.properties.timeseries = hours.flatMap((hour, index) => missing.includes(index) ? [] : [{
    time: new Date(hour).toISOString(),
    data: { instant: { details: { air_temperature: index === hours.length - 1 ? peak : 24 } } },
  }]);
  const script = runGoogle(time);
  script.fetch.mockReturnValue(response(200, payload));

  script.run("sendDailyFridgeAdvisory");

  const { subject, body } = await createClosingAdvisory(async () => parseForecast(payload), now);
  expect(script.send).toHaveBeenCalledExactlyOnceWith(recipient, subject, body, { name: "MedicFirst Fridge" });
  expect(script.fetch.mock.calls[0]?.[1].headers["User-Agent"]).toContain(sender);
});

it("installs exactly one trigger and guards the sender account", () => {
  const script = runGoogle();
  script.setSender("personal@example.com");
  expect(() => script.run("installDailyTrigger")).toThrow("Open and run this project as");
  expect(script.createTrigger).not.toHaveBeenCalled();
  script.setSender(sender);
  script.run("installDailyTrigger");
  script.run("installDailyTrigger");
  expect(script.createTrigger).toHaveBeenCalledExactlyOnceWith("sendDailyFridgeAdvisory");
});

it.each(["2026-12-08T15:07", "2026-12-08T17:06", "2026-12-08T17:55", "2026-12-12T17:07"])(
  "skips an off-schedule run at %s without touching Google services", time => {
    const script = runGoogle(time);
    script.run("sendDailyFridgeAdvisory");
    expect(script.lock.tryLock).not.toHaveBeenCalled();
    expect(script.fetch).not.toHaveBeenCalled();
    expect(script.send).not.toHaveBeenCalled();
  },
);

it("skips while another execution holds the lock and sends only once after it is released", () => {
  const script = runGoogle();
  script.lock.tryLock.mockReturnValueOnce(false);
  script.run("sendDailyFridgeAdvisory");
  expect(script.fetch).not.toHaveBeenCalled();
  script.run("sendDailyFridgeAdvisory");
  script.run("sendDailyFridgeAdvisory");
  script.setTime("2026-12-09T17:07");
  script.run("sendDailyFridgeAdvisory");
  expect(script.send).toHaveBeenCalledTimes(2);
  expect(script.properties.get("lastDeliveryAttemptDate")).toBe("2026-12-09");
});

it("keeps the delivery claim and releases the lock if MailApp throws", () => {
  const script = runGoogle();
  script.send.mockImplementationOnce(() => { throw new Error("MailApp unavailable"); });
  expect(() => script.run("sendDailyFridgeAdvisory")).toThrow("MailApp unavailable");
  expect(script.properties.get("lastDeliveryAttemptDate")).toBe("2026-12-08");
  expect(script.lock.releaseLock).toHaveBeenCalledOnce();
  script.run("sendDailyFridgeAdvisory");
  expect(script.send).toHaveBeenCalledOnce();
});

it("discards a slow forecast after the delivery deadline", () => {
  const script = runGoogle("2026-12-08T17:54");
  script.fetch.mockImplementation(() => {
    script.setTime("2026-12-08T17:55");
    return response(200);
  });
  expect(() => script.run("sendDailyFridgeAdvisory")).toThrow("Delivery window passed");
  expect(script.send).not.toHaveBeenCalled();
  expect(script.properties.has("lastDeliveryAttemptDate")).toBe(false);
});

it("blocks delivery if the claim cannot be saved", () => {
  const script = runGoogle();
  const save = script.properties.set.bind(script.properties);
  vi.spyOn(script.properties, "set").mockImplementation((key, value) => {
    if (key === "lastDeliveryAttemptDate") throw new Error("Storage unavailable");
    return save(key, value);
  });
  expect(() => script.run("sendDailyFridgeAdvisory")).toThrow("Storage unavailable");
  expect(script.send).not.toHaveBeenCalled();
  expect(script.lock.releaseLock).toHaveBeenCalledOnce();
});

it("keeps a late claim but does not send after the cutoff", () => {
  const script = runGoogle("2026-12-08T17:54");
  const save = script.properties.set.bind(script.properties);
  vi.spyOn(script.properties, "set").mockImplementation((key, value) => {
    if (key === "lastDeliveryAttemptDate") script.setTime("2026-12-08T17:55");
    return save(key, value);
  });
  expect(() => script.run("sendDailyFridgeAdvisory")).toThrow("Delivery window passed after claiming");
  expect(script.properties.get("lastDeliveryAttemptDate")).toBe("2026-12-08");
  expect(script.send).not.toHaveBeenCalled();
});

it("reuses a fresh cache then revalidates it with the provider's validators", () => {
  const script = runGoogle();
  const lastModified = "Tue, 08 Dec 2026 05:20:51 GMT";
  const etag = '"fixture"';
  script.fetch.mockReturnValueOnce(response(200, fixture, {
    Expires: new Date(atMelbourne("2026-12-08T17:15")).toUTCString(), "Last-Modified": lastModified, ETag: etag,
  }));
  script.run("previewLiveAdvisory");
  script.run("previewLiveAdvisory");
  expect(script.fetch).toHaveBeenCalledOnce();
  script.setTime("2026-12-08T17:16");
  script.fetch.mockReturnValueOnce(response(304, null));
  script.run("sendDailyFridgeAdvisory");
  expect(script.fetch.mock.calls[1]?.[1].headers).toMatchObject({ "If-Modified-Since": lastModified, "If-None-Match": etag });
  expect(script.send.mock.calls[0]?.[1]).toContain("leave OFF");
});

it("retries transient requests up to three times and uses the shared fallback for a provider error", async () => {
  const script = runGoogle();
  script.fetch.mockImplementationOnce(() => { throw new Error("URL and potentially private request details"); });
  script.fetch.mockReturnValue(response(503));
  script.run("sendDailyFridgeAdvisory");
  expect(script.fetch).toHaveBeenCalledTimes(3);
  expect(script.sleep.mock.calls).toEqual([[1000], [2000]]);
  expect(script.logs.error).toHaveBeenCalledExactlyOnceWith("MET Norway forecast: HTTP 503");
  const { subject, body } = await createClosingAdvisory(async () => { throw new Error("provider"); }, atMelbourne(weekday));
  expect(script.send).toHaveBeenCalledExactlyOnceWith(recipient, subject, body, { name: "MedicFirst Fridge" });
});

it("does not use expired cache after a failed refresh and honours Retry-After across runs", () => {
  const script = runGoogle();
  script.properties.set("forecastCache", JSON.stringify({
    expires: atMelbourne("2026-12-08T17:06"),
    lastModified: "Tue, 08 Dec 2026 05:20:51 GMT",
    forecast: { issued: atMelbourne("2026-12-08T16:00"), readings: [[atMelbourne("2026-12-08T18:00"), 99]] },
  }));
  script.fetch.mockReturnValue(response(429, null, { "Retry-After": "120" }));
  expect(() => script.run("previewLiveAdvisory")).toThrow("HTTP 429");
  script.run("sendDailyFridgeAdvisory");
  expect(script.fetch).toHaveBeenCalledOnce();
  expect(script.sleep).not.toHaveBeenCalled();
  expect(script.send.mock.calls[0]?.[1]).toContain("manual check");
  script.setTime("2026-12-08T17:10");
  script.fetch.mockReturnValue(response(200));
  script.run("previewLiveAdvisory");
  expect(script.fetch).toHaveBeenCalledTimes(2);
});

it("rejects invalid provider data in preview and uses the canonical fallback in the daily email", () => {
  const script = runGoogle();
  const invalid = structuredClone(fixture);
  invalid.properties.meta.units.air_temperature = "fahrenheit";
  script.fetch.mockReturnValue(response(200, invalid));
  expect(() => script.run("previewLiveAdvisory")).toThrow("invalid forecast response");
  expect(script.properties.has("forecastCache")).toBe(false);
  script.run("sendDailyFridgeAdvisory");
  expect(script.send.mock.calls[0]?.[2]).toContain("The outdoor forecast could not be retrieved or validated.");
});

it("previews without sending and requires a test recipient for a manual send", () => {
  const script = runGoogle();
  script.run("previewLiveAdvisory");
  expect(script.logs.log).toHaveBeenCalledWith(expect.stringContaining("Forecast retrieved."));
  expect(script.send).not.toHaveBeenCalled();
  expect(() => script.run("sendTestEmail")).toThrow("Set TEST_RECIPIENT");
  script.properties.set("TEST_RECIPIENT", testRecipient);
  script.run("sendTestEmail");
  expect(script.send).toHaveBeenCalledExactlyOnceWith(testRecipient, expect.stringContaining("leave OFF"), expect.any(String), { name: "MedicFirst Fridge" });
  expect(script.properties.has("lastDeliveryAttemptDate")).toBe(false);
});
