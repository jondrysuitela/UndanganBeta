/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  async headers() {
    return [
      {
        // kamera tamu butuh izin kamera di halaman undangan
        source: '/:path*',
        headers: [{ key: 'Permissions-Policy', value: 'camera=(self), microphone=()' }],
      },
    ];
  },
};
export default nextConfig;
