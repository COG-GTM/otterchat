# How the Chatbot Works

This document explains the eve chat template end to end. It is written for
future maintainers who need to understand why the app is shaped this way, where
state lives, how messages stream, and how to safely change the chat experience.

The short version: this is not a generic stateless chat UI. The browser talks to
an eve agent through same-origin `/eve/v1/*` routes, persists eve stream events
and the eve session cursor in either browser storage or Postgres, and uses a
static Next.js shell so the sidebar and composer do not thrash during route
navigation.

## Main Pieces

The template has four major layers:

1. The eve agent layer in `agent/`
2. The Next.js shell and page layer in `app/`
3. The chat UI components in `components/chat/`
4. The persistence, auth, and setup layer in `lib/`

Important files:

| File | Purpose |
| --- | --- |
| `agent/agent.ts` | Defines the eve agent; picks the text model per message from the `otterchatTextModel` auth attribute. |
| `agent/tools/` | `get_weather` and `generate_image` tools. |
| `agent/channels/eve.ts` | Configures the eve web channel, auth adapters, model headers, and the upload policy. |
| `agent/instrumentation.ts` | Starts `@sentry/node` in the eve agent runtime so tool errors reach Sentry. |
| `agent/skills/plan_a_trip.md` | The agent's trip-planning skill. |
| `proxy.ts` | Lets only GET, HEAD and `Next-Action` (server action) requests reach page routes; redirects other POSTs with 303 and rejects other methods with 405. |
| `next.config.ts` | Wraps the app with `withEve(nextConfig)`, which mounts the `/eve/v1/*` routes. |
| `app/(chat)/layout.tsx` | Renders the static chat shell immediately, then streams viewer/setup/sidebar data through Suspense. |
| `app/(chat)/page.tsx` | Root chat screen. Creates a new chat row and navigates into `/chat/[id]`. |
| `app/(chat)/chat/[id]/page.tsx` | Session route. Streams the active chat data into the client shell. |
| `app/_components/agent-chat-shell.tsx` | Client shell for sidebar state, history pagination, auth modal, and shared chat context. |
| `app/_components/home-chat-page.tsx` | Root-page composer and logo experience. |
| `app/_components/session-chat-page.tsx` | Session-page composer, active chat sync, and controller wiring. |
| `app/_components/agent-chat.tsx` | The eve client bridge: sending, streaming, persistence, resume, pending auth, and display state. |
| `components/chat/composer.tsx` | The controlled chat input. |
| `components/chat/message.tsx` | Renders eve messages, markdown, reasoning, tools, and input requests. |
| `components/chat/sidebar.tsx` | Paginated chat history sidebar. |
| `app/actions/chat.ts` | Server actions for chat creation, persistence, pending state, and skip auth. |
| `app/api/chats/route.ts` | Paginated chat history endpoint. |
| `lib/chat/local-store.ts` | Versioned browser storage for local-development chats and eve session cursors. |
| `lib/chat/persistence-client.ts` | Routes client persistence calls to browser or database storage. |
| `lib/db/schema.ts` | Drizzle tables for chats and chat events. |
| `lib/db/queries.ts` | Chat list, chat load, event save, snapshot save, and delete queries. |
| `lib/setup.ts` | Selects local development or production mode and validates readiness. |
| `lib/auth.ts` | Neon Auth (managed Better Auth) server instance. |
| `lib/eve-auth.ts` | Converts Neon Auth sessions and anonymous session cookies into eve channel principals. |
| `app/actions/anon.ts` | Starts the anonymous first chat and claims it after sign-in. |
| `lib/models.ts` | Text and image model lists, request headers, and auth attribute names. |
| `lib/chat/use-model-selection.ts` | Keeps the picked text and image models in localStorage. |
| `lib/chat/attachments.ts` | Turns composer attachments into eve file parts. |
| `lib/generated-images.ts` | Stores generated images in Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set, otherwise returns data URLs (in production too). |
| `lib/launchdarkly-flag.ts`, `lib/flags.ts` | Vercel Flags SDK + LaunchDarkly adapter; `lib/flags.ts` holds flag declarations. |
| `instrumentation.ts`, `instrumentation-client.ts`, `sentry.*.config.ts` | Sentry setup for server, edge, and browser. |
| `e2e/`, `playwright.config.ts` | Playwright + axe accessibility tests (`pnpm test:a11y`). |

