import assert from "node:assert/strict";
import test from "node:test";
import * as authApi from "../src/api/auth.js";

test("authentication API uses NextAuth-backed helpers", () => {
  assert.equal(typeof authApi.createAccount, "function");
  assert.equal(typeof authApi.authenticateAccount, "function");
  assert.equal(typeof authApi.updateAccount, "function");
  assert.equal("saveSession" in authApi, false);
  assert.equal("clearSession" in authApi, false);
  assert.equal("getSavedSession" in authApi, false);
});
