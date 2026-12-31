const path = require("path");
const express = require("express");
const cors = require("cors");

require("dotenv").config({ path: path.resolve(__dirname, "../config/.env") });

const db = require("../config/db");
const { initDatabase } = require("./initDb");
const authRoutes = require("./routes/auth");
const villageRoutes = require("./routes/villages");
const recordRoutes = require("./routes/records");
const publicRoutes = require("./routes/public");
const estimationRoutes = require("./routes/estimations");
const cmsRoutes = require("./routes/cms");

const app = express();

// Middleware
app.use(cors());
app.use(express.json({ limit: "2mb" }));

// Health check API with database status
app.get("/api/health", async (req, res) => {
  try {
    await db.query("SELECT 1 AS database_status");
    const [[vRow]] = await db.query("SELECT COUNT(*) AS count FROM villages");
    const [[rRow]] = await db.query("SELECT COUNT(*) AS count FROM module_records");

    res.json({
      success: true,
      message: "Peddamandyam Panchayat API is running",
      database: "Connected",
      villages: Number(vRow.count || 0),
      records: Number(rRow.count || 0)
    });
  } catch (error) {
    console.error("Database health check failed:", error.message);
    res.status(500).json({
      success: false,
      message: "Database connection failed",
      database: "Disconnected"
    });
  }
});

// API Routes
app.use("/api/public", publicRoutes);
app.use("/api/cms", cmsRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/villages", villageRoutes);
app.use("/api/records", recordRoutes);
app.use("/api/estimations", estimationRoutes);

// 404 for unknown API paths
app.use("/api", (req, res) => {
  res.status(404).json({ success: false, message: "API endpoint not found." });
});

// Serve frontend static files
const frontendDir = path.resolve(__dirname, "../frontend");
app.use(express.static(frontendDir));

app.get("/", (req, res) => {
  res.sendFile(path.join(frontendDir, "index.html"));
});

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  try {
    await initDatabase();
    console.log("Database schema verified and seeded.");
  } catch (err) {
    console.error("Startup DB initialization error:", err.message);
  }

  app.listen(PORT, () => {
    console.log(`Peddamandyam Panchayat Portal running at http://localhost:${PORT}`);
  });
}

start();
