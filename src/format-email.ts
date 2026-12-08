import { DateTime } from "luxon";
import { Advisory } from "./advisory";
import { getOvernightHours } from "./overnight-window";

const MELBOURNE_ZONE = "Australia/Melbourne";

export type ClosingEmail = {
  subject: string;
  body: string;
};

function formatLocalTime(timestamp: number): string {
  return DateTime.fromMillis(timestamp, { zone: MELBOURNE_ZONE }).setLocale('en-AU').toFormat("cccc d LLL, h:mm a");
}

export function formatEmail(
  advisory: Advisory,
  closingDate: string,
): ClosingEmail {
  const hours = getOvernightHours(closingDate);
  const start = formatLocalTime(hours[0]!);
  const end = formatLocalTime(hours[hours.length - 1]!);
  const windowLine = `Forecast window: ${start} to ${end}.`;

  if (advisory.action === "MANUAL_CHECK") {
    return {
      subject: "Fridge-room AC tonight — not sure lol",
      body: [
        "Check the room and fridge before leaving. The code ain't work - message Ansh.",
        `Reason: ${advisory.reason}`,
        windowLine,
      ].join("\n\n"),
    };
  }

  const leaveOn = advisory.action === "AC_ON";

  return {
    subject: leaveOn
      ? "Fridge-room AC tonight — leave ON"
      : "Fridge-room AC tonight — leave OFF",

    body: [
      leaveOn
        ? "Leave the fridge-room AC on overnight"
        : "Leave the fridge-room AC off",

      `The predicted max temp before opening tomorrow is ${advisory.peakC}°C at ${formatLocalTime(advisory.peakAtMs)}.`,
      windowLine,
      "Please text me on imsg or whatsapp if theres any issues.",
      "Love, Ansh",
      "#VaxOnVaxOff"
    ].join("\n\n"),
  };
}