import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allocateReadingPayments,
  READING_CHANNELS,
  readingFleetAmounts,
} from "../src/lib/reading-payments";
test("reading payment preview includes fleet payments only through observation time", () => {
  const nozzle = {
    fleetPayments: [
      { amount: 40000, discount: 5000, at: "2026-10-06T04:00:00Z" },
      { amount: 20000, discount: 2000, at: "2026-10-06T06:00:00Z" },
    ],
  };
  assert.deepEqual(
    readingFleetAmounts(nozzle, Date.parse("2026-10-06T03:00:00Z")),
    { credit: 0, discount: 0 },
  );
  assert.deepEqual(
    readingFleetAmounts(nozzle, Date.parse("2026-10-06T05:00:00Z")),
    { credit: 40000, discount: 5000 },
  );
  assert.deepEqual(
    readingFleetAmounts({ fleetCredit: 150, fleetDiscount: 20 }),
    { credit: 150, discount: 20 },
  );
});
test("paise allocation conserves totals through small, zero and large unequal rows", () => {
  for (const capacities of [
    [0, 0],
    [0, 1, 2, 0],
    [1, 1, 1, 1],
    [1, 13, 83, 219],
    [10000000000, 137, 5, 0],
  ]) {
    const total = capacities.reduce((sum, value) => sum + value, 0);
    for (let seed = 0; seed < 20; seed++) {
      let rest = total;
      const amounts = READING_CHANNELS.map((channel, index) => {
        const value =
          index === 3
            ? rest
            : Math.floor((rest * ((seed * 17 + index * 13) % 101)) / 100);
        rest -= value;
        return value;
      });
      const payments = Object.fromEntries(
        READING_CHANNELS.map((channel, index) => [channel, amounts[index]]),
      ) as Record<(typeof READING_CHANNELS)[number], number>;
      const rows = allocateReadingPayments(capacities, payments);
      for (const [index, row] of rows.entries()) {
        assert.equal(
          Object.values(row).reduce((sum, value) => sum + value, 0),
          capacities[index],
        );
        assert.ok(
          Object.values(row).every(
            (value) => value >= 0 && Number.isSafeInteger(value),
          ),
        );
      }
      for (const channel of READING_CHANNELS)
        assert.equal(
          rows.reduce((sum, row) => sum + row[channel], 0),
          payments[channel],
        );
      assert.deepEqual(allocateReadingPayments(capacities, payments), rows);
    }
  }
});

test("mismatched pooled payments conserve four channels across shortage, excess and zero sales", () => {
  for (const capacities of [
    [0, 0],
    [1, 2, 0],
    [17, 305, 1009],
    [9000000000, 213, 0],
  ]) {
    for (const payments of [
      { cash: 0, upi: 0, card: 0, credit: 0 },
      { cash: 1, upi: 2, card: 3, credit: 4 },
      { cash: 8000000000, upi: 111, card: 213, credit: 5 },
    ]) {
      const rows = allocateReadingPayments(capacities, payments, true);
      for (const channel of READING_CHANNELS)
        assert.equal(
          rows.reduce((sum, row) => sum + row[channel], 0),
          payments[channel],
        );
      assert.ok(
        rows.every((row) =>
          Object.values(row).every(
            (value) => Number.isSafeInteger(value) && value >= 0,
          ),
        ),
      );
      if (capacities.some(Boolean))
        for (const [index, row] of rows.entries())
          if (!capacities[index])
            assert.equal(
              Object.values(row).reduce((sum, value) => sum + value, 0),
              0,
            );
      assert.deepEqual(
        allocateReadingPayments(capacities, payments, true),
        rows,
      );
    }
  }
});
