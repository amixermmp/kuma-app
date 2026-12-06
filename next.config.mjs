// Kuma App – Next.js config
/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // รูปสลิปจองออนไลน์ส่งผ่าน Server Action (ย่อรูปฝั่ง client แล้ว แต่เผื่อไว้)
    serverActions: { bodySizeLimit: '3mb' },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'wvpeivfzeijzurfohtjr.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },
}

export default nextConfig
