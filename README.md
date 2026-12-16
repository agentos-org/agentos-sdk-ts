# AgentOS SDK for TypeScript

A lightweight TypeScript SDK for the AgentOS API, supporting Root, AgentKit, AppKit,
HarnessKit, CronKit, ModelKit, and ToolKit discovery endpoints. Use the unified
`AgentOSSDK` to avoid managing tokens manually.

## Features

- Root API: version check
- AgentKit API: session init, chat stream/simple, history, stop/clear, callbacks
- AppKit API: bundle registration and SSE subscription
- HarnessKit API: Harness runtime, thread, run, command, result, and SSE event access
- AuthKit API: OAuth-like authorization flow, token exchange, user info, grant management
- CronKit API: cron task CRUD, run history, and scheduler control
- DiscoveryKit API: device-level nearby device discovery, self info, SSE peer events
- ModelKit API: task-oriented model listing, OpenAI-compatible chat /
  embedding / asr / tts clients under `/modelkit/*`, typed-question decision
  inference, and external app-model registration
- ToolKit API: tool listing, tool definition loading, and tool lifecycle event subscription
- TransferKit API: send files to nearby devices, transfer progress stream, cancel

## Getting Started

Install the package:

```bash
npm install agentos-sdk-ts
```

Use a single public import:

```ts
import { AgentOSSDK } from 'agentos-sdk-ts';
```

The package root is browser-safe. Node-only OpenTool exports live under
explicit subpaths.

```ts
import {
  AgentOSSDK,
  EventType
} from 'agentos-sdk-ts';

import {
  FunctionCall,
  OpenTool,
  OpenToolJsonLoader,
  SchemaType,
  ToolReturn
} from 'agentos-sdk-ts/opentool';
```

## Usage

```ts
import {
  AgentOSEventHandler,
  AgentOSSDK,
  isOpenToolProvisionFailedEvent,
  isOpenToolProvisionSucceededEvent
} from 'agentos-sdk-ts';

async function main() {
  const sdk = new AgentOSSDK();

  const version = await sdk.agentos.getVersion();
  console.log('AgentOS version:', version.version);

  const registration = await sdk.agentos.registerBundle({
    bundleId: 'com.demo.app',
    appGroupId: 'com.demo.group',
    opentoolServers: [
      { ref: 'websearch', name: 'opentool-server-websearch' }
    ]
  });
  console.log('App token:', registration.token);
  console.log('OpenTool registration:', registration.opentoolServers);

  await sdk.agentos.subscribe(new DemoEventHandler());
}

class DemoEventHandler extends AgentOSEventHandler {
  async onWelcome(welcome) {
    console.log('Welcome bundleId:', welcome.bundleId);
  }

  async onAppEvent(event) {
    if (isOpenToolProvisionSucceededEvent(event)) {
      console.log(`OpenTool ${event.data.ref} is ready:`, event.data.id);
    } else if (isOpenToolProvisionFailedEvent(event)) {
      console.error(`OpenTool ${event.data.ref} failed:`, event.data.error);
    }
  }

  async onDone() {
    console.log('SSE subscription ended');
  }

  async onError(error) {
    console.log('Subscribe error:', error);
  }
}

await main();
```

### Configure Gateway Address

```ts
import { AgentOSSDK } from 'agentos-sdk-ts';

const sdk = new AgentOSSDK({ baseUrl: 'http://localhost:8888' });
```

### Configure Long-Running Stream Timeouts

```ts
import { AgentOSSDK } from 'agentos-sdk-ts';

const sdk = new AgentOSSDK({
  baseUrl: 'http://localhost:8888',
  connectTimeout: 20_000,
  receiveTimeout: 0
});
```

### Use ModelKit Chat

`agentos-sdk-ts` accepts OpenAI-compatible chat payloads directly.

```ts
import { AgentOSSDK, ModelTask } from 'agentos-sdk-ts';

const sdk = new AgentOSSDK({ baseUrl: 'http://localhost:8888' });

const models = await sdk.modelkit.listModels();
console.log(models.map((model) => model.alias));

// Optionally filter by task (chat / embedding / asr / tts / decision).
const chatModels = await sdk.modelkit.listModelsByTask(ModelTask.chat);

const completion = await sdk.modelkit.chat.create({
  model: 'qwen3-1.7b',
  messages: [
    {
      role: 'user',
      content: 'Hello.'
    }
  ]
});

console.log(completion.choices?.[0]?.message?.content);
```

### Group Models by Source

Every `ModelInfo` carries `source` (`ModelSource`), the mutually exclusive origin
of the model. Group and label models by it instead of combining `isRemote` /
`isCustom` / `isAppModel`:

| `ModelSource` | Meaning | Suggested group |
| --- | --- | --- |
| `local` | Runs on this device | Local Models |
| `platform` | Remote model provided by the AgentOS platform | Platform Models, plus `Remote · System · ${cardName}` for each benefit card (see below) |
| `custom` | Remote model configured by the user | Custom Models |
| `app` | Registered by a third-party app | `App · ${appName}` (one group per app) |

```ts
import { ModelSource, type ModelInfo } from 'agentos-sdk-ts';

const groups = new Map<string, ModelInfo[]>();
for (const model of await sdk.modelkit.listModels()) {
  const title =
    model.source === ModelSource.app
      ? `App · ${model.appName ?? model.appBundleId}`
      : model.source;
  groups.set(title, [...(groups.get(title) ?? []), model]);
}
```

App models additionally report `appBundleId` and `appName` (the human-readable
app name, for group titles; `appName` is only set when the gateway reports one,
so fall back to `appBundleId`). Against gateways that predate `source`, or when
it holds an unknown value, `source` is derived from the legacy flags with the
gateway's rules.

Platform models also carry the billing fields of the AgentOS server's model list,
with the same names and values: `billingType` (`ModelBillingType`: `'free'`,
`'in plan'`, `'pay as you go'` or `'benefit card'`), `cardName` (the benefit card,
only for `'benefit card'`) and `planNameZh` / `planNameEn` (the plan, only for
`'free'` and `'in plan'`). They are absent when unknown and for local, custom and
app models.

Models served through a benefit card keep `source: 'platform'` and their plain
`name` / `alias`. The same model can be listed once for the plan and once per
card, so tell them apart by `id`, `billingType` or `cardName`. `cardName` is the
only identifier of a card: show each card as its own group named after it, and
mark each billing type with a small badge:

```ts
const systemGroupTitle = (model: ModelInfo): string =>
  model.billingType === ModelBillingType.benefitCard
    ? `Remote · System · ${model.cardName ?? 'Benefit card'}`
    : 'Remote · System';
```

