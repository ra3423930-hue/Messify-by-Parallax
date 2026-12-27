require("dotenv").config({
  path: require("path").join(__dirname, ".env")
});
console.log("URL loaded:", !!process.env.SUPABASE_URL);
console.log("Key loaded:", !!process.env.SUPABASE_KEY);
console.log("Secret key loaded:", !!process.env.SUPABASE_SECRET_KEY);

const express = require("express");
const cors = require("cors");
const { supabase } = require("./lib/supabase");

const app = express();

// Only our own frontend may call this server from a browser.
app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173" }));
app.use(express.json());

app.get("/", (req, res) => {
  res.json({ message: "Messify backend is working!" });
});

app.get("/api/menu", async (req, res) => {
  const { data, error } = await supabase
    .from("mess_menu")
    .select("*");

  if (error) {
    return res.status(500).json({
      error: error.message
    });
  }

  res.json(data);
});

app.use("/api/admin", require("./routes/admin"));
app.use("/api", require("./routes/auth"));

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Express needs all four parameters to recognise an error handler.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "The request is not valid JSON" });
  }
  if (error.status) {
    return res.status(error.status).json({ error: error.message });
  }
  console.error(error);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

// Tests load the app without starting the real server.
if (require.main === module) {
  // Express also calls this when the server could not start.
  app.listen(5000, (error) => {
    if (error) {
      console.error(error.code === "EADDRINUSE"
        ? "Backend did not start: port 5000 is already in use. Close the other backend first."
        : `Backend did not start: ${error.message}`);
      process.exit(1);
    }
    console.log("Backend running on port 5000");
  });
}

module.exports = app;
