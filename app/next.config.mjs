import path from "node:path";

/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false, // the floating dev badge covers the sidebar's network status
  reactStrictMode: true,
  // Load the Cardano libraries with Node on the server instead of bundling them: bundled, their
  // top-level-await chunks break the dev server's chunk loader on the second page it compiles.
  serverExternalPackages: [
    "@sidan-lab/sidan-csl-rs-nodejs",
    "@meshsdk/core",
    "@meshsdk/core-csl",
    "@meshsdk/core-cst",
  ],
  webpack: (config, { isServer }) => {
    config.experiments = {
      ...config.experiments,
      asyncWebAssembly: true,
      topLevelAwait: true,
      layers: true,
    };
    config.output = {
      ...config.output,
      environment: {
        ...config.output?.environment,
        asyncFunction: true,
      },
    };
    config.resolve.alias = {
      ...config.resolve.alias,
      "./libsodium-sumo.mjs": path.resolve(
        process.cwd(),
        "node_modules/libsodium-sumo/dist/modules-sumo-esm/libsodium-sumo.mjs"
      ),
      ...(isServer
        ? {
            "@sidan-lab/sidan-csl-rs-browser": "@sidan-lab/sidan-csl-rs-nodejs",
          }
        : {}),
    };
    return config;
  },
};

export default nextConfig;
