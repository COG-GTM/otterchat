# otterchat architecture

This is the map of the whole monorepo on `main`: what each workspace package
does, how they talk to each other, and where state lives. Per-app detail lives
in each app's README; the chat runtime is covered end to end in
[how the chatbot works](../apps/chat/docs/how-the-chatbot-works.md).

![otterchat architecture](diagrams/architecture.svg)

The diagram source is [`diagrams/architecture.dot`](diagrams/architecture.dot)
(Graphviz). Edit it, then run `docs/diagrams/render.sh` to regenerate
[`architecture.svg`](diagrams/architecture.svg) and
[`architecture.png`](diagrams/architecture.png). Rendering needs Graphviz
(`apt-get install graphviz fonts-dejavu` or `brew install graphviz`).

## Layout

| Path | Package / runtime | What it is |
| --- | --- | --- |
| `apps/chat` | `otterchat` · Next.js 16 + eve, Capacitor iOS/Android | The chat app. The only thing the main Vercel project builds (Root Directory `apps/chat`). |
| `apps/twitter` | `otterchat-twitter` · React 19 + Vite + Vercel Functions | X (Twitter) post-detail prototype plus the X relay and OAuth connect functions that feed the Devin "Twitter Monitor" automation. |
| `apps/vote` | `ottervote` · Next.js 16, port 3100 | Human-preference voting for otterimage pairs. Own Neon database. |
| `packages/ui` | `@otterchat/ui` | Shared design tokens (`theme.css`) and shadcn primitives used by `apps/chat` and `apps/vote`. |
| `otterimage/` | Python (GPU sandbox + Modal) | FLUX.2-dev LoRA training (SFT and DPO) and the Modal inference endpoint `apps/vote` calls. |
| `outposts/` | Python on Modal | Devin Outposts golden-demo worker image and its display wrapper. |
| `src/otterchat/`, `pyproject.toml`, `uv.lock` | Python (uv) | Python project root for the Modal code. `src/otterchat` is only a placeholder `main()`. The trainers' own dependencies (e.g. PyYAML) are in `otterimage/requirements.txt`, which the Outposts GPU image installs; the root project does not include them. |
| `.github/workflows/chat-tests.yml` | GitHub Actions | On PRs and `main` pushes that touch `apps/chat/**`, `packages/ui/**`, the root `package.json`, the lockfile, the workspace file or the workflow itself (or by manual dispatch, unit tests only): runs the chat unit tests, and on such same-repo PRs waits for the PR's Vercel preview and runs the Playwright accessibility tests against it. |
| `.agents/skills/` | Agent skills | Coding-agent skills for working on the repo (Neon, Vercel deploy, Flags SDK, chat best practices, new-feature requirements). Not loaded by the eve runtime; the chat agent's own skills are in `apps/chat/agent/skills/`. |
| `.github/workflows/deploy-modal.yml` | GitHub Actions | Runs `modal deploy outposts/modal_golden_demos.py` on pushes to `main` that touch `outposts/**`, `otterimage/requirements.txt`, the Python project files or the workflow. |

Node packages share one pnpm workspace and lockfile (`pnpm-workspace.yaml`
lists `apps/*` and `packages/*`). Python code shares one uv project at the root.

## apps/chat

A Next.js 16 app wrapped with `withEve(nextConfig)`, which mounts the eve
runtime at same-origin `/eve/v1/*`. The browser talks to eve with
`useEveAgent()` and persists the event stream through server actions in Neon
mode, or in localStorage in browser mode (local development and anonymous chats).

