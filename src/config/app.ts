import { registerAs } from "@nestjs/config";

export default registerAs("app", () => ({
  name: process.env["APP_NAME"] ?? "Student Information System API",
  url: process.env["APP_URL"] ?? "http://localhost:3000",
}));
