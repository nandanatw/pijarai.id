/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@pijarai/types"],
  env: {
    NEXT_PUBLIC_API_BASE_URL: process.env.API_BASE_URL ?? "http://localhost:3001",
    // Empty by default: the storefront and console are the same Next app, so
    // in-app links stay relative and no deploy can point at a dead hostname.
    NEXT_PUBLIC_CONSOLE_URL: process.env.NEXT_PUBLIC_CONSOLE_URL ?? "",
    NEXT_PUBLIC_DOCS_URL: process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.pijarai.id",
  },
};

module.exports = nextConfig;