`ModelInfo` can report `contextWindowSize` and `maxOutputTokens` (the maximum
number of tokens generated in one response). Both are optional: the SDK reads
the gateway's values and does not synthesize a missing `maxOutputTokens`. The
current gateway reports this limit for chat models, not embedding, ASR, TTS or
decision models. When a chat model has a known `contextWindowSize` but no
separate output limit, the current gateway uses the context window as the output
limit. Older gateways may omit `maxOutputTokens` even when they report a context
window. Apps can set both fields in `AppModelRegistration` when registering a
model (`registerAppModel({ request: { name, baseUrl, modelEndpoints, contextWindowSize: 32768,
maxOutputTokens: 4096 } })`); `AppModel` returns them when provided, and
`AppModelUpdate` can change them.

### Use ModelKit Decision

Decision models (`ModelTask.decision`, served by llama.cpp `/v1/systemone`) do
not generate text. They score the options of typed questions about a given
`state`. `POST /modelkit/decision` needs no app token.

```ts
import { AgentOSSDK, ModelTask } from 'agentos-sdk-ts';

const sdk = new AgentOSSDK({ baseUrl: 'http://localhost:8888' });

const decisionModels = await sdk.modelkit.listModelsByTask(ModelTask.decision);

const response = await sdk.modelkit.decision.create({
  model: decisionModels[0]?.name, // optional, the gateway picks a default
  state: { text: 'My order is late and I am furious!' },
  questions: {
    // Pick one option (option -> description).
    route: {
      type: 'choice',
      instructions: 'Which team should handle this?',
      criteria: { billing: 'Payment and invoices', support: 'Product or delivery problems' }
    },
    // Ordinal scale with 2-10 level descriptions.
    urgency: { type: 'score', instructions: 'How urgent is this?', criteria: ['low', 'medium', 'high'] },
    // Yes/no judgement. `criteria` ({ true, false }) is optional.
    angry: { type: 'noul', instructions: 'Is the user angry?' }
  }
  // images: ['data:image/png;base64,...'], // for models with image input
});

console.log(response.answers.route.choice, response.answers.route.confidence);
console.log(response.answers.urgency.score, response.answers.angry.noul);
console.log(response.usage?.input_tokens, response.usage?.output_tokens);
```

The response is returned as sent by the server (wire field names). Each answer
carries the field matching its question `type` (`choice` + `confidence`,
`score`, or `noul`); `probabilities` and `legend` are passed through untouched.

### Use ModelKit Realtime

After the App registers its bundle and subscribes to AppKit, it can make a
Realtime endpoint available to other apps.

```ts
const registered = await sdk.modelkit.registerAppModel({
  request: {
    name: 'my-voice-model',
    task: ModelTask.realtime,
    modelEndpoints: ['/v1/realtime'],
    provider: 'openai_compatible',
    baseUrl: 'ws://127.0.0.1:9000'
  }
});

const socket = await sdk.modelkit.realtime.connect({ model: registered.id! });
socket.addEventListener('message', ({ data }) => {
  const event = JSON.parse(data);
  if (event.type === 'session.created') {
    socket.send(JSON.stringify({
      type: 'session.update',
      session: { type: 'realtime', output_modalities: ['audio'] }
    }));
  }
});
```

Use `listModelsByTask(ModelTask.realtime)` to discover enabled models. The
WebSocket carries OpenAI Realtime events. Close it when the session ends.
In runtimes without a built-in WebSocket, pass `realtime.url(modelId)` to
the runtime's WebSocket library.

### Register an App Model

Apps can register their own models into the gateway. Registered models show up
in `listModels()` / `listModelsByTask()` with `source: 'app'`,
`isAppModel: true`, the owning `appBundleId` and its `appName`.

You do not choose the model id: the gateway generates a 12-character hashid from
your bundle ID and the model `name` and returns it when you register. That same
id is the model `id` in `listModels()` and `listAppModels()`. Store it: it
maintains the model (`updateAppModel` / `toggleAppModel` / `unregisterAppModel`)
and is the `model` of requests that must reach exactly your model. A `name` is
unique within your app; different apps may use the same `name` and get
different ids.

```ts
await sdk.agentos.registerBundle({ bundleId: 'com.example.app' });

// Register (or replace) a model. The required fields are `name`, `baseUrl` and `modelEndpoints`.
const result = await sdk.modelkit.registerAppModel({
  request: {
    name: 'my-router',
    task: ModelTask.decision,
    modelEndpoints: ['/v1/systemone'],
    baseUrl: 'http://127.0.0.1:9000',
    apiKey: 'upstream-secret' // stored by the server, never returned
  }
});
const modelId = result.id!; // e.g. '6f78dcce6717': maintain the model with it, or use it as `model` in requests
console.log(result.updated); // true when an existing model of this app was replaced

// Partial update: unset fields stay unchanged.
await sdk.modelkit.updateAppModel({
  modelId,
  request: { description: 'Routes support tickets' }
});

// Enable/disable without deleting.
await sdk.modelkit.toggleAppModel({ modelId });

// List every app-registered model (public, no token needed).
const appModels = await sdk.modelkit.listAppModels();
console.log(appModels.map((m) => `${m.id} disabled=${m.isDisabled}`));

await sdk.modelkit.unregisterAppModel({ modelId });
```

