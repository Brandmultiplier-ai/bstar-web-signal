import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readAllRows } from "./all-rows";

describe("readAllRows", () => {
  it("keeps reading until a short page", async () => {
    const stored = [1, 2, 3, 4, 5];
    const windows: Array<[number, number]> = [];
    const result = await readAllRows<number>(
      {
        range: async (from, to) => {
          windows.push([from, to]);
          return { data: stored.slice(from, to + 1), error: null };
        },
      },
      2,
    );
    assert.deepEqual(result.data, stored);
    assert.equal(result.error, null);
    assert.deepEqual(windows, [
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
  });

  it("returns the first error and no partial rows", async () => {
    const result = await readAllRows<number>(
      {
        range: async (from) =>
          from === 0
            ? { data: [1, 2], error: null }
            : { data: null, error: { message: "unavailable" } },
      },
      2,
    );
    assert.equal(result.data, null);
    assert.equal(result.error?.message, "unavailable");
  });
});
