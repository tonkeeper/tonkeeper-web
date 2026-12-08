# Analytics

Event types are generated from
[tonkeeper/analytics-schemas](https://github.com/tonkeeper/analytics-schemas) (private). The
generated `AnalyticsEvent` union in `events.ts` is the source of truth: only events from it (plus
the small `LegacyAnalyticsEvent` carve-out) can be tracked.

## Track an event

```ts
import { useAnalyticsTrack } from '@tonkeeper/uikit/dist/hooks/analytics';

const track = useAnalyticsTrack();
track({ eventName: 'tc_request', dapp_url: 'https://example.com' });
```

`eventName` is the discriminator — pick one and TypeScript narrows to the required fields for that
event.

## Add or change an event

1. Add/edit the event in `tonkeeper/analytics-schemas` and merge upstream.
2. Set a GitHub PAT with `Contents: Read` on that repo: `export GITHUB_TOKEN=<token>`.
3. From `packages/core`: `yarn generate:analytics`.
4. Rebuild: `yarn workspace @tonkeeper/core build && yarn workspace @tonkeeper/uikit build`.

`generate:analytics` clones the schema repo, patches upstream's broken local `$ref`s (see
`resource/preprocess-analytics-schemas.js`), bundles with `@redocly/cli`, runs
`openapi-typescript-codegen`, and emits `events.ts`. It overwrites `src/analytics/generated/` and
`src/analytics/events.ts` — both are committed.

## Legacy events

`LegacyAnalyticsEvent` (in `packages/uikit/src/hooks/analytics/common.ts`) is a typed carve-out for
events not yet defined upstream (`page_view`, `dapp_click`). The deprecated 2-arg
`track(name, params)` form is the escape hatch for call sites whose payload shape doesn't yet match
a schema event (e.g. `send_open` / `send_click` / `send_confirm` / `send_success` — schema exists
but requires fields the call sites don't currently provide).

Both are marked `@deprecated`. Migrate to typed object events when feasible, then remove the
carve-out / overload.

## Schema rules

When a task adds, changes or removes an event or property, the schema change is part of the task:

-   Before writing it, clone analytics-schemas, read its `AGENTS.md` and the `event-schemas` skill
    (`.agents/skills/event-schemas/SKILL.md`), and follow them in your analytics-schemas PR.
-   The schema describes what this code sends. Descriptions, triggers, enum values and "sent once /
    every time" must match the implementation here; when the code changes, update the description in
    the same task.
-   The rules reviewers most often send back: a multi-step flow gets a Mermaid diagram in a `.md`
    named after its `.yaml`; no exact money amounts, tx hashes, user addresses or URLs in events
    (shared contract addresses such as a jetton master or vault are fine); a property used by
    several events is a shared `$ref` component; a CHANGELOG entry and a TK ticket for every event
    change.

## Deposit (Add Funds) flow

The deposit funnel is compared across web, iOS and Android step by step, so a step that one platform
does not send reads as users lost there. Every event of `OnrampFlow` goes through
`useDepositFlowAnalytics` (`packages/uikit/src/hooks/analytics/ramp-flow.ts`). Any new deposit
method, provider, Add Funds card or deposit screen ships with its events in the same PR:

1.  Add it to the schema first: a new `add_funds_option` value or a new event in
    `openapi-client/deposit-flow.yaml`, then regenerate. Never send an event that is not in the
    schema.
2.  Send `deposit_option_click` on the tap, the screen's `deposit_view_*` once per opening when its
    content is shown (not before it loads, not again on a re-render), and the matching
    `deposit_click_*` on each choice.
3.  Send `deposit_continue_to_ramp_provider` / `deposit_continue_to_p2p_market` only once the user
    is actually handed over: the widget URL or the P2P session exists.
4.  Send `deposit_error` on every failure and empty branch: a load error, an empty list, an asset or
    pair not available (`unavailableReason`), a failed order, a missing URL, a silent fallback. Set
    `shown_as = none` when the user sees nothing. A `catch` in the deposit flow without it is a
    review finding. If `events.ts` has no `deposit_error` yet, regenerate from the schema first
    (step 1); never send it through the untyped `track(name, params)` form.
5.  Carry `from`, `wallet_mode` and `deposit_screen` as the flow's other events do.
6.  Find the same step in `tonkeeper/mobile_private` (iOS and Android) and send the same event with
    the same properties.

Flow map and event list: `openapi-client/deposit-flow.md` and `deposit-flow.html` in
analytics-schemas (Figma frames with the events of each tap).
