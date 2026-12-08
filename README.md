# VaxOnVaxOff

At closing, reception gets one email about the fridge-room AC. It uses MET Norway’s hourly **outdoor** forecast for Point Cook. Continue the clinic’s room checks, fridge monitoring and alarm procedure. The 25°C rule has yet to be validated against paired clinic readings and AC status.

| Email | What reception sees |
|---|---|
| ON | Leave the AC on until reopening. The forecast exceeds 25°C. |
| OFF | Leave it off if room and fridge checks are normal. Every hourly reading is at or below 25°C. |
| ON with gaps | The outdoor forecast reaches, for example, 31°C at 7 pm. The email lists the unavailable hours. |
| Manual check | Check the room and fridge and contact the closing lead. The email explains the uncertainty. |

The window includes closing (6 pm weekdays, 4 pm weekends) and the configured 8 am opening the next day, Melbourne time. Both occurrences of a repeated daylight-saving hour count. There are no holiday overrides. Identical readings count once, conflicting readings leave a gap. One sound reading above 25°C supports ON. Even one missing hour can hide a crossing on an otherwise cool night. No clinic fallback for that case has been supplied. The weather client uses the provider’s HTTP cache, rejects unvalidated stale responses and checks coordinates, Celsius units and a maximum issue age of 12 hours. Transient request failures get up to three attempts.

## Preview and checks

Use Node 24 and pnpm 12.26.0. Preview only prints the subject and body.

```sh
pnpm install --frozen-lockfile
pnpm preview --fixture hot       # also boundary, partial and missing
MET_NO_CONTACT=https://github.com/anshshahah/VaxOnVaxOff pnpm preview --live
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

The automated tests were created with AI assistance. The recorded fixture contains the first 17 unchanged records from the [Point Cook response](https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=-37.9113&lon=144.7712), issued 8 December 2026 at 4:20:51 pm AEDT. Weather data © MET Norway, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Outlook delivery

1. Build the Azure Functions v4 app with Node 24. Set the Function App’s `MET_NO_CONTACT` to a monitored contact or project URL. Configure host storage and the Node worker for your hosting plan. Deploy the root `host.json`, `package.json`, compiled `dist/` and installed runtime dependencies together. The function-key-protected GET endpoint is `/api/closingAdvisory`. It generates the same email as live preview. For a local smoke test use Azure Functions Core Tools v4, set `FUNCTIONS_WORKER_RUNTIME=node`, then run `pnpm start`.
2. In Azure, authorise an **Office 365 Outlook** API connection as the sending mailbox. In the Function’s storage account create a private blob container for daily delivery claims. In the Azure portal’s **Deploy a custom template**, load [deploy/outlook.json](deploy/outlook.json). Use the same region and resource group as the Outlook connection.
3. Enter `workflowName`, `functionUrl` (HTTPS endpoint without a key), `functionKey` (secure parameter), `officeConnectionName`, `claimContainerUrl` (HTTPS container URL without SAS or trailing slash), `recipient` (designated test inbox) and `startTime` (future Melbourne local ISO time without a UTC suffix). The template deploys **disabled**. Grant the workflow’s system-assigned identity **Storage Blob Data Contributor** on the claims container.
4. To verify delivery, enable the test workflow for the next scheduled slot. It requests the advisory at **5:07 pm weekdays and 3:07 pm weekends**, 53 minutes before closing. Check run history, sender, receipt time and line breaks in the test inbox, then disable it. For production, use the monitored reception address and a separate claims container. Confirm opening hours, closures, the closing lead and the procedure for a missing email with the clinic before enabling.
5. If no email arrives, follow the clinic’s manual closing procedure. Open **Logic App → Runs history**. Check the local slot, Function response, date claim and **Send_Outlook**. A weather failure returns a manual-check email. A failed or malformed Function response uses a fixed manual-check email. A storage failure blocks delivery. A daily conditional blob write allows only one send attempt, including concurrent runs. A late run skips or fails its time guard. An Outlook failure or timeout can leave reception without a message. Check run history, Sent Items and the recipient before any manual resend. The claim remains after failure to prevent duplicate sends. Actual inbox arrival time depends on Outlook.
