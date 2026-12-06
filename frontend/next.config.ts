import type { NextConfig } from "next";

const configuredBackend = process.env.BACKEND_INTERNAL_ORIGIN?.trim();
if (process.env.VERCEL === "1" && !configuredBackend) {
  throw new Error("Set BACKEND_INTERNAL_ORIGIN to your hosted FastAPI origin in Vercel.");
}
const backend = new URL(configuredBackend || "http://127.0.0.1:8001");
if (
  !["http:", "https:"].includes(backend.protocol) ||
  backend.pathname !== "/" || backend.search || backend.hash || backend.username || backend.password
) {
  throw new Error("BACKEND_INTERNAL_ORIGIN must be an HTTP(S) origin without credentials or a path.");
}
if (process.env.VERCEL === "1" && (backend.protocol !== "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(backend.hostname))) {
  throw new Error("Vercel requires a reachable HTTPS backend origin.");
}
const backendOrigin = backend.origin;
const allowedDevOrigins = [
  "http://localhost:3001",
  "http://127.0.0.1:3001",
  "https://hornet-wealthy-violently.ngrok-free.app",
];

const nextConfig: NextConfig = {
  experimental: { proxyTimeout: 180_000 },
  allowedDevOrigins,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendOrigin}/api/:path*`,
      },
      {
        source: "/health",
        destination: `${backendOrigin}/health`,
      },
    ];
  },
};

export default nextConfig;
