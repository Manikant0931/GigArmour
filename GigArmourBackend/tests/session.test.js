const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Session = require("../models/Session");
const User = require("../models/User");
const {
  ACCESS_TOKEN_TTL_SEC,
  RIDER_SLIDING_MS,
  RIDER_ABSOLUTE_MS,
  ADMIN_ABSOLUTE_MS,
  ADMIN_IDLE_TIMEOUT_MS,
  hashToken,
  verifyAccessToken,
  getRefreshCookieOptions,
  createSessionRecord,
  rotateRefreshSession,
  evaluateSessionValidity
} = require("../services/sessionService");
const { CITIES, getCityByName, isLocationInsideCity } = require("../config/cities");

/**
 * Lightweight in-memory mock backing Session & User models so tests never touch production MongoDB.
 */
const installInMemoryMocks = () => {
  const sessions = new Map();
  const users = new Map();

  const wrapSession = (doc) => {
    doc.save = async function () {
      sessions.set(String(this._id), this);
      return this;
    };
    return doc;
  };

  const origSessionCreate = Session.create;
  const origSessionFindOne = Session.findOne;
  const origSessionFindById = Session.findById;
  const origSessionUpdateMany = Session.updateMany;
  const origUserFindById = User.findById;

  Session.create = async (data) => {
    const doc = wrapSession({
      _id: new mongoose.Types.ObjectId(),
      previousTokenHashes: [],
      revokedAt: null,
      revokedReason: null,
      ...data
    });
    sessions.set(String(doc._id), doc);
    return doc;
  };

  Session.findOne = async (query) => {
    for (const doc of sessions.values()) {
      if (query.tokenHash && doc.tokenHash === query.tokenHash) return doc;
      if (
        query.previousTokenHashes &&
        Array.isArray(doc.previousTokenHashes) &&
        doc.previousTokenHashes.includes(query.previousTokenHashes)
      ) {
        return doc;
      }
      if (Array.isArray(query.$or)) {
        const hit = query.$or.some((clause) => {
          if (clause.tokenHash && doc.tokenHash === clause.tokenHash) return true;
          if (
            clause.previousTokenHashes &&
            Array.isArray(doc.previousTokenHashes) &&
            doc.previousTokenHashes.includes(clause.previousTokenHashes)
          ) {
            return true;
          }
          return false;
        });
        if (hit) return doc;
      }
    }
    return null;
  };

  Session.findById = async (id) => sessions.get(String(id)) || null;

  Session.updateMany = async (filter, update) => {
    let modifiedCount = 0;
    for (const doc of sessions.values()) {
      const matchFamily = !filter.familyId || doc.familyId === filter.familyId;
      const matchNotRevoked = !("revokedAt" in filter) || doc.revokedAt === filter.revokedAt;
      if (matchFamily && matchNotRevoked) {
        if (update.$set) Object.assign(doc, update.$set);
        modifiedCount++;
      }
    }
    return { modifiedCount };
  };

  User.findById = async (id) => users.get(String(id)) || null;

  const restore = () => {
    Session.create = origSessionCreate;
    Session.findOne = origSessionFindOne;
    Session.findById = origSessionFindById;
    Session.updateMany = origSessionUpdateMany;
    User.findById = origUserFindById;
  };

  return { sessions, users, restore };
};

