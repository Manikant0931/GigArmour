const test = require("node:test");
const assert = require("node:assert/strict");

const authController = require("../controllers/authController");

test("refresh without a cookie returns a successful anonymous session response", async () => {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };

  await authController.refreshSession({ cookies: {} }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { authenticated: false, accessToken: null });
});