Write calls attach the app token automatically and refresh it once on `401`.
They reject with an `ApiError` carrying the server status: `401` invalid token,
`403` `appBundleId` mismatch, `404` unknown id (`modelId` is looked up only among
your app's models), `409` the id derived from `name` is still held by a renamed
model of your app (or `updateAppModel` renames a model to a `name` another model
of your app already uses), `400` invalid body, missing `name`, unknown `task`,
or a bundle ID outside the allowed characters or length.

Registering a `name` you already registered replaces that model and returns the
same id; renaming a model with `updateAppModel` keeps its id.

Decision models are normalized by the server: input `text` (+ optional
`image`), output `decisions`, and `stream` / `tool_call` / `reasoning` all
`false`.

### Use AgentOS Mobile WebView Bridge

Web apps opened inside AgentOS Mobile can keep using the same `AgentOSSDK`
calls. When constructed with default options, the SDK detects
`window.agentos.bridge.request` and routes requests through the mobile bridge
transport. Normal browsers, or callers that explicitly pass `baseUrl`, `fetch`,
or `apiClient`, keep using the existing HTTP gateway configuration.

```ts
import { AgentOSSDK } from 'agentos-sdk-ts';

const sdk = new AgentOSSDK();

const models = await sdk.modelkit.listModels();
console.log(models);
```

Note: consistent SDK calls do not mean the mobile bridge covers every HTTP
gateway route yet. The V1 bridge is intended for context, model list, AgentKit
session/chat, stop, and clear routes. Unsupported routes should return a
structured native bridge error such as
`{ code: 'route_not_supported', message: '...' }`; the SDK surfaces it through
the existing `ApiError` path.

- `isAgentOSBridgeAvailable()` only checks that `window.agentos.bridge.request`
  exists. It does not prove the current origin is authorized.
- `getAgentOSBridgeContext()` is the authorization probe. AgentOS Mobile should
  return a clear bridge error when the current web app is not registered or not
  allowed to use agent mode.
- To force a specific environment, keep passing explicit
  `new AgentOSSDK({ baseUrl, fetch })` options.
- `appId` and `origin` in bridge requests are debug hints from JavaScript. Native
  code must authorize with its trusted mini app definition and current main
  frame URL.
- Streaming bridge events are converted into SSE `Response` bodies, so existing
  AgentKit and OpenAI-compatible ModelKit stream parsers can keep using
  `parseSse()`.

## Register an app-owned OpenTool

In the native Windows or macOS app, bind an HTTP/1.1 server to `127.0.0.1` on port `0` to obtain an available port. Register the bundle with the trusted loopback gateway and subscribe to AppKit SSE. Run this code on every `onWelcome`. Here, `listener` is the app's running HTTP server and `listener.port` is its assigned port.

```typescript
const key = generateOpenToolCallbackKey();
listener.callbackKey = key;
const { toolId } = await sdk.agentos.registerOpenTool({
  bundleId: welcome.bundleId, name: 'Status', version: '1.0.0',
  port: listener.port, callbackKey: key,
  rpc: { protocol: 'opentool', version: 2, discovery: 'runtime' }
});
```

`sdk.agentos.registerOpenTool` sends `POST /appkit/opentool/register` with the subscription's bearer and returns a `toolId`. Callers use the regular ToolKit methods once the function is authorized. The bundle's `opentoolServers` field still declares daemon-managed dependencies.

For `HEAD /opentool/version`, read `X-AgentOS-Challenge`, compute `X-AgentOS-Proof` with `computeOpenToolProof(key, challenge)`, and return HTTP 204 keeping the connection open. On that connection, require `Authorization: Bearer <callbackKey>` for `/version`, `/load`, `/call`, and `/streamCall` under `/opentool`. The HTTP server must accept chunked request bodies. Keep the key in memory and disable it on subscription close, app shutdown, or registration failure. Generate a fresh key and register again after reconnecting.

The helpers use Web Crypto. Await `computeOpenToolProof` before writing the response.

## API Reference

### AgentOSSDK

Constructor:

```ts
new AgentOSSDK({
  baseUrl?: string;
  connectTimeout?: number;
  receiveTimeout?: number;
  apiClient?: ApiClient;
  fetch?: typeof fetch;
})
```

Use `baseUrl`, `connectTimeout`, and `receiveTimeout` for public configuration.
`apiClient` and `fetch` can be injected for tests, SSR, or custom runtimes.

| Property | Type | Description |
| --- | --- | --- |
| `agentos` | `AgentOSModule` | Root/AppKit endpoints with internal token handling. |
| `agentkit` | `AgentKitModule` | AgentKit endpoints with internal token handling. |
| `authkit` | `AuthKitModule` | AuthKit OAuth authorization endpoints with internal token handling. |
| `cronkit` | `CronKitModule` | CronKit task management endpoints with internal token handling. |
| `discoverykit` | `DiscoveryKitModule` | DiscoveryKit nearby device discovery with internal token handling. |
| `harnesskit` | `HarnessKitModule` | Harness runtime and conversation APIs with internal AppKit token handling. |
| `modelkit` | `ModelKitModule` | ModelKit task-oriented model listing, chat / embedding / asr / tts / decision clients, and app-model registration. |
| `notifykit` | `NotifyKitModule` | Publishes app notifications with internal AppKit token handling. |
| `toolkit` | `ToolKitModule` | ToolKit discovery endpoints and tool lifecycle event subscription. |
| `transferkit` | `TransferKitModule` | TransferKit file transfer endpoints with internal token handling. |
| `dispose()` | `Promise<void>` | Releases SDK resources and cancels active AppKit subscription. |

### AgentOSModule (`sdk.agentos`)

| Method | Parameters | Description |
| --- | --- | --- |
| `getVersion()` | none | Fetches AgentOS service version. |
| `getRoot()` | none | Fetches AgentOS gateway metadata. |
| `getReady()` | none | Fetches AgentOS readiness status. |
| `registerBundle(bundle)` | `AppBundle` | Registers an app bundle with optional `opentoolServers`, stores the bearer token internally, and returns token plus synchronous OpenTool status. |
| `subscribe(handler, options?)` | `AgentOSEventHandler`, `AgentOSSubscribeOptions` | Subscribes to AppKit SSE events. Set `toolEvents: { scope: 'all' }` or `{ scope: 'selected', toolIds: [...] }` to receive filtered ToolKit lifecycle notifications. |
| `connectionEvents` | `Subscription<AgentOSSubscribeConnectionEvent>` | Emits AppKit SSE connection status changes. |
| `connectionStatus` | `AgentOSSubscribeConnectionStatus \| undefined` | Returns the latest known AppKit SSE connection status. |

Tool event selection is retained across automatic reconnects. The
`toolkit.tool.available` and `toolkit.tool.unavailable` AppEvents carry
`data.id`, `data.status` and `data.reason`; `isToolLifecycleEvent(event)` narrows
them to `ToolAvailableEvent | ToolUnavailableEvent`.

### CronKitModule (`sdk.cronkit`)

| Method | Parameters | Description |
| --- | --- | --- |
| `getTask({ cronId })` | `cronId` | Fetches a cron task by ID. |
| `listTasks({ enabled, offset, limit }?)` | `enabled`, `offset`, `limit` | Lists visible cron tasks for the current app group. |
| `createTask({ request })` | `request` | Creates a cron task. |
| `updateTask({ request })` | `request` | Updates a cron task owned by the current app. |
| `deleteTask({ cronId })` | `cronId` | Deletes a cron task owned by the current app. |
| `enableTask({ cronId })` | `cronId` | Explicitly enables a cron task and returns its updated status. |
| `disableTask({ cronId })` | `cronId` | Explicitly disables a cron task and returns its updated status. |
| `runTaskNow({ cronId, scheduledAt? })` | `cronId`, `scheduledAt` | Triggers an immediate run for a cron task. |
| `getRun({ runId })` | `runId` | Fetches one cron run record by ID. |
| `listRuns({ cronId, after, before, offset, limit }?)` | `cronId`, `after`, `before`, `offset`, `limit` | Lists cron task runs visible to the current app group. |
| `listRunMessages({ runId, offset, limit })` | `runId`, `offset`, `limit` | Lists persisted `AgentMessage` records for a cron run. |
| `deleteRun({ runId })` | `runId` | Deletes one cron run and its persisted messages. |

Cron tasks can reuse an existing LiteAgent session and evaluate their schedule
in an IANA timezone:

```ts
import { CronTaskConcurrency } from 'agentos-sdk-ts';

await sdk.cronkit.createTask({
  request: {
    name: 'Daily summary',
    schedule: '0 9 * * *',
    sessionId: 'existing-liteagent-session',
    timezone: 'Asia/Shanghai',
    concurrency: CronTaskConcurrency.skipIfRunning,
    spec: {
      systemPrompt: 'You are a scheduled agent.',
      content: [
        { type: 'text', message: 'Generate the daily summary.' }
      ],
      modelId: 'gpt-4o'
    }
  }
});
```

- `sessionId` is optional. Scheduled runs reuse it when provided; otherwise the kernel initializes a LiteAgent session when the task runs.
- `timezone` accepts an IANA timezone such as `Asia/Shanghai`. Cron evaluation is timezone-aware, while `lastRunAt`, `nextRunAt`, and run timestamps are serialized in UTC.
- `CronTaskConcurrency` supports `allow`, `skipIfRunning`, and `replace`.
- `modelId` is an optional request field used by CronKit to resolve the backing model.
- `modelName` is an optional response field returned in `CronTask.spec` after resolution.

### AgentKitModule (`sdk.agentkit`)

| Method | Parameters | Description |
| --- | --- | --- |
| `initSession({ capability }?)` | `capability` | Initializes a SessionAgent session. Nested agents are declared inline with `capability.subAgentList`. |
| `initSimple({ simpleCapability })` | `simpleCapability` | Initializes a SimpleAgent session. |
| `chat(session, userTask, handler)` | `session`, `userTask`, `handler` | Starts a SessionAgent task and delivers SSE events to the handler callbacks. |
| `chatSimple({ sessionId, userTask })` | `sessionId`, `userTask` | Executes a SimpleAgent request and returns a one-time response. |
| `history({ sessionId, page?, pageSize? })` | `sessionId`, `page`, `pageSize` | Retrieves message history for a session. `page` and `pageSize` must be supplied together as positive integers; omit both to retrieve the complete persisted history. |
| `historySummary({ sessionId, page?, pageSize? })` | `sessionId`, `page`, `pageSize` | Loads lightweight turn summaries first. Defaults to `page=1`, `pageSize=30`; `pageSize` is limited to 200. |
| `historyProcess({ sessionId, originalTaskId, page?, pageSize? })` | `sessionId`, `originalTaskId`, `page`, `pageSize` | Lazily loads process messages for one turn by `originalTaskId`. Defaults to `page=1`, `pageSize=50`; `pageSize` is limited to 200. |
| `stop({ sessionId, taskId? })` | `sessionId`, `taskId` | Stops a session or task. |
| `clear({ sessionId })` | `sessionId` | Clears session data. |
| `callback({ sessionId, toolReturn })` | `sessionId`, `toolReturn` | Sends tool callback results. |
| `streamCallback({ sessionId, eventToolReturn })` | `sessionId`, `eventToolReturn` | Sends streaming tool callback results. |

For AgentKit SSE events, the event's child `sessionId` is forwarded to message,
chunk, function-call, and callback handlers. If it is absent or empty, the root
chat session ID is used as a fallback.

### ModelKitModule (`sdk.modelkit`)

| Method/Property | Type | Description |
| --- | --- | --- |
| `listModels()` | `Promise<ModelInfo[]>` | Fetches available models from `/modelkit/models`. |
| `listModelsByTask(task)` | `Promise<ModelInfo[]>` | Filters models by `ModelTask`, including `realtime`. |
| `chat` | `ModelKitChatClient` | OpenAI-compatible chat client using `{baseUrl}/modelkit/chat`. |
| `realtime` | `ModelKitRealtimeClient` | `connect({ model })` opens a WebSocket. `url(model)` returns the connection URL. |
| `embedding` | `ModelKitEmbeddingClient` | OpenAI-compatible embeddings client under `/modelkit/embedding`. |
| `asr` | `ModelKitAsrClient` | Speech-to-text client under `/modelkit/asr`. |
| `tts` | `ModelKitTtsClient` | Text-to-speech client under `/modelkit/tts`. |
| `decision` | `ModelKitDecisionClient` | `decision.create({ model?, state, questions, images? })` → `POST /modelkit/decision`, returns `DecisionResponse`. |
| `listAppModels()` | `Promise<AppModel[]>` | Lists app-registered models from `GET /modelkit/app-models` (public). |
| `registerAppModel({ request })` | `Promise<AppModelWriteResult>` | Registers or replaces an app model (`POST /modelkit/app-models`, app token). |
| `updateAppModel({ modelId, request })` | `Promise<AppModelWriteResult>` | Partially updates an owned app model (`PUT /modelkit/app-models/<id>`). |
| `unregisterAppModel({ modelId })` | `Promise<AppModelWriteResult>` | Removes an owned app model (`DELETE /modelkit/app-models/<id>`). |
| `toggleAppModel({ modelId })` | `Promise<AppModelWriteResult>` | Enables/disables an owned app model (`POST /modelkit/app-models/<id>/toggle`). |

`ModelInfo` reports `source` (`ModelSource`: `local` / `platform` / `custom` /
`app`), the mutually exclusive origin of the model. App-registered models
additionally report `isAppModel`, `appBundleId` and `appName`; platform models
report `billingType`, `cardName`, `planNameZh` and `planNameEn`.
The low-level `ModelKitClient` (`sdk.modelKit`) exposes the same app-model
methods with the bearer token as the first argument, for example
`sdk.modelKit.registerAppModel(token, request)`.

### ToolKitModule (`sdk.toolkit`)

| Method | Parameters | Description |
| --- | --- | --- |
| `listTool(all?)` | `all` | Lists available tools from `/toolkit/list`, including daemon 0.5 server identity and materialization metadata. |
| `loadTool(toolId)` | `toolId` | Loads an `OpenTool` definition from `/toolkit/{toolId}/load` and returns an `OpenTool` instance. |
| `callTool({ toolId, functionCall })` | `toolId`, `functionCall` | Calls a tool through the AgentOS gateway and returns `ToolReturn`. AppKit token refresh and retry are automatic. |
| `streamCallTool({ toolId, functionCall, signal? })` | `toolId`, `functionCall`, `signal` | Streams typed `ToolKitStreamEvent` values through the AgentOS gateway and supports cancellation. |
| `subscribeToolEvents({ daemonApiKey, snapshot, signal })` | `daemonApiKey`, `snapshot`, `signal` | Deprecated daemon lifecycle API; this endpoint is not exposed by the AgentOS API gateway. |

`listTool()` returns daemon 0.5-compatible `ToolDto` values. The optional
`server` identity uses `namespace`, `name`, and `version`.
`materializedArtifactDigest` identifies installed content when available, and
`contentState` reports whether it is `unknown`, `current`, `updatePending`, or
`broken`.

```ts
const result = await sdk.toolkit.callTool({
  toolId: 'websearch',
  functionCall: {
    id: crypto.randomUUID(),
    name: 'websearch',
    arguments: { query: 'OpenMAIC', max_results: 5, summary_only: false },
  },
});

console.log(result.result);
```

### AuthKitModule (`sdk.authkit`)

AuthKit provides OAuth-like authorization for third-party apps. The app initiates
an authorization request; AgentOS Desktop shows a user confirmation dialog; once
approved, the app exchanges the authCode for an accessToken to retrieve user info.

**Authorization Status Enum (`AuthRequestStatus`):**

| Value | Description |
| --- | --- |
| `pending` | Awaiting user confirmation |
| `granted` | User approved |
| `denied` | User denied |
| `timeout` | Request timed out (3 minutes) |

**Token Validation Result Enum (`TokenValidationResult`):**

| Value | Description |
| --- | --- |
| `valid` | Token is valid and AgentOS is logged in |
| `invalidToken` | Token not recognized |
| `authExpired` | AgentOS user logged out |
| `tokenRevoked` | Authorization revoked |

| Method | Parameters | Description |
| --- | --- | --- |
| `authorize(request?)` | `{ scopes?: string[]; appName?: string }` | Initiates an authorization request. Already-authorized apps get `granted` + `authCode` immediately; first-time returns `pending` (HTTP 202). |
| `getStatus(requestId)` | `requestId` | Polls authorization request status. |
| `exchangeToken(request)` | `{ authCode: string }` | Exchanges authCode for accessToken and userInfo. |
| `getUserInfo(accessToken)` | `accessToken` | Fetches current user info with an accessToken. |
| `revoke(request?)` | `{ bundleId?: string }` | Revokes authorization for a given bundleId. |
```ts
const authResponse = await sdk.authkit.authorize({
  scopes: ['profile'],
  appName: 'My Third-Party App'
});

if (authResponse.status === 'granted') {
  const tokenInfo = await sdk.authkit.exchangeToken({
    authCode: authResponse.authCode!
  });
  console.log('Access Token:', tokenInfo.accessToken);
  console.log('User:', tokenInfo.userInfo.name);
}
```

**AuthKitGrant structure:**

```ts
interface AuthKitGrant {
  bundleId: string;
  appName?: string;
  userId?: string;
  scopes: string[];
  grantedAt: string; // ISO 8601
}
```

### NotifyKitModule (`sdk.notifykit`)

NotifyKit lets an app publish user-facing event content to AgentOS. The platform
sets the category and level, applies rate limits, and folds duplicate events.
Register the app with `sdk.agentos.registerBundle()` first.

| Method | Parameters | Description |
| --- | --- | --- |
| `publish(request)` | `NotifyKitPublishRequest` | Publishes a notification and returns the platform-owned record and aggregate count. |

```ts
const result = await sdk.notifykit.publish({
  eventType: 'task.completed',
  subjectId: 'job-123',
  title: 'Task complete',
  message: 'The export is ready.'
});

console.log(result.notification.id, result.notification.count);
```

`NotifyKitPublishRequest` requires a lowercase dotted `eventType`, `title` and
`message`; `subjectId` is optional. The response contains `accepted: true` and a
`notification` with `id`, `source`, `sourceType`, `eventType`, `category`,
`title`, `message`, `level`, `createdAt`, `updatedAt`, `count`, and optional
`subjectId`. `level` is `info`, `success`, `warning` or `error`.

When a user clicks one of the app's notifications in AgentOS Desktop, the app
receives a `notification.activated` AppKit event. Use
`isNotificationActivatedEvent(event)` to narrow its payload; `subject` is the
provided `subjectId`, or the notification ID when no subject was provided. The
event's `data` contains `notificationId`, `eventType` and optional `subjectId`.

### DiscoveryKitModule (`sdk.discoverykit`)

DiscoveryKit discovers nearby AgentOS devices at the device level. Apps can
query the devices in the local network and the current device's info; they are
never advertised to other devices.

**Peer Device Event Type Enum (`PeerDeviceEventType`):**

| Value | Description |
| --- | --- |
| `joined` | New device came online |
| `left` | Device went offline |
| `updated` | Device info updated |

| Method | Parameters | Description |
| --- | --- | --- |
| `getPeers()` | none | Lists nearby peer devices (the current device is excluded). |
| `streamPeers(signal?)` | `AbortSignal` | SSE subscription for device change events (`peer.joined` / `peer.left` / `peer.updated`). |
| `getSelf()` | none | Gets self device info and nearbyTransfer status. |

```ts
const peers = await sdk.discoverykit.getPeers();
console.log('Nearby devices:', peers.length);

const self = await sdk.discoverykit.getSelf();
console.log('Transfer enabled:', self.nearbyTransferEnabled);
```

**PeerDevice structure:**

```ts
interface PeerDevice {
  deviceId: string;
  name: string;
  avatarUrl?: string;
  deviceName: string;
  deviceType: string;
  host: string;
  port: number;
  online: boolean;
}
```

### TransferKitModule (`sdk.transferkit`)

TransferKit sends files to a nearby AgentOS device. The receiving device
handles the incoming files in its built-in nearby transfer UI. Apps can send
files and track or cancel their own transfers; they cannot receive files, set a
receive policy or read the transfer history.

**Transfer State Enum (`TransferState`):**

| Value | Description |
| --- | --- |
| `pending` | Waiting to start |
| `preparing` | Preparing |
| `transferring` | Transferring |
| `completed` | Transfer completed |
| `failed` | Transfer failed |
| `cancelled` | Cancelled |

**File Transfer State Enum (`FileTransferState`):**

| Value | Description |
| --- | --- |
| `pending` | Waiting |
| `transferring` | Transferring |
| `completed` | Completed |
| `failed` | Failed |

| Method | Parameters | Description |
| --- | --- | --- |
| `send(request)` | `TransferSendRequest` | Sends files to a target device, returns `TransferSession`. |
| `listTransfers()` | none | Lists the transfer sessions started by the current app. |
| `getStatus(transferId)` | `transferId` | Gets the status of a transfer started by the current app. |
| `streamProgress(transferId, signal?)` | `transferId`, `AbortSignal` | SSE subscription for transfer progress; closes automatically on completion/failure. |
| `cancel(transferId)` | `transferId` | Cancels an in-progress transfer. |

```ts
const peers = await sdk.discoverykit.getPeers();
const target = peers[0];

const session = await sdk.transferkit.send({
  targetDeviceId: target.deviceId,
  files: [
    { fileName: 'doc.pdf', size: 1024000, filePath: '/data/doc.pdf' }
  ]
});
console.log('Transfer ID:', session.transferId);
console.log('State:', session.state);

// Stream progress
const progress = await sdk.transferkit.streamProgress(session.transferId);
for await (const update of progress) {
  console.log(`Progress: ${(update.progress * 100).toFixed(1)}%`);
  if (update.state === 'completed' || update.state === 'failed') break;
}
```

**TransferSession structure:**

```ts
interface TransferSession {
  transferId: string;
  state: TransferState;
  progress: number;      // 0.0 ~ 1.0
  targetDeviceId: string;
  bundleId: string;
  files: TransferFileInfo[];
  errorMessage?: string;
}
```

### HarnessKitModule (`sdk.harnesskit`)

HarnessKit forwards requests through the Gateway to one shared host runtime.
Register the app with `sdk.agentos.registerBundle()` first; every valid AppKit
token can access the runtime without an app manifest declaration or separate
HarnessKit registration. The Gateway isolates external apps' threads, runs,
and events by the AppKit token's `bundleId`. Every app can read the active
engine, while only the built-in Harness app can switch it, read the global
operational snapshot, or change the host skill library. External apps can
discover skills, fork their own threads, and register or manage their own local
workspaces. Directory registration does not prompt for user approval. Methods
use the active AppKit token and refresh it once when authentication has expired.

The SDK talks to the Gateway over HTTP/SSE and does not read the runtime's JSONL
files directly. Reuse the same `bundleId` after restart to access that app's
history. To resume an interrupted event stream, open `events()` again with
`afterSequence` set to the last event sequence you processed; the SDK does not
reconnect an interrupted stream automatically.

| Method | Parameters | Description |
| --- | --- | --- |
| `health()` | none | Checks Harness runtime health through the authenticated Gateway route. |
| `getRuntime()` / `switchEngine(engine)` | `engine` | Reads the runtime engine or requests an engine switch. |
| `listThreads()` / `getThread(threadId)` | `threadId` | Lists durable threads or reads one thread snapshot. |
| `forkThread(request)` | `HarnessKitForkThreadRequest` | Forks an app-owned thread through an assistant turn. |
| `registerPrivateTools(threadId, registration)` | `threadId`, `HarnessKitPrivateToolsRegistration` | Registers or replaces local app tools for a thread. |
| `listSkills()` | none | Lists the available skill catalog. |
| `getSkillSettings()` / `updateSkillSettings(settings)` | `HarnessKitSkillSettingsUpdate` | Reads or replaces the host skill library configuration (built-in Harness only). |
| `listWorkspaces(includeArchived?)` / `validateWorkspace(workspaceId)` | `includeArchived`, workspace ID | Lists or validates workspaces available to the registered app. |
| `createWorkspace(workspace)` / `updateWorkspace(workspaceId, changes)` / `relinkWorkspace(workspaceId, rootPath)` | workspace ID and settings | Manages the registered app's device workspaces. |
| `renameThread(threadId, title)` / `deleteThread(threadId)` | `threadId`, `title` | Updates a thread title or deletes an idle thread. |
| `startRun(threadId, request)` | `threadId`, `HarnessKitRunRequest` | Starts a Harness run and returns its `runId`. |
| `submitCommand(threadId, command)` | `threadId`, `HarnessKitCommand` | Submits work or control commands; rejected commands return their receipt. |
| `events(threadId, options?)` | `threadId`, `afterSequence`, `runId`, `signal` | Opens a resumable SSE stream of typed `HarnessKitEvent` values. |
| `getRunResult(runId)` | `runId` | Reads the current or terminal run result. |
| `getOperationalSnapshot()` | none | Reads an operational snapshot when the runtime supports it. |
| `request<T>(path, options?)` | Harness-relative path, `RequestOptions` | Calls other JSON Harness endpoints through `/harnesskit/*`. |
| `requestStream(path, options?)` | Harness-relative path, `RequestOptions` | Opens a raw streaming response for other Harness endpoints. |

```ts
import { AgentOSSDK } from 'agentos-sdk-ts';

const sdk = new AgentOSSDK();
await sdk.agentos.registerBundle({ bundleId: 'com.demo.harness-app' });

const runtime = await sdk.harnesskit.getRuntime();
console.log('Harness engine:', runtime.activeEngine ?? runtime.engine);
const accepted = await sdk.harnesskit.startRun('research-thread', {
  requestId: crypto.randomUUID(),
  goal: 'Summarize the latest project status',
  skillSelection: { required: [{ skillId: 'harness.research' }], autoSelect: true },
  toolPolicy: {
    allowedToolIds: ['websearch'],
    deniedToolIds: [],
    approvalMode: 'onRisk'
  },
  llmConfig: {
    provider: 'openai-compatible',
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: 'local-model'
  }
});

const events = await sdk.harnesskit.events('research-thread', {
  runId: accepted.runId,
  afterSequence: 0
});
for await (const event of events) {
  console.log(event.type, event.data);
}
```

`toolPolicy` is optional on a run and on `submit_turn` / `edit_and_resend`
commands. `allowedToolIds: null` or an omitted allow-list leaves tools
unrestricted; an empty list disables all tools. Deny rules take precedence.
`approvalMode` accepts `ask`, `onRisk` (the default), `fullAccess`, `systemOne`,
and host-defined strings. The legacy `requireApprovalForSideEffects` field is
also passed through; `approvalMode` takes precedence when both are supplied.
`HarnessKitCommand` and `HarnessKitRunRequest` keep an open JSON shape so newer
Harness request fields can pass through. `getOperationalSnapshot()` may return
HTTP `501` when the configured engine does not expose the optional reader.
A `harness_host_access_forbidden` host-only denial does not trigger an AppKit
token refresh. In AgentOS Mobile WebViews, the native bridge must also support
`/harnesskit/*`; unsupported bridge routes are surfaced as `ApiError`.

### Register private app tools

An external app connected directly to the local Gateway can register its
OpenTool functions for its own thread. Start an HTTP callback service on
`127.0.0.1` first, and use the same UUID-shaped callback token in that
service and the registration. This token is separate from the AppKit token.

```ts
// callbackToken is the token configured on the app's local callback service.
const { toolId } = await sdk.harnesskit.registerPrivateTools('research-thread', {
  endpoint: 'http://127.0.0.1:8123/',
  token: callbackToken,
  specification: {
    opentool: '1.0.0',
    info: { title: 'App tools', version: '1.0.0' },
    functions: [{
      name: 'list_assets',
      description: 'List the app assets',
      parameters: [],
      return: { name: 'result', schema: { type: 'object' } }
    }]
  }
});
```

`specification` is an OpenTool JSON document. An `OpenTool` model can be
converted with `toJson()`. The endpoint must be an `http://127.0.0.1:<port>/`
root URL. The callback service must accept `Authorization: Bearer <token>`
and provide:

- `GET /private-tools/opentool/version` returning HTTP `200` for health checks.
- `POST /private-tools/opentool/call` for regular functions. The JSON request
  contains `jsonrpc: "2.0.0"`, `id`, `method` and `params`. Return a JSON
  response with HTTP `200`, the same `jsonrpc` and `id`, and a `result`
  or `error`.
- `POST /private-tools/opentool/streamCall` for streaming functions. Return
  SSE data events containing the same JSON response format and end the stream
  with a `DONE` event.

The returned `toolId` identifies the thread's registered tools. Include it in
`toolPolicy.allowedToolIds` if a run uses an allow-list. Registering again for
the same thread replaces its binding. Bindings are kept in the Harness runtime
and are removed when the thread is deleted or the callback repeatedly fails
health checks. Register again after a Harness restart or a removed binding.

### Select a System One Decision Model for Harness

Harness can use a ModelKit `decision` model for complexity checks and tool
selection. Select it by its ModelKit `id`; the host resolves its provider
credentials and endpoint. Set `decisionModelConfig` on a run request, or use
`decisionModelConfigOverride` on a `submit_turn` or `edit_and_resend` command.
`toolSelectionEnabled` controls decision-model tool ranking and defaults to `true`.
Set `contextWindowSize` when the model catalog provides it. The legacy
`directCallConfidence` field is deprecated and ignored by current Harness versions.

```ts
const decisionModels = await sdk.modelkit.listModelsByTask('decision');
const decisionModel = decisionModels[0];

if (decisionModel) {
  await sdk.harnesskit.submitCommand('research-thread', {
    type: 'submit_turn',
    commandId: crypto.randomUUID(),
    input: 'Continue the research and choose the relevant tools.',
    decisionModelConfigOverride: {
      modelId: decisionModel.id,
      toolSelectionEnabled: true,
      contextWindowSize: decisionModel.contextWindowSize
    }
  });
}
```

For `startRun`, pass the same config as `decisionModelConfig` in
`HarnessKitRunRequest`. Omitting either field leaves decision-model selection
to the Harness default behavior. Skill selection and policy are available as
`skillSelection` and `skillPolicy` on run requests and commands. The Gateway
must be updated for scoped forking and host-only workspace restrictions.

### HarnessKit request and result fields

`forkThread()` takes four required fields: `sourceThreadId`, the new `threadId`,
`throughTurnId` (the assistant turn to fork through), and `title`.
`listSkills()` returns `HarnessKitSkill` entries with `skillId`, `name`,
`description` and `version`, plus optional `enabled`, `source`, `builtin`,
`requiredToolIds` and `missingToolIds`.
`updateSkillSettings()` replaces all three required fields: `roots`,
`disabledSkillIds` and `automatic`; `getSkillSettings()` also returns `skills`
and may report `catalogError` or `unavailableRoots`.

`createWorkspace()` requires `folderPaths` and accepts an optional `name`.
`updateWorkspace()` accepts `name`, `folderPaths` and `archived`;
`listWorkspaces(true)` includes archived workspaces. Workspace results include
`workspaceId`, `name`, `revision`, `createdAt` and `updatedAt`, with optional
`rootPath`, `folderPaths` and `archivedAt`. `validateWorkspace()` returns
`valid`, `workspaceId`, `instructionFiles` and optional `rootPath` and
`folderPaths`. Apps can list, validate and manage their own workspaces; host
skill settings are restricted to the built-in Harness app.

Both `HarnessKitRunRequest` and `HarnessKitCommand` accept `workspaceId`,
`skillSelection` and `skillPolicy`. The selection supports `required` and
`preferred` arrays of `{ skillId, version? }`, `excludedSkillIds`, `autoSelect`,
`maxActiveSkills` and `maxInstructionTokens`. The policy supports
`allowedTrustLevels` (`trusted`, `verified`, `untrusted`), `allowedSkillIds`,
`deniedSkillIds`, `allowAutomaticSelection`, `defaultMaxActiveSkills` and
`defaultMaxInstructionTokens`.

`HarnessKitCommand` also types `actorId`, `input`, `inputContentParts`,
`llmConfigOverride`, `expectedRevision`, `expectedBindingVersion`, `queueMode`
(`append`, `insertNext`, `steer`, `draft`, or a host-defined string), and the
`runId`, `turnId`, `targetRunId` and `targetTurnId` targeting fields.
`HarnessKitLlmConfig.providerOptions.subagentModels` accepts model profiles with
required `id`, `source` (`agentos`, `manual` or `current-account`), `model`,
`baseUrl`, `contextWindowSize` and `supportsToolCall`. Optional fields include
`name`, `maxTokens`, `supportsReasoning`, `supportsStreaming`, `enableReasoning`,
`stream`, `temperature` and `topP`. Keep credentials out of provider options;
trusted hosts can use `auxiliaryCredentials` keyed by model profile ID.

`HarnessKitThreadSnapshot` can include `modelId`, `runSummaries`,
`supersededTurnIds`, `workspaceContext` and `workspaceBindingVersion`.
`workspaceContext` has a `workspaceId` and optional `workspaceRevision`,
`canonicalRoot` and `workingDirectory`. `HarnessKitRunResult` can include
`skillActivation`, `modelSelections` and a `summary`. A `HarnessKitRunSummary`
requires `runId` and `status`; optional fields include `threadId`, `turnId`,
`createdAt`, `startedAt`, `completedAt`, `lastActivityAt`, `executionDurationMs`,
`executionActiveSince`, `modelCalls`, `modelInputTokens`, `modelOutputTokens`,
`modelTotalTokens`, `toolCalls`, `toolCompleted`, `toolFailed`, `toolCancelled`,
`autoResumePending`, `segmentIndex`, `continuationReason`, `pendingApproval`
and `pendingHumanInput`.

For event streams, `isHarnessKitSkillActivatedEvent(event)` narrows
`skill.activated` events, whose optional `data.records` include `skillId`,
`version`, and optional `source`, `contentHash`, `estimatedInstructionTokens`
and `loadedResourceIds`; `data.routing` is also optional.
`isHarnessKitSubagentModelSelectedEvent(event)` narrows `model.selected` events
with `data.subagent === true`; `modelId`, `modelName`, `profileId`, `reason`,
`task` and `selectionSource` are optional.

### OpenTool Exports

The package root stays browser-safe. Import full `opentool-ts` re-exports from
explicit Node-only subpaths:

- `agentos-sdk-ts/opentool`
- `agentos-sdk-ts/third_party`

These subpaths expose OpenTool protocol models and helpers only. Daemon
management is outside the OpenTool language SDK; use the AgentOS ToolKit
gateway APIs for tool listing, loading, and calls.

The `Schema` and `OpenToolJsonLoader` exports preserve JSON Schema keywords,
boolean schemas, and references when parsing and serializing OpenTool files.
They do not validate schema instances. For Gateway-loaded definitions,
`sdk.toolkit.loadTool()` also preserves the schema JSON as received.

### AgentOSEventHandler

| Method | Parameters | Description |
| --- | --- | --- |
| `onWelcome(welcome)` | `welcome` | Receives `welcome` events. |
| `onAppEvent(event)` | `AppEvent` | Receives AppKit notifications, including OpenTool provisioning, ToolKit availability, and NotifyKit activation events. |
| `onDone()` | none | Called when the SSE stream ends. |
| `onError(error)` | `error` | Called when the SSE stream errors. |

### Subscription Lifecycle

```ts
import { AgentOSSDK } from 'agentos-sdk-ts';

const sdk = new AgentOSSDK({ baseUrl: 'http://localhost:8888' });

await sdk.agentos.registerBundle({
  bundleId: 'com.demo.app',
  appGroupId: 'com.demo.group',
  opentoolServers: [
    { ref: 'websearch', name: 'opentool-server-websearch' }
  ]
});
await sdk.agentos.subscribe(myHandler); // app start

// app stop/dispose
await sdk.dispose();
```

Each OpenTool declaration has an app-stable `ref` and a daemon server `name`.
The register result status is `running`, `starting`, or `notFound`; only
`running` includes a callable tool `id`. A `starting` server continues in the
background. Its eventual success or failure arrives through `onAppEvent`.
Treat `toolkit.provision.succeeded` and its returned `id` as the point when the
tool becomes callable. Automatic token refresh re-registers the same OpenTool
declarations.

### AgentKit Schema Notes

- `UserTask` supports passthrough fields:
  - `extraSystemPrompt`
  - `llmConfig`
- `LLMConfig` supports:
  - `provider`, `adapter`, `headers`, and `providerOptions`
  - `contextWindowSize`
  - `supportsToolCall` (read/write)
  - `supportsReasoning` (read/write)
  - read compatibility for `supportsToolCalling` and `supportsDeepThinking`
- `Capability` supports:
  - `skills`: complete Agent Skills markdown documents
  - `subAgentList`: recursively nested inline agents; runtime session IDs are generated by the server
  - `llmConfigList`
  - `toolReturnPackMinLength`
  - `maxLlmRequests`: maximum LLM requests per tool-enabled task (server default: `64`)
  - `maxToolRounds`: maximum tool-call rounds per task (server default: `16`)
  - `maxToolCalls`: maximum total tool calls per task (server default: `64`)
  - `maxConsecutiveIdenticalToolRounds`: maximum consecutive rounds with identical tool calls (server default: `3`)
  - `maxTaskDurationSeconds`: maximum duration in seconds for a tool-enabled task (server default: `300`)

The five execution-limit fields are optional and passed through unchanged. The
SDK does not inject their server defaults or rewrite zero or negative values;
the server handles defaults and validation.

```ts
import type { Capability } from 'agentos-sdk-ts';

const capability: Capability = {
  systemPrompt: 'You are an assistant.',
  subAgentList: [{
    name: 'researcher',
    capability: { systemPrompt: 'You research supporting evidence.' }
  }],
  maxLlmRequests: 32,
  maxToolRounds: 8,
  maxToolCalls: 20,
  maxConsecutiveIdenticalToolRounds: 2,
  maxTaskDurationSeconds: 120
};

await sdk.agentkit.initSession({ capability });
```

- `AgentMessage.completions` supports `limits`:
  - `maxTokens`
  - `contextWindowSize`
- `AgentMessage.originalTaskId` identifies the root task. Older AgentOS servers may fall back to `taskId` when producing it.
- When `AgentMessage.type` is `taskStatus`, its `content` can be represented by `TaskStatus`, including `status`, optional `taskId`, and optional `description`.

### AgentMessageHandler (Tool Callback)

- Implement `onFunctionCall(...)` for non-stream tool calls. The SDK sends the returned value via `/agentkit/callback`.
- Implement `onStreamFunctionCall(...)` for stream tool calls. The SDK sends each event via `/agentkit/streamCallback`.

```ts
import {
  AgentMessageHandler,
  EventType
} from 'agentos-sdk-ts';

class MyHandler extends AgentMessageHandler {
  async onStreamFunctionCall(sessionId, functionCall, onToolReturn) {
    onToolReturn({
      event: EventType.DATA,
      toolReturn: {
        id: functionCall.id,
        result: { partial: '...' }
      }
    });

    onToolReturn({
      event: EventType.DONE,
      toolReturn: {
        id: functionCall.id,
        result: { ok: true }
      }
    });
  }

  async onMessage(sessionId, agentMessage) {}
  async onChunk(sessionId, agentMessageChunk) {}
  async onDone() {}
  async onError(error) {}
}
```

## Token Handling

- `agentos.registerBundle(...)` stores the bearer token internally.
- `agentkit`, `agentos`, `authkit`, `cronkit`, `discoverykit`, `toolkit`, and `transferkit` requests use the stored token automatically.
- When an app token expires, the SDK retries once after re-registering the bundle for the same `bundleId` and `appGroupId`.

## Notes

- Call `agentos.registerBundle(...)` before using token-protected APIs.
- `sdk.modelkit.chat.createStream(...)` yields parsed SSE JSON frames until `[DONE]`.
- `sdk.modelkit.decision` targets `/modelkit/decision`; app-model management
  targets `/modelkit/app-models`. Only app-model writes need
  `agentos.registerBundle(...)` first.
- `sdk.toolkit.subscribeToolEvents(...)` requires a daemon API key.
- External integrations should only import from `agentos-sdk-ts`.

## Development

```bash
npm run typecheck
npm test
```