## Runtime Model

There are two related but separate concepts:

1. A **local app chat**, represented by a browser-storage record or a row in the `chat` table.
2. An **eve session**, represented by eve's `SessionState` and remote session
   stream.

The app chat gives the user a stable URL such as `/chat/abc`, a sidebar title,
and persisted event history. The eve session is the durable conversation state
that eve uses to continue, wait for authorization, resume streams, and accept
follow-up input.

Production mode stores eve session state on the chat row:

```ts
chat.eveSession: SessionState | null
```

Production mode stores eve stream events in ordered rows:

```ts
chat_event.eventIndex: number
chat_event.event: HandleMessageStreamEvent
```

Local development keeps the same two values in a versioned localStorage record.
Those two pieces are intentionally separate. The `eveSession.streamIndex` tells
eve where to resume from in the remote session stream. The local
`chat_event.eventIndex` tells Postgres how to order the event log for rendering.
Do not treat those indices as interchangeable.

## Rendering Strategy

The app uses Next.js App Router with Cache Components enabled. The chat shell is
designed to render immediately, while dynamic data streams in behind hidden
Suspense boundaries.

### Page Route Requests

Page routes are partially prerendered, and only GET, HEAD and server actions
(any request with a `Next-Action` header) should reach them. `proxy.ts` matches
`/`, `/index`, `/chat/*`, `/auth/*` and `/sentry-example-page`: any other POST
(scanners, no-JS form posts) is answered with a 303 redirect to the same URL, so
the browser retries it as a GET and 307 redirects that keep the POST (for
example to `/auth/error`) still render. Without this, such a POST reaches the
renderer as a form action and on Vercel fails to resume the prerendered shell
("Couldn't find all resumable slots by key/index"). Other methods get 405 with
`Allow: GET, HEAD, POST`. Keep new page routes in the proxy matcher.

### Shell First

`app/(chat)/layout.tsx` renders this immediately:

```tsx
<AgentChatShell
  initialChats={[]}
  initialNextCursor={null}
  setupStatus={getInitialSetupStatus()}
  viewer={null}
>
  {children}
  <Suspense fallback={null}>
    <ResolvedChatBootstrap />
  </Suspense>
</AgentChatShell>
```

The shell can paint the sidebar frame, top-right auth buttons, and route body
without waiting for the database or auth session. Then `ResolvedChatBootstrap`
fetches:

- setup readiness from `getSetupStatus()`
- the local-development or Neon Auth viewer from `getServerViewer(setupStatus)`
- the first page of database chat history in production mode

In local development, the client reads sidebar history from browser storage after
the viewer resolves.

It passes that data through `AgentChatBootstrapSync`, which dispatches a browser
event. `AgentChatShell` listens for that event and merges the real viewer,
setup status, and sidebar history into client state.

This pattern avoids a blocking route, which would delay the entire page.

### Session Route Data

`app/(chat)/chat/[id]/page.tsx` uses the same idea. It renders the session page
shell first:

```tsx
<SessionChatPage chatId={chatId}>
  <Suspense fallback={null}>
    <ExistingChat chatId={chatId} />
  </Suspense>
</SessionChatPage>
```

`ExistingChat` loads the active chat from Postgres in production mode and emits it through
`AgentChatRouteSync`. `SessionChatPage` listens for that sync event and then
passes the loaded `ActiveChat` into `AgentChatSession`.

This is why the top bar, sidebar, and composer can stay stable while the chat
body itself waits for data.

## Sidebar State And Pagination

The sidebar is owned by `AgentChatShell`.

