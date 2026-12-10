# @hirsel/react

React 19 hooks for [Hirsel](https://hirsel.ai) Places. It wraps the TypeScript client that
`hirsel sdk ts` generates for your Place, and turns its connection, subscriptions, calls, event
feeds and rooms into hooks, and does the same for the stateful compute machines `hirsel sdk ts
--target wasm32-unknown-unknown` generates.

- Built on `useSyncExternalStore`. Snapshots are reference-stable: a component re-renders only
  when its data changes. Rows stay the SDK's frozen values, so `bigint` keys, `ReadonlyMap` and
  `Uint8Array` pass through untouched.
- Subscriptions are shared and ref-counted by key. One closes a short grace window (80 ms by
  default) after its last reader unmounts. StrictMode's mount, unmount and remount never
  resubscribes.
- Typed end to end from your generated SDK: no codegen of its own, no casts in app code.
- No runtime dependencies. `react` ^19 is the only peer.

```sh
npm install @hirsel/react
hirsel sdk ts . --output src/sdk     # in your Hirsel package
```

## Connect

```tsx
import { openPlace, PlaceProvider, usePlace, usePlaceStatus } from '@hirsel/react';
import { Client } from './sdk/client.js';
import { BrowserStorage } from './sdk/durable-browser.js';
import { bind, identity, kind, stub, want } from './sdk/entries.js';
import { Frame } from './sdk/frame.js';
import { signals } from './sdk/signals.js';

const place = await openPlace({
  open: (hooks) =>
    Client.open({ ...hooks, frame: Frame, wants: want, kinds: kind, stubs: stub, identity,
      storage: new BrowserStorage(hooks.database), credential: async () => token }),
  bind,
  signals: (client, api) => signals(client, { previews })
});

root.render(<PlaceProvider place={place}><App /></PlaceProvider>);

// in a component
const status = usePlaceStatus();               // 'Connecting' | 'Ready' | 'Backoff' | … | 'Closed'
const api = usePlace<Client, ReturnType<typeof bind>>().api;
await place.close();                           // on sign-out
```

`openPlace` connects to `/hirsel` on the page's own origin (`ws:` from `http:`, `wss:` from
`https:`); pass `url` to point elsewhere. It resolves once the client's local state is loaded
(`whenOpen()`): the stored queue, images and stream records. It never waits for the network, so an
offline page renders its restored images and takes transact calls, which are stored and sent once
the Place answers. It rejects with the client's `ClientError` if storage cannot be loaded.

`hooks.database` names one storage database per Place URL, so two Places on one page never share
a queue or an image. Each `PlaceProvider` gives its subtree its own Place.

## Live queries: `useLive`

```tsx
const open = () => api.subscribeDecoded.modules.incidents.entries.board(undefined);

const rows = useLive('board', open, (sub) => readyOr(sub.rows('incidents'), []));
const live = useLive('board', open);   // { handle, version, ended, retry }
```

Read `live.ended` to show the SDK's end reason even if the view never received
an image. Call `live.retry()` after a subscription ends to open a fresh handle
for every reader of that key. A session-wide end requires reopening the Place.
The selector overload returns only the selected value.

Every `useLive` tracks its subscription through the Place's `signals` view, so registered
previews show in it from the calling tick. With a selector, the hook returns what the selector
picks and re-renders only when that value changes. The default comparison is `Object.is`; pass
`shallowEqual` for selectors that build a new array. Without a selector, it returns the snapshot:
`handle` (the open subscription), `version` (bumped on each change) and `ended` (why the Place
ended it). A restored image reads as `Ready` with `current()` false until the Place repairs it.

Supply `onError` when constructing the SDK's `signals(client, { previews, onError })`
to observe preview faults. The SDK discards a failed preview's edits. Its
queued call still appears in the outbox until the SDK reports its outcome.

The first `open` mounted for a key is the one that runs; later closures with the same key join
that subscription.

## Previews

Register one synchronous preview per transact entry, keyed by its stub path, in the `signals` view
you hand `openPlace`:

```ts
const previews = {
  'incidents/triage': (args, projection, live) => {
    const board = live(api.subscribeDecoded.modules.incidents.entries.board(undefined));
    const entry = projection.get(board, 'incidents', args.id);
    if (entry) projection.put(board, 'incidents', args.id, { ...entry, status: args.status });
  }
};
```

The SDK projects every unsettled intent of a registered entry, including one restored after a
reload, and reconciles to the Place's rows when its Fate arrives. A refusal drops the preview with
no adapter code. There is no projection per call.

