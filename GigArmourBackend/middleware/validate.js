const z = require("zod");

const planSchema = z.enum(["bronze", "silver", "diamond"]);

const createOrderSchema = z
  .object({
    city: z.string().trim().min(1),
    pincode: z.string().trim().min(1).max(12),
    platform: z.string().trim().min(1).max(80),
    averageDailyDeliveries: z.number().positive(),
    workHoursPerDay: z.number().positive().max(24),
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
    plan: planSchema
  })
  .strict();

const manualPaymentSchema = z
  .object({
    plan: planSchema,
    utr: z.string().trim().regex(/^[A-Z0-9-]{4,80}$/i)
  })
  .strict();

const manualCheckSchema = z
  .object({
    lat: z.number().min(-90).max(90).optional(),
    lon: z.number().min(-180).max(180).optional(),
    gpsMetadata: z
      .object({
        isMock: z.boolean().optional(),
        source: z.enum(["device", "browser", "simulator"]).optional()
      })
      .strict()
      .optional()
  })
  .strict()
  .superRefine((body, context) => {
    if ((body.lat === undefined) !== (body.lon === undefined)) {
      context.addIssue({
        code: "custom",
        path: [body.lat === undefined ? "lat" : "lon"],
        message: "Latitude and longitude must be provided together"
      });
    }
  });

const appealSchema = z
  .object({
    reason: z.string().trim().min(15).max(500),
    evidenceNotes: z.string().trim().max(500).optional()
  })
  .strict();

const markPaidSchema = z
  .object({
    amount: z.number().positive(),
    mode: z.enum(["UPI", "IMPS", "NEFT"]),
    utr: z.string().trim().min(4).max(80),
    note: z.string().trim().max(500).optional().default("")
  })
  .strict();

const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const errors = {};
    for (const issue of result.error.issues) {
      const field = issue.path.length ? issue.path.join(".") : "_form";
      errors[field] = errors[field] || [];
      errors[field].push(issue.message);
    }
    return res.status(400).json({ message: "Validation failed", errors });
  }
  req.body = result.data;
  return next();
};

module.exports = {
  validate,
  createOrderSchema,
  manualPaymentSchema,
  manualCheckSchema,
  appealSchema,
  markPaidSchema
};
