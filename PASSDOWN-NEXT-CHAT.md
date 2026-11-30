# Passdown for next chat (Cinematch)

**Last updated:** 2026-11-30 — trust **`package.json`** / **`CHANGELOG.md`**. Local **`package.json`** is **7.0.190** (not committed). That tree also contains **7.0.189** signup and **7.0.188** Full cast & crew. **`origin/staging`** and **`origin/main`** are **7.0.187** (2026-11-24, commit **`dd8871f`**). The user said installed apps are **7.0.187**. The next Play bundle on disk is still local **`cinemastro-7.0.187-9.aab`** (**versionCode 9**). App Store archive **7.0.187 (25)** was built with Xcode **26.6**. Do not upload another binary unless asked. **Trademark:** **§ USPTO trademark**. **`git pull`** **`origin/main`** **`origin/staging`** **`origin/capacitor/v1`**. **Deep history:** **`PASSDOWN-ARCHIVE.md`**. **Stable product depth:** **`HANDOFF.md`**.

**Recent releases (high level):** **7.0.147** — New this week row titles are **New to Streaming** and **New in Theaters**, with no line under them; signed-out visitors get **Cinemastro lets you…** after the list (staging + prod web). **7.0.145** — featured picture is full width again, with title and a short note under it; on a phone the frame follows the screen. **7.0.143** — other poster cards drop the title and info line; TV season is **S1** on the poster; Rated by is name and score only. The **7.0.143** store archive and AAB do **not** include **7.0.144–7.0.147**. **7.0.87** — Circles title cards: no poster-corner badge; **1 of 11 rated** under the orange pill (no new AAB). **7.0.86** — self-service **Delete account** (Profile + `/privacy#delete-account`; Edge **`1.0.0`** + SQL **`20260918153000`** applied **staging + prod**; throwaway smoke both envs; no new AAB). **7.0.85** — web **Open in Cinemastro** on `/join` + **`/join` wins over recovery** (staging + prod; no new AAB). **7.0.84** — Android FCM circle banners; Edge **`push-circle-badge` `1.2.0`** (redeployed); **`assetlinks.json`** SHA-256 colon format. Earlier — **`CHANGELOG`**.

**Single checklist:** Use **§ Master list (maintained)** below as the one place to track next work (product + ops + analytics). **Google Play:** **§ Google Play**. Staging web and production web are **7.0.187** (`dd8871f`). Local **7.0.190** is not pushed. The user said installed apps are **7.0.187**. The local Play bundle on disk is still **7.0.187** / **versionCode 9**. App Store archive **7.0.187 (25)** was built with Xcode **26.6**. SQL **`20261120190000_rating_reviews.sql`** and **`20261123120000_circle_publish_show_average.sql`** are applied on staging and production (2026-11-24). SQL **`20261126180000_show_review_accepts_season_score.sql`** is applied on staging only (2026-11-26). It is not on production. Running it on production does not change what **7.0.187** does. Do not **`supabase db push`**: staging history is missing many versions that are already live, so a push would try to replay them. The user's own review flow looked good on 2026-11-20. Still to test: another person reviewing a title, then the green pill, the pager, and the gold note in **Rated by**. Word filter, **Report**, and block are later. **Chat** is parked: one room per circle, unread mark, no push. Do not build it. A published show is one circle card. The **7.0.182** phone apps pick that up from production SQL. The review screen is on the website in **7.0.187**, and in the **7.0.187** store binaries once those uploads finish. **From your circles** stays at **20**. Everything else is later, including the New this week circle top picture.

---

## Tell the next chat (copy from here)

