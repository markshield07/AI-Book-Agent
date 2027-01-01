# The Social Media workspace (social desk)

One app, two workspaces. The switch at the top of the sidebar (or the top bar on a phone) moves between:

- **Editor**: The Master Editor, unchanged (books, review, publishing).
- **Social Media**: the marketing desk for a published book. Built from the "Collateral Hearts social desk" prototype (2026-12-13), with everything saved in the app's database so approvals made on one phone show up everywhere.

## What it does

| Tab | What happens there |
| --- | --- |
| **Approve** | A week strip and the day's drafts. Every post idea is drafted twice, as a **TikTok** video script (on-screen hook, shot list, caption) and a **Facebook** graphic with caption, tagged with one goal: **Reviews**, **Sales** or **Followers**. Approve, edit or reject each version. Approved posts can be copied, sent to Buffer, marked posted and given their numbers. Facebook posts have a **Make graphic** button that renders the square image in the browser from a style image. |
| **Library** | The book (linked from the Editor, so quotes come from the real manuscript), Amazon link, pitch, **brand voice** (pre-filled with the pro-Black default), goal mix, ideas per day, daily drafting on/off, weekly ad cap, Buffer channels, up to 20 style images and the spoiler zones. |
| **Ads** | Weekly budget meter. Boost candidates are Facebook posts already live and doing at least as well as the median. $3 to $7 each, never over the weekly cap ($20 at most), every one approved by a person. The app never spends money: you run the boost in Meta. TikTok stays organic. |
| **Results** | Baseline and weekly numbers (KU royalties and pages, sales, reviews, followers), this week's mix, and performance by goal, platform and post type. After two weeks and 6 measured posts it recommends a new goal mix, which you can apply with one tap; the writer is also told which formats work best. |

## How drafts are written

- The worker (`npm start` runs it) keeps **today and the next two days** stocked: 5 post ideas a day by default, each for both platforms. You can also press **Draft posts for this day**.
- Drafts are written by **Claude through Claude Code on your subscription** (`AI_SOCIAL_MODEL`, default `sonnet`; `AI_SOCIAL_EFFORT`, default `medium`). No API key, no extra cost. With `AI_PROVIDER=rules` (tests, CI) offline templates are used.
- Each day gets a rotating ~9,000-word excerpt of the book. **Spoiler-zone chapters are never sent.** The first time, Library asks for permission to send excerpts to Claude (the same permission the Editor uses).
- Guards, enforced in code, not just in the prompt (`src/lib/social/generate.ts`, `book.ts`):
  - A quote must appear **word for word** in a non-spoiler chapter (curly/straight quotes and dashes are folded). Anything else in quotation marks must also be in the book.
  - Any forbidden spoiler word anywhere in either version throws the whole idea out.
  - Captions over the platform limit are thrown out.
  - Posts with `{{blanks}}` (the starter week) or spoiler words can't be approved.
- Nothing is invented as fact: the writer is told never to make up reviews, ratings, sales or rankings.

## Posting

