/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@testbench/bench-core", "@testbench/engine"],
  // A tool page should load its own calculation, not the whole engine.
  experimental: { optimizePackageImports: ["@testbench/bench-core", "@testbench/engine"] },
};

export default nextConfig;
