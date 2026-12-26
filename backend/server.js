require("dotenv").config({
  path: require("path").join(__dirname, ".env")
});
console.log("URL loaded:", !!process.env.SUPABASE_URL);
console.log("Key loaded:", !!process.env.SUPABASE_KEY);

const express = require("express");
const cors = require("cors");
const { createClient } = require("@supabase/supabase-js");

const app = express();

app.use(cors());
app.use(express.json());

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY
);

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

app.listen(5000, () => {
  console.log("Backend running on port 5000");
});
