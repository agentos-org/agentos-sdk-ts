# Changelog

## Unreleased

- Register and discover Realtime models with `ModelTask.realtime` and
  `modelEndpoints: ['/v1/realtime']`.
- Open ModelKit WebSocket sessions with `sdk.modelkit.realtime.connect()`.

## 6.1.0

- AppKit adds `sdk.agentos.registerOpenTool()` for native apps that serve an
  OpenTool over loopback HTTP. Call it from `onWelcome` to register the tool
  for the current subscription and receive its `toolId`.
- Use `generateOpenToolCallbackKey()` to create a fresh key for each
  subscription and `computeOpenToolProof()` to answer the gateway challenge.

## 6.0.0

- **Breaking change.** ModelKit uses `modelEndpoints`, an array of endpoint
  paths, in place of the `endpointProtocol` string. Pass
  `modelEndpoints: ['/v1/chat/completions']` when registering an App model or
  updating its endpoints.
- `ModelInfo` and `AppModel` expose `modelEndpoints`. The SDK converts
  `endpointProtocol` from older gateway responses to a single-item array.

## 5.0.0

- **Breaking change.** `registerAppModel()` now requires `baseUrl` and
  `endpointProtocol` alongside `name`. For a chat completions endpoint, pass
  the upstream base URL and `endpointProtocol: '/v1/chat/completions'`.
- `registerAppModel()` and `updateAppModel()` accept optional `adapterSettings`.
  Changing the provider or upstream origin clears the saved API key unless the
  update supplies a new `apiKey`.
- `ModelTask` adds `image`, `video` and `music`. `ModelInfo` exposes `provider`
  and `endpointProtocol` when the gateway returns them. `AppModel` also exposes
  `endpointProtocol` when available.

## 4.0.0

- **Breaking:** `ModelInfo` now takes the billing fields of the AgentOS server's
  model list as they are: `billingType` (`ModelBillingType`: `'free'` /
  `'in plan'` / `'pay as you go'` / `'benefit card'`), `cardName` (the benefit
  card, only for `'benefit card'`; it is the only identifier of a card) and
  `planNameZh` / `planNameEn` (the plan, only for `'free'` and `'in plan'`).
  `ModelBillingType.plan` (`'plan'`) is now `ModelBillingType.inPlan`
  (`'in plan'`), `'payAsYouGo'` is now `'pay as you go'`, and the old values are
  no longer understood. `isBenefitCard`, `benefitCardId` and `benefitCardName`
  are removed: use `billingType === 'benefit card'` and `cardName`. A benefit
  card model still keeps `source: 'platform'` and its plain `name` / `alias`.

## 3.0.0

- breaking(discoverykit): discovery is now device-level. Remove `register()`
  and `unregister()`, `PeerDevice.apps`, and `SelfInfo.registered`. Use
  `getPeers()` and `streamPeers()` for nearby devices, and `getSelf()` for the
  current device.
- breaking(transferkit): send files using `targetDeviceId`. Remove
  `targetBundleId` from send requests and `targetBundleId` and `userId` from
  transfer sessions. Remove `respond()`, `receiveStream()`, `setPolicy()`,
  `getPolicy()`, `getHistory()`, `deleteHistory()`, `clearHistory()`, and the
  associated types. The receiving device handles incoming files in the built-in
  nearby transfer UI. Apps can list, track, and cancel transfers they started.

## 2.5.2

- feat(harnesskit): register an app's local OpenTool callback for a specific
  thread with `registerPrivateTools()`.
- feat: `ModelInfo` now reports `isBenefitCard`, `benefitCardId` and
  `benefitCardName` for the models a benefit card serves. A card model keeps
  `source: 'platform'` and its plain `name` / `alias`; the same model can be
  listed once for the plan and once per card, and only `id` and the card fields
  tell them apart. Group card models one group per card (for example
  `Remote · System · ${benefitCardName}`, falling back to `benefitCardId`). The
  fields are absent for other models and on gateways that predate them.
