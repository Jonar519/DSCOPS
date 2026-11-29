import type { NextConfig } from "next";

/**
 * El navegador solo habla con Next.js. Next.js reenvía (rewrite) /api, /docs y
 * /openapi.json a la API de Python, así no hace falta CORS en FastAPI.
 *
 * DSCOPS_API_URL se lee al compilar (los rewrites se fijan en el build):
 *   - local:   http://127.0.0.1:8000 (valor por defecto)
 *   - Vercel:  URL del proyecto de la API, p. ej. https://dscops-api.vercel.app
 */
const configured = process.env.DSCOPS_API_URL;

if (process.env.VERCEL && !configured) {
  throw new Error(
    "Falta DSCOPS_API_URL. Defínela en Vercel → Settings → Environment Variables con la URL de la API.",
  );
}

const API_URL = new URL(configured ?? "http://127.0.0.1:8000").origin;

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // shortcut: CSP completa necesita nonces de Next; hoy solo bloqueamos el embebido.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  async redirects() {
    // La referencia se llamó /lenguaje antes de convertirse en la documentación completa.
    return [{ source: "/lenguaje", destination: "/documentacion", permanent: true }];
  },
  async rewrites() {
    return [
      // /api/v1/check  ->  <API>/v1/check
      { source: "/api/:path*", destination: `${API_URL}/:path*` },
      // Swagger UI de FastAPI y el esquema que carga.
      { source: "/docs", destination: `${API_URL}/docs` },
      { source: "/openapi.json", destination: `${API_URL}/openapi.json` },
    ];
  },
};

export default nextConfig;
