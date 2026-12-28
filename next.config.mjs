if (!privateStage(process.env)) throw new Error('Staging-only artifact');
import { check } from './src/lib/deployment-check.mjs';
import { privateStage, rehearsal, stagingIssues } from './src/lib/staging-policy.mjs';

if (privateStage(process.env)) {
  const issues = rehearsal(process.env) ? stagingIssues(process.env) : check(process.env, true);
  if (issues.length) throw new Error('Private staging unavailable. ' + issues.join('. '));
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['onnxruntime-web'],
  outputFileTracingIncludes: {
    '/api/cron/research': [
      './node_modules/.offpaper-semantic/model.onnx',
      './node_modules/.offpaper-semantic/tokenizer.json',
      './node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
      './node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs',
    ],
  },
  // Bake only a non-secret flag into the artifact. Losing runtime variables
  // must never turn a private build into a public one.
  env: { IDEA_PRIVATE_BUILD: privateStage(process.env) ? '1' : '0' },
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/api/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          {
            key: 'Content-Security-Policy',
            value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
          },
          { key: 'X-Frame-Options', value: 'DENY' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
