# Analytics: what needs outside approval (2026-12-12)

Only what changes which numbers SOCIA can show. Everything else analytics shows today needs nothing more.

| Platform | Needs approval? | What it would unlock |
| --- | --- | --- |
| TikTok | **Yes.** A separate TikTok for Business developer app (portal: business-api.tiktok.com) with organic account insights (`/business/get/`, `/business/video/list/`), TikTok's app review, and each customer connecting a TikTok Business account through that app. The exact scope names weren't readable from here: take them from the portal. | Platform-reported daily account and video metrics (labelled "Platform-reported"). Third-party sources say about 1 to 2 days of lag, not confirmed from TikTok. Today TikTok only gives lifetime totals, so daily views are measured by SOCIA (labelled "Measured by SOCIA"). |
| Meta (Instagram, Facebook) | **No** for analytics. Instagram review approved 2026-11-01, Facebook 2026-11-26. | Facebook Page views and new follows need the `read_insights` permission on each connected Page; the Facebook panel says when a Page hasn't granted it. |
| Google (YouTube) | **No.** All scopes verified 2026-10-31. | Nothing further. |

Not an approval, but a decision: daily TikTok likes, comments and shares (SOCIA-measured) need new columns in `platform_snapshots` (SQL you run). Not written.
