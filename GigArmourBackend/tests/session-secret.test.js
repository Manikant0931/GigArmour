const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

test("production startup rejects a missing or short access token secret", () => {
  const result = spawnSync(
    process.execPath,
    ["-e", 'require("./services/sessionService")'],
    {
      cwd: path.resolve(__dirname, ".."),
      env: {
        ...process.env,
        NODE_ENV: "production",
        ACCESS_TOKEN_SECRET: ""
      },
      encoding: "utf8"
    }
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ACCESS_TOKEN_SECRET must be set to at least 32 characters/);
});
