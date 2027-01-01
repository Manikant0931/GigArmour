const mongoose = require("mongoose");
const weatherSnapshotSchema = new mongoose.Schema({
  cityId: { type:String, required:true, index:true },
  city: { type:String, required:true, index:true },
  provider: { type:String, required:true, default:"mock" },
  source: { type:String, default:"mock" },
  rainIntensity: { type:Number, default:0 },
  precipitationIntensity: { type:Number, default:0 },
  dailyRainMm: { type:Number, default:0 },
  temperature: { type:Number, default:0 },
  visibility: { type:Number, default:0 },
  finalAQI: { type:Number, default:0 },
  raw: { type:mongoose.Schema.Types.Mixed, default:{} },
  expiresAt: { type:Date, required:true }
}, { timestamps:true });
weatherSnapshotSchema.index({ cityId:1, expiresAt:-1 });
weatherSnapshotSchema.index({ expiresAt:1 }, { expireAfterSeconds:0 });
module.exports = mongoose.model("WeatherSnapshot", weatherSnapshotSchema);
