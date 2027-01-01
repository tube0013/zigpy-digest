import assert from "node:assert/strict";
import test from "node:test";
import { briefingLabel } from "../lib/briefing.js";

test("brief labels use the Eastern date and period across UTC midnight", () => {
  assert.equal(
    briefingLabel("2027-01-01T10:00:00Z"),
    "January 1, 2027 · AM brief (Eastern)",
  );
  assert.equal(
    briefingLabel("2027-01-01T22:00:00Z"),
    "January 1, 2027 · PM brief (Eastern)",
  );
  assert.equal(
    briefingLabel("2027-01-02T01:00:00Z"),
    "January 1, 2027 · PM brief (Eastern)",
  );
});

test("brief labels follow Eastern daylight saving time", () => {
  assert.equal(
    briefingLabel("2027-07-01T09:00:00Z"),
    "July 1, 2027 · AM brief (Eastern)",
  );
  assert.equal(
    briefingLabel("2027-07-01T21:00:00Z"),
    "July 1, 2027 · PM brief (Eastern)",
  );
  assert.equal(
    briefingLabel("2027-07-01T16:00:00Z"),
    "July 1, 2027 · PM brief (Eastern)",
  );
});