## Calls: `useAction`

```tsx
const triage = useAction(api.call.modules.incidents.entries.triage);

const result = await triage.run({ id, status });
if (result.ok) result.value;             // the entry's Ok type
else if (result.refusal) result.refusal; // the entry's typed Error, e.g. Invalid(Field, text)
else if (result.unknown) result.unknown; // 'InDoubt' | 'LocallyUnknown': it may or may not have applied
else result.failure;                     // no result: refused session, fault, or abandoned

triage.busy;  // in flight
triage.last;  // the last settled result
```

`run` is stable across renders. `settle(outcome)` flattens an `Outcome<Result<T, E>>` the same
way when you call the SDK directly.

## Outbox: `useOutbox`

```tsx
const box = useOutbox();

box.pending;            // unsettled intents in submission order, each with its phase
box.failed;             // retained failures with their outcome, until acknowledged
box.unknown;            // retained LocallyUnknown intents: they may or may not have applied
await box.acknowledge(intent);   // deletes a retained intent from storage
```

Each intent carries `intent` (its id), `queue`, `order`, and `entry` and `args` as the generated
bindings decode them. Pass a Place to read one other than the provided one.

## Event feeds: `useEventFeed`

```tsx
const feed = useEventFeed('activity', () => api.subscribeDecoded.modules.activity.entries.stream({ tag: 'All' }), 60);

feed.entries; // newest first: { kind: 'event', key, version, order, payload } | { kind: 'gap', key, after }
```

Hirsel event feeds deliver live and never replay. After a reconnect the feed inserts one gap
entry, so the list never claims to be complete when it is not. `keep` bounds the list.

## Presence: `usePresence`

```tsx
const room = usePresence('desk', (handlers) => api.room.modules.desk.entries.presence(undefined, handlers));

room.set({ viewing: id });   // remembered and re-announced if the room reopens
room.peers;                  // ReadonlyMap<seat, { caller, state }>; a new Map on every change
room.self;                   // this tab's seat
room.send(message, to);
```

`set` can be called before the room opens, for example from a child's effect, which runs before
its parent's. The SDK updates one roster `Map` in place, and the adapter copies it on every
change, so `useMemo([room.peers])` sees each change.

## Compute machines: `useMachine` and `useView`

A Wasm32 compute artifact that names a state type (`compute_state` in `hirsel.hcfg`) opens
**machines**: one instance holding one state between calls. `hirsel sdk ts . --target
wasm32-unknown-unknown --output src/compute` generates the typed binding. The hooks share one
machine per key and re-render its readers each time a step returns.

```tsx
import { load } from './compute/index.js';
const compute = await load(await fetch(computeUrl));       // compile once, outside React

const limits = { bytes: 1n << 20n, steps: 1_000_000n };
const doc = useMachine(`notes:${id}`, () => compute.open.modules.notes.entries.open(lines, limits));
const win = useView(doc, (m) => m.view.modules.notes.entries.window(from, 20n, limits), [from]);
doc.step((m) => m.step.modules.notes.entries.apply({ tag: 'Remove', value: 3n }, limits));   // re-renders every useView
```

`useMachine(key, open)` returns a snapshot that is a new object whenever the machine changes:

| `tag` | Meaning |
| --- | --- |
| `Opening` | Before the first commit. The machine opens when the component subscribes, never during render. |
| `Open` | `machine` holds its state. `version` starts at 1 and counts returned steps. |
| `Unopened` | The open made no machine. `failure` is its `Failed`, `Refused` or `Stopped` outcome, or the open's own `{tag: 'Error'}` value. |
| `Retired` | A step failed, or a run stop or engine fault ended a call. `failure` is what that step returned or threw. |

- `snapshot.step(m => …)` is the only way to change the state. It runs the generated step and
  bumps the version when it returns, whatever the outcome; on any tag but `Open` it throws.
- `useView(snapshot, read, deps)` runs `read` again when the version or a `deps` value changes.
  It returns `undefined` unless the machine is `Open`, so a retired machine never shows a stale
  view. Check `snapshot.tag` to say why.
- Machines are shared by key like `useLive` subscriptions. The first `open` for a key runs; the
  machine closes (`machine.close()`) 80 ms after its last user unmounts, so StrictMode's double
  mount, or a remount inside that window, keeps the same state.
- A machine is synchronous. Hosting one in a worker is the app's choice and needs nothing here.

## License

MIT
