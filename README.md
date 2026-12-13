# Recipe Box

Recipe Box is a private household cookbook for saving family recipes, keeping their original versions, and sharing individual recipes. The owner signs in with one household passphrase on each device. Recipients open shared links without an account.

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

## Photo import

Choose up to four pages. The app uses the browser's image decoder for orientation and supports JPEG, PNG, WebP, and HEIC/HEIF where the browser can decode those formats. Rotate and reorder pages before scanning. Recipe Box compresses photos to JPEG and strips image metadata during conversion. The source pages remain available to the owner after saving.

Printed OCR runs in the browser using the Tesseract worker, WASM, and English data copied from locked npm packages during installation. Use **Fill recipe draft** to transfer recognized fields, then compare them with the source photos. Use **Paste text** for copied recipes or text from iPhone Live Text. **Enter manually** keeps any attached photos.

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

The browser acceptance suite covers Chromium. Before launch, check physical iPhone Safari camera capture, HEIC and rotated photos, a full four-page OCR import, Live Text paste, Messages delivery and opening as a guest, the keyboard and dialog focus, and guest printing.
