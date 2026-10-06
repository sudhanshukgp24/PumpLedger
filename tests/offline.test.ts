import { test } from "node:test";
import assert from "node:assert/strict";
import { enqueue, loadQueue, writeQueue } from "../src/lib/offline";
const storage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
  },
});
Object.defineProperty(globalThis, "window", { value: new EventTarget() });
test("device queue preserves transaction IDs and prevents changed retries", () => {
  storage.clear();
  const data = new FormData();
  data.set("request", "retry-id");
  data.set("closing", "123");
  const event = enqueue("tenant:outlet:user", "reading", "/shifts/s", data);
  assert.equal(event.id, "retry-id");
  assert.equal(
    enqueue(event.scope, event.action, event.back, data).id,
    event.id,
  );
  assert.equal(loadQueue().length, 1);
  data.set("closing", "124");
  assert.throws(
    () => enqueue(event.scope, event.action, event.back, data),
    /already queued/,
  );
  assert.equal(loadQueue()[0].values.closing, "123");
});
test("device queue survives reload and forbids offline financial authorization", () => {
  storage.clear();
  const data = new FormData();
  data.set("request", "queued-id");
  enqueue("a:b:c", "handover", "/shifts/s", data);
  const persisted = loadQueue();
  writeQueue(persisted);
  assert.equal(loadQueue()[0].status, "queued");
  assert.throws(
    () => enqueue("a:b:c", "reserve", "/fleet", data),
    /online connection/,
  );
  assert.throws(
    () => enqueue("a:b:c", "approve", "/shifts/s", data),
    /online connection/,
  );
});

test("transaction IDs work on insecure local Android/LAN origins", async () => {
  const { clientId } = await import("../src/lib/client-id");
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis.crypto,
    "randomUUID",
  );
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    value: undefined,
    configurable: true,
  });
  try {
    const first = clientId();
    assert.match(
      first,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    assert.notEqual(clientId(), first);
  } finally {
    if (descriptor)
      Object.defineProperty(globalThis.crypto, "randomUUID", descriptor);
    else Reflect.deleteProperty(globalThis.crypto, "randomUUID");
  }
});

test("reward expiry only consumes unspent points from the original earning lot", async () => {
  const { emptyState, pointsBalance } = await import("../src/lib/domain");
  const { rewardLots } = await import("../src/lib/reward-lots");
  const state = emptyState();
  const base = {
    member: "member",
    at: new Date().toISOString(),
    reference: "receipt",
    outlet: "main",
    amount: 0,
    savings: 0,
    fulfilled: true,
  };
  state.rewards = [
    { ...base, id: "old", kind: "earn", points: 100 },
    { ...base, id: "redemption", kind: "redeem", points: -100 },
    { ...base, id: "new", kind: "earn", points: 100 },
  ];
  let lots = rewardLots(state, "member");
  assert.equal(lots.find((l) => l.event.id === "old")!.remaining, 0);
  assert.equal(lots.find((l) => l.event.id === "new")!.remaining, 100);
  state.rewards.push({
    ...base,
    id: "undo",
    kind: "reverse",
    points: 100,
    reverses: "redemption",
  });
  lots = rewardLots(state, "member");
  assert.equal(lots.find((l) => l.event.id === "old")!.remaining, 100);
  assert.equal(pointsBalance(state, "member"), 200);
  state.rewards.push({
    ...base,
    id: "expiry",
    kind: "expire",
    points: -100,
    reverses: "old",
  });
  assert.equal(
    rewardLots(state, "member").find((l) => l.event.id === "new")!.remaining,
    100,
  );
  assert.equal(pointsBalance(state, "member"), 100);
});

test("spent expired points do not remove a newer earning balance", async () => {
  const { emptyState, pointsBalance } = await import("../src/lib/domain");
  const { expireRewards } = await import("../src/lib/rules");
  const s = emptyState();
  s.members.push({
    id: "m",
    name: "Member",
    phone: "9999999999",
    token: "token",
    active: true,
    referral: "REF",
  });
  const base = {
    member: "m",
    at: new Date().toISOString(),
    reference: "purchase",
    outlet: "main",
    amount: 0,
    savings: 0,
    fulfilled: true,
  };
  s.rewards = [
    {
      ...base,
      id: "old",
      kind: "earn",
      points: 100,
      expiresAt: new Date(Date.now() - 86400000).toISOString(),
    },
    { ...base, id: "spent", kind: "redeem", points: -100 },
    {
      ...base,
      id: "new",
      kind: "earn",
      points: 100,
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    },
  ];
  expireRewards(s);
  assert.equal(pointsBalance(s, "m"), 100);
  assert.equal(s.rewards.filter((e) => e.kind === "expire").length, 0);
});
