import { emailForForecast, emailForUnavailableForecast } from "../closing-email.js";
import type { ClosingEmail } from "../format-email.js";
import { closingHour, melbourneTime } from "../overnight-window.js";
import { ForecastRequestError } from "../weather/forecast-response.js";
import { fetchGoogleForecast } from "./weather.js";

const SENDER = "medicfirstfridge@gmail.com";
const RECIPIENT = "info@medicfirst.com.au";
const LAST_ATTEMPT = "lastDeliveryAttemptDate";
const SCHEDULED_FUNCTION = "sendDailyFridgeAdvisory";
const FIRST_MINUTE = 7;
const CUTOFF_MINUTE = 55;

function assertSender() {
  if (Session.getEffectiveUser().getEmail().toLowerCase() !== SENDER) {
    throw new Error(`Open and run this project as ${SENDER}.`);
  }
}

function deliveryDate(nowMs: number): string | null {
  const local = melbourneTime(nowMs);
  if (local.hour !== closingHour(local) - 1 || local.minute < FIRST_MINUTE || local.minute >= CUTOFF_MINUTE) return null;
  return local.toISODate();
}

function liveEmail(properties: ScriptProperties, closingDate: string, allowFallback: boolean): ClosingEmail {
  let forecast;
  try {
    forecast = fetchGoogleForecast(properties, SENDER);
  } catch (error) {
    const reason = error instanceof ForecastRequestError ? error.message : "Forecast request unavailable.";
    if (!allowFallback) throw new Error(reason);
    console.error(reason);
    return emailForUnavailableForecast(closingDate);
  }
  return emailForForecast(closingDate, forecast, Date.now());
}

function sendEmail(recipient: string, email: ClosingEmail) {
  MailApp.sendEmail(recipient, email.subject, email.body, { name: "MedicFirst Fridge" });
}

function withScriptLock(action: (properties: ScriptProperties) => void) {
  assertSender();
  const lock = LockService.getScriptLock();
  lock.waitLock(10_000);
  try {
    action(PropertiesService.getScriptProperties());
  } finally {
    lock.releaseLock();
  }
}

export function sendTestEmail() {
  withScriptLock(properties => {
    const recipient = properties.getProperty("TEST_RECIPIENT")?.trim();
    if (!recipient || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(recipient)) {
      throw new Error("Set TEST_RECIPIENT to one test email address in Project Settings → Script properties.");
    }
    const email = liveEmail(properties, melbourneTime(Date.now()).toISODate()!, true);
    sendEmail(recipient, email);
    console.log(`Test advisory submitted to MailApp: ${email.subject}`);
  });
}

export function previewLiveAdvisory() {
  withScriptLock(properties => {
    const email = liveEmail(properties, melbourneTime(Date.now()).toISODate()!, false);
    console.log(`Forecast retrieved.\n${email.subject}\n\n${email.body}`);
  });
}

export function installDailyTrigger() {
  withScriptLock(() => {
    if (ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === SCHEDULED_FUNCTION)) {
      console.log("The daily advisory trigger already exists.");
      return;
    }
    ScriptApp.newTrigger(SCHEDULED_FUNCTION).timeBased().everyMinutes(5).create();
    console.log("Daily advisory trigger installed.");
  });
}

export function sendDailyFridgeAdvisory() {
  const date = deliveryDate(Date.now());
  if (!date) return;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1_000)) return;
  try {
    assertSender();
    const properties = PropertiesService.getScriptProperties();
    if (properties.getProperty(LAST_ATTEMPT) === date) return;

    const email = liveEmail(properties, date, true);
    if (deliveryDate(Date.now()) !== date) throw new Error(`Delivery window passed for ${date}. Check reception's inbox.`);

    // An ambiguous MailApp error must not cause a second email to be sent.
    properties.setProperty(LAST_ATTEMPT, date);
    if (deliveryDate(Date.now()) !== date) throw new Error(`Delivery window passed after claiming ${date}.`);
    sendEmail(RECIPIENT, email);
    console.log(`Advisory submitted to MailApp for ${date}: ${email.subject}`);
  } finally {
    lock.releaseLock();
  }
}
