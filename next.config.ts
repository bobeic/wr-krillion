import type { NextConfig } from "next";

// Served from /<repo>/ on GitHub Pages; the deploy workflow sets NEXT_BASE_PATH. Empty locally.
const basePath = process.env.NEXT_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  // Plain <img> tags don't get the base path, so image URLs prefix it themselves.
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  trailingSlash: true,
};

export default nextConfig;
