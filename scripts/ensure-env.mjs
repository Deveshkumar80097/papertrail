import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const envPath = path.join(rootDir, ".env");
const envExamplePath = path.join(rootDir, ".env.example");

if (!fs.existsSync(envPath)) {
  if (!fs.existsSync(envExamplePath)) {
    throw new Error("Missing .env.example; cannot create .env automatically.");
  }
  fs.copyFileSync(envExamplePath, envPath);
  console.log("Created .env from .env.example");
} else {
  console.log(".env already exists; leaving it untouched.");
}
