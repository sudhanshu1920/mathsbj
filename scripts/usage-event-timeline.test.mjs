import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

test("native usage aggregation handles lifecycle boundaries and percentages", () => {
  const output = execFileSync("sh", ["tools/usage-event-timeline/run-tests.sh"], {
    encoding: "utf8",
  });
  assert.match(output, /Usage aggregation: 14 scenarios passed/);
  assert.match(output, /UsageStats day buckets: 12 scenarios passed/);
  assert.match(output, /Usage day attribution: 7 scenarios passed/);
  assert.match(output, /Usage day assembly: 7 scenarios passed/);
  assert.match(output, /Widget cache policy: 5 scenarios passed/);
});