State it owns:

- desktop sidebar open or closed
- mobile sidebar drawer open or closed
- current history page
- next cursor
- active chat id
- viewer
- setup status
- auth modal state

The desktop open/closed state is persisted in a cookie:

```ts
SIDEBAR_COOKIE_NAME = "eve-chat-sidebar"
```

`SidebarCookieScript` writes an early document hint before React hydrates. That
prevents the sidebar from opening for a frame and then collapsing.

Chat history is paginated. The first page is loaded by `ResolvedChatBootstrap`.
More pages are loaded from:

```txt
GET /api/chats?cursor=<cursor>
```

`listChatsPageByUser` orders by `updatedAt desc, id desc` and fetches
`CHAT_HISTORY_PAGE_SIZE + 1`, where the page size is currently 20. The extra
row determines whether there is a next cursor.

The cursor is encoded as:

```txt
<updatedAt ISO string>::<chat id>
```

The sidebar uses an intersection observer sentinel at the bottom of the list.
When it becomes visible, `AgentChatShell.loadMoreChats()` fetches the next page
and appends only chats that are not already present.

Creating, sending to, or deleting a chat updates the sidebar optimistically
through:

- `touchChat(chat)`
- `removeChat(chatId)`
- `updateChatTitle(chatId, title)`

## Root Page Flow

The root route is `app/(chat)/page.tsx`, rendered by `HomeChatPage`.

The root page is the "start a new chat" experience. It has:

- the eve logo
- a centered composer
- footer links
- the shared sidebar and top auth controls from `AgentChatShell`

When the user submits the first message:

1. The input is trimmed.
2. If setup is incomplete, an error toast explains what is missing.
3. If the user is not signed in and can still use the anonymous first chat (see
   Anonymous First Chat), the page starts an anonymous session and navigates to
   a provisional chat. Otherwise `requestSignIn(message)` opens the auth modal
   and saves the draft in `sessionStorage`.
4. If the user is signed in, `createChatAction({ pendingUserMessage: message })`
   creates a chat row.
5. The chat title is derived from the first user message with
   `createFallbackTitle`.
6. The new chat is inserted into the sidebar with `touchChat(created)`.
7. The app navigates to `/chat/<id>`.

The root page does not call eve directly. It creates the app chat first and
lets the session route consume the pending message once the eve client is ready.

That matters because a chat URL should exist before the first response starts
streaming.

## Session Page Flow

The session route is rendered by `SessionChatPage`.

`SessionChatPage` owns:

- the loaded `ActiveChat`
- the controlled composer draft
- a ref to the `AgentChatController`
- loading/error UI for the route
- the pending user message loaded from the database

The `AgentChatController` is provided by `AgentChatSession`:

```ts
type AgentChatController = {
  reset: () => void;
  sendMessage: (
    text: string,
    draftHandlers: DraftHandlers,
    options?: SendMessageOptions, // { attachments, imageModelId, textModelId }
  ) => Promise<void>;
  stop: () => void;
};
```

The session composer calls `controller.sendMessage(text, handlers, { attachments,
imageModelId, textModelId })`; without the options no files are sent and the
default models are used.

If the route loaded a `pendingUserMessage`, `SessionChatPage` auto-consumes it
once:

- the chat has loaded
- the controller exists
- the controller is not busy
- the controller is not disabled by setup or pending authorization

This is how the first message from the root page actually gets sent to eve after
navigation.

## eve Client Bridge

Most of the chat logic lives in `app/_components/agent-chat.tsx`.

The core hook is:

```tsx
const agent = useEveAgent({
  initialEvents: activeChat?.events ?? [],
  session: persistedSessionRef.current,
  onEvent: persistStreamEvent,
  onFinish: (snapshot) => {
    void persistSnapshot(snapshot);
  },
});
```

`useEveAgent` handles reducing eve stream events into renderable chat messages.
The template wraps it with persistence and resume logic.

### Persisted Client Session

The browser session object is created by `createPersistedClientSession`.

