import type { NextConfig } from "next";

// Plain files that GitHub Pages can host. BASE_PATH is the repository name, e.g. "/sight-or-sound".
const nextConfig: NextConfig = {
  output: "export",
  basePath: process.env.BASE_PATH || "",
  images: { unoptimized: true },
};

export default nextConfig;