> Cinematch — trust **`package.json`** / **`CHANGELOG.md`**. Local **`package.json`** is **7.0.190** (not committed). **`origin/staging`** and **`origin/main`** are **7.0.187** (2026-11-24, commit **`dd8871f`**). The user said installed apps are **7.0.187**. The Play file on disk is still local **`android/app/release/cinemastro-7.0.187-9.aab`** (**versionCode 9**). App Store archive **7.0.187 (25)**, built with Xcode **26.6**, was left for the user to upload. Do not push **`origin/main`** unless they explicitly ask. Read **`@PASSDOWN-NEXT-CHAT.md`**. Do not **`supabase db push`**. Do not build chat. Do not upload another binary unless asked. Both earlier SQL files are on staging and production (2026-11-24): **`20261120190000_rating_reviews.sql`** and **`20261123120000_circle_publish_show_average.sql`**. A published show is one circle card. The score is the average of the seasons that person scored, or the whole-show score when no season is scored. The review screen on the websites is **7.0.187**. **From your circles** stays at **20**. Word filter, **Report**, and block are later. Play's edge-to-edge and picture-in-picture notes were already on release **8**. Leave them.
>
> **Live website (7.0.166–7.0.179, staging and production):** Page names (Your Picks, Pulse, In Theaters, Streaming, Circles, Discover, Your Ratings, Watchlist, New this week) are bold block capitals at **16px**. They sit in a full-width box that touches the top bar. No border and no rounded corners. A soft gold wash rises from the bottom of that box. There is space before the first row. Section names such as From your circles stay the lighter **12px** label, with a line under the heading. On a phone, a heading and a short tagline share one line. A tagline that does not fit is left off. The sentence under a page name stays sentence case. The top bar is the word **cinemastro** at **30px** with no tagline. Startup, About, and the signed-out page keep the full logo. Film titles, circle names, and sign-in stay serif. The user said this look is good.
>
> **Streaming and In Theaters (7.0.173–7.0.179):** Streaming controls are one joined row of square boxes on the **Now Streaming** line: **All services** with a chevron, **Series**, **Movies**, and **Genres** with a chevron. The Series or Movies box that is on has a gold edge. The Genres list closes when you click anywhere else, and the words wrap inside the box. **Now Streaming** has no tagline. Its second row is **Popular this week**, with the TMDB sentence removed. **In Theaters:** **Now Playing** has no tagline. The second row is **Popular this week**, with its tagline removed. The Indian page shows **In theaters** and **Streaming** together. The service, Series, and Movies are the same boxes on the Streaming heading. India still asks for a service before posters appear. Asian, Latin / Iberian, and European still use the old switch.
>
> **Invite others is shipped (7.0.184 through 7.0.186, staging and production).** The sheet title **Invite others** is centered. The note starts **Share a Link**. One centered gold pill says **Click here to Share link**. The address is not shown. There is no email field. **Share link** opens the phone’s own share sheet. Cinemastro does not read contacts. Sending the link does not add anyone. The message is **Join {Name}'s circle on Cinemastro.** then **This link expires in 7 days.** then the link. One link works for more than one person for **7 days**, until the circle is full or no longer active. The public join page shows the Cinemastro card. Production and staging Edge: **`create-circle-invite-link` `1.0.1`**, **`preview-circle-invite-link` `1.0.1`**, **`claim-circle-invite-token` `1.0.1`**, **`send-circle-invite` `1.0.4`**. No new SQL for invites.
>
> **Invite sheet on the store apps (7.0.182):** The sheet is **Invite a member** and opens with the cursor in **Search by email**. On iPhone the keyboard covers that sheet. On Android the window moves up. **7.0.187** has no email field, so opening **Invite others** does not raise the keyboard until the host taps **Click here to Share link**. Installed apps stay **7.0.182** until the **7.0.187** upload finishes. Do not upload another binary unless asked.
>
> **Reviews are in 7.0.187 on staging and production. SQL is on staging and production (2026-11-24).** Table **`rating_reviews`**. One review per person per title (`season_number` 0) or per season (1+). The score stays on **`ratings`** or **`season_ratings`**. A review cannot be stored without that score. Deleting the score deletes the review. The body is 1 to 500 characters, and the box shows how many are left. **`show_on_cinemastro`** is stored true. The title control is **Submit your rating & review**, then **Change rating and review**, with **Rating** and **Review** tabs. **+ Watchlist** does nothing while those tabs are open. **Clear rating** warns when a review exists. Inside a circle, **2 of 7 rated** is a dim gold wash stuck to the score pill and still opens **Rated by**. A dim green pill opens one review at a time. A gold note before a score, in **Rated by** and in **ratings from your circles**, opens that person's name and the words. Names stay in circles. The Cinemastro page is not built. A review does not send an alert. **`20261120190000_rating_reviews.sql`** is applied on staging and production. **7.0.187:** the review box is 16px, so iPhone no longer leaves the title sheet wider than the screen after save. In the iPhone app, focusing the box scrolls the title page until the box, the note, the count, and the buttons sit above the keyboard. The website already moved the box up. Installed store apps are still **7.0.182** until the **7.0.187** upload finishes. Do not **`supabase db push`**.
>
> **Later, do not build until asked:** a short server list of slurs and direct threats, checked when a review is saved. Then a **Report** on the circle review, and a way to block that person. Apple expects both once other people can read the words. Ordinary swearing about a film stays.
>
> **Chat is parked (2026-11-23, do not build):** One room per circle, for the people already in it. This replaces one thread per title. A control on the circle, next to the circle name, opens the room. Recent, All, and Top stay the ratings. A new line leaves an unread mark on that circle. No push on every line. Messages are plain text. Attaching one title to a line can come later, and the room stays one room. A review does not send an alert. A circle of one person waits until a second person joins. Someone who leaves stops seeing new lines. Word filter, **Report**, and block apply to a message the same way they apply to a review. A store release waits on **Report** and block.
>
> **Show publish (7.0.186 on staging, SQL on staging and production 2026-11-24):** One circle card per show. The score is the average of the seasons that person scored. If no season is scored, it is the whole-show score. The season list stays on the title, with **Publish to circles…** sending that average. **Rated by** shows the one average. A season review stays on the title. SQL **`20261123120000_circle_publish_show_average.sql`** is applied on staging and production. The store apps pick up one card from that SQL without a new binary.
>
> **App.jsx split is parked (2026-11-25, do not do until asked):** `App.jsx` is about 16,700 lines. New work stays in its own file. When asked: move the pieces that already take props, then the plain TMDB helpers, then one screen at a time while that screen is already being changed. The open circle stays until a circles-only pass. Leave `App.css` in one file. **§23** in the master list has the order.
>
> **Mail (2026-11-26, fixed, no app update):** Signup codes for a new address work. Password reset failed with “Error sending recovery email” because Resend said `emails.cinemastro.com` was not verified (550). At 4:39 AM the domain was **Failed**: the MX on `send.emails`, the SPF TXT on `send.emails`, and the Forge CNAME `mail.emails` → `send.forge.rmta.net` were missing. Namecheap hides MX until **Mail Settings** is **Custom MX**. Those records are in place. The domain is **Verified**. The user confirmed a reset arrived. Resend login is the **cinemastrollc** email. Namecheap login is the **tlmahesh** Gmail. Resend Forge (2026-10-23) is the new CNAME. Resend says mail keeps sending while that CNAME is pending. The outage was the failed verification, not Forge by itself. **§ Dashboard logins**.
>
> **Season reviews (local 7.0.190, not pushed):** Season rows keep the score only: **Rate**, **Change**, **Save**, **Cancel**, and **Clear**. The review box is gone from each season. One review stays on the whole show. The box stays on screen and cannot be selected until a score is saved. With no score, it says **Save a rating first.** One season score becomes the show score. More than one becomes the average. That score is enough to write the show review. Clearing the last season score removes that review. Clearing one season while another remains updates the average and leaves the review. Scores, the one circle card, and movies stay as they are. The same uncommitted tree also contains the signup screen and **Full cast & crew**. A commit includes all three unless they are split first. Do not commit **`PASSDOWN-NEXT-CHAT.md`** unless asked. Do not push **`origin/main`** until they ask. Do not upload a binary unless asked. Installed **7.0.187** apps still have a review box on each season.
>
> **Show-review SQL (staging only, 2026-11-26):** **`supabase/migrations/20261126180000_show_review_accepts_season_score.sql`**. It is on **`rating_reviews`** only. No new column. **`rating_reviews_require_score`** accepts the season-average **`ratings`** row (`score_from_seasons`). **`get_circle_title_reviews`** and **`get_circle_review_counts`** count that review. Applied on staging **`lovpktgeutujljltlhdl`**. Not applied on production. Running it on production does not change what **7.0.187** website or apps do, and it does not rewrite rows. The new screen arrives only when **7.0.190** is deployed. Do not **`supabase db push`**.
>
> **Signup screen (local 7.0.189, inside the uncommitted 7.0.190 tree, not pushed):** An address that already has an account no longer sees a code screen or the raw “User already registered” line. Signup switches to sign in and says **You already have an account. Sign in, or use Forgot password to get a reset code.** A new address still gets the code. On iPhone, **Confirm password** scrolls above the keyboard (`src/authKeyboard.js`). That scroll is only in this build. The website gets the message when this tree is deployed.
>
> **Full cast & crew (local 7.0.188, inside the uncommitted 7.0.190 tree):** Under the cast names, **Full cast & crew** opens a window. Cast and Crew are shaded panels with no outline, one under the other. Each starts with the top people, and **More** shows the rest. Crew starts with the director, or **Created by** on a TV title, then writers and a short set of heads. A name opens that artist. A known-for poster opens that title. The file is **`src/fullCastCrew.jsx`**. Websites are still **7.0.187** until this is pushed.
>
> **Later:** The owner can remove a member, and that person cannot come back through a link that is still open until invited again. That block needs new database storage. On **New this week**, when someone else in a circle has scored a title from this week, that title is the top picture. If nobody has, the top picture stays the biggest streaming premiere of the week, then the widest theatrical opening. The rows stay newest first. A small mark on a row poster when a circle has already scored that title. **Your Picks variety is parked (2026-11-24):** few people use **Cinemastro recommends**, so leave that row as it is, including **↻ Refresh**. Do not build **Not interested**, a remembered rotation, a mix of similar scores, or a rest after a title was shown. **From your circles stays at 20 (2026-11-25).** Do not add **More**. Discover spelling, named circle rating alerts, Mood from named titles, skipping titles already in From your circles, Canada and India on the store listings, and the Android status-bar overlap are also later. Play's edge-to-edge notes and the picture-in-picture suggestion were already on release **8 (7.0.182)**. Leave them. iPhone Duo open-screen layout was discussed and not built.
>
> **7.0.184 (staging and production, 2026-11-20, commit `d41a0d9`):** Invite others sheet, as above. **7.0.182** inside a circle: the word Ratings is gone. That row stays blank. Recent, All, and Top sit on the next row. The line under those pills is gone.
>
> **iPhone archives:** Build them with **Xcode 26.6 (17F113)**, installed as **`/Applications/Xcode-26.6.app`**. **`/Applications/Xcode.app`** is **27.2**. An archive from **27.2** (iOS SDK **27.2**) quits on open on the current phone. **7.0.182 (22)** was that crash. **7.0.187 (25)** was archived with **26.6** and iOS SDK **26.5** on 2026-11-24. The user was uploading that archive to TestFlight. An assistant upload was stopped. Xcode Cloud still fails because **`node_modules`** is not in git. The user saw that email on 2026-11-24. That failure is separate from the Mac archive. Do not upload a newer binary unless asked.
>
> **7.0.181 (staging and production, 2026-11-19, commit `786b185`):** Discover shows up to eight matching movies and shows under the field while a title is typed. Tapping a name opens that title. **Search** still fills the poster grid. People from TMDB are left out. On the iPhone app, the bar above the keyboard is gone, including the checkmark, and the return key says **Search**. Safari keeps Apple’s checkmark bar. A website cannot remove it. App Store archive **7.0.181 (21)** was submitted. Play **7.0.181** / **versionCode 7** is released.
>
> **New this week saved list:** User confirmed **2026-11-18** that **`new_this_week_catalog`** and Edge **`new-this-week-catalog`** are on production. A store build does not require that table. The live website can use it. The **7.0.149** store apps cannot.
>
> **Website through 7.0.179 (staging and production):** Your Picks has **From your circles** (hidden when empty; average of those circle scores) and **Cinemastro recommends**, tagline **Curated for your taste**. The Your Picks tab sits next to Circles. Posters do not say Movie or TV; a circle season card still says **S1**. A missing poster shows the title inside the box. On a weekend, New this week and Circles finish before the other lists. On other days, Circles finishes first. The rest of the ratings load after that, and Your Picks is built from the full set. Opening a title still reads that one score. New this week posters stay picture-only. A circle show poster and a season poster stay separate. No third community row. Skipping titles already in From your circles was discussed and not built.
>
> **Do not commit:** Xcode / Gradle store version files, this passdown unless asked, **`.pydeps`**, CSVs, **`.env`**, the keystore, or untracked June migrations **`20260606120000`** and **`20260607120000`**. Do not **`supabase db push`**.
>
> **Local `.env`:** Prefer **staging-only** day-to-day. It is still staging (**`lovpktgeutujljltlhdl`**). Production is **`uwexmfmkaifvddnfuvpg`**. The iOS and Android bundles used for **7.0.187** are the production bake. Xcode **MARKETING_VERSION 7.0.187** / **CURRENT_PROJECT_VERSION 25** (local, not committed). Play customers were on **7.0.182** / **versionCode 8**. Gradle **versionCode 9** / **versionName 7.0.187** (local, not committed). The AAB is **`android/app/release/cinemastro-7.0.187-9.aab`**. Staging site **https://cinematch-staging-nine-sigma.vercel.app**. Production site **https://www.cinemastro.com**.
>
> **App Store and Play:** Play customers were on **7.0.182** / **versionCode 8**. The next bundle is **7.0.187** / **versionCode 9**, built 2026-11-24 and not confirmed uploaded. App Store **7.0.182 (22)** crashed on open and was removed from review. **7.0.182 (23)** opened in TestFlight. **7.0.187 (25)** is the archive the user was uploading. Live customers were on **7.0.149** when **22** was first submitted, so the **7.0.187** store notes include the changes since then. Do not upload another binary unless asked. Older notes below about **7.0.143** and **7.0.149** in review are history.
>
> **Supabase refs (do not swap):** **staging** **`lovpktgeutujljltlhdl`**; **prod** **`uwexmfmkaifvddnfuvpg`**.
>
> **7.0.86 delete-account:** Edge **`delete-account` `1.0.0`** on **staging + prod**. SQL **`20260918153000_prepare_account_deletion.sql`** applied **staging + prod**. Throwaway delete tested on **staging and prod** (Auth user gone).
>
> **Prod backend (user, 2026-10-08, project `uwexmfmkaifvddnfuvpg`):** SQL **`20260924120000`** (profile Where you watch), **`20260924130000`** + **`20260924140000`** (Pulse India/Canada), **`20260925120000`** (season ratings) — user said none of these failed. Edge redeployed: **`pulse-catalog` `1.2.0`**, **`match` `1.0.1`**, **`compute-neighbors` `1.0.2`**. Confirm signup and Reset password templates include **`{{ .Token }}`**. Staging was not re-checked tonight.
>
> **7.0.124–7.0.129 (on `origin/staging` and `origin/main`):** About says available to users in the **US, India, and Canada**. Terms §5 lists **United States, India, and Canada**; Terms “Last updated” **October 8, 2026**. Title screen **From your circles** card (final **7.0.129**): green label matching **Your rating saved**, text like **2 ratings from your circles** (**circle** if the user belongs to one circle; **1 rating** if one other person), second line **Click to view**. Count and list exclude the current user. Hidden when nobody else has published. Window keeps the film title and **X** fixed; list scrolls; TV uses the same season lines as **Rated by**. Store listing copy in App Store Connect and Play Console is still US-only. This git push does not redeploy Edge functions and does not apply SQL. Prod already has the SQL and the three Edge functions. Staging DB was not re-checked on **2026-10-08**.
>
> **New this week (7.0.134–7.0.142, on `origin/staging` and `origin/main`).** Home Thursday **6:00pm** local through Sunday. Where you watch **India** uses Indian-language releases (Languages to show first lead). Just arrived looks back two weeks so that row is not empty. In theaters stays this week. It does not fill the page with the US list. One featured title, then **Just arrived** (streaming), then **In theaters**. Feature pick: a new release in **Where you watch** that someone else in their circle already rated; else the biggest streaming premiere this week; else the widest theatrical opening. Same feature all weekend, saved on this device. Talk and news never qualify. Posters use the same lower-right score badge as the other screens (your rating, then a prediction, then the Cinemastro average, then the TMDB number). Just arrived shows a service logo on the lower left when TMDB has one; otherwise nothing under the poster. Logged-out visitors see it too (biggest streaming premiere, region **United States**, small **Get started**; a poster opens the overview). Circles stays in the bottom menu. **Text size (7.0.132):** Small / Medium / Large on this device; reading text only. **Startup cover (7.0.133):** logo in the middle, small gold circle under it; sign-in stays hidden during the session check; circle stops after 15 seconds and **Try again** reloads. **Streaming series (7.0.137):** horizontal posters of the current season; seasons stay on the title screen. **Mood (7.0.138):** vibe steps and Tonight's picks use the same top menu as the other screens, with no second logo bar. Still parked: named circle rating notifications. Also still parked: confirm-email https interstitial; Discover iOS keyboard (**§1g.k**); Android status-bar overlap (needs AAB); product **1a–1e**, **§1f**, **§1g.1**. Store CA/IN territories wait until the store build is live. India trademark is the user’s own errand. US serial **99792884**, filed **2026-04-28**; India priority window about **2026-10-28**.
>
> **7.0.144–7.0.147 (on `origin/staging` and `origin/main`, 2026-10-09).** Website only. Not in the **7.0.143** archive or AAB. The featured **New this week** picture is full width again. On a phone it is a **16:9** frame that follows the screen, using the wide still, with where it is playing, the title, and a short overview underneath. A wider window keeps it full width and a bit taller. The line under the page title is gone. Row titles are **New to Streaming** and **New in Theaters**, with no line under either. Signed-out visitors no longer see a bare **Get started** under the title. After the weekend list they see **Cinemastro lets you…** (the same eight boxes as the Monday–Wednesday welcome page) and **Get started — it’s free**. Signed-in members do not see that block. The welcome page itself is unchanged and still shows Monday–Wednesday, and Thursday before 6:00pm. This website push did not redeploy Edge or apply SQL.
>
> **7.0.143 (on `origin/staging` and `origin/main`, 2026-10-09).** Poster cards no longer put the title or the info line under the art (Streaming, Your Picks, Pulse, In Theaters, the other-cinema strip, Discover, and Circles recent). The featured **New this week** picture was included in that drop, then put back in **7.0.145**. A TV poster shows **TV · 2024 · S2** at the top left. On a season card or Streaming series, that is that season. On a regular TV poster it is how many seasons the show has. Circle scores and **1 of N rated** stay under Circles posters. All, Top, and Your Ratings keep the title beside the thumbnail, with the season as **S1** next to the year. **Rated by** is the name and the score only. No poster, season overview, or episode line. If one Rated by window lists more than one season, the name carries **S1**. Tonight’s picks still has its title and overview. Discover movies still have the small **Movie** tag. Prod Edge was confirmed live the same day: **`pulse-catalog` `1.2.0`**, **`match` `1.0.1`**, **`compute-neighbors` `1.0.2`**. User said those were deployed about 15 hours earlier, and the four prod SQL files for this release were already applied. The website push did not redeploy Edge or apply SQL. Later the same day, App Store **7.0.143 (17)** and Play **versionCode 4** were built from this web version, before **7.0.144–7.0.147**. Web is the release they wanted before leaving for India (about **2026-10-11**).
>
> **USPTO trademark:** When user asks where to check status → **https://tsdr.uspto.gov** (login) → serial **99792884**. Filed **2026-04-28**. As of **2026-08-28**, examining-attorney queue was **Mar 28–Apr 5**.
>
> **`pg_net` / compute-neighbors:** **`COMPUTE-NEIGHBORS-CRON.md`**.

