import { DateTime } from "luxon";
import type { Advisory } from "./advisory.js";
import { getOvernightHours, MELBOURNE_ZONE } from "./overnight-window.js";

export type ClosingEmail = {
  subject: string;
  body: string;
};

function formatLocalTime(timestamp: number): string {
  return DateTime.fromMillis(timestamp, { zone: MELBOURNE_ZONE })
    .setLocale("en-AU")
    .toFormat("ccc d LLL, h:mm a ZZZZ");
}

export function formatEmail(
  advisory: Advisory,
  closingDate: string,
  source = "Outdoor forecast: MET Norway (https://api.met.no/), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).",
): ClosingEmail {
  const hours = getOvernightHours(closingDate);
  const window = `Forecast window: ${formatLocalTime(hours[0]!)} to ${formatLocalTime(hours.at(-1)!)}.`;
  const missing = advisory.missing?.map(({ startMs, endMs }) =>
    startMs === endMs ? formatLocalTime(startMs) : `${formatLocalTime(startMs)} to ${formatLocalTime(endMs)}`,
  );
  const gap = missing?.length ? `Outdoor forecast unavailable for: ${missing.join("; ")}.` : "";

  if (advisory.action === "MANUAL_CHECK") {
    return {
      subject: "Fridge-room AC tonight — manual check",
      body: [
        "Check the room and fridge before leaving. Contact the clinic’s designated closing lead about the AC setting.",
        advisory.reason,
        gap,
        window,
        source,
      ].filter(Boolean).join("\n\n"),
    };
  }

  const leaveOn = advisory.action === "AC_ON";

  return {
    subject: leaveOn ? "Fridge-room AC tonight — leave ON" : "Fridge-room AC tonight — leave OFF",
    body: [
      leaveOn
        ? "Leave the fridge-room AC on until the clinic reopens."
        : "Leave the fridge-room AC off until the clinic reopens if the room and fridge checks are normal.",
      gap
        ? `The outdoor forecast reaches ${advisory.peakC}°C at ${formatLocalTime(advisory.peakAtMs)}.`
        : `Highest hourly outdoor forecast: ${advisory.peakC}°C at ${formatLocalTime(advisory.peakAtMs)}.`,
      gap,
      window,
      source,
    ].filter(Boolean).join("\n\n"),
  };
}