It exposes:

- `send(input)`
- `stream(options)`
- `applyLocalEvents(events)`
- `setState(nextSession)`
- `state`

When `send(input)` is called:

1. It normalizes the input.
2. It posts to `/eve/v1/session` for a new eve session, or
   `/eve/v1/session/:sessionId` for a continuation.
3. It reads the `x-eve-session-id` response header.
4. It updates the local `SessionState`.
5. It saves that session state to the chat row.
6. It returns a browser-compatible message response whose async iterator reads
   `/eve/v1/session/:sessionId/stream`.

The app never talks directly to a third-party model endpoint. It talks to eve's
same-origin session API, which is mounted by `withEve(nextConfig)`.

### Streaming

The stream reader is `streamSessionEvents`.

It opens:

```txt
GET /eve/v1/session/:sessionId/stream?startIndex=<n>
```

Then it reads newline-delimited JSON events.

For every event:

1. Push it into the current stream buffer.
2. Increment the next remote stream index.
3. Yield it to `useEveAgent`.
4. Stop if the event settles the turn.

A turn is considered settled when `lib/chat/events.ts` sees one of:

```ts
session.completed
session.failed
session.waiting
```

The stream reader retries a few times for transient stream-open failures:

- 404
- 409
- 425
- 500
- 502
- 503
- 504

It also tolerates stream disconnects by reconnecting from the next unread stream
index.

When the async iterator exits, it calls `onFinalize(events)`, which advances the
browser session state using the events that were actually observed.

## Sending A Message

Follow-up messages are sent by `AgentChatSession.sendMessage`.

The intended order is:

1. Ignore empty input.
2. Ignore if the session is already busy.
3. If eve is waiting on connection authorization, do not send regular user
   text. Show a helpful error instead.
4. Render an optimistic user bubble immediately when possible.
5. Run `prepareSend(message)`.
6. Mark the chat row with `pendingUserMessage`.
7. Call `agent.send({ message })`.
8. Let `useEveAgent`, `onEvent`, and `onFinish` handle streaming and
   persistence.

`prepareSend` does the things that must happen before talking to eve:

- verify setup is ready
- request sign-in if there is no viewer
- create a chat row if one does not exist yet
- navigate to the new chat URL when necessary

The optimistic user bubble is separate from persisted eve events. It is created
with `createPendingUserMessage`. Once the real eve message appears in the
reduced message list, `hasLatestUserMessage` clears the local pending bubble.

This keeps the UI feeling immediate while still letting eve produce the
canonical event log.

## Persistence Model

The app persists at two moments:

1. As each stream event arrives
2. When the final snapshot is available

### Event-By-Event Persistence

`persistStreamEvent(event)` writes each event through:

```ts
appendChatEventAction({
  chatId,
  event,
  eventIndex,
});
```

`eventIndex` is a local monotonic counter for the current chat. The database has
a unique index on `(chatId, eventIndex)`, and writes use conflict updates so
retrying a write can replace the same slot.

This event-by-event persistence is what makes refresh/resume possible even if
the browser closes mid-turn.

### Snapshot Persistence

When `useEveAgent` finishes a turn, it calls `onFinish(snapshot)`.

The snapshot includes:

- the full reduced event list known by eve React
- the current eve `SessionState`

The template calls `saveChatSnapshotAction({ chatId, events, session })`.

`saveChatSnapshot` upserts each event by index, deletes any events past the new
snapshot length, saves the eve session state, clears `pendingUserMessage`, and
updates the chat timestamp.

### Why Snapshot Merging Exists

There are local events that may not come from the remote stream, especially
locally synthesized authorization skip events. There are also cases where the
snapshot returned by the hook starts after some initial events that the app
already loaded from Postgres.

To avoid losing or duplicating history, `persistSnapshot` applies:

- `preserveKnownInitialEvents(snapshot.events, knownInitialEvents)`
- `mergeLocalEvents(snapshotEvents, localEvents)`
- `advanceSessionWithLocalEvents(snapshot.session, localEvents)`