---

## Snapshot (read this first)

| Item | State |
|------|-------|
| **Web app (staging / prod)** | **`origin/staging`** and **`origin/main`** are **7.0.187** (`dd8871f`). Local **`package.json`** is **7.0.190**, not committed. |
| **Native app** | **Capacitor 8**. The user said installed apps are **7.0.187**. The Play file on disk is still **7.0.187** / **versionCode 9**. App Store archive **7.0.187 (25)** was left for the user to upload. Archive with **Xcode 26.6** only. Xcode **7.0.187 / 25** and Gradle **versionCode 9 / 7.0.187** are local, not committed. **7.0.190** is not in a binary. |
| **Apple / App Store** | **7.0.182 (22)** crashed on open and was removed from review. **(23)** opened in TestFlight. **7.0.187 (25)** is the next archive. Live customers were on **7.0.149** when **22** was first submitted. Listing stays United States. |
| **Google Play** | Customers were on **7.0.182** / **versionCode 8**. Next file is **`cinemastro-7.0.187-9.aab`**. Upload was not confirmed. |
| **Supabase auth** | Staging + prod: **`com.cinemastro.app://localhost/`** (+ recovery). |
| **Edge** | Prod confirmed **2026-10-09**: **`pulse-catalog` `1.2.0`**, **`match` `1.0.1`**, **`compute-neighbors` `1.0.2`**. **`push-circle-badge` `1.2.0`** and **`delete-account` `1.0.0`** already staging + prod. |
| **Client deploy** | **Vercel** (web); native = Xcode / Play. |
| **USPTO trademark** | TSDR **https://tsdr.uspto.gov** (login) → serial **99792884**. Filed **2026-04-28**. Queue as of **2026-08-28**: examining **Mar 28–Apr 5**. |
| **Resend / Namecheap logins** | Resend: the **cinemastrollc** email. Namecheap: the **tlmahesh** Gmail. See **§ Dashboard logins**. |

**Where detail lives:** **`HANDOFF.md`**, **`CHANGELOG.md`**, **`PASSDOWN-ARCHIVE.md`**.

---

## USPTO trademark

*When the user asks **where to check trademark status** (or USPTO / TSDR / mark status), always show this — do not make them hunt.*

1. Open **https://tsdr.uspto.gov**
2. **Log in**
3. Enter serial **`99792884`**

**Filing:** submitted **2026-04-28**.  
**Queue (user-noted 2026-08-28):** USPTO was reviewing applications filed **Mar 28–Apr 5**. This serial is **after** that window (about one month behind that published range — expect lag; do not treat the Mar/Apr range as “your mark is being examined now”).

---

## Dashboard logins

*User-noted 2026-11-26, so they do not have to remember which inbox opens which site.*

- **Resend** (the account that sends `support@emails.cinemastro.com`): the **cinemastrollc** email. The team in the dashboard is **cinemastrollc**.
- **Namecheap** (DNS for `cinemastro.com`): the **tlmahesh** Gmail.

`emails.cinemastro.com` was **Verified** on **2026-11-26**. Signup codes and password reset both send. That fix did not need an app update.

---

## Capacitor native app (§30 — shipped to staging + prod web; TF internal)

*Bundled shell; backend = whatever **`.env`** was at **`npm run build:app`**.*

**Shipped (through **7.0.86** web on staging + prod; native binaries through **7.0.84**):**

- **Capacitor 8** — **`com.cinemastro.app`**, **iPhone-only**, safe areas, strip scroll, auth deep links, email confirm → app scheme, universal **`/join`**, icons, export-compliance plist flag.
- **7.0.86** — Self-service **Delete account** (Profile + Privacy). Circle transfer to next host; ratings wiped. Web-only.
- **7.0.85** — Web **Open in Cinemastro** on `/join` (Android `intent://` + iOS custom scheme; hidden in native shell). **`/join` wins over recovery**. No new AAB.
- **7.0.84** — Android FCM circle-publish banners; Edge **`1.2.0`** redeployed; **`assetlinks.json`** colon SHA-256. Play Internal AAB **versionCode 2**.
- **7.0.83** — **`src/nativeViewport.js`**: scrub auth URL + burst viewport reset after email-confirm / app resume. Changelog said iOS; **user: overflow was Android-only**. Code is **Capacitor-wide** (not iOS-gated). iOS confirm→Circles already worked in **7.0.82**. Play Internal **7.0.84** bake should already include this file.
- **Badge Phase 1–2 + banners (7.0.76–7.0.80):** as before.

**Local dev / re-archive:**

```bash
cd "<repo>"
git checkout staging
# .env MUST match intended backend:
#   staging: VITE_PUBLIC_SITE_URL=https://cinematch-staging-nine-sigma.vercel.app
#   prod:    VITE_PUBLIC_SITE_URL=https://www.cinemastro.com
npm run build:app && open ios/App/App.xcodeproj
# Archive: Any iOS Device → Product → Archive → Distribute → Upload
# Bump Build each upload; upload the NEW archive (Organizer keeps old build #s)
```

**Next engineering (ordered):**

- [x] **7.0.83 overflow:** **Android-only** (user 2026-09-22). iOS confirm→Circles already OK on live **7.0.82**. No separate iOS verify gate.
- [x] **App Store** — approved; **Ready for Distribution** (auto-release). Live = **7.0.82** archive.
- [x] **New App Store archive** — **7.0.143 (17)** prod bake 2026-10-09 (`Cinemastro 7.0.143 (17).xcarchive`). Uploaded. User: **Waiting for Review**, then TestFlight-ready email. Does not include web **7.0.144–7.0.147**.
- [ ] **Google Play** — AAB **7.0.143** / **versionCode 4** built (`android/app/release/cinemastro-7.0.143-4.aab`) and a Production release was started. Confirm it was sent. US only. Do not add CA/IN yet. The AAB does not include web **7.0.144–7.0.147**.
- [ ] **Discover keyboard (§1g.k)** — after Play **production** submitted (not before).
- [ ] **External TestFlight** (optional).
- [x] **Delete account (7.0.86 staging + prod web):** Profile + `/privacy#delete-account`. Edge **`delete-account` `1.0.0`** + SQL **`20260918153000`** applied **staging + prod**. Throwaway delete tested both envs (Auth user gone).
- [ ] Optional: staging bundle id variant (not set up).

**Parked / discussed:** Anonymous non-circle pushes; Web Push PWA; OAuth/phone multi-account (OK for now); **CA/IN** store + **`availability_region`** until **after** Play Production (P2).

---

## Google Play (internal live — 2026-08-25)

*Local signed AAB **7.0.87** (**versionCode 3**) baked 2026-09-22 (prod `.env`). **Not uploaded yet.** Live Internal is still **2 (7.0.84)** until Console upload. Then Production **US**. CA/IN later.*

**Identity:** Play login = Google account on **`dev@cinemastro.com`** (Namecheap mailbox + “use my current email”). **Organization**; **DUNS** = same as Apple. Developer name **Cinemastro, LLC**. Org contact **`support@cinemastro.com`**. Search Console owner **`tlmahesh`**; **`dev@`** extra **Owner**. Website/identity/phone **verified**.

**Signing (never commit secrets):** upload keystore **`~/cinemastro-upload.jks`**, alias **`cinemastro`**. Local **`android/keystore.properties`** (gitignored). Gradle release signing is **wired locally** (`android/app/build.gradle` **versionCode 2** / **versionName 7.0.84**) — **not pushed** to `origin/staging` yet. Back up `.jks` + password off this Mac.

**AAB:** `android/app/release/app-release.aab` (gitignored). **New local file:** **7.0.87** / **versionCode 3** (4.3 MB, 2026-09-22). Console Internal still **2 (7.0.84)** until you upload. Temporary name **`com.cinemastro.app (unreviewed)`** is normal.

**Testers:** **Veena** downloaded + logged in (2026-08-26). **Moto** (`dimanicontacts@gmail.com`, 2026-09-18): Internal worked after Publishing overview drafts (same “not invited” as Ramesh). `/join` first opened Chrome; Open by default had supported links **off**; enabling **www.cinemastro.com** opened the app and they joined. New users will still land in Chrome → **7.0.85** web button.

**Listing / policy (filled in Console):** App Store subtitle **Private groups for film**; full ASC description. Icon **`assets/play-icon-512.png`**. Feature graphic **`assets/play-feature-1024x500.png`**. Video skipped. Tablet shots optional. AI assets: **Don’t label**. Delete-account URL **`https://www.cinemastro.com/privacy`**. Data safety: name (collected+shared), email (collected only), user IDs (collected+shared), UGC ratings (collected+shared); no ads / AD_ID / location. Advertising ID **No**.

