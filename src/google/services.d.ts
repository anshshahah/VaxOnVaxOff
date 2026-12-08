// Minimal declarations for the Apps Script services this entry point uses.
interface ScriptProperties {
  getProperty(key: string): string | null;
  setProperty(key: string, value: string): void;
  deleteProperty(key: string): void;
}

declare const PropertiesService: { getScriptProperties(): ScriptProperties };
declare const Session: { getEffectiveUser(): { getEmail(): string } };
declare const MailApp: { sendEmail(to: string, subject: string, body: string, options: { name: string }): void };
declare const LockService: {
  getScriptLock(): { tryLock(ms: number): boolean; waitLock(ms: number): void; releaseLock(): void };
};
declare const ScriptApp: {
  getProjectTriggers(): { getHandlerFunction(): string }[];
  newTrigger(handler: string): { timeBased(): { everyMinutes(minutes: number): { create(): void } } };
};
declare const Utilities: { sleep(ms: number): void };

interface AppsScriptHttpResponse {
  getResponseCode(): number;
  getAllHeaders(): Record<string, string | number | string[]>;
  getContentText(): string;
}

declare const UrlFetchApp: {
  fetch(url: string, options: { headers: Record<string, string>; muteHttpExceptions: boolean; timeoutSeconds: number }): AppsScriptHttpResponse;
};
