# TikTok analytics: reliable and honest (2026-12-27)

## Why the numbers stopped for 22 days

Read from the production logs on 2026-12-27: the sync job runs every 10 minutes and works. For five connections, on every
run, TikTok refuses to renew the token (`invalid_grant`, "Refresh token is invalid or expired"), and both reads then fail
with `access_token_invalid`. Likely cause, not proven: the production TikTok keys were swapped for sandbox keys around
2026-12-05 to 12-10, and tokens belong to the key that made them. Only the account's owner can mend it, by reconnecting.
Reconnect, not Disconnect: disconnecting deletes the measured history.

SOCIA hid it. A refused renewal was only counted, the dead token was used again, Settings said "Connected", and the page
said nothing. The pictures broke for the same reason: TikTok's picture links are signed, last hours, and are only replaced
by a sync.

## Steps

- [x] Tell a refused renewal from a passing fault; stop calling TikTok with a dead token; read the row again in case
      another run renewed it; retry and log a renewed token that didn't save.
- [x] A refusal is recorded on the connection (`refresh_expires_at` set to that moment), so Settings, Analytics and the bell
      agree at once. Two renewals at the same time share one answer or wait for the other to be saved.
- [x] `lib/tiktokFreshness.ts`: fresh, late, reconnect or paused by the plan, from the columns already there. No SQL.
- [x] The job reads working accounts first, longest unread first, three at a time; ended connections once an hour.
- [x] One bell notice per ended connection. Settings shows Reconnect.
- [x] Analytics: last update, next update, Update now (`/api/sync/tiktok`), and why it stopped with Reconnect.
- [x] Placeholder for a dead picture. New pictures come with the next sync that works.
- [x] 40 newest videos, not 20. Typical and average figures stay on the last 20.
- [x] Missing daily chart explains itself: first days, no measured days in this period, or stopped.
- [x] Old follower counts carry their date on Home, Manager and All platforms.

## Not verified

- A real reconnect and the first sync after it (needs the account's owner).
- The second page of videos against TikTok itself (tested with stand-in answers).
