# Recipe Box

Recipe Box is a private household cookbook for saving family recipes, keeping their original versions, and sharing recipes or family collections. The owner signs in with one household passphrase on each device. Recipients open shared links without an account.

## Local development

Use Node.js 22.12 or newer.

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run db:local
npm run dev
```

Open the URL shown by Vite and sign in with the value in `.dev.vars`. The development configuration uses the local D1 UUID `11111111-1111-4111-8111-111111111111`. Re-run `npm run db:local` after pulling migrations. Keep real recipes, source photos, passphrases, and database state out of Git.

```sh
npm run typecheck
npm run test
npx playwright install chromium
npm run test:browser
npm run build
```

Both test commands build the app and use fresh local D1 instances with synthetic data. The Playwright suite exercises the built app with separate owner and guest contexts, a second editing tab, and 320 px and desktop-width Chromium layouts. Use `RECIPE_BOX_CHROMIUM` to select a local Chromium executable.

## Recipe versions and sharing

The first reviewed save is revision 1, the **Original**. Cookbook links open the latest revision as **My version**. **Version history** opens older revisions, and restoring one records a new latest revision. If another device saves first, the editor keeps its unsaved draft and shows the newer version for comparison.

Each share link captures the version shown in the preview and the checkbox setting at the moment the link is created. **Include my notes** starts unchecked each time. Active links can be copied, sent using the device share sheet where available, or revoked individually. Keep the full URL, including the part after `#`, when copying a link. The browser sends the token in an authorization header. Owner-only data, including source photos and raw import text, stays outside the shared recipe response. Problem reports from guests record the exact shared revision in the owner's Reports inbox.

## Cooking, groceries, and meal queue

Choose a preset or enter a custom multiplier in **Scale recipe**. Scaling recalculates recognized amounts and yield for that view. Grocery selection and Cook Mode use those amounts. The saved recipe, original, and version history retain the recipe as entered. Cook Mode keeps the current step, ingredient checklist, and timer deadlines in the current browser tab. Explicit step amounts are adjusted when the ingredient and unit can be matched. Keep the app open for the timer sound.

**Plan & shop** holds an optional-date meal queue, a household grocery list, and private **Made it** entries tied to the recipe revision cooked. Compatible grocery amounts combine, and the plain-text list is available for copying or sharing. Cooking-entry photos and notes stay private.

## Family collections and backup

Add recipes under **Collections**. Choose current versions or originals when previewing a printable cookbook or creating a revocable, account-free link. Notes and source-card images are separate opt-ins and start off. Use the browser print dialog to save a PDF.

A private ZIP backup includes recipe revisions, notes, source photos, collections, the meal queue, and cooking entries. Restore adds missing records and can be retried safely. Existing recipes and collections retain their data. Active share links, grocery items, and account sessions are outside the backup.

## Photo and website import

Choose up to four pages. The app uses the browser's image decoder for orientation and supports JPEG, PNG, WebP, and HEIC/HEIF where the browser can decode those formats. Rotate and reorder pages before scanning. Recipe Box compresses photos to JPEG and strips image metadata during conversion. The source pages remain available to the owner after saving.

Printed OCR runs in the browser using the Tesseract worker, WASM, and English data copied from locked npm packages during installation. Use **Fill recipe draft** to transfer recognized fields, then compare them with the source photos. Use **Paste text** for copied recipes or text from iPhone Live Text. **Enter manually** keeps any attached photos. **Scan a stack** groups up to 40 selected photos, with one to four pages per recipe. Each group uses the same review screen before it is saved.

**Import website** extracts structured recipe data from supported public HTTPS pages and retains the source link. Recipe Box flags a previously saved URL and leaves the final decision to the owner. Paste or scan the recipe if the website returns no recipe data. **Tag multiple recipes** adds one tag across selected recipes while retaining the originals.

### Optional handwriting

Leave `RECIPE_BOX_ENABLE_HANDWRITING` unset for the default local and production builds. Setting it to `1` adds a Cloudflare Workers AI binding for the Moondream model. The owner must confirm before a selected photo is sent. The Worker allows up to eight handwriting requests per household in a 24-hour window and prompts the provider to mark uncertain text as `[unclear]`.

The integration follows the documented model schema. Before enabling it for the household, verify the live `query` response and review transcription quality with representative synthetic handwritten cards, including ambiguous fractions. Printed OCR, paste, and manual entry are available with the feature off. [Workers AI model documentation](https://developers.cloudflare.com/workers-ai/models/moondream3.1-9B-A2B/)

## Cloudflare launch

After launch approval, create one D1 database in the intended Cloudflare account and use its UUID. Provide a strong, randomly generated passphrase of at least 24 characters through an untracked secrets file containing `COOKBOOK_KEY=...`. Run the following from the project root with the production UUID and a path to that secrets file in your environment.

```sh
npx cf auth login
npx cf d1 migrations apply "$RECIPE_BOX_D1_ID"
npx cf deploy --dry-run --no-provision
npx cf deploy --no-provision --secrets-file "$RECIPE_BOX_SECRETS_FILE"
```

The local migration command always targets the checked-in development UUID. The deployment configuration reads the production UUID from the exported `RECIPE_BOX_D1_ID` environment variable. Rotate `COOKBOOK_KEY` by deploying a newly generated value. Sessions tied to the previous key become invalid immediately and each device signs in again. Use a newly generated key for each rotation. Production should use HTTPS for the secure cookie, share sheet, and clipboard access.

The browser acceptance suite covers Chromium. Check physical iPhone Safari camera capture, HEIC and rotated photos, a full four-page OCR import, Live Text paste, Messages delivery and opening as a guest, the keyboard and dialog focus, and guest printing.

### Weekly planner
Apply migration 0006_week.sql before release. In Plan & shop choose Weekly planner. Pick a day and search by ingredient or recipe. Queued meals and favorites get priority. Enter the usual and planned serving counts or choose a multiplier. Open a scheduled meal to cook at the saved scale. Drag a meal to another day or use Move or remove on a phone.

Build grocery list previews unsent meals. Uncheck ingredients you have. Sending marks each included meal as shopped. Removing or rescheduling a meal leaves existing groceries alone. Grocery categories are estimates. Weekly slots are private household records and are separate from the older queue and ZIP backup.

### Voice controls and imports

In Cook Mode, opt into English voice controls in a browser with SpeechRecognition. Recognition may use the browser vendor’s speech service. Closing Cook Mode, backgrounding the app or saying “stop listening” ends the session. “Repeat” displays the scaled step in a screen-reader live region. “Start a timer” uses a single unambiguous step duration. Otherwise say a duration, such as “set a five minute timer”.

In Add recipe, Instagram & TikTok reads accessible public post descriptions and TikTok video metadata. It does not use login cookies or transcribe videos. Review the caption before filling the draft. For private or incomplete posts, paste the caption or scan screenshots.

Import PDF processes up to four consecutive pages from an unlocked file up to 30 MB locally. Selected pages become source images. Pages with little selectable text go through the printed text reader. Check incomplete scans and multi-column layouts against the page previews.

### ReciMe

In ReciMe open one recipe, tap Share → Export as PDF → Save to Files. In Add recipe → ReciMe choose the PDF. The importer reads the entire file locally (up to four pages and 30 MB). Review the extracted text, tap Fill recipe draft, and compare the amounts and steps against the page previews before saving. For longer recipes, paste the text instead. Use separate lines for Ingredients and Directions.

Try ReciMe link uses the existing public website reader. It needs structured recipe data on the page. If the link requires an app or a login, use the PDF instead. This does not sign into ReciMe or sync an account.
