const AdminAuditLog = require("../models/AdminAuditLog");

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
};

module.exports = {
  logAdminAction
};
