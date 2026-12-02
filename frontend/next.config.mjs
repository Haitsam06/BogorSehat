/** @type {import('next').NextConfig} */
const backendHost = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";

/**
 * Host gambar galeri faskes.
 *
 * Backend mengembalikan URL absolut berdasarkan `APP_URL` miliknya, sedangkan
 * `BACKEND_INTERNAL_URL` memakai nama service Docker — dua host berbeda walau
 * menunjuk server yang sama. Semua kandidat harus didaftarkan, kalau tidak
 * `next/image` menolak dengan "hostname is not configured".
 *
 * `**.sslip.io` didaftarkan agar deployment tanpa domain (mis.
 * `178-83-181-229.sslip.io`) langsung berfungsi tanpa perlu rebuild.
 */
function backendImagePatterns() {
  const hosts = new Set([
    backendHost,
    "http://localhost:8000",
    "http://127.0.0.1:8000",
  ]);

  if (process.env.NEXT_PUBLIC_SITE_URL) {
    hosts.add(process.env.NEXT_PUBLIC_SITE_URL);
  }

  const patterns = [];

  for (const host of hosts) {
    try {
      const url = new URL(host);
      patterns.push({
        protocol: url.protocol.replace(":", ""),
        hostname: url.hostname,
        port: url.port || "",
        pathname: "/storage/**",
      });
    } catch {
      // Abaikan nilai env yang tidak valid.
    }
  }

  // Wildcard: cocok untuk `<ip>.sslip.io` maupun subdomain `api.<ip>.sslip.io`.
  patterns.push({
    protocol: "https",
    hostname: "**.sslip.io",
    pathname: "/storage/**",
  });

  return patterns;
}

const nextConfig = {
  reactStrictMode: true,
  // `standalone` menghasilkan server minimal (server.js + node_modules yang
  // benar-benar dipakai) sehingga image runtime tidak perlu berisi seluruh
  // node_modules. Tanpa ini, image akhir ~1 GB.
  output: "standalone",
  // `lucide-react` sudah termasuk default `optimizePackageImports` Next, jadi
  // tidak perlu didaftarkan lagi di sini.
  images: {
    remotePatterns: backendImagePatterns(),
    // WebP sudah menjadi format sumber, jadi konversi ulang tidak berguna.
    formats: ["image/webp"],
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendHost}/api/:path*`,
      },
      {
        source: "/storage/:path*",
        destination: `${backendHost}/storage/:path*`,
      },
    ];
  },
};

export default nextConfig;
