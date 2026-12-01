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
import { bind, identity, kind, want } from './sdk/entries.js';
import { Frame } from './sdk/frame.js';
import { MemoryStorage } from './sdk/memory.js';

const place = await openPlace({
  open: (hooks) =>
    Client.open({ ...hooks, frame: Frame, wants: want, kinds: kind, identity,
      storage: new MemoryStorage(), credential: async () => token }),
  bind
});

root.render(<PlaceProvider place={place}><App /></PlaceProvider>);

// in a component
const status = usePlaceStatus();               // 'Connecting' | 'Ready' | 'Backoff' | … | 'Closed'
const api = usePlace<Client, ReturnType<typeof bind>>().api;
await place.close();                           // on sign-out
```

`openPlace` connects to `/hirsel` on the page's own origin (`ws:` from `http:`, `wss:` from
`https:`); pass `url` to point elsewhere. It resolves once the session is **Ready**, because the
generated client refuses calls before then. If the Place refuses the session (for example, an
expired token), it rejects with the client's `ClientError`.

## Live queries: `useLive`

```tsx
const open = (changed, ended) =>
  api.subscribeDecoded.incidents.board(undefined, () => changed(), ended);

const rows = useLive('board', open, (sub) => readyOr(sub.rows('incidents'), []));
const live = useLive('board', open);   // { handle, version, ended }
```

With a selector, the hook returns what the selector picks and re-renders only when that value
changes. The default comparison is `Object.is`; pass `shallowEqual` for selectors that build a
new array. Without a selector, it returns the snapshot: `handle` (the open subscription, for
optimistic drafts), `version` (bumped on each change) and `ended` (why the Place ended it).

The first `open` mounted for a key is the one that runs; later closures with the same key join
that subscription.

## Calls and optimistic updates: `useAction`

```tsx
const triage = useAction(api.call.incidents.triage);

const result = await triage.run({ ids: [id], change }, {
  optimistic: (draft) => {
    const entry = handle && draft.get(handle, 'incidents', id);
    if (entry?.value.tag === 'Some') {
      draft.put(handle, 'incidents', id, { ...entry, value: { tag: 'Some', value: { ...entry.value.value, status } } });
    }
  }
});
if (result.ok) result.value;             // the entry's Ok type
else if (result.refusal) result.refusal; // the entry's typed Error, e.g. Invalid(Field, text)
else result.failure;                     // no result: refused session, fault, or unknown fate

triage.busy;  // in flight
triage.last;  // the last settled result
```

The SDK applies an optimistic recipe to every open subscription at once. When the outcome
arrives, it reconciles to the Place's rows. A refusal rolls the preview back with no adapter
code. `run` is stable across renders. `settle(outcome)` flattens an `Outcome<Result<T, E>>` the
same way when you call the SDK directly.

## Event feeds: `useEventFeed`

```tsx
const feed = useEventFeed('activity', (handlers) =>
  api.subscribeDecoded.activity.stream({ tag: 'All' }, handlers), 60);

feed.entries; // newest first: { kind: 'event', key, version, order, payload } | { kind: 'gap', key, after }
```

Hirsel event feeds deliver live and never replay. After a reconnect the feed inserts one gap
entry, so the list never claims to be complete when it is not. `keep` bounds the list.

## Presence: `usePresence`

```tsx
const room = usePresence('desk', (handlers) => api.room.desk.presence(undefined, handlers));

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
const doc = useMachine(`notes:${id}`, () => compute.open.notes.open(lines, limits));
const win = useView(doc, (m) => m.view.notes.window(from, 20n, limits), [from]);
doc.step((m) => m.step.notes.apply({ tag: 'Remove', value: 3n }, limits));   // re-renders every useView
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