- **Request proxy**: `proxy.ts` (Next.js 16's replacement for middleware)
  guards the page routes (`/`, `/chat/*`, `/auth/*`, `/sentry-example-page`).
  GET, HEAD and any request with a `Next-Action` header (server actions) pass
  through; any other POST gets a 303 redirect to the same URL so it is retried as a GET
  instead of reaching the Partial Prerendering renderer, which fails to resume
  the prerendered shell on Vercel; other methods get 405.
- **Agent**: `agent/agent.ts` picks the text model per message from the
  `otterchatTextModel` auth attribute; tools are `get_weather` and
  `generate_image` (`agent/tools/`), and the agent skill is
  `agent/skills/plan_a_trip.md`. `agent/instrumentation.ts` starts
  `@sentry/node` inside the eve agent runtime with the same on/off rule as the
  Next.js Sentry setup, so tool errors (e.g. `get_weather`) are reported.
- **Channel**: `agent/channels/eve.ts` accepts Neon Auth users, anonymous
  first-chat visitors (`eve_anon_session` cookie), Vercel OIDC and the local
  development identity. It copies the `x-otterchat-text-model` and
  `x-otterchat-image-model` headers into auth attributes and accepts PNG, JPEG,
  WebP, GIF and PDF uploads up to 8 MB.
- **Models**: text and image models go through Vercel AI Gateway
  (`lib/models.ts`); the user's picks are kept in localStorage.
  `generate_image` stores output in Vercel Blob when `BLOB_READ_WRITE_TOKEN` is
  set, otherwise returns data URLs.
- **Storage**: local development (`next dev` without Neon) keeps chats and eve
  cursors in localStorage. Production uses Neon Auth and Neon Postgres
  (`chat`, `chat_event`) through Drizzle for signed-in users; deployments without
  that config fail closed. A signed-out visitor's anonymous first chat stays in
  browser storage and is imported into Neon when they sign in, if it has a saved
  eve session and at most 2,000 stream events (a chat without a session is
  dropped; a failed import is retried silently on a later load).
- **Flags and telemetry**: Vercel Flags SDK with the LaunchDarkly adapter
  (`lib/launchdarkly-flag.ts`, declarations in `lib/flags.ts`, which is empty
  on `main`; discovery at `/.well-known/vercel/flags`), Vercel Analytics and Toolbar, and
  Sentry. Sentry is on in Vercel `production` and `preview` (browser code reads
  `NEXT_PUBLIC_VERCEL_ENV`, server code `VERCEL_ENV`); elsewhere
  `NEXT_PUBLIC_SENTRY_ENABLED` turns on browser reporting and `SENTRY_ENABLED`
  turns on server, edge and eve agent reporting (`1` or `true`); the DSN
  comes from `NEXT_PUBLIC_SENTRY_DSN`.
- **Tests**: `pnpm --filter otterchat test` runs the unit tests.
  `pnpm --filter otterchat test:a11y` runs Playwright + axe accessibility
  checks in `e2e/` (WCAG 2.1 A/AA, serious and critical only, color contrast
  excluded, plus composer accessible names). The "document declares its
  language" test expects `lang="fr"` on purpose (a demo failure; the app renders
  `en`), so this suite currently fails on `main`. Locally Playwright starts
  `pnpm dev` on 127.0.0.1; with `PLAYWRIGHT_BASE_URL` it targets a deployed URL
  instead, and with `VERCEL_AUTOMATION_BYPASS_SECRET` set it trades the secret
  for a Vercel bypass cookie (https `*.cognitiongtm.app` / `*.vercel.app` only)
  so protected previews load.
- **Mobile**: Capacitor wraps the deployed site (`CAP_SERVER_URL`, default `http://localhost:3000`) in
  iOS and Android shells.

## apps/twitter

A static Vite build of an X post-detail page for the otterchat account, plus
Vercel Functions under `api/`:

| Route | Purpose |
| --- | --- |
| `POST /api/fire-feedback` | Called when the prototype's Next button reaches the final step. Forwards the post and feedback to the automation. |
| `GET /api/relay` | Answers X's CRC challenge with `X_CONSUMER_SECRET`. |
| `POST /api/relay` | Verifies `x-twitter-webhooks-signature-oauth2` with `X_OAUTH2_CLIENT_SECRET` when both are present, otherwise `x-twitter-webhooks-signature` with `X_CONSUMER_SECRET` (401 on mismatch), accepts Account Activity or X Activity API post events, and forwards each recognized post (a verified delivery with none returns 200 with `forwarded: 0`). |
| `GET /api/x/connect` | Starts X OAuth 2.0 PKCE for the monitored account. |
| `GET /api/x/callback` | Checks the account, stores the refresh token in private Vercel Blob when X returns one, and creates the `post.create` and `post.reply.create` subscriptions; the token write needs `BLOB_READ_WRITE_TOKEN` for a private store and runs before the subscriptions. A 200 means both subscriptions exist (502 if one fails), not that a delivery has reached the relay yet; the relay forwards them only if `OTTERCHAT_TWITTER_WEBHOOK_URL` and `OTTERCHAT_TWITTER_WEBHOOK_SECRET` are set (500 otherwise). `refresh_token_stored` separately reports whether X returned a refresh token to keep (the relay does not read it). |

Every forward goes through `api/_devin.ts`, which posts
`{ source, post, feedback[] }` to `OTTERCHAT_TWITTER_WEBHOOK_URL` with the
`x-webhook-secret` header from `OTTERCHAT_TWITTER_WEBHOOK_SECRET`. Both URL and
secret are Vercel environment variables, never committed. The X webhook must
point at `/api/relay`, not at the automation. `VITE_DEVIN_AUTOMATION_URL` is
the optional automation link the UI shows.

## apps/vote and otterimage

The otterimage loop trains a FLUX.2-dev LoRA, collects human preferences on it
and post-trains on those preferences:

1. `otterimage/train_flux2_lora.py` launches the diffusers FLUX.2-dev
   DreamBooth LoRA trainer on a GPU sandbox (B200), configured by
   `train_config.yaml`, with the instance images read from a Vercel Blob
   folder.
2. `otterimage/serve_flux2_lora.py` deploys an authenticated Modal endpoint
   (H200, LoRA weights on the `otterimage-flux2-finetune` Modal Volume;
   `Modal-Key` / `Modal-Secret` headers) that returns an image for a prompt
   and seed.
3. `apps/vote` renders each pair from one endpoint, the current
   (`OTTERIMAGE_URL`) or optional previous (`OTTERIMAGE_PREVIOUS_URL`) model
   picked per request, as two seeds of the same prompt (pairs never compare the
   two models), uploads them to
   Vercel Blob and stores them as `vote_pair` rows. Batch jobs instead run
   `pnpm --filter ottervote pairs:generate`, which renders pairs itself (uploading
   them with its own `BLOB_READ_WRITE_TOKEN`) and posts
   the finished image URLs to `POST /api/pairs` (behind `INGEST_TOKEN`); that
   route only ingests pairs and never renders. A `proxy.ts` cookie
   (`otter_voter`) identifies voters; `vote` rows record each choice.
4. `GET /api/export` (behind `INGEST_TOKEN`) exports the preferences, which
   `otterimage/train_flux2_dpo.py` uses for Diffusion-DPO post-training. It
   writes the post-trained LoRA to a `dpo/` subdirectory by default, which
   `serve_flux2_lora.py` does not load (it loads the SFT LoRA directory).

`apps/chat/lib/otterimage.ts` holds the same Modal request helper for chat,
but nothing in chat calls it yet; the chat image picker lists AI Gateway models
only.

## outposts

`outposts/modal_golden_demos.py` defines the Modal app for Devin Outposts
golden-demo workers; `outposts/devin-display-wrapper.sh` starts a virtual
display for computer-use. GitHub Actions deploys it (see the layout table).

## Commands

Run from the root with Node 24+ and pnpm 10: `pnpm install`, `pnpm build:all`,
`pnpm typecheck`, `pnpm lint`, `pnpm --filter otterchat test` and
`pnpm --filter otterchat test:a11y` (needs a Playwright browser:
`pnpm --filter otterchat exec playwright install --with-deps chromium`, which
also installs the Linux system libraries as CI does). See the
[root README](../README.md) for the full list.