**Do not:** commit `keystore.properties` / `*.jks` / `*.aab`. Don’t click Open-testing “Create new release.”

### Phase 0 — Prep
- [x] Play Console developer account (`dev@`) + org/website/identity/phone verification
- [x] Prod vs staging `.env` discipline — user unstacked to **staging-only** (2026-08-26); switch to prod before next Play bake
- [x] Create app: **Cinemastro**, **`com.cinemastro.app`**, Free, **US**

### Phase 1 — Signing & build
- [x] Upload keystore + local `keystore.properties`
- [x] Wire release signing (local; commit when user asks — no secrets)
- [x] Set **`ANDROID_SHA256_FINGERPRINT`** / **`ANDROID_SHA256_FINGERPRINTS`** on **prod** Vercel (Play app-signing + upload). Staging project optional. Colon format requires **7.0.84** web build.
- [x] Prod bake → **`npm run build:app`** → signed **AAB** → Internal testing
- [ ] Smoke (Veena / Moto): auth **done**; onboarding, Discover, Circles. **7.0.85** prod `/join` Open-in-app retest with App Links **off**.

### Phase 2 — Store listing
- [x] Short + full description (App Store copy)
- [x] Icon 512 + feature graphic 1024×500 + phone screenshots
- [x] Privacy + Entertainment + **`support@cinemastro.com`**

### Phase 3 — Policy forms
- [x] Content rating, target audience, Data safety, ads/AD_ID, gov/finance/health **No**
- [ ] Demo **`apple.review@…`** in Sign-in details if not already saved (same as Apple; do not onboard)

### Phase 4 — Release
- [x] Internal testing live
- [ ] Closed (optional)
- [ ] **Production** + Play review — **next after break** (US only). Closed optional. Do not add CA/IN store countries in this first Production pass.

### Phase 5 — Push parity (7.0.84)
- [x] Client: register FCM token on Android (`nativePush.js`)
- [x] Edge: FCM HTTP v1 in **`push-circle-badge` `1.2.0`**
- [x] Firebase Android app **`com.cinemastro.app`** + SHA-1/256 in Firebase
- [x] **`android/app/google-services.json`** in repo
- [x] Edge secret **`FCM_SERVICE_ACCOUNT_JSON`** + redeploy **1.2.0** staging + prod
- [x] Prod-bake AAB **versionCode 2** / **7.0.84** (upload Internal if not yet)
- [x] Vercel **`ANDROID_SHA256_*`** on prod; colon format in **7.0.84** generator

**Next Play:** Production **US** after break. **7.0.85** is on prod web — retest join in Chrome on Moto (domain off). CA/IN later.

---

## Master list (maintained)

*One checklist — product, ops, analytics. § numbers reference legacy HANDOFF/passdown numbering.*

### Priority 1 — Your Picks / **For you** CF (parked 2026-11-24, do not build)

*The user parked this because few people use **Cinemastro recommends**. Leave the live row as it is, including **↻ Refresh**. Do not build **Not interested**, a remembered rotation, a mix of similar scores, a rest after a title was shown, or slots for newly arriving titles.*

*Context, when this is reopened: deterministic CF sort + **same titles** surfacing weeks; clearing **specific** **`user_neighbors`** does not wipe recs when **many other neighbors** still weight those titles. **Another user clearing a rating** only schedules **`compute-neighbors`** for **them**, not automatically for you until **your** cron chunk / rating / manual Edge invoke. **↻ Refresh** moves the list by one for the visit, then the next open starts again at the highest score.*

- [ ] **1a — Refresh (UX honest):** **“Different picks”** messaging + explicit behavior — **reuse** **`topPickOffset` / seeded shuffle** pattern; clarify **rotation / variation**, **not** “better” scores vs current model.

- [ ] **1b — Tier-local shuffle + diversity tie-break (cheap):** Within **confidence tiers** (or prediction bins), **shuffle** or **alternate** similarly scored titles; when neighbors/predictions **tie**, break toward **genre / franchise / decade** breadth (lite **MMR**-style) — **no impression logging required**.

- [ ] **1c — Impression decay:** After minimal **shown-in-strip** telemetry storage, suppress **same title within N days**; define **relaxation order** when the pool dries (widen tiers → popularity tail → exploration).

- [ ] **1d — Explainability:** **“Why?”** / similarity to **“You rated X”** once **`match`/Edge** can return **cheap anchor title(s)** per rec.

- [ ] **1e — Not interested (discussed 2026-11-24, parked):** A button on the title screen. Choosing it keeps that title out of **Cinemastro recommends** for that account. The next title fills the gap. **From your circles**, search, Discover, Streaming, and the watchlist stay. The same screen can put the title back. Posters stay picture-only.

**Parked:** Few people use the row. Do not build **1a–1e** until asked. The earlier order, if reopened, was a labeled rotation and a mix of similar scores before a rest-after-shown record or **Why?**. **Not interested** stays the permanent veto.

---

### Your Picks — circle-driven sections (§1f; discussed 2026-05-28, not built)

*Today **`/your-picks`** has one strip — **🔥 For you** (`match` **`your_picks_page`** + optional **`predict_cached`**). Circles already expose per-circle feeds via **`get_circle_rated_strip`** / **`get_circle_rated_top_grid`** / **`fetchCircleRatedTitles`** (member-only, **≥2** members, group avg not individual scores). **`rating_circle_shares` RLS** = user sees **own** share rows only; other members’ activity comes through **SECURITY DEFINER** circle RPCs. **Watchlist is private** — no true “others are watching” without a new share model.*

**Product copy (honest):** Prefer **“Recent in your circles”** / **“Top in your circles”** over **“watching”** unless shared watchlist ships.

#### Phase 1 — Member circles only (~**medium**, ~1–2 weeks for 2–3 strips)

*Reuses existing circle RPCs + strip UI; filter out titles in **`userRatings`**; optional **`predict_cached`** for circle title ids; don’t block **For you** on circle fetches.*

- [ ] **1f.0 — UX decision:** **One merged strip** (“From your circles”) vs **one strip per circle** (up to **10** active) vs **single “primary” circle** only (smallest scope).

- [ ] **1f.1 — Recent in your circles:** Others’ **`rating_circle_shares`** / ratings activity you **haven’t rated** — source **`get_circle_rated_strip`** (recent / **`activity_at`**). Empty when **0 circles**, **under 2 members**, or gated.

- [ ] **1f.2 — Top in your circles (unrated):** High **circle average** titles you haven’t rated — source **`get_circle_rated_top_grid`** + client filter **`userRatings`**.

- [ ] **1f.3 — Client:** New **Your Picks** sections under **For you** (headers, skeletons, empty states, dedupe vs **For you** pool).

- [ ] **1f.4 — Performance (optional but recommended):** **`get_your_picks_circle_feed`** (or similar) **RPC** merging member circles in SQL — avoids **N×** strip RPC + simplifies caps.

- [ ] **1f.5 — Cards:** Show **circle name** (which circle surfaced the title), **group avg**, **your** prediction or “rate to see” — same privacy rules as Circles strip (no other members’ individual scores).

**Not in Phase 1 without new product:**

- **“Watching”** from others’ **watchlist** (RLS-private today).
- **Popular / highly rated in circles you’re not in** — see Phase 2.

#### Phase 2 — “Other circles” / global circle trends (~**large–XL**)

*Contradicts closed-circle model today. Needs product + legal (k-anonymity, no **`circle_id`** / member leakage) before engineering.*

- [ ] **2f.0 — Policy:** Global anonymized **“Trending among Cinemastro circles”** vs **never** vs cohort (vibe/region) — **TBD**.

- [ ] **2f.1 — Backend:** Materialized aggregates over **`rating_circle_shares`** / ratings (min **N** circles or **M** users per title); **`SECURITY DEFINER`** read RPC; no PII.

- [ ] **2f.2 — Your Picks strip:** **Highly rated / popular** from that aggregate, excluding **`userRatings`**.

- [ ] **2f.3 — Optional:** Shared **“intent to watch”** published to circle (new table + RLS) if true **“watching”** is required — **large**, separate from 1f.

**Effort snapshot:** Phase **1f** = **medium**; Phase **2f** = **large–XL** + privacy review. **1f** can ship without **2f**.

---

### Discover — title search quality (§1g; discussed 2026-05-28, not built)

*User-reported gap: misspelled or alternate **transliteration** (e.g. query **`karthavya`** for film **Kartavya**) returns wrong/empty in **Discover**; **IMDB** surfaces correct variants. Today **Discover** = TMDB **`/search/movie`** + **`/search/tv`** only (`fetchTmdbSearchPages`, **2** pages, cap **40**/type, animation filter). **No** fuzzy match, **no** “did you mean”, **no** IMDB/alt-title pass, **no** search over Cinemastro **`ratings`** or catalogue. **Your Ratings** search = local filter on rated rows only.*

**Root cause:** TMDB search is **literal** on their index; Cinematch does not retry or correct queries.

**Suggested fix order (stay on TMDB `tmdb_id` identity):**

- [ ] **1g.0 — UX (tiny):** When few/zero results — “Try shorter spelling or poster title”; optional link to try without extra letters.

- [ ] **1g.1 — Low-results retry (small–medium, best ROI):** If hits under **N**, auto-run **2–4 query variants** (transliteration heuristics: `th`→`t`, collapse doubles, common vowel variants for Indian/Latin titles); merge + dedupe TMDB results.

- [ ] **1g.2 — Optional year / type** on Discover search form — disambiguation, not typos.

- [ ] **1g.3 — “Did you mean”** — edit distance against corpus (catalogue + rated titles on platform) — **medium**.

- [ ] **1g.4 — Hybrid IMDB / own index** — **large** (licensing, compliance); only if **1g.1** insufficient.

- [ ] **1g.k — Discover iOS keyboard (parked until Play *production* submitted):** Accessory-bar **checkmark** is WKWebView **Done** (dismiss only). After Play prod submit: `type="search"` + `enterKeyHint="search"` + hide accessory via **`@capacitor/keyboard`**. Not Spotlight-identical.

**Not in scope for 1g:** Mood (uses **discover**, not keyword search); Circles (points users to Discover).

---

### Priority 2 — US geo / availability (product)

- [ ] **Geo-blocking banner or notice:** Infer location (**IP / Edge / CDN**, optional **user confirms US residency**) and show non-US users: **"Cinemastro is currently available to US users only."** Choose **warn-only (proceed at own risk)** vs **hard block** — **TBD** with Terms/privacy. *(Not implemented.)*
- [x] **Multi-market availability (local 7.0.88–7.0.113, prod SQL 2026-10-08):** Profile **Where you watch** (`US` / `CA` / `IN`) and, for India, **Languages to show first**. Catalogs, certs, dates, and where-to-watch follow that setting. Prod has **`20260924120000`**, Pulse **`20260924130000`** + **`20260924140000`**, and **`pulse-catalog` `1.2.0`**. About (local **7.0.124**) says users in the **US, India, and Canada**. Terms §5 lists those three countries. Store countries still wait until the **7.0.129** build is live. **CF/ratings** stay global by **`tmdb_id`**.

