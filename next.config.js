/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['192.168.1.214', 'uncopied-nonflakily-margarette.ngrok-free.dev'],
  webpack: (config, { dev, isServer }) => {
    if (dev && !isServer) {
      config.watchOptions = {
        poll: 1000,
        aggregateTimeout: 300,
      }
    }
    return config
  },
  transpilePackages: ['@next/font'],
}

module.exports = nextConfig