- **By hand (works today):** Copy script / Copy caption, download the graphic, post, then tap **Mark posted**.
- **Buffer:** create a personal API key in Buffer (free plan: 1 key; Settings → API), add `BUFFER_API_KEY="…"` to `.env`, restart, then pick the Facebook and TikTok channels in Library. **Send to Buffer** creates a Buffer *draft* at the planned time; attach the graphic or video in Buffer and schedule it. Media can't be uploaded from here because Buffer needs a public URL and the app is home-network only.
- Numbers are entered by hand for now (Buffer and the platforms' analytics APIs can be added later).

## Not built yet (phase 2)
Replying to comments and engaging with other Black authors' and readers' content. Daily phone notifications.

## Code
`src/lib/social/*` (planning, writer, guards, queue, results, Buffer, starter week, images), `src/app/(app)/social/*` (pages and server actions), `src/components/social/*`, `src/components/WorkspaceNav.tsx`, `src/app/api/social/images/*`. Tests: `tests/unit/social.test.ts`, the "Social Media workspace" section of the attack suite, and `tests/e2e/social-workflow.ts` (`npm run test:e2e:social`).

## Previews, the queue and the manuscript

- **Preview:** tap a post's picture (or Preview / Play preview) to see it as a Facebook feed post with its graphic, or as a playable vertical video preview of the TikTok script.
- **Queue:** approving a post puts it in the Queue tab for its planned day and time. If that time has already passed (or is less than 15 minutes away), it moves to the next day at the same time.
- **Buffer (approve = schedule):** with `BUFFER_API_KEY` set and channels picked in Library, approving a Facebook post uploads its graphic to Buffer and schedules it to publish by itself at its time. Approving a TikTok post creates a Buffer *reminder* (TikTok needs the video she films): Buffer notifies the phone at that time, and she posts it from the Buffer app. If Buffer won't schedule a post, it is saved as a Buffer draft and the card says why. Undo, Reject or editing an approved post takes it back out of Buffer.
- **Manuscript:** Library can upload the manuscript directly (DOCX, EPUB, TXT or Markdown). It becomes a book in the Editor and is linked for quotes.
- **Time zone:** days and times follow the server's time zone. On Render, `TZ=America/Los_Angeles` is set in render.yaml.

## Connect Facebook (direct)

Approving a Facebook post can schedule it straight onto the book's Facebook Page (Graph API, no Buffer):

1. At developers.facebook.com create an app (type Business), add **Facebook Login for Business**.
2. Under Valid OAuth Redirect URIs add the address shown in Library → Facebook (on Render: `https://<your-service>.onrender.com/api/social/facebook/callback`).
3. Copy the App ID and App Secret into `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET` (Render → Environment).
4. In Library press **Connect Facebook**, sign in, allow the Page, and pick it.

The app can stay in Development mode: Meta lets an app publish to Pages managed by its own admins without app review. Page tokens are stored encrypted (key derived from the App Secret) and are left out of the data export. Facebook schedules 10 minutes to 30 days ahead; posts are uploaded with their graphic (`/{page}/photos`, `published=false`, `scheduled_publish_time`). Undo, Reject or editing deletes the scheduled post. TikTok still needs the filmed video, so it stays a reminder (Buffer, if connected).

## Weekly campaign review and TikTok photos

These changes supersede the older reminder-only instructions. Open Social Media → Review the next 7 days. Draft missing days fills empty days using the normal writer, author consent and spoiler checks. It leaves days that have an existing draft or approval alone. The shortlist favors three sales days, three conversation days and one review day when the configured mix allows. Inspect the day for alternatives or missed time slots. This does not limit manual posting. New Facebook sales drafts include the configured Amazon URL before validation. Check older captions manually.

Connect the correct Buffer channel in Library, check the TikTok profile link, and use author-owned media. Preview TikTok photo renders the square card locally. Check cropping, caption, timing, promotional disclosure and AI media label before selecting Approve & schedule TikTok photo. This calls Buffer for automatic photo publication. Verify the first scheduled item in Buffer before approving more. Approve & remind me keeps the filmed-video workflow. On a timeout inspect Buffer before retrying to avoid duplicates.

Optional experimental reporting requires a personal Buffer API key. Set SOCIAL_BUFFER_METRICS=1 and restart the worker. Every six hours it checks up to 16 recent automatically scheduled Buffer posts with empty metrics. It captures a single available snapshot with positive views from 24 hours through day seven, marks confirmed sent posts posted, and leaves manual numbers alone. Use one metrics worker. Direct Facebook posts, reminders, missing views and unsupported metrics need manual recording. Enter organic outbound link clicks separately, ideally at the same age as the views. Buffer clicks may include other interactions.

Ads → Sales test suggests one Facebook test using the remaining approval allowance, up to $5 total. Enter comparable organic numbers before paid traffic. Exclude externally boosted posts from the input. The test requires at least 100 views each, three older observations within 30 days and at least three clicks on the candidate with a click rate at least 50% above the earlier median. These are pilot rules, not statistical significance. Engagement ideas remain available separately. The weekly meter tracks local approvals only. Check actual spend and set a campaign end and lifetime limit in Meta. No ad API is called.

Verify locally with npm run typecheck and npx vitest run tests/unit/campaign.test.ts tests/unit/social.test.ts against a test database. Check the weekly route and a controlled Buffer schedule before using real campaigns. No new dependencies or migration.

## Animation Studio

Open Studio for the Collateral Hearts trailer presets, or Open Studio on a TikTok card to work from that draft. The preset starts in Character mode. Use an authorized clip or generate movement from a photo under AI direction. Motion mode supports stills and text-only cuts. The Studio never approves, schedules or edits the underlying post. The Collateral Hearts trailer credit defaults to Ashlei Moore when the saved credit is blank or the owner name Mark. Editing the end card does not change the manuscript or Social Library.

- 0–3s, 3–6s and 6–8s show the hook, turn and payoff. Use one continuous clip or replace shots two and three individually. Each replacement starts at its first frame. The main clip continues underneath, and short clips hold their last frame. Choose Library images or local JPG, PNG, WebP, MP4, MOV or WebM files up to 100 MB each that your browser can decode.
- 8–10s reveals the front cover, credit and invitation. Studio looks for a Library image with “cover” in the filename or description. Check the selection or choose your own front cover. Without artwork the last card uses type only.
- Sound design adds a heartbeat or wind, swells and a reveal impact. Choose Silent or supply an authorized audio clip up to 10 MB to replace the effects. Source videos are muted. Audio stays in this tab.

Play the cut to check movement, copy and timing. Keep this tab visible while exporting the 10-second 1080 × 1920 canvas recording. Download the MP4 or WebM and copy the post before navigating away. Local edits and files are temporary. Review disclosures before posting.

### Character references and rendering

1. In My characters, add Nia, Tate or another fictional character. Save one to three clear, authorized portraits and signature details for each. Replacing portraits replaces the whole set. The workspace stores resized JPEGs and notes in the social database. These are shared within the workspace and separate from the general style board. Delete a character under Edit.
2. Confirm the checked cast before each generation. Studio checks single names mentioned in the selected draft or preset, up to three. A local preview is immediate and free. Local playback, imported footage and local export make no model requests.
3. Choose High (default) or Medium. Direct with Astra uses the selected effort and sends the story, shot direction, main frame if any and selected profiles to OpenAI. With cast selected, a second Astra request uses the image tool to compose a new opening frame. Both requests are reserved against the daily cap up front, even if one fails. Review the frame and check that likenesses match before paying for video. References guide consistency but do not guarantee it.
4. Render with Runway sends the reviewed frame and direction. The server checks these against a receipt from Astra for this user. Changing the source, cast, effort or direction requires new direction. Check the resulting video before downloading.

The exporter rebuilds the container index and duration locally from media samples, puts MP4 metadata at the front, and verifies the duration and expected tracks. Re-export an older project to create a new file. Already downloaded files remain unchanged.

### Optional providers

Hosted settings require APP_PASSWORD. Keep credentials server-side. Both services default off. AI_PROVIDER=rules disables both, including during CI. To enable a service set its key and a positive daily attempt count and restart. These settings only affect the Studio. They do not change the existing manuscript editor or automated daily draft provider.

- OPENAI_API_KEY and STUDIO_ASTRA_DAILY enable GPT-6.3 Astra via the Responses API. Set the daily cap to at least 2 for a cast scene and enable access to the GPT Image tool (gpt-image-2.5-sunburst). It suggests three connected lines, timed physical action, a mode, lighting, color treatment, sound design, description and tags. No full manuscript is sent by this action. Treat copy as marketing, never a verified quotation.
- RUNWAYML_API_SECRET and STUDIO_RUNWAY_DAILY enable a separately billed Runway Gen-4 Turbo character render. With an authorized fictional reference select Character and check the direction. Only the JPEG frame and direction go to Runway. New footage is generated at 720 × 1280 and composited in the full-HD layout. Jobs may take minutes. Resume retrieves the same job from this browser while the provider output is available. Save promptly. Forgetting a job does not cancel the provider charge.

The limits count attempts across the author workspace per UTC day, including failures. A missing or invalid cap disables new requests. Valid integers are 0–999 with an effective maximum of 100. Set provider budgets separately. No provider is called on page load and neither operation publishes or buys ads.

### Local creative companion

See [companion setup and data flow](../companion/README.md). The optional subscription workflow has its own queue and requires no OpenAI or Runway keys on Render.