### Repo / ops / parity

- [ ] **Branches:** Default: commit push **`origin/staging`** only; push **`origin/main`** **when user explicitly wants production**. See **`.cursor/rules/cinematch-handoff.mdc`** item 6.
- [ ] **Staging URL leakage:** Beta users may still open old **`*.vercel.app`** hostnames. Prefer **Vercel Deployment Protection** on the **staging** project. Set **`VITE_PUBLIC_SITE_URL`** on staging build for consistent **`/join`** links.
- [ ] **Git:** Ensure **`20260606120000_*`** and **`20260607120000_*`** analytics migrations are **committed** if team expects them — fix **`git status`** drift.
- [ ] **Prod / staging migrations:** Verify **`20260615120000`** (growth + **`ratings.created_at`**) + **`20260614120000`** (**`get_my_circles`**) + **`20260613`** (invite links) + **`20260612`** (leave) + **`20260611`** + **`20260610120000`** + analytics **`20260606`**/**`07`** **per env**.
- [ ] **Deploy cache (optional engineering):** Short **`Cache-Control`** on **`index.html`** / entry document on Vercel — reduces stale **`APP_VERSION`** (*discussed, not shipped*).
- [ ] **Neighbors / MAU:** **`COMPUTE-NEIGHBORS-CRON.md`** — **20** jobs × **`limit: 10`** = **200**/week; scale when **`totalEligible`** grows.

### Analytics / BD (instrumentation)

- [ ] **Client:** Wire **`log_analytics_event`** (funnel surfaces).
- [ ] **Client:** Wire **`log_watch_chain_event`** on rating submit.
- [ ] **Admin reporting:** **`scripts/sql/analytics-admin/*.sql`**.
- [ ] **Growth stats:** Query **`public.platform_growth_daily`** (UTC); cron **`platform-growth-daily-utc`** — see migration **`20260615120000`**.

### Product — prioritized next builds

**Onboarding / first-run (mobile)**

- [x] **`onboarding`** + **`rate-more`** poster tile (**~2:3**, **`contain`**, tighter height) — **shipped 7.0.36**.
- [x] **Onboarding title pool (TMDB only for `obCatalogue`):** **7.0.60** — Hollywood/side **discover ~6 mo**, **`vote_count` ≥ 200**, popularity; secondary cinema **`vote_count` ≥ 40**, **release / first-air desc**; English side uses same Hollywood discover in mixed path; main **`catalogue`** still popular + top_rated + theaters.
- [x] **Sign-up — confirm password (local 7.0.130, not committed):** Create account has a second password field. Before `signUp`, both must match and each must be at least 6 characters. A mismatch shows an error and does not create the account or send the email. Sign in stays one field. Local check only. No server change.

**Profile**

- [x] **Text size — Small, Medium, Large (7.0.132, on `origin/staging` 2026-10-09):** Profile → Account settings. **Small** is today’s size. **Medium** is about a twelfth larger and **Large** about a sixth larger, on titles, scores, names, overviews, and circle names. Posters, pill grids, the bottom menu, and button boxes stay the same. Saved on this device (`cinemastro_text_size`). Does not follow the phone text-size setting.

**Home / landing**

- [x] **Saved New this week list — production table and Edge (user, 2026-11-18):** **`new_this_week_catalog`** and Edge **`new-this-week-catalog`** are on production. The client that reads them is in website **7.0.161**. The **7.0.149** store apps still build the list on the phone. Ratings are not stored. Japanese animation stays off the saved list. Staging was not re-checked.
- [x] **Weekend landing page — “New this week” (7.0.134–7.0.149, on `origin/staging` and `origin/main` 2026-10-09):** The home **Thursday 6:00pm local through Sunday**. **Monday–Wednesday**, and Thursday before 6:00pm, signed-in members open on **Circles**. Not a new page or tab. One featured title, then **New to Streaming**, then **New in Theaters**. No line under those two row titles. The featured picture is full width; on a phone it is **16:9**. Under it: where it is playing, the title, and a short overview. The line under the page title is gone. Signed-out visitors see this page on the weekend; after the list, **Cinemastro lets you…** and **Get started — it’s free**. Monday–Wednesday they still get the welcome page. Older name **Just arrived** is retired. **Feature pick:** a new release in **Where you watch** that someone else in their circle already rated; else the biggest streaming premiere this week; else the widest theatrical opening. The same feature stays up all weekend (saved on this device). Talk and news never qualify. Circle score stays small; no big empty score; TMDB percent stays small. **Logged-out visitors** see it too: biggest streaming premiere, region **United States**, no circle scores, small **Get started**. A poster tap while signed out opens the overview and asks them to sign up. Circles stays in the bottom menu. **India (7.0.135–7.0.136):** Where you watch India uses Indian-language releases (Languages to show first lead). Just arrived looks back two weeks so the row is not empty when nothing streamed Monday–Sunday. In theaters stays this week. The feature still prefers a this-week streaming premiere, otherwise the widest theatrical opening. User confirmed Indian theaters; they had not yet confirmed the streaming row on device when they asked for this passdown. Mock: `canvases/new-this-week-landing-mock.canvas.tsx` (outside the repo).
- [ ] **New this week — circle title on top (later, 2026-11-20, do not build):** Today the top picture is the biggest streaming premiere of Monday–Sunday. If none, the widest theatrical opening. It is the same for everyone in the region. When someone else in the viewer’s circles has scored a title from this week, that title should be the top picture. If nobody has, keep today’s premiere. **New to Streaming** and **New in Theaters** stay newest first. A small mark on a row poster when a circle has already scored that title. Do not build until asked.
- [x] **Startup cover (7.0.133, on `origin/staging` 2026-10-09):** Logo in the middle, small gold circle under it (the logo does not spin). Sign-in stays hidden while the saved session is checked. The same screen covers the following load until Circles or onboarding. No saved session: the circle stops and the signed-out page appears. If the open never finishes, the circle stops after **15 seconds** and **Try again** reloads. Mock accepted: `canvases/startup-login-flash-mock.canvas.tsx` (outside the repo).

**Circles**

