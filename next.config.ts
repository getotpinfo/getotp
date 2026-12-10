import type { NextConfig } from 'next';

// Only this exact origin may embed the app in an iframe (no wildcards). X-Frame-Options is deliberately NOT set:
// it cannot express an allow-list, and a DENY value would override this policy in browsers.
const FRAME_ANCESTORS = "frame-ancestors https://estoremart.com";

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Content-Security-Policy', value: FRAME_ANCESTORS },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
