import assert from "node:assert/strict";
import test from "node:test";
import { missingSettings } from "../src/config.js";

test("missing Worker settings", () => {
  const complete = {
    TELEGRAM_BOT_TOKEN: "token",
    TELEGRAM_ADMIN_GROUP_ID: "-100123",
    WEBHOOK_SECRET: "secret",
    DATA: {},
  };
  assert.deepEqual(missingSettings(complete), []);
  assert.deepEqual(missingSettings({ ...complete, TELEGRAM_BOT_TOKEN: undefined }), ["TELEGRAM_BOT_TOKEN"]);
  assert.deepEqual(missingSettings({ ...complete, DATA: undefined }), ["DATA (KV binding)"]);
  assert.deepEqual(missingSettings({ ...complete, TELEGRAM_BOT_TOKEN: "" }), ["TELEGRAM_BOT_TOKEN"]);
});
