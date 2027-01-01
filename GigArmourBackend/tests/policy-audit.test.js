const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const AdminAuditLog = require("../models/AdminAuditLog");
const { logAdminAction } = require("../services/auditLogService");

test("manual policy approval and rejection audit entries validate and persist", async () => {
  const originalCreate = AdminAuditLog.create;
  const created = [];
  AdminAuditLog.create = async (data) => {
    const auditLog = new AdminAuditLog(data);
    const validationError = auditLog.validateSync();
    if (validationError) throw validationError;
    created.push(auditLog);
    return auditLog;
  };

  try {
    const req = {
      user: {
        _id: new mongoose.Types.ObjectId(),
        email: "admin@example.test",
        name: "Test Admin"
      },
      ip: "127.0.0.1"
    };
    for (const action of ["POLICY_PAYMENT_APPROVED", "POLICY_PAYMENT_REJECTED"]) {
      await logAdminAction({
        req,
        action,
        targetType: "policy",
        targetId: "policy-test",
        previousState: { status: "pending_verification" },
        newState: { status: action.endsWith("APPROVED") ? "active" : "rejected" }
      });
    }

    assert.deepEqual(
      created.map((entry) => [entry.action, entry.targetType]),
      [
        ["POLICY_PAYMENT_APPROVED", "policy"],
        ["POLICY_PAYMENT_REJECTED", "policy"]
      ]
    );
  } finally {
    AdminAuditLog.create = originalCreate;
  }
});
