/** @type {import('next').NextConfig} */
const nextConfig = {
  typedRoutes: false,
  output: 'standalone',
  experimental: {
    externalDir: true,
  },
};

export default nextConfig;
