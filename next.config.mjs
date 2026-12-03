/** @type {import('next').NextConfig} */

// Content Security Policy.
// ENFORCED now: the directives nothing in the app conflicts with (no plugins,
// no <base>, no framing by other sites, forms post to SOCIA or, for the AI
// app consent, to the app's https/loopback redirect address).
// REPORT-ONLY for now: the full policy. Violations show in the browser
// console; once a week of normal use shows none, move it to the enforced
// header. 'unsafe-inline' is needed by Next's inline bootstrap scripts and
// the theme script; 'wasm-unsafe-eval' and blob: by the in-browser video
// tools (ffmpeg.wasm, Remotion, Mediabunny workers).
const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "https://*.supabase.co";
  }
})();
const supabaseWs = supabaseOrigin.replace(/^https:/, "wss:");

const enforcedCsp = [
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "form-action 'self' https: http://localhost:* http://127.0.0.1:*",
].join("; ");

const reportOnlyCsp = [
  "default-src 'self'",
  // The dev server evaluates code strings (fast refresh); production never does.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  `media-src 'self' blob: data: ${supabaseOrigin} https://*.cdninstagram.com https://*.fbcdn.net`,
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self' ${supabaseOrigin} ${supabaseWs} https://fonts.gstatic.com https://*.cdninstagram.com https://*.fbcdn.net blob: data:`,
  // YouTube's privacy-enhanced player only: Ask SOCIA's reference gallery plays YouTube examples in place.
  "frame-src https://www.youtube-nocookie.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "form-action 'self' https: http://localhost:* http://127.0.0.1:*",
  // Violations land in the server logs as "[csp]" lines (app/api/csp-report).
  "report-uri /api/csp-report",
].join("; ");

const nextConfig = {
  reactStrictMode: true,
  // The niche scan reads frames inside Reels with ffmpeg on the server (lib/nicheScan/frames.ts):
  // keep the package's native binary out of the bundle and ship it with the routes that study Reels.
  serverExternalPackages: ["ffmpeg-static"],
  outputFileTracingIncludes: {
    "/api/niche-scan": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/jobs/niche-scan": ["./node_modules/ffmpeg-static/ffmpeg"],
    // Reading the account's own Reels (lib/intel/reelRead.ts) and its video style (lib/videoStyleLoad.ts).
    "/api/understand": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/video-style": ["./node_modules/ffmpeg-static/ffmpeg"],
    // Personal Editing DNA's scheduled job reads a brand's own Reels (lib/editingDna/readFile.ts).
    "/api/jobs/editing-dna": ["./node_modules/ffmpeg-static/ffmpeg"],
    // Stabilization (lib/studioClips/stabilize.ts) runs ffmpeg's vidstab on the clip.
    "/api/studio/clips/[id]/stabilize": ["./node_modules/ffmpeg-static/ffmpeg"],
  },
  // No "X-Powered-By: Next.js": nothing to fingerprint.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // The microphone is the editor's own ("Tell SOCIA what to change", spoken): allowed for SOCIA's pages only,
          // never for anything embedded. Camera and location stay off.
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "Content-Security-Policy", value: enforcedCsp },
          { key: "Content-Security-Policy-Report-Only", value: reportOnlyCsp },
        ],
      },
    ];
  },
  // The sections' old addresses (before Competitors became Discover and the
  // Content Plan and Calendar became Plan) keep working for bookmarks, emails
  // and links already sent. The query string carries over. Not permanent, so
  // browsers don't cache them for good.
  async redirects() {
    return [
      { source: "/competitors", destination: "/discover", permanent: false },
      { source: "/competitors/:path*", destination: "/discover/:path*", permanent: false },
      { source: "/tool", destination: "/plan", permanent: false },
      { source: "/calendar", destination: "/plan/calendar", permanent: false },
      { source: "/calendar/:path*", destination: "/plan/calendar/:path*", permanent: false },
    ];
  },
};

export default nextConfig;