describe("Role-based Session Lifecycle", () => {
  let mocks;
  const origSecret = process.env.ACCESS_TOKEN_SECRET;
  const origNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env.ACCESS_TOKEN_SECRET = "test-access-token-secret-for-unit-tests-only";
    mocks = installInMemoryMocks();
  });

  afterEach(() => {
    mocks.restore();
    if (origSecret === undefined) delete process.env.ACCESS_TOKEN_SECRET;
    else process.env.ACCESS_TOKEN_SECRET = origSecret;
    if (origNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = origNodeEnv;
  });

  it("issues persistent 14d cookie for riders and browser session cookie for admins", () => {
    process.env.NODE_ENV = "production";
    const riderCookie = getRefreshCookieOptions("rider");
    assert.equal(riderCookie.httpOnly, true);
    assert.equal(riderCookie.secure, true);
    assert.equal(riderCookie.sameSite, "none");
    assert.equal(riderCookie.maxAge, RIDER_SLIDING_MS);

    const adminCookie = getRefreshCookieOptions("admin");
    assert.equal(adminCookie.httpOnly, true);
    assert.equal(adminCookie.secure, true);
    assert.equal(adminCookie.sameSite, "none");
    assert.equal(adminCookie.maxAge, undefined);
    assert.equal(adminCookie.expires, undefined);
  });

  it("signs a short-lived 15m Access JWT with role and session ID", async () => {
    const rider = {
      _id: new mongoose.Types.ObjectId(),
      clerkId: "user_rider_1",
      role: "rider"
    };
    mocks.users.set(String(rider._id), rider);

    const { accessToken, session, expiresIn } = await createSessionRecord({
      user: rider,
      clerkId: rider.clerkId
    });

    assert.equal(expiresIn, ACCESS_TOKEN_TTL_SEC);
    const decoded = verifyAccessToken(accessToken);
    assert.equal(decoded.sub, String(rider._id));
    assert.equal(decoded.role, "rider");
    assert.equal(decoded.sid, String(session._id));
    assert.equal(decoded.typ, "access");
    assert.equal(decoded.exp - decoded.iat, 900);
  });

  it("rotates refresh tokens and revokes entire family on reuse of rotated token", async () => {
    const rider = {
      _id: new mongoose.Types.ObjectId(),
      clerkId: "user_rider_2",
      role: "rider"
    };
    mocks.users.set(String(rider._id), rider);

    const baseTime = Date.now();
    const initial = await createSessionRecord({
      user: rider,
      clerkId: rider.clerkId,
      nowMs: baseTime
    });
    const token1 = initial.rawRefreshToken;
    const hash1 = hashToken(token1);
    assert.equal(initial.session.tokenHash, hash1);

    // First legitimate rotation: token1 -> token2
    const rotated = await rotateRefreshSession({
      rawRefreshToken: token1,
      nowMs: baseTime + 60 * 60 * 1000
    });
    const token2 = rotated.rawRefreshToken;
    assert.notEqual(token2, token1);
    assert.equal(rotated.session.tokenHash, hashToken(token2));
    assert.ok(rotated.session.previousTokenHashes.includes(hash1));

    // Attacker replays rotated token1 => must revoke entire family!
    await assert.rejects(
      () =>
        rotateRefreshSession({
          rawRefreshToken: token1,
          nowMs: baseTime + 2 * 60 * 60 * 1000
        }),
      (err) => err.code === "TOKEN_REUSE_DETECTED" && err.statusCode === 401
    );

    const stored = await Session.findById(initial.session._id);
    assert.ok(stored.revokedAt instanceof Date);
    assert.equal(stored.revokedReason, "reuse_detected");

    // Legitimate token2 is now also rejected because family was revoked
    await assert.rejects(
      () =>
        rotateRefreshSession({
          rawRefreshToken: token2,
          nowMs: baseTime + 3 * 60 * 60 * 1000
        }),
      (err) => err.code === "SESSION_REVOKED"
    );
  });

  it("slides rider refresh window by 14d capped at 30d absolute max, ignoring idle time", async () => {
    const rider = {
      _id: new mongoose.Types.ObjectId(),
      clerkId: "user_rider_3",
      role: "rider"
    };
    mocks.users.set(String(rider._id), rider);

    const startMs = Date.now();
    const initial = await createSessionRecord({
      user: rider,
      clerkId: rider.clerkId,
      nowMs: startMs
    });

    // Rider stays completely away for 5 days, then refreshes
    const day5 = startMs + 5 * 24 * 60 * 60 * 1000;
    const after5d = await rotateRefreshSession({
      rawRefreshToken: initial.rawRefreshToken,
      nowMs: day5
    });
    assert.equal(
      new Date(after5d.session.expiresAt).getTime(),
      day5 + RIDER_SLIDING_MS
    );

    // Refresh again at day 15 (still within 14d sliding window) -> slides to day 29
    const day15 = startMs + 15 * 24 * 60 * 60 * 1000;
    const after15d = await rotateRefreshSession({
      rawRefreshToken: after5d.rawRefreshToken,
      nowMs: day15
    });
    assert.equal(
      new Date(after15d.session.expiresAt).getTime(),
      day15 + RIDER_SLIDING_MS
    );

    // Refresh again at day 25 -> 25 + 14 = day 39, MUST cap at 30d absoluteExpiresAt!
    const after25d = await rotateRefreshSession({
      rawRefreshToken: after15d.rawRefreshToken,
      nowMs: startMs + 25 * 24 * 60 * 60 * 1000
    });
    assert.equal(
      new Date(after25d.session.expiresAt).getTime(),
      startMs + RIDER_ABSOLUTE_MS
    );
    assert.equal(
      new Date(after25d.session.absoluteExpiresAt).getTime(),
      startMs + RIDER_ABSOLUTE_MS
    );
  });

  it("enforces admin 8-hour hard absoluteExpiresAt and never extends it on refresh", async () => {
    const admin = {
      _id: new mongoose.Types.ObjectId(),
      clerkId: "user_admin_1",
      role: "admin"
    };
    mocks.users.set(String(admin._id), admin);

    const startMs = Date.now();
    const initial = await createSessionRecord({
      user: admin,
      clerkId: admin.clerkId,
      nowMs: startMs
    });
    const hardCap = startMs + ADMIN_ABSOLUTE_MS;
    assert.equal(new Date(initial.session.absoluteExpiresAt).getTime(), hardCap);
    assert.equal(new Date(initial.session.expiresAt).getTime(), hardCap);

    // Simulate active admin refreshing every 15m up to 7h50m
    let token = initial.rawRefreshToken;
    let t = startMs;
    while (t + 15 * 60 * 1000 < hardCap) {
      t += 15 * 60 * 1000;
      const rotated = await rotateRefreshSession({ rawRefreshToken: token, nowMs: t });
      token = rotated.rawRefreshToken;
      assert.equal(new Date(rotated.session.absoluteExpiresAt).getTime(), hardCap);
      assert.equal(new Date(rotated.session.expiresAt).getTime(), hardCap);
    }

    // At 8h00m (hard cap reached), refresh MUST fail with SESSION_ABSOLUTE_EXPIRED
    await assert.rejects(
      () => rotateRefreshSession({ rawRefreshToken: token, nowMs: hardCap }),
      (err) => err.code === "SESSION_ABSOLUTE_EXPIRED" && err.statusCode === 401
    );

    const stored = await Session.findById(initial.session._id);
    assert.ok(stored.revokedAt instanceof Date);
  });

  it("enforces admin 20-minute idle timeout while allowing activity at 19m59s", async () => {
    const admin = {
      _id: new mongoose.Types.ObjectId(),
      clerkId: "user_admin_2",
      role: "admin"
    };
    mocks.users.set(String(admin._id), admin);

    const startMs = Date.now();
    const initial = await createSessionRecord({
      user: admin,
      clerkId: admin.clerkId,
      nowMs: startMs
    });

    // 19m59s idle -> still valid
    const check19 = evaluateSessionValidity(initial.session, startMs + ADMIN_IDLE_TIMEOUT_MS - 1000);
    assert.equal(check19.valid, true);

    // 20m00s idle -> rejected
    const check20 = evaluateSessionValidity(initial.session, startMs + ADMIN_IDLE_TIMEOUT_MS);
    assert.equal(check20.valid, false);
    assert.equal(check20.code, "SESSION_IDLE_TIMEOUT");

    await assert.rejects(
      () =>
        rotateRefreshSession({
          rawRefreshToken: initial.rawRefreshToken,
          nowMs: startMs + ADMIN_IDLE_TIMEOUT_MS
        }),
      (err) => err.code === "SESSION_IDLE_TIMEOUT" && err.statusCode === 401
    );
  });

  it("defines exactly 24 canonical cities across low, medium, and high tiers", () => {
    assert.equal(CITIES.length, 24);
    assert.equal(CITIES.filter((city) => city.riskTier === "low").length, 8);
    assert.equal(CITIES.filter((city) => city.riskTier === "medium").length, 8);
    assert.equal(CITIES.filter((city) => city.riskTier === "high").length, 8);
    assert.equal(getCityByName("Mumbai").weeklyPremiumInr, 70);
    assert.equal(getCityByName("Pune").weeklyPremiumInr, 40);
    assert.equal(getCityByName("Mysuru").weeklyPremiumInr, 20);
  });

  it("enforces canonical city geofences", () => {
    assert.equal(isLocationInsideCity("Mumbai", 19.0760, 72.8777), true);
    assert.equal(isLocationInsideCity("Mumbai", 28.6139, 77.2090), false);
    assert.equal(isLocationInsideCity("Unknown City", 19.0760, 72.8777), false);
  });
});