`preserveKnownInitialEvents` is prefix-aware. If the snapshot and known event log
share a prefix, it preserves the right continuation instead of blindly
concatenating arrays.

Event comparison uses `areEqualJsonValues`, not `JSON.stringify`, so JSON object
key order does not cause false mismatches.

## Pending Message Recovery

`pendingUserMessage` exists for interrupted first sends and interrupted
follow-up sends.

The flow:

1. Before sending to eve, the app calls `markChatPendingMessageAction`.
2. The chat row stores:
   - `pendingUserMessage`
   - `pendingUserMessageCreatedAt`
3. If the page refreshes before the turn completes, `getChatForUser` returns the
   pending message.
4. `SessionChatPage` consumes it once the controller is ready.
5. After a settled event is persisted, `getChatForUser` hides stale pending
   messages.
6. `saveChatSnapshot` and `skipChatAuthorization` clear pending state.

This gives the app a way to recover from "message was accepted by the UI but the
browser left before eve completed."

## Refresh And Resume

If a user refreshes during an in-progress eve turn, the app can resume from the
saved eve session.

`AgentChatSession` checks:

- there is a viewer
- there is a `pendingUserMessage`
- the loaded chat has an `activeChat.session.sessionId`
- resume has not already started
- `useEveAgent` is ready

Then it creates a temporary persisted client session from `activeChat.session`
and streams:

```ts
session.stream({
  startIndex: activeChat.events.length,
  ignoreLeadingWaiting,
})
```

Each resumed event is:

- appended to local resume overlay state
- written to `chat_event`
- later included in the final snapshot

When a settled event arrives, the app saves the full snapshot and clears pending
state.

The resume overlay exists because the main `useEveAgent` instance was initialized
from the loaded events. New resumed events are layered on top until the final
snapshot catches up.

## Authorization Flow For Connections

eve supports MCP connections that require OAuth authorization. The template no
longer ships any connections by default, but the app code still handles eve's
structured authorization protocol. Authorization is not string-parsed from
assistant text; eve emits structured authorization events.

When a connection requires auth, eve emits:

```txt
authorization.required
```

`getPendingAuthorizations(displayEvents)` scans the current event log:

- add a pending authorization for each `authorization.required`
- remove it when a matching `authorization.completed` appears

For each pending authorization, the UI renders `ConnectionAuthorizationPrompt`.

The prompt can show:

- the connection display name
- the authorization description
- a Connect link if eve provided one
- a Skip button

While an authorization is pending, regular chat input is disabled for that
session. This is intentional because eve is waiting for a structured outcome,
not a normal user message.

### Connect

Clicking Connect opens the authorization URL provided by eve. After the user
authorizes the connection, eve should receive the callback and continue the
turn. The browser stream then receives the next events for that same eve
session.

### Skip

Skip is a local way to end the authorization wait without connecting the service.

`handleSkipAuthorization`:

1. Stops the current agent stream.
2. Creates an `authorization.completed` event with outcome `declined`.
3. Creates a local `session.waiting` event.
4. Applies those events to the persisted browser session.
5. Saves them through `skipChatAuthorizationAction`.
6. Clears pending user message state.

That means "skip" ends the current turn. The next normal user message should
start a fresh turn with the updated context.

## Auth

Local development uses a synthetic viewer and needs no auth service; it only
applies to `next dev` outside Vercel.

Production mode uses Neon Auth (managed Better Auth). Users, sessions, and auth
configuration live in the Neon database under the `neon_auth` schema, and the
app proxies auth requests through `/api/auth` to the Neon Auth service.

`lib/auth.ts` creates the Neon Auth server instance with:

- `NEON_AUTH_BASE_URL` as the upstream auth service URL
- `NEON_AUTH_COOKIE_SECRET` for signing session cookies

`lib/session.ts` returns a safe `Viewer` object for server components. It returns
the local development viewer or the Neon Auth user depending on the selected
mode.

