import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const runner = path.resolve(scriptDir, "../tools/study-mode-limit/run-tests.sh");

test("pure-Java Daily Limit, Usage Quota and NFC tag UID tests pass", () => {
  const output = execFileSync("sh", [runner], { encoding: "utf8" });
  assert.match(output, /StudyModeLimitPolicyTest passed/);
  assert.match(output, /StudyModeUsageQuotaTest passed/);
  assert.match(output, /StudyModeNfcTagTest passed/);
});
