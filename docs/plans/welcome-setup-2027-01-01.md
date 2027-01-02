# Welcome: SOCIA gets ready for your business (2027-01-01)

Noah's brief (2027-01-01): replace the welcome film after the first payment with "SOCIA: Personalising Your
Intelligence". A black screen, the SOCIA mark, "Welcome to SOCIA." A sphere that brightens as setup runs, the
business's name near the end, "Your SOCIA is ready.", then Enter SOCIA onto Home. His rule: a step shows done
only when the real work behind it has finished; an honest waiting state when work is slow; never a longer wait
than needed.

His answers (2027-01-01):
- The two steps with nothing behind them get real work (below), not dropped.
- It plays at trial start too, not only once the plan is paid in full.
- An upgrade starts a full niche scan when the last one was the small one (real cost on each such upgrade).

## The steps and what each one checks

| Step shown | Done when (saved result) | Started by |
|---|---|---|
| Connecting your social presence | a connected account with a finished sync | already at connect; "No account connected yet" otherwise |
| Understanding your brand identity | the brand read (`brand_detail.growth.understanding`) or a strategy | already in onboarding |
| Analysing your existing content | findings from their own posts (`intelligence_jobs` insights) | already in onboarding; the welcome starts it if missing (no AI) |
| Researching your industry and trends | the niche scan job finished (`intelligence_jobs`, real counts) | already on connect; an upgrade from the small scan starts a full one |
| Learning your content preferences | `brand_detail.preferences` written (NEW) | the welcome: from their own posts and their onboarding answers, no AI |
| Personalising your AI Manager | the Manager's first note in its thread (NEW) | the welcome: one model call, grounded in the saved brand data |
| Preparing your content workspace | the first weekly plan exists | already after the strategy step |

## Steps

1. [x] **Setup state** `lib/welcomeSetup.ts` + `GET /api/welcome/setup`: each step's real state from saved data
   (done, running with real counts where they exist, not started, not possible and why). Read only. Tests.
2. [x] **Start what's missing** `POST /api/welcome/setup`, idempotent, once per brand: insights if none, a full
   scan when the last was small and the plan allows full, preferences, Manager note. Spend guards apply.
3. [x] **Content preferences** `lib/preferences.ts`: what works on their own posts (format, length, time, by
   their own medians; nothing when too few posts) plus what they told SOCIA, each labelled by source.
   `brandContext` prints it as SOCIA's reading, never as the customer's words. Tests.
4. [x] **Manager first note**: one grounded model call writes the Manager's opening note (what SOCIA learned,
   what it will do first), saved in the Manager thread as a note. Says only what the saved data shows.
5. [x] **Due at trial start**: `lib/welcome.ts` counts `trialing` as the first checkout. Plays once either way.
6. [x] **The screen** `components/welcome/WelcomeSetup.tsx` replaces `WelcomeFilm.tsx`: black, white type, the
   Manager's sphere (exception 18.1 extended by Noah's brief), steps polled from step 1, the name (brand name,
   else handle, else "you"), "Your SOCIA is ready.", Enter SOCIA. About 20 seconds at most before Enter SOCIA
   shows, with what's still running named. Skip, Escape, reduced motion, sound on a tap, no JS = the app.
7. [x] **Remove the old film** and its sound; `/admin/welcome` and `/dev/welcome-lab` replay the new one.
8. [x] Review (sentinel) and tests (qa), then the PR for Noah. Sentinel passed round 7 (565dd126) and qa round 6 (f00a5cbc, the screen unchanged since), 2027-01-02.
