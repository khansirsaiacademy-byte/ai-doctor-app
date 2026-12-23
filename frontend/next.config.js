/** @type {import('next').NextConfig} */
// BACKEND_URL is read when this config loads. In Docker it is passed as a
// build arg (http://backend:8000) so rewrites are baked correctly for Coolify;
// locally it defaults to http://localhost:8000.
const backendUrl = process.env.BACKEND_URL || "http://localhost:8000";

const nextConfig = {
  reactStrictMode: false,
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backendUrl}/api/:path*` },
      { source: "/health", destination: `${backendUrl}/health` },
    ];
  },
};

module.exports = nextConfig;
