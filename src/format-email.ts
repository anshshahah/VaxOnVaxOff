import type { Advisory } from "./advisory.js";
import { getOvernightHours, melbourneTime } from "./overnight-window.js";

export type ClosingEmail = {
  subject: string;
  body: string;
};

function formatLocalTime(timestamp: number): string {
  return melbourneTime(timestamp)
    .setLocale("en-AU")
    .toFormat("ccc d LLL, h:mm a ZZZZ");
}

export function formatEmail(
  advisory: Advisory,
  closingDate: string,
  source = "Source: MET Norway (https://api.met.no/)",
): ClosingEmail {
  const hours = getOvernightHours(closingDate);
  const window = `Forecast window: ${formatLocalTime(hours[0]!)} to ${formatLocalTime(hours[hours.length - 1]!)}.`;
  const missing = advisory.missing?.map(({ startMs, endMs }) =>
    startMs === endMs ? formatLocalTime(startMs) : `${formatLocalTime(startMs)} to ${formatLocalTime(endMs)}`,
  );
  const gap = missing?.length ? `Temperature forecast unavailable for: ${missing.join("; ")}.` : "";
  const greeting = "Hello friends,";

  if (advisory.action === "MANUAL_CHECK") {
    return {
      subject: "Nurse room aircon - manual check required lol",
      body: [
        greeting,
        "Check the nurses room and fridge before leaving to decide if aircon should be on or off and send me the error below on imsg or whatsapp pls.",
        "The temperature around the vaccination fridge should be less than 25 degrees overnight so you can decide.",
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
    subject: leaveOn ? "Nurse room aircon — leave ON" : "Nurse room aircon — leave OFF",
    body: [
      greeting,
      leaveOn
        ? "Pls leave the nurses room aircon ON until tomorrow morning."
        : "Pls leave the nurses room aircon OFF overnight.",
      `The forecast predicts a high of ${advisory.peakC}°C at ${formatLocalTime(advisory.peakAtMs)}.`,
      "And the temperature around the vaccination fridge should be less than 25 degrees.",
      gap,
      window,
      source,
      "Love, Ansh",
      "#VaxOnVaxOff",
    ].filter(Boolean).join("\n\n"),
  };
}
