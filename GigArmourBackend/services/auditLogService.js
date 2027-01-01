const AdminAuditLog = require("../models/AdminAuditLog");

/**
 * Logs an admin action to the persistent audit trail.
 *
 * This function is wrapped safely so that logging failures never break
 * the primary request flow. It captures req.user (Clerk-resolved User
 * document) and req.ip reliably.
 *
 * @param {Object} params
 * @param {Object} params.req - Express request object (must have req.user and req.ip)
 * @param {string} params.action - One of the AdminAuditLog action enum values
 * @param {string} params.targetType - 'claim' | 'payout' | 'weather' | 'user'
 * @param {string} [params.targetId] - ID of the affected target
 * @param {any} [params.previousState] - State before the change
 * @param {any} [params.newState] - State after the change
 * @param {string} [params.note] - Human-readable note
 * @param {Object} [params.metadata] - Additional structured metadata
 * @returns {Promise<Object|null>} The created audit log document, or null on failure
 */
const logAdminAction = async ({
  req,
  action,
  targetType,
  targetId,
  previousState,
  newState,
  note,
  metadata
}) => {
  try {
    const admin = req.user || {};
    const adminId = admin._id || null;
    const adminEmail = admin.email || null;
    const adminName = admin.name || null;
    const ipAddress = req.ip || req.connection?.remoteAddress || null;

    const auditLog = await AdminAuditLog.create({
      adminId,
      adminEmail,
      adminName,
      action,
      targetType,
      targetId: targetId || null,
      previousState: previousState !== undefined ? previousState : null,
      newState: newState !== undefined ? newState : null,
      note: note || "",
      metadata: metadata || {},
      ipAddress
    });

    console.info(
      `[AuditLog] ${action} by ${adminEmail} (${adminId}) on ${targetType}:${targetId}`
    );

    return auditLog;
  } catch (error) {
    // Logging must never break the primary request flow
    console.error("[AuditLog] Failed to write audit log:", error.message);
    return null;
  }
};

module.exports = {
  logAdminAction
};