- feat: `ModelInfo` now reports `billingType` (`ModelBillingType`: `'free'` /
  `'plan'` / `'payAsYouGo'`) for system models that are not benefit card models.
  It is absent for benefit card, local, custom and app models, and on gateways
  that predate the field. Pickers can mark each type with a badge.

## 2.5.1

- feat: add `maxOutputTokens` (the maximum number of tokens a model can generate
  in one response, the platform's `maxTokens`) to `ModelInfo`, `AppModel`,
  `AppModelRegistration` and `AppModelUpdate`.

## 2.5.0

- feat(harnesskit): expose skill selection, skill catalog and host settings,
  thread forking, workspace operations, and run activity types.
- fix(harnesskit): align decision-model options with current Harness; mark
  the legacy direct-call threshold as deprecated.
- feat(harnesskit): expose subagent model-selection events with a type guard.

## 2.4.0

- feat: expose typed HarnessKit tool policies for runs and supported commands.
- feat: add NotifyKit notification publishing and typed activation events.
- fix: preserve complete JSON Schema documents, including boolean schemas and
  references, in the Node OpenTool parser and loader.
- fix: do not refresh AppKit credentials for HarnessKit host-only access denials.

## 2.3.0

- feat: let AppKit subscriptions opt into all or selected ToolKit lifecycle
  events; the selection is retained across automatic reconnects.
- feat: type ToolKit available and unavailable AppEvents for consumers.

## 2.2.0

- feat: `AppModelRegistration` no longer accepts an `id`. The gateway
  generates a 12-character hashid from the app bundle ID and model name and
  returns it as `AppModelWriteResult.id`. Use that ID as the request `model` and
  for `updateAppModel`, `toggleAppModel` and `unregisterAppModel`.
- behavior: model names are unique within an app. Registering the same name
  replaces that model and returns the same ID; renaming with `updateAppModel`
  keeps its ID. Different apps may use the same name and receive different IDs.
- feat: `ModelInfo` now reports `source` (`ModelSource`: `local` / `platform` /
  `custom` / `app`) and `appName` for app models. When the gateway does not
  provide a known `source`, the SDK infers it from the existing model flags.

## 2.1.0

- feat: add ModelKit decision inference. `ModelTask.decision`,
  `Modality.decisions` and `sdk.modelkit.decision.create(...)`
  (`POST /modelkit/decision`) with typed `DecisionQuestion` (`choice` / `score`
  / `noul`), `DecisionRequest`, `DecisionResponse`, `DecisionAnswer` and
  `DecisionUsage`.
- feat: add app model registration. `sdk.modelkit.listAppModels()`,
  `registerAppModel`, `updateAppModel`, `unregisterAppModel` and
  `toggleAppModel` for `/modelkit/app-models`. Write calls reuse the app token
  from `registerBundle` and refresh it once on `401`. `ModelKitClient` exposes
  the same methods with an explicit `bearerToken` argument.
- feat: `ModelInfo` now reports `isAppModel` and `appBundleId` for models
  registered by apps.
- fix: models with `decisions` output are no longer reported as `text` output.
- feat: add authenticated HarnessKit runtime, thread, run, command, result, and
  resumable event-stream APIs.

## 2.0.0

- breaking: align CronKit with kernel 0.2 by removing task `userId` and
  documenting reusable LiteAgent sessions and IANA timezone scheduling.
- feat: expose all Cron concurrency policies plus task-list specs and run model
  IDs returned by AgentOS.
- breaking: align AgentKit with LiteAgent SDK 0.4 by removing persistent Agent
  CRUD and `agentId`-based session initialization.
- breaking: replace `Capability.sessionList` with recursive inline
  `subAgentList`, and remove the retired reflection schemas.
- feat: expose Agent Skills and the complete LiteAgent LLM provider options.
- breaking: align ToolKit and AppKit server identities with daemon 0.5 by
  replacing `repo` / `tag` with `namespace` / `version`.
- breaking: remove the unused legacy daemon client exports from the explicit
  OpenTool subpaths.
- feat: expose `materializedArtifactDigest` and `contentState` on `ToolDto`.
- fix: remove reliance on the legacy `opentool-ts/opentool-daemon` subpath so
  the SDK follows the OpenTool language SDK boundary.
