const BACKEND_ORIGIN = (process.env.BACKEND_API_URL || 'https://lifeos-api-qnfy.onrender.com').replace(/\/$/, '');

const nextConfig = {
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${BACKEND_ORIGIN}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;

