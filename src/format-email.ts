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
  source = "Source: MET Norway (https://api.met.no/)",
): ClosingEmail {
  const hours = getOvernightHours(closingDate);
  const window = `Forecast window: ${formatLocalTime(hours[0]!)} to ${formatLocalTime(hours.at(-1)!)}.`;
  const missing = advisory.missing?.map(({ startMs, endMs }) =>
    startMs === endMs ? formatLocalTime(startMs) : `${formatLocalTime(startMs)} to ${formatLocalTime(endMs)}`,
  );
  const gap = missing?.length ? `Temperature forecast unavailable for: ${missing.join("; ")}.` : "";

  if (advisory.action === "MANUAL_CHECK") {
    return {
      subject: "Fridge room AC tonight - manual check required lol",
      body: [
        "Check the room and fridge before leaving to decide if AC should be on or off and msg me on imsg or whatapp pls.",
        advisory.reason,
        gap,
        window,
        source,
        "Love, Ansh",
        "#VaxOnVaxOff",
      ].filter(Boolean).join("\n\n"),
    };
  }

  const leaveOn = advisory.action === "AC_ON";

  return {
    subject: leaveOn ? "Fridge room AC tonight — leave ON" : "Fridge room AC tonight — leave OFF",
    body: [
      leaveOn
        ? "Leave the fridge room AC on until tomorrow morning."
        : "Leave the fridge room AC off overnight if everythings normal",
      gap
        ? `The forecast predicts a high of ${advisory.peakC}°C at ${formatLocalTime(advisory.peakAtMs)}.`
        : `The forecast predicts a high of ${advisory.peakC}°C at ${formatLocalTime(advisory.peakAtMs)}.`,
      gap,
      window,
      source,
      "Love, Ansh",
      "#VaxOnVaxOff",
    ].filter(Boolean).join("\n\n"),
  };
}