- [x] **Ghost “My circles” after leave (creator SELECT + empty nested members):** **Shipped 7.0.49** — **`get_my_circles()`** RPC + **`fetchMyCircles`** uses **`supabase.rpc`** (*optional follow-up:* **`fetchCircleDetail`** still table **`select`*).
- [x] **Recent strip “Earlier” scroll jump:** **Shipped 7.0.54** — prepend width restores **`scrollLeft`**.
- [x] **Zero active circles nudge (returning raters):** **Shipped 7.0.56** — Circles banner + modal (**2-day** modal cooldown); resets when user has an active circle.
- **§8 — Invites at max circles:** Today **`auto_declined`** — recipient never sees invite. *Goal:* muted row (“at cap”) + creator pending until resolved.
- [x] **Invite others (7.0.183–7.0.184, staging and production, 2026-11-20):** Centered **Invite others**. One pill, **Click here to Share link**. No address and no email field. Phone share sheet. One link, many people, **7 days**, until the circle is full or inactive. Edge **`create-circle-invite-link` `1.0.1`**, **`preview-circle-invite-link` `1.0.1`**, **`claim-circle-invite-token` `1.0.1`**, **`send-circle-invite` `1.0.4`** on staging and production. No new SQL.
- [x] **Reviews (7.0.186 on staging, SQL on staging and production 2026-11-24):** Table **`rating_reviews`**. One review per person per title or season. No review without a score. **Clear rating** deletes the review when one exists. Circle card: dim gold **n of n rated** stuck to the score pill; dim green reviews pill opens one review at a time. Gold note before a score in **Rated by** and **ratings from your circles**. Cinemastro page is later and shows words only, no names. Migration **`20261120190000_rating_reviews.sql`** is on staging and production. The review screen is in **7.0.186** on the website. The store apps are still **7.0.182** and do not show it. Do not **`supabase db push`**. Do not build chat.
- [ ] **Review moderation (later, 2026-11-20, do not build):** A short server list of slurs and direct threats, checked when a review is saved. Whole words, after the text is lowercased and punctuation is stripped. Film swearing stays. Then a **Report** on the circle review, and a way to block that person. Apple expects both once other people can read the words. Do not build until asked.
- [ ] **Chat (parked 2026-11-23, do not build):** One room per circle, for the people already in it. This replaces one thread per title. A control on the circle, next to the circle name, opens the room. Recent, All, and Top stay the ratings. A new line leaves an unread mark on that circle. No push on every line. Messages are plain text. Attaching one title to a line can come later, and the room stays one room. A review does not send an alert. A circle of one person waits until a second person joins. Someone who leaves stops seeing new lines. Word filter, **Report**, and block apply to a message the same way they apply to a review. A store release waits on **Report** and block.
- [x] **One show card (7.0.186 on staging, SQL on staging and production 2026-11-24):** A circle shows one card per show. The score is the season average when any season is scored, otherwise the whole-show score. Season scores stay on the title. No separate season publish. SQL **`20261123120000_circle_publish_show_average.sql`** is on staging and production. Store apps pick up one card from that SQL.
- [ ] **§9 / 4b — Owner removes a member (later, 2026-11-19, do not build):** The owner removes someone else. Picks published only in that circle disappear. Ratings on their own account stay. They cannot come back through a link that is still open until the owner invites them again. That block needs new database storage. Today **`circle_members` DELETE** is self-only.
- [ ] **Circle rating notifications — name the rater (later, agreed 2026-09-26, not built):** Alert should say who rated, e.g. **“Alex rated Reacher, Season 1”** (today it only says a title was rated, so with 3+ raters the new person isn't obvious); opening that title's ratings should show the **newest rating first**; a repeat save from someone who already rated that title stays quiet or folds into the same line, so the circle isn't pinged on every score edit. *Do not implement until user asks.*
- [x] **Title screen — From your circles (7.0.125–7.0.129, on `origin/staging` and `origin/main` 2026-10-09):** Card when at least one *other* person in a shared circle has published the title. Green label matches **Your rating saved**. Text is **2 ratings from your circles** (**circle** if the viewer belongs to one circle; **1 rating** if one other person). Second line **Click to view**. The current user’s rating is excluded from the count and the list. **X** closes the window and leaves the title open. List scrolls; film title and **X** stay fixed. Circle name on a line when the viewer belongs to more than one circle. TV uses the same season lines as **Rated by**. Hidden when nobody else has published. Do not rebuild it.

**Watchlist / invites / ratings**

- **§17 — Watchlist:** Show **circle name** via **`source_circle_id`** (partial today).
- **§18 — Invite → non-user email (deferred row):** **Partially unblocked:** **share link** **`/join/:token`** shipped (**7.0.44**); in-app email path still requires existing account (**`send-circle-invite`**). **Parked:** DB deferred-invite row + email-outreach without account; phone / contact-hash / scoped display-name search remain backlog.
- **§19 — Bayesian normalization:** **TBD.**

**Account & data**

- [x] **Auth — show password (7.0.59):** Eye toggle on sign-up / sign-in / reset (**`aria-label`** show/hide); mode change resets visibility.

- [x] **Clear / delete a rating (per title):** **Shipped 7.0.42** — title detail **Clear rating** + migration.

- [x] **Delete account (7.0.86 staging + prod web):** Self-service + privacy copy. Edge **`1.0.0`** + SQL **`20260918153000`** applied **staging + prod**. Throwaway smoke both envs (Auth user gone).

**Security**

- **§20 — `ACCOUNT-SECURITY.md`:** OAuth, CAPTCHA, optional phone.

**Engineering — platform (§21–30)**

- **§21** Code-splitting (**`lazy()` + `Suspense`**).
- **§22** Fetch waterfalls / skeletons first.
- [ ] **§23 — Split `App.jsx` (parked 2026-11-25, do not do until asked):** The file is about **16,700** lines, and the `App` function is about **12,250** of them. Leave `App` as the shell for the signed-in user, the ratings, and which screen is open. When asked, in this order: new work stays in its own file; move the pieces that already take props (bottom menu, Where to watch, season rows, circle score pills); then the plain TMDB helpers, on their own pass; then a screen only while that screen is already being changed (Profile, circles list, sign-in, Your Picks, Streaming, Watchlist, Discover, Mood, Your Ratings). The title sheet can move on a title-screen pass. The open circle (about **1,560** lines, plus its loading) stays until a circles-only pass. Leave **`App.css`** in one file.
- **§24–27** Caching / image opt. **Circles perf** through **7.0.29** backoff; **`PERFORMANCE-CIRCLE-CACHE.md`** step 5 optional.
- **§28** Supabase hot paths.
- **§29** Fonts subset / **`font-display`**.
- **§30** PWA — **7.0.58** Circles-tab install education modal; service worker backlog.
- [x] **Native shell (Capacitor) through 7.0.80:** Auth, `/join`, icons, badge Phase 1+2, publish banners; **staging + prod web** @ **`8f99f15`**. Next: confirm prod TF **build 10**, App Store when asked. **§ Capacitor** above.

**Your Picks (page)**

- [x] **For you strip only today:** **`your_picks_page`** + batch reveal (**5**→**20**); CF / popular kinds — see **§1a–1e**.
- [ ] **Circle strips on Your Picks:** **§1f** Phase 1 (member circles) then optional Phase 2 (global / other circles) — full checklist under **§1f** above.

**Discover**

- [x] **Search today:** TMDB **`/search/movie|tv`**, **2** pages, **40** cap/type, default **animation** excluded — see **§1g**.
- [ ] **Typo / transliteration tolerance:** **§1g** — user report **`karthavya`** vs **Kartavya**; prioritize **1g.1** low-results variant retry.

**Mood**

- [x] **Feels tab (7.0.66):** Genre card **Genres | Feels** when **Hollywood** selected; **10** chips + TMDB **`with_keywords`**; tab UI + genre/feel tinted chips; shipped **staging + prod**.
- [ ] **Similar from named titles (discussed):** User picks **2–3 movies** → TMDB **`/recommendations`** merge — Mood entry or separate flow; not built.

**Polish**

- [x] **Title detail — cast & crew (7.0.64–7.0.65):** After **Overview**, **Cast** (up to **6** billed names) then **Director** / **Directors** / **Created by** (TV); text-only; lazy TMDB **`append_to_response=credits`**; **grey panels** match facts bar. **Staging + prod** **2026-05-28**.
- [x] **Full cast & crew (local 7.0.188, not committed):** **Full cast & crew** under the cast names. Shaded Cast and Crew panels, **More** in each, an artist sheet, and known-for posters that open a title. **`src/fullCastCrew.jsx`**. Not pushed.
- [ ] **In-app “new version” nudge (optional):** Fetch **`/version.json`** or compare build id vs deployed — *discussed, not shipped*.
- **§36 — Circle strip tabs:** **Top** vs **Most rated** copy (**`HANDOFF.md`**).

### Locked decisions (don’t reopen without explicit ask)

- **Circle invites:** **Email (existing account)** + **share link** (**one-recipient token**) shipped; **phone / global contact matching** = backlog unless user reopens.

### Parked — revisit later

- **§18** residual: deferred **email** invite row / outbound mail to non-users without link flow.
- **Phone / contact discovery** — invitation-only vs opt-in hash matching (**security**: enumeration, graph leakage, retention).
- **Display-name “search”** — only meaningful **scoped** + disambiguation (not global directory).


*See **`PASSDOWN-ARCHIVE.md`** for long § tails.*

---

## How the user wants to work

**Unless they clearly ask for code in the same message**, treat messages as **discussion only**. **Implement** after **`code now`**, **yes**, or **implement / fix / migrate / do it**. Full rule: **`.cursor/rules/cinematch-discussion-first.mdc`**.

**When you ship product code:** bump **`package.json`** + **`CHANGELOG.md`**. **Edge:** bump **`EDGE_FUNCTION_VERSION`** + redeploy.

**HANDOFF.md** — may lag version — trust **`package.json`**.

---

## For the assistant (every Cinematch session)

1. Read **this file** early — **1a–1e** CF diversity; **§1f** circle strips; **§1g** Discover search; then **P2** US geo and full **Master list**.
2. **Neighbors / MAU:** **`COMPUTE-NEIGHBORS-CRON.md`**. Audit: `select jobname, schedule from cron.job where jobname like 'compute-neighbors-w%';`
3. **Passdown updates:** edit **this file**; **commit + push** if remote should track. On **“update passdown”**: reply must include **Tell the next chat** block (see **`.cursor/rules/cinematch-handoff.mdc`**).
4. **Last note:** merge the session’s **final** user note into **Open / follow-ups**.
5. **Trademark status:** If the user asks where to check USPTO / TSDR / trademark status, immediately show **https://tsdr.uspto.gov** + serial **99792884** (see **§ USPTO trademark**).
6. **Resend vs Namecheap:** Resend login is the **cinemastrollc** email. Namecheap login is the **tlmahesh** Gmail. See **§ Dashboard logins**.

---

## Keep in mind every session

- **`COMPUTE-NEIGHBORS-CRON.md`** — Vault, secrets, `pg_net`, staggered schedules.
- Staging-only **`git push`** unless user asks for production.

---

## Supabase migrations checklist (hosted DB)

| Migration | Purpose |
|-----------|---------|
| **`20261126180000_show_review_accepts_season_score.sql`** | A whole-show review can hang on the season-average score. No new column. Circle reads count that review. **Applied on staging 2026-11-26.** Not on production. Running it on production does not change **7.0.187**. Do not **`supabase db push`**. |
| **`20261123120000_circle_publish_show_average.sql`** | A published show is one score: the season average, or the whole-show score when no season is scored. Season cards and season reviews stay off the circle. **Applied on staging and production 2026-11-24.** |
| **`20261120190000_rating_reviews.sql`** | Reviews beside a score. One row per person per title (`season_number` 0) or season. Deleting the score deletes the review. **Applied on staging 2026-11-20 and production 2026-11-24.** Do not **`supabase db push`**. |
| **`20260925120000_season_ratings.sql`** | Season scores, `ratings_effective`, circle publisher lines. **User: applied prod 2026-10-08.** Redeploy **`match` `1.0.1`** and **`compute-neighbors` `1.0.2`** (done on prod that night). |
| **`20260924140000_pulse_catalog_daily_region_ca.sql`** | Pulse region check allows **CA**. **User: applied prod 2026-10-08** after **`20260924130000`**. |
| **`20260924130000_pulse_catalog_daily_region.sql`** | Pulse key **`(utc_date, region)`**, regions **US** / **IN**. **User: applied prod 2026-10-08.** |
| **`20260924120000_profiles_availability_region.sql`** | **`profiles.availability_region`** + **`show_language_first`**. **User: applied prod 2026-10-08** (column check had returned no rows before the run). |
| **`20260918153000_prepare_account_deletion.sql`** | **`prepare_account_deletion()`** — leave/transfer circles, wipe public user rows before Edge **`delete-account`**. **Applied staging + prod.** |
| **`20260731120000_device_push_tokens_circle_badge.sql`** | **`device_push_tokens`** + register/unregister RPCs + **`get_user_circle_unseen_total`** — APNs badge/banner (**7.0.78+**). **Applied staging + prod.** |
| **`20260616120000_circle_site_rating_together_rows.sql`** | **`site_rating`** on **together** circle strip/grid rows (**`get_circle_rated_strip`**, **all**, **top** RPCs) — **7.0.62**; apply on each hosted DB. |
| **`20260615120000_platform_growth_daily.sql`** | **`platform_growth_daily`** UTC stats (cumulative + **`new_*`**); **`ratings.created_at`**; refresh RPCs; optional **`pg_cron`** **`platform-growth-daily-utc`**. |
| **`20260614120000_get_my_circles_rpc.sql`** | **`get_my_circles()`**: membership-only list + full **`circle_members`** JSON (**fixes ghost list** vs **`creator can read own circle`** + nested RLS). |
| **`20260613120000_circle_invite_share_links.sql`** | Link invites: nullable **`invited_user_id`**, **`invite_token`**, **`invite_email`**, **`expires_at`**, **`revoked`**; pending-label tweak; recipient DELETE declined. |
| **`20260612120000_leave_circle_delete_bypass_rls.sql`** | **`leave_circle`**: **`row_security = off`**, row-count asserts; last-member **DELETE circles** reliable. |
| **`20260611120000_ratings_rls_delete_own.sql`** | **`ratings` DELETE** own row (title detail **Clear rating**). |
| **`20260610120000_profiles_sync_display_name_from_auth_users.sql`** | **`profiles.name`** from **`auth.users`** metadata (+ backfill); email-confirm signup path. |
| **`20260609120000_circles_active_name_unique_ci.sql`** | Globally unique **active** **`circles.name`** (**`lower(trim(name))`**). |
| **`20260608120000_pulse_catalog_daily.sql`** | Shared **Pulse** catalog per UTC day; Edge **`pulse-catalog`** fills. |
| **`20260607120000_log_analytics_watch_chain_rpc.sql`** | **`log_analytics_event`**, **`log_watch_chain_event`**. |
| **`20260606120000_analytics_and_watch_chain_events.sql`** | **`analytics_events`**, **`watch_chain_events`**. |
| **`20260605120000_get_my_circle_unseen_counts_latest_share_at.sql`** | **`latest_share_at`** on **`get_my_circle_unseen_counts`**. |
| **`20260604120000_get_circle_pending_invite_labels.sql`** | **Invites pending** (6.1.5). |
| **`20260603120000_leave_circle_admin_only.sql`** | **6.1.4** leave / admin (**`leave_circle`** baseline). |
| **`20260602120000_get_circle_title_publishers.sql`** | **3b** / **Rated by**. |
| **`20260601120000_circle_members_admins_moderator_rls.sql`** | Admin / moderator RLS. |
| **`20260527120000_circle_member_last_seen.sql`** | **last_seen** + unseen (**5.6.33**). |
| **`20260529120000_creator_leave_transfer_ownership.sql`** | Legacy creator-leave. |
| **`20260528120000_circle_strip_share_activity_order.sql`** | Strip ordering. |
| **`20260524120000_rating_circle_shares.sql`** | Feeds — **required** for circle rated titles. |
| **`20260523120000_watchlist_sort_index.sql`** | **`sort_index`**. |
| **`20260525120000_watchlist_max_30.sql`** | **30** cap. |
| **`20260526120000_watchlist_rls_update_own.sql`** | Watchlist RLS update. |
| **`20260522120000_circles_rated_all_top_grid.sql`** | All/Top RPCs; **`get-circle-rated-titles`**. |
| **`20260506120000_circles_strip_recent_activity.sql`** | Strip ordering. |
| **`20260505120000_circles_name_length_2_32.sql`** | Name length. |
| **`20260503120000_get_circle_member_names.sql`** | **`get_circle_member_names`**. |
| **`20260504120000_profiles_name_not_null.sql`** | Display **`profiles.name`** NOT NULL + backfill. |

**Edge:** **`push-circle-badge`**, **`get-circle-rated-titles`**, **`pulse-catalog`**, **invite suite** — deploy after changes; **`git push` does not deploy**.

---

## Open / follow-ups

**Last session (2026-11-30)**

- **Last note (2026-11-30, passdown):** The user asked for this passdown. Local **7.0.190** is not committed and not on staging or production. **`origin/staging`** and **`origin/main`** are **7.0.187** (`dd8871f`). The uncommitted tree also has the signup screen and **Full cast & crew**. Season rows are score only. The show review stays visible and cannot be selected until a score is saved. One season score becomes the show score and is enough for that review. SQL **`20261126180000_show_review_accepts_season_score.sql`** is on staging only. The user asked if running it on production would affect the current version. It would not. They have not asked to push **7.0.190** or to apply that SQL on production. The user said installed apps are **7.0.187**. Do not upload another binary unless asked. Do not commit **`PASSDOWN-NEXT-CHAT.md`** unless asked. Do not push **`origin/main`** until they ask. Do not **`supabase db push`**. Do not build chat.

**Last session (2026-11-26)**

- **Last note (2026-11-26, passdown):** The user asked for this passdown. Push the signup screen to production tomorrow when they ask. Local **7.0.189** is not committed. An existing account signing up again goes to sign in and is told to use Forgot password. A new account still gets the code. iPhone **Confirm password** scrolls above the keyboard in this build only. The same uncommitted files include **Full cast & crew** (`src/fullCastCrew.jsx`). Do not commit **`PASSDOWN-NEXT-CHAT.md`** unless asked. Do not push **`origin/main`** until they ask. Do not upload a binary unless asked. Mail is already fixed with no app update: `emails.cinemastro.com` is **Verified**. Signup codes and password reset both send. Resend login is the **cinemastrollc** email. Namecheap login is the **tlmahesh** Gmail. Namecheap MX records are under **Mail Settings → Custom MX**, not the host-record list. Do not **`supabase db push`**. Do not build chat.

- **Last note (2026-11-26, which inbox):** Resend is the **cinemastrollc** email. Namecheap is the **tlmahesh** Gmail. `emails.cinemastro.com` is verified. Signup codes and password reset both send. No app update for that. The “you already have an account” signup screen is still only in local **7.0.189** and is not pushed.

**Last session (2026-11-25)**

- **Last note (2026-11-25, full cast & crew):** The user asked to build the cast and crew window in a new file. Local **7.0.188** adds **Full cast & crew** under the cast names, in **`src/fullCastCrew.jsx`**. It is not committed and not pushed. Websites stay **7.0.187** (`dd8871f`). Shrinking **`App.jsx`** is parked under **§23**. Do not split it until asked. Do not **`supabase db push`**. Do not push **`origin/main`** unless asked. Do not build chat. Do not upload another binary unless asked.

- **Last note (2026-11-25, passdown):** The user asked for this passdown while releasing **7.0.187**. Websites are **7.0.187** (`dd8871f`) on staging and production. App Store archive **7.0.187 (25)** was built with Xcode **26.6** and left for the user to upload to TestFlight. Play bundle **`cinemastro-7.0.187-9.aab`** is built. Customers were still on **7.0.182** / **versionCode 8**, and that upload was not confirmed. Store notes should include the changes since **7.0.149**, because some people never saw them. **From your circles** stays at **20**. Play's edge-to-edge warnings and the picture-in-picture suggestion were already on release **8**. Leave them. Android status-bar overlap stays parked. Xcode Cloud still fails because **`node_modules`** is not in git. That is separate from the Mac archive. Another person reviewing a published title is still to test. Word filter, **Report**, and block are later. Do not **`supabase db push`**. Do not push **`origin/main`** unless asked. Do not build chat. Do not upload another binary unless asked.

**Earlier session (2026-11-24)**

- **Last note (2026-11-24, iPhone invite keyboard):** On the **7.0.182** apps, **Invite others** is **Invite a member** and opens with the cursor in **Search by email**. On iPhone the keyboard covers the sheet. On Android the window moves up. **7.0.186** has no email field, so the keyboard stays down on both phones until the host taps **Click here to Share link**. Websites are **7.0.186** (`ec360da`) on staging and production. Store apps stay **7.0.182**. Do not upload a newer binary unless asked. Both SQL files are on staging and production. One circle card is already on the phone from that SQL. The review screen is on the website only. Another person reviewing a published title is still to test. Do not **`supabase db push`**. Do not push **`origin/main`** unless asked. Do not build chat.

- **Last note (2026-11-24, 7.0.186 on production):** The user asked to push **7.0.186** to production. **`origin/main`** fast-forwarded from **`d41a0d9`** to **`ec360da`**. Staging and production web are the same commit. Store apps stay **7.0.182**. One circle card is already on the phone from the production SQL. The review screen arrives on the website when Vercel finishes deploying **`main`**. Do not **`supabase db push`**.

- **Last note (2026-11-24, both SQL files on production):** The user asked to apply both scripts on production. **`20261120190000_rating_reviews.sql`** and **`20261123120000_circle_publish_show_average.sql`** are applied on **`uwexmfmkaifvddnfuvpg`** and recorded in migration history. Reviews went on first. A published show is one line per person. Phone apps on **7.0.182** pick up one circle card from that SQL. The review screen is only in **7.0.186**, which is on **`origin/staging`** (`ec360da`) and not on **`origin/main`**. Do not **`supabase db push`**. Do not push **`origin/main`** unless asked.

- **Last note (2026-11-24, show-average SQL on staging):** The user asked to apply **`20261123120000_circle_publish_show_average.sql`** on staging. It is applied on **`lovpktgeutujljltlhdl`** and recorded in migration history. `get_circle_title_publisher_lines` returns one line per person, season number empty, score = season average or the whole-show score. Whole-show reviews only. Production **`uwexmfmkaifvddnfuvpg`** was not touched. The CLI stays linked to production. Do not **`supabase db push`**. Do not apply this on production until asked. Store apps still split seasons until production has it. Local **7.0.186** is not committed.

- **Last note (2026-11-24, Play is 7.0.182):** The user corrected the store line. Play customers are on **7.0.182** / **versionCode 8**, the same app version as App Store **7.0.182**. **Invite others** is **7.0.183–7.0.184** on the website, so the store apps do not have that sheet. Do not upload a newer binary unless asked.

- **Last note (2026-11-24, Your Picks variety parked):** The user parked changes to **Cinemastro recommends** because few people use that row. Leave **↻ Refresh** as it is. Do not build **Not interested**, a remembered rotation, a mix of similar scores, a rest after a title was shown, or slots for newly arriving titles. **Not interested**, if reopened, is a button on the title screen and hides that title from **Cinemastro recommends** only. Local **7.0.186** is not committed. SQL **`20261123120000_circle_publish_show_average.sql`** is written and not applied. Reviews SQL **`20261120190000_rating_reviews.sql`** is on staging only. Chat stays parked as one room per circle. Do not **`supabase db push`**. Do not push **`origin/main`**.

- **Last note (2026-11-23, circle chat parked):** The user parked chat. It is one room per circle, for the people already in it. This replaces one thread per title. A control on the circle, next to the circle name, opens the room. Recent, All, and Top stay the ratings. A new line leaves an unread mark on that circle. No push on every line. Messages are plain text. Attaching one title to a line can come later. A review does not send an alert. A circle of one person waits until a second person joins. Someone who leaves stops seeing new lines. Word filter, **Report**, and block apply to a message. A store release waits on **Report** and block. Do not build until asked. Local **7.0.186** is not committed. SQL **`20261123120000_circle_publish_show_average.sql`** is written and not applied. Reviews SQL **`20261120190000_rating_reviews.sql`** is on staging only. Do not **`supabase db push`**. Do not push **`origin/main`**.

- **Last note (2026-11-23, one show card looked good):** The user said the one circle card per show looks good. Leave it. The score is the average of the seasons scored. Season scores stay on the title, and **Publish to circles…** there sends that average. Local **7.0.186** is not committed. SQL **`20261123120000_circle_publish_show_average.sql`** is written and not applied. Released App Store and Play apps still show a card per season until that SQL is applied on production. Do not apply it until asked. Do not **`supabase db push`**. Do not push **`origin/main`**. Reviews are local, SQL on staging only. Another person reviewing a published title is still to test. Do not build chat. Word filter, **Report**, and block are later.

- **Last note (2026-11-23, one show card):** The user chose one published score per show. It is the average of the seasons scored. Season scores stay on the title list, and **Publish to circles…** there sends that average. Local **7.0.186** no longer draws a circle card per season. SQL **`20261123120000_circle_publish_show_average.sql`** is written and not applied. Released App Store and Play apps still show a card per season until that SQL is applied on production. Do not apply it until asked. Do not **`supabase db push`**. Do not push **`origin/main`**.

- **Last note (2026-11-20, reviews look good, not final):** The user said the review flow looks good so far. Still to test: another person writing a review on a title that is published to a circle, then the green pill, the one-at-a-time pager, and the gold note in **Rated by** and in ratings from your circles. Finalize tomorrow. Do not commit **7.0.185**, do not deploy the website, and do not apply the SQL on production until then. Staging SQL is already applied. Word filter, **Report**, and block stay later. Do not build chat.

- **Last note (2026-11-20, reviews SQL on staging):** The user asked to apply the reviews SQL on staging. **`20261120190000_rating_reviews.sql`** is applied on **`lovpktgeutujljltlhdl`** and recorded in migration history. The table, the two circle functions, and account deletion that wipes reviews are there. Production **`uwexmfmkaifvddnfuvpg`** is not applied. The CLI is still linked to production. Do not **`supabase db push`**: staging history is missing many versions that are already live. Local reviews stay **7.0.185**, not committed. Websites are still **7.0.184**. Word filter, **Report**, and block are later. Do not build chat.

- **Last note (2026-11-20, reviews built locally):** Reviews are in local **7.0.185**. SQL **`20261120190000_rating_reviews.sql`** is written and not applied. Do not **`supabase db push`** or deploy until asked. A review is 500 characters, one per person per title or season, and cannot exist without a score. Word filter, **Report**, and block are later. Do not build chat. Websites are still **7.0.184** (`d41a0d9`). App Store **7.0.182 (23)** was being submitted. Future iPhone archives use Xcode **26.6**, not **27.2**.

- **Last note (2026-11-20, reviews):** User asked for this passdown and said the next chat will build reviews. Reviews are a separate table **`rating_reviews`**. A review cannot exist without a score. **Clear rating** warns that the review will be deleted when one exists. Names show only in circles. On the Cinemastro page the words have no name, and the **Review** tab says so. Do not build chat. Do not **`supabase db push`** until asked. Websites are **7.0.184** (`d41a0d9`). App Store **7.0.182 (22)** crashed on open and was removed from review. **7.0.182 (23)** opened in TestFlight and the user was submitting it. Future iPhone archives use Xcode **26.6**, not **27.2**.

- **Last note (2026-11-20, passdown):** User asked for this passdown. **Share link** opens the phone’s own share sheet. It does not open a Cinemastro contact list, and Cinemastro never reads the host’s contacts. Sending the link does not add anyone. Each person opens the link, signs in, and taps Join. Do not build until asked. Backlog stays **(1) Invite others**, **(2) Review and chat**. Later includes the New this week circle top picture: a title someone else in a circle scored this week becomes the top picture; otherwise the biggest streaming premiere, then the widest theatrical opening; rows stay newest first; a small mark when a circle has already scored that title. Websites are **7.0.182** (`bb50b48`). App Store **7.0.182 (22)** is in review. Play customers are on **7.0.181** / **versionCode 7**. Local Play bundle **7.0.182** / **versionCode 8** was built and is not confirmed uploaded.

- **Last note (2026-11-20):** User asked to add a New this week idea to the backlog. Do not build it. When someone else in a circle has scored a title from this week, that title is the top picture. If nobody has, the top picture stays the biggest streaming premiere of the week, then the widest theatrical opening. The rows stay newest first. A small mark on a row poster when a circle has already scored that title. It sits behind **(1) Invite others** and **(2) Review and chat**. Websites are **7.0.182** (`bb50b48`). App Store **7.0.182 (22)** is in review. Play customers are on **7.0.181** / **versionCode 7**. Local Play bundle **7.0.182** / **versionCode 8** was built and is not confirmed uploaded.

- **Last note (2026-11-19, later):** User asked to keep per-season publish in the backlog. Do not build it. A scored season should be publishable on its own. Today **Publish to circles** shares the whole show. That needs the share to remember the season. Play **7.0.181** / **versionCode 7** is released. App Store **7.0.181 (21)** was submitted and is not confirmed live. Local **7.0.182** (circle pills: no Ratings word, blank row, Recent / All / Top on the next row, no line) is not committed. Remotes stay **7.0.181** (`786b185`). Backlog, do not build until asked: **(1) Invite others.** **(2) Review and chat.** Per-season publish and everything else are later. iPhone Duo open-screen layout was discussed and not built.

- **Last note (2026-11-19):** User asked for this passdown after **7.0.181** was pushed to production. **`origin/staging`** and **`origin/main`** are **`786b185`**. Discover shows a short title list while typing. The iPhone app hides the keyboard checkmark. Safari keeps it. The store archive is not built. Stores stay **7.0.149**. Backlog, do not build until asked: **(1) Invite others.** **(2) Review and chat.** Everything else is later.

- **Last note (2026-11-19, production):** User asked to ship the current version to production. **`origin/staging`** and **`origin/main`** are **7.0.181** (`786b185`). Discover shows a short title list while typing. The iPhone app hides the keyboard checkmark. Safari keeps it. The store archive is not built. Stores stay **7.0.149**. Backlog, do not build until asked: **(1) Invite others.** **(2) Review and chat.** Everything else is later.

- **Last note (2026-11-18, production):** User asked for this passdown after **7.0.179** was pushed to production. **`origin/staging`** and **`origin/main`** are **`95d3e22`**. Page names are the accepted gold box. Streaming filters are joined boxes on the Now Streaming line. Now Streaming and Now Playing have no tagline. Both second rows are **Popular this week**. On a phone, a short tagline shares the heading line and a long one is left off. The Indian page shows In theaters and Streaming together. Next build, when asked: **Invite others**. Backlog, do not build: (1) owner removes a member, and that person cannot rejoin through an open link; (2) review follows a published rating, and a chat stays on that title inside one circle, with an alert only when the chat starts. The user still wants to discuss review and chat with others. Stores stay **7.0.149**.

- **Last note (2026-11-18, later):** User accepted the page-name box and asked for a passdown while it was still local. That look is now on staging and production inside **7.0.179**. The **7.0.165** small-uppercase bar was the earlier pass. Do not treat it as final.

- **Last note (2026-11-18):** User asked for this passdown. Live website was still **7.0.161**. Local **7.0.162–7.0.164** was the wordmark and the first dark heading bar. Those two are now on staging inside **7.0.165**. The accepted box is the later local note above.

- **Last note (2026-11-16):** User asked for a passdown after **7.0.161** was pushed to production. Website staging and production are commit **`8cb14e7`**. App Store and Play stay **7.0.149**. The phone-contact invite was later replaced by **Invite others**. Opening page loads first (weekend: New this week and Circles; other days: Circles), then the rest of the ratings, then Your Picks. A circle show poster and a season poster stay separate.

- **Last note (2026-10-10):** User asked to build the saved **New this week** list and to leave Japanese animation off it. **7.0.151** is local only. The shared row needs SQL **`20261010180000`** and Edge **`new-this-week-catalog` `1.0.0`**. Play **7.0.149** is released. App Store **7.0.149 (19)** was in review. Leave Canada and India off the App Store until **7.0.149** is what iPhone customers get.

- **Last note (2026-10-09):** User asked for this passdown after pushing **7.0.147** to production. **`origin/staging`** and **`origin/main`** are **7.0.147** (`1e12e47`). The website has the full-width featured picture, **New to Streaming**, **New in Theaters**, and the signed-out **Cinemastro lets you…** block. App Store **7.0.143 (17)** was uploaded and was **Waiting for Review** (TestFlight-ready email also arrived). Play AAB **versionCode 4 / 7.0.143** was built and a Production release was started; confirm whether it was sent. Those store binaries do not include **7.0.144–7.0.147**. Do not add Canada or India until the new store build is the live version. Xcode Cloud’s failed email is **`node_modules`** missing in git, not a bad archive. Named circle rating notifications stay parked. Prod Edge was already **`pulse-catalog` `1.2.0`**, **`match` `1.0.1`**, **`compute-neighbors` `1.0.2`**. This website push did not redeploy Edge or apply SQL. Web is the release before India (about **2026-10-11**).

- **Last note (2026-10-09, earlier):** User asked for a passdown after **7.0.143** reached production web. Poster cards have no title under the art except the featured **New this week** picture, which was restored in **7.0.145**. TV season is **TV · year · S#** on other posters. **Rated by** is name and score only. Circle scores and **1 of N rated** stay.

- **Last note (2026-10-09, earlier):** User asked to commit the New this week poster polish to **staging only**. **7.0.142** went to **`origin/staging`** first. It is now included in the **7.0.143** production push. Just arrived and In theaters have no title under the poster. The score badge is on the lower right. Just arrived shows a service logo on the lower left when one exists. Circle card stays accepted.

- **Last note (2026-10-08):** User asked to upload **7.0.131** to staging only. It is on **`origin/staging`**. **`origin/main`** was not pushed and is still **7.0.87**. India step 2 asks **What other cinema do you watch?** (**Hollywood / English**, **Other cinemas**, **Skip** as the word alone). **Confirm password** is in **7.0.130** on that same push. Circle card stays accepted.

- **Last note (2026-10-05):** User asked to **park** (not build) a Profile **text size** choice: **Small** (today’s size), **Medium**, **Large**. Reading text only; posters, pills, bottom menu, and button boxes stay put. Do not follow the phone text-size setting. Logged under **§ Master list → Product — prioritized next builds → Profile**.

- **Last note (2026-10-05), shipped locally 2026-10-08:** **In your circles** was parked, then built and revised through **7.0.129**. See the **2026-10-08** last note. Do not rebuild it.

- **Last note (2026-10-04), shipped locally 2026-10-08 as 7.0.130:** User asked to **park** (not build) a **confirm password** field on Create account, then later asked to build it. See the **2026-10-08** last note. Profile “saved” confirmation was discussed and left as-is.

- **Last note (2026-09-26):** User asked to **park** (not build) the startup **login flash** fix — one rotating Cinemastro icon instead of login flash + circle spinner, login only if actually signed out, never spins forever. Logged under **§ Master list → Product — prioritized next builds → Home / landing**.

- **Last note (2026-09-26):** User asked to **park** (not build) the **New this week** weekend landing page (Thu night–Sun home; feature + Just arrived + In theaters). Logged under **§ Master list → Product — prioritized next builds → Home / landing**; mock is in the Cursor canvases folder only.

- **Last note (2026-09-26):** User asked to **park** (not build) the circle rating notification idea — name the rater, newest rating first, quiet repeat saves. Logged under **§ Master list → Product — prioritized next builds → Circles**.

- **Last note (2026-09-24):** **7.0.89** local — India In Theaters + title cert/date/where-to-watch. Streaming and Pulse not switched yet. SQL **`20260924120000`** applied on staging. Not committed. iOS **7.0.87 (16)** in review. Play **Production in review**. Store CA/IN after Play is live. Check **`COMPUTE-NEIGHBORS-CRON.md`** if MAU jumps after approval.

- **Shipped:** **7.0.87** on **`origin/staging` + `origin/main`** — Recent posters drop corner badge; **1 of 11 rated** under orange pill; same on All/Top; hidden for solo circles. Web-only.

- **Supabase refs (do not swap):** **staging** **`lovpktgeutujljltlhdl`**; **prod** **`uwexmfmkaifvddnfuvpg`**.

- **Parked:** CA/IN region work; confirm-email custom scheme / https interstitial (Mail works; Cox miss was webmail); **§1g.k**; Android status-bar overlap (needs AAB); **1a–1e**, **§1f**, **§1g.1**.

---

*Trim **Open / follow-ups** when updating; archive older narrative to **`PASSDOWN-ARCHIVE.md`** if needed.*
