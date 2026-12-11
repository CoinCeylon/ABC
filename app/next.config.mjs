import path from "node:path";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["@sidan-lab/sidan-csl-rs-nodejs"],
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