`lib/eve-auth.ts` adapts the selected app session into an eve channel principal.
Production mode uses:

```ts
{
  principalType: "user",
  principalId: session.user.id,
  subject: session.user.email,
  attributes: {
    email: session.user.email,
    name: session.user.name,
  },
}
```

`agent/channels/eve.ts` allows, in order:

- `neonAuthEveAuth`
- `anonymousEveAuth`
- `vercelOidc()`
- `localDev()`

That lets the same channel work locally, in authenticated browser sessions, for
an anonymous first chat, and with Vercel OIDC contexts.

### Anonymous First Chat

In production mode a signed-out visitor gets one free chat. `startAnonymousChatAction`
(`app/actions/anon.ts`) sets the `eve_anon_session` cookie (30 days) and the client
remembers the chat id in localStorage (`lib/chat/anon-client.ts`); `anonymousEveAuth`
turns that cookie into an eve principal. The visitor can keep sending follow-ups
in that chat while the cookie is valid (after it expires the saved chat id still
blocks new chats until they sign in), but once it exists the home composer is disabled with "You've used
your free session. Sign in to start a new one."
After sign-in, `claimAnonChatAction` moves the chat to the user and clears the
cookie. It rejects chats with more than 2,000 stream events; `agent-chat-shell.tsx`
catches that error without showing it and keeps the local copy (it retries on a
later load). A local anonymous chat with no saved eve session is deleted instead
of imported.

## Setup Readiness

`lib/setup.ts` produces a `SetupStatus` object:

```ts
type SetupStatus = {
  appReady: boolean;
  authMode: "local-dev" | "neon";
  authReady: boolean;
  databaseConfigured: boolean;
  databaseReady: boolean;
  databaseSchemaReady: boolean;
  missing: readonly string[];
  storageMode: "browser" | "database";
};
```

Local development is ready on loopback without configuration, and is never
selected in a Vercel deployment. Production mode is selected when all of these
are configured:

- `DATABASE_URL` exists
- database migrations have created the expected tables
- Neon Auth env vars are present

Production mode then checks whether these Postgres tables exist:

- `chat`
- `chat_event`

The UI uses setup status in three places:

1. Root composer disabled state
2. Session composer disabled state
3. Sidebar auth/sign-in controls

Disabled composers should always provide a reason through tooltip text.

## Models, Images, And Attachments

The composer's model picker (`lib/chat/use-model-selection.ts`) keeps the chosen
text and image model ids in localStorage. `agent-chat.tsx` sends them on every
message as the `x-otterchat-text-model` and `x-otterchat-image-model` headers,
and the channel's `onMessage` stores the resolved ids as the `otterchatTextModel`
and `otterchatImageModel` auth attributes. Unknown ids fall back to the first
entry in `TEXT_MODELS` / `IMAGE_MODELS` (`lib/models.ts`). All models go through
Vercel AI Gateway.

