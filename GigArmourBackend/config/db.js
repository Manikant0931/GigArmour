const mongoose = require("mongoose");

let connectPromise = null;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!connectPromise) {
    connectPromise = mongoose
      .connect(process.env.MONGO_URI)
      .then((conn) => {
        console.log("MongoDB connected");
        return conn;
      })
      .catch((error) => {
        connectPromise = null;
        console.error("MongoDB connection error:", error.message);
        if (!process.env.VERCEL) {
          process.exit(1);
        }
        throw error;
      });
  }

  return connectPromise;
};

module.exports = connectDB;
