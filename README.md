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