The `generate_image` tool uses the image-model attribute. Output is uploaded to
Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set and returned as a data URL
otherwise. `lib/otterimage.ts` can call the otterimage Modal endpoint
(`Modal-Key` / `Modal-Secret`), but no tool uses it on `main`; see
[the architecture doc](../../../docs/architecture.md#appsvote-and-otterimage)
for how otterimage is trained and served.

Attachments are sent as eve file parts (`lib/chat/attachments.ts`). The channel
upload policy accepts PNG, JPEG, WebP, GIF, and PDF up to 8 MB, and the composer
accepts at most four files per message.

## Feature Flags And Error Reporting

Flags use the Vercel Flags SDK with the LaunchDarkly adapter
(`LAUNCHDARKLY_SDK_KEY` for evaluation, with the deployment targeted through a
context built from `VERCEL_ENV`; `LAUNCHDARKLY_PROJECT_KEY` and
`LAUNCHDARKLY_ENVIRONMENT` only build the Toolbar's dashboard link)
and are discoverable by the Vercel Toolbar through `/.well-known/vercel/flags`
(`FLAGS_SECRET`). Declare flags in `lib/flags.ts`.

Sentry reports from the browser, server, and edge runtimes. It is on in Vercel
`production` and `preview` (the browser reads `NEXT_PUBLIC_VERCEL_ENV`, the
server `VERCEL_ENV`), and elsewhere only when `NEXT_PUBLIC_SENTRY_ENABLED`
(browser) or `SENTRY_ENABLED` (server, edge and eve agent) is `1` or `true`
(`lib/sentry-enabled.ts`). The DSN comes from `NEXT_PUBLIC_SENTRY_DSN`, a Vercel
environment variable rather than a value in the repo.

The eve agent runtime is a separate process from Next.js, so
`agent/instrumentation.ts` initializes `@sentry/node` there with the same rule
(`SENTRY_ENABLED` / `VERCEL_ENV`) and DSN. `get_weather` reports its errors with
`Sentry.captureException` and `Sentry.flush` before rethrowing; `generate_image`
does not capture its own errors yet.

## Message Limits

The app does not rate limit requests. The send-side limits are four attachments
per message (composer only) and message length (8,000 characters), enforced in the composer and again in server actions
before creating chats or saving pending messages.

## Message Rendering

`useEveAgent` reduces stream events into message data. The template renders that
data through `components/chat/message.tsx`.

Message rendering supports:

- user bubbles
- assistant markdown through Streamdown
- reasoning parts
- dynamic tool parts
- tool input/response UI
- optimistic pending user messages
- a separate "Thinking..." presence row

User messages are rendered as rounded, compact bubbles aligned to the right.
Assistant messages are full-width text on the left.

Tool calls are grouped so a sequence of dynamic tool parts appears as one
compact row. Tool rows can be expanded only when they have useful details or
input controls.

Reasoning parts render as a collapsible block. While streaming, the label says
"Thinking..." and uses shimmer text.

The standalone `ThinkingMessage` appears when the session is busy but there is
not yet enough assistant text to make progress feel visible, or while a response
is still active. It fades out instead of disappearing abruptly.

## Composer Behavior

`components/chat/composer.tsx` is controlled by the page:

- `value`
- `onChange`
- `onSubmit`
- `disabled`
- `disabledReason`
- `isBusy`
- `isPreparing`

The composer:

- auto-focuses when enabled
- submits on Enter
- inserts a newline on Shift+Enter
- disables while a request is in flight
- shows a stop button when eve is busy
- shows a spinner when the root page is creating a chat
- wraps disabled states in a tooltip

Root and session pages render the same composer component, but they place it
differently:

- root page: centered with the eve logo
- session page: pinned near the bottom of the chat route

This separation prevents root route layout from briefly looking like a session
route and vice versa.

## Error Handling

User-visible request failures render as `ErrorToast`, not inline layout blocks.
That keeps errors from pushing the composer or chat body around.

Common setup errors:

- incomplete Neon or Neon Auth configuration
- production migrations not run

Common stream errors:

- stream disconnected before a settled event
- eve session missing when trying to resume
- authorization callback not pending

The app generally prefers:

- toast for recoverable request failures
- disabled composer with tooltip for setup blockers
- structured auth cards for connection blockers

## Event Log Invariants

These invariants are important:

1. `chat_event.eventIndex` must be unique per chat.
2. A completed snapshot should overwrite stale event rows by index.
3. Rows beyond the final snapshot length should be deleted.
4. `pendingUserMessage` should be cleared after a settled turn.
5. Local authorization skip events must be merged into final snapshots.
6. A pending authorization should disable normal text input for that session.
7. A route change should reset per-chat refs such as event index and local
   pending messages.
8. Sidebar history should update optimistically, but the event log remains the
   source of truth for chat content.

When debugging "messages replaced old messages" or "a response updated after it
looked complete", inspect these pieces first:

- whether two events were written to the same local `eventIndex`
- whether `preserveKnownInitialEvents` duplicated or dropped a prefix
- whether `pendingUserMessage` was left on the chat row after a settled event
- whether the eve stream ended with `session.waiting` before the UI expected it
- whether a local optimistic message was cleared before the real user event
  appeared

## Adding A New Tool

To add a local eve tool:

1. Create a file in `agent/tools/`.
2. Export a `defineTool(...)`.
3. Import/register it according to eve's agent conventions.
4. Update `agent/instructions.md` so the agent knows when to use it.
5. If the UI should render a special tool state, update
   `components/chat/message.tsx`.

Keep tool output structured. The message renderer can make much better UI
decisions when tool parts contain predictable JSON instead of prose-only output.

## Adding A New Connection

The template does not ship any MCP connections by default. If you add one,
define it with eve's `defineMcpClientConnection` following the eve framework
docs, and verify that auth-required events render correctly in the chat UI.

Do not parse assistant text to detect auth requirements. Rely on
`authorization.required` and `authorization.completed` events.

## Adding A New Channel

This template exposes a web chat channel through `agent/channels/eve.ts` and
the `withEve` Next.js integration.

If you add another channel, keep this separation:

- channel-specific webhook or transport code belongs in `agent/channels/`
- web chat UI state belongs in `app/_components/` and `components/chat/`
- cross-channel agent behavior belongs in `agent/instructions.md` and tools

The web chat persistence code is intentionally tied to the browser experience.
Do not reuse it as a generic state adapter for every channel without checking
the other channel's message and session semantics.

## Development Checklist

When making changes to the chat flow, verify:

1. Root page renders without layout shift.
2. Signed-out users in production can start one anonymous chat without signing
   in; after that the home composer and the sidebar's New session button are
   disabled, with a tooltip explaining the limit.
3. First message creates a chat and appears immediately after navigation.
4. Follow-up messages appear optimistically.
5. Assistant text streams without replacing older messages.
6. Refreshing mid-response resumes or ends with a clear error.
7. Sidebar history remains visible and active row state is correct.
8. Sidebar pagination still loads older chats.
9. Pending authorization disables only the affected session.
10. Connect and Skip both leave the conversation in a usable state.
11. Setup blockers show tooltips or actionable auth/setup pages.
12. `pnpm typecheck`, `pnpm test` and `pnpm build` pass.
13. `pnpm test:a11y` reports no new accessibility failures (install the browser
    once with `pnpm exec playwright install --with-deps chromium`, which also
    installs Linux system libraries; the "document declares
    its language" test expects `lang="fr"` and fails on purpose). It starts
    `pnpm dev` on 127.0.0.1 unless `PLAYWRIGHT_BASE_URL` points at a deployed
    URL; for a protected Vercel preview also set
    `VERCEL_AUTOMATION_BYPASS_SECRET`. CI runs it against the preview of
    same-repo PRs that touch the chat app, `packages/ui`, workspace files or the
    workflow
    (`.github/workflows/chat-tests.yml`).

## Mental Model

Think of the app as a small durable chat runtime:

```mermaid
flowchart TD
  User["User submits text"] --> Composer["ChatComposer"]
  Composer --> Page["HomeChatPage or SessionChatPage"]
  Page --> Controller["AgentChatSession controller"]
  Controller --> Pending["Mark pendingUserMessage"]
  Pending --> EvePost["POST /eve/v1/session"]
  EvePost --> Stream["GET /eve/v1/session/:id/stream"]
  Stream --> EventRows["append chat_event rows"]
  Stream --> UI["useEveAgent renders messages"]
  UI --> Snapshot["onFinish saves full snapshot"]
  Snapshot --> ChatRow["chat.eveSession and pending cleared"]
  ChatRow --> Sidebar["touchChat updates sidebar"]
```

The browser is allowed to be interrupted. Postgres keeps enough state to rebuild
the UI and continue from eve's stream cursor. The static shell keeps navigation
smooth. The final snapshot keeps the event log canonical.

That is the core design.
