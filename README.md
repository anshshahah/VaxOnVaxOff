# VaxOnVaxOff

At closing, reception gets one email about the fridge-room AC. It uses MET Norway’s hourly **outdoor** forecast for Point Cook. Continue the clinic’s room checks, fridge monitoring and alarm procedure. The 25°C rule has yet to be validated against paired clinic readings and AC status.

| Email | What reception sees |
|---|---|
| ON | Leave the AC on until reopening. The forecast exceeds 25°C. |
| OFF | Leave it off if room and fridge checks are normal. Every hourly reading is at or below 25°C. |
| ON with gaps | The outdoor forecast reaches, for example, 31°C at 7 pm. The email lists the unavailable hours. |
| Manual check | Check the room and fridge and contact the closing lead. The email explains the uncertainty. |

The window includes closing (6 pm weekdays, 4 pm weekends) and the configured 8 am opening the next day, Melbourne time. Both occurrences of a repeated daylight-saving hour count. There are no holiday overrides. Identical readings count once, conflicting readings leave a gap. One sound reading above 25°C supports ON. Even one missing hour can hide a crossing on an otherwise cool night. No clinic fallback for that case has been supplied. The weather client uses the provider’s HTTP cache, rejects unvalidated stale responses and checks coordinates, Celsius units and a maximum issue age of 12 hours. Transient request failures get up to three attempts.

## Run the daily Google email

The clinic account `medicfirstfridge@gmail.com` owns the project and its time-driven trigger. The scheduled email goes to `info@medicfirst.com.au`. Google runs the saved project with the clinic Mac switched off. The production path uses the consumer Apps Script quota and MET Norway's free API. [Google quotas](https://developers.google.com/apps-script/guides/services/quotas) · [MET Norway terms](https://docs.api.met.no/doc/TermsOfService.html)

### Build on the Mac

Use Node.js 24.2 or newer in the 24.x series and pnpm 12.26.0. Open Terminal in this repository.

```sh
pnpm install --frozen-lockfile
pnpm check
pbcopy < deploy/google-apps-script.gs
```

The check type-checks and lints the sources, runs the offline tests, builds the Node service, and writes the Google script. The generated file contains its dependencies. A clean checkout can reproduce it with `pnpm build:google`.

### Install or update the Google project

1. Sign in as **medicfirstfridge@gmail.com** and open **MedicFirst Fridge Advisory** in [Apps Script](https://script.google.com/). For a first installation, choose **New project** and give it that name. Use one production project. Each project has its own trigger and daily delivery record.
2. If upgrading, save a copy of the current live script for rollback. Paste the generated file into **Editor → Code.gs**, replacing the complete contents, and save. The four existing editor functions and the daily claim property retain their names.
3. In **Project Settings**, select the **Australia/Melbourne** time zone and V8 runtime. For this standalone project, enable **Show appsscript.json manifest file in editor** and copy [deploy/appsscript.json](deploy/appsscript.json) into that file. If the existing project has other integrations, merge its settings. Save.
4. Under **Project Settings → Script properties**, add `TEST_RECIPIENT` with a single inbox you can check. Previous edits to the recipient inside Code.gs are replaced by the build. The test uses this property and the scheduled function always uses the production recipient.
5. In **Editor**, select **previewLiveAdvisory → Run**. Authorise the project as the clinic Gmail account. Check the execution log for the live subject, body and Melbourne forecast window. A weather access error here gives you a diagnostic before turning on the schedule.
6. Run **sendTestEmail** and confirm the message and sender in the test inbox. This sends the actual advisory wording, including the manual-check fallback when appropriate. It leaves today's scheduled delivery available.
7. Run **installDailyTrigger**. In **Triggers** confirm one time-driven entry for **sendDailyFridgeAdvisory**. Running the installer again recognises the existing trigger. With an existing production trigger, saving an update makes it available on the next run.
8. Verify the first scheduled email in the reception inbox. In **Executions**, the sending run logs **Advisory submitted to MailApp**. Most five-minute runs finish without sending. Google execution timing and inbox arrival can vary. [Installable trigger behaviour and failure notices](https://developers.google.com/apps-script/guides/triggers/installable)

### Schedule and support

| Melbourne day | Eligible send window | Close | Reopen |
|---|---|---|---|
| Monday–Friday | 5:07 pm to before 5:55 pm | 6 pm | Next day at 8 am |
| Saturday–Sunday | 3:07 pm to before 3:55 pm | 4 pm | Next day at 8 am |

The trigger checks every five minutes and attempts delivery on the first eligible run. A script lock serialises delivery and a persistent date claim is written before the send. Overlapping runs and retries see the claim. A send that times out can leave a claim even when the inbox is empty. The script also checks the deadline again after fetching the forecast.

- **Missing email or manual check.** Follow the clinic's manual closing procedure. Check **Executions**, the Gmail account's trigger failure notifications, the reception inbox and junk/quarantine before considering a manual resend. A successful execution outside the delivery window is expected. A skipped window has no automatic catch-up.
- **Ownership.** Keep recovery details and access to the sender account current. Have a clinic contact monitor its failure notifications. If Google requests authorisation again, run **previewLiveAdvisory** as the owner and review the requested permissions.
- **Pause and resume.** Delete this project's **sendDailyFridgeAdvisory** trigger in **Triggers** to pause. Run **installDailyTrigger** to resume.
- **Change or roll back.** Edit the TypeScript sources, run `pnpm check`, paste the rebuilt script into the same project, then repeat the preview and test. To roll back, paste a previously saved working build or rebuild a known-good source revision. Keep the existing script properties when rolling back.

## Editing and testing

| Change | Source |
|---|---|
| Temperature threshold, coverage or conflict rules | [src/advisory.ts](src/advisory.ts) |
| Opening and closing hours, Melbourne calendar | [src/overnight-window.ts](src/overnight-window.ts) |
| Reception subject and body | [src/format-email.ts](src/format-email.ts) |
| MET Norway location and response validation | [src/weather/forecast-response.ts](src/weather/forecast-response.ts) |
| Google scheduling, account, recipient and sending | [src/google/main.ts](src/google/main.ts) |
| Google HTTP requests, caching and retries | [src/google/weather.ts](src/google/weather.ts) |
| Generated artifact and editor entry points | [scripts/build-google.ts](scripts/build-google.ts) |

```sh
pnpm preview --fixture hot     # also boundary, partial and missing
MET_NO_CONTACT=medicfirstfridge@gmail.com pnpm preview --live
pnpm test
pnpm build:google
```

Preview prints the subject and body. The Google integration suite builds the production bundle and calls its public functions in a local JavaScript VM with simulated Google services. It exercises delivery windows, daylight saving, locking, retries, HTTP revalidation, failure handling, and the test recipient. The preview and inbox checks above cover the actual Google runtime, authorisation, weather access, and mail delivery. Legacy Outlook contract tests run in checkouts that include their deployment template.

The recorded test fixture contains the first 17 unchanged records from the [Point Cook response](https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=-37.9111&lon=144.7709), issued 8 December 2026 at 4:20:51 pm AEDT. Weather data © MET Norway, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
