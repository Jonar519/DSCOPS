import type { NextConfig } from "next";

/**
 * Dónde está la API de Python:
 *
 *  - Vercel con Services (un solo proyecto): no hay que configurar nada. vercel.json enruta
 *    /api, /docs y /openapi.json al servicio de la API antes de llegar a Next.js, así que aquí
 *    no se define ningún rewrite.
 *  - Local: Next.js reenvía esas rutas a http://127.0.0.1:8000 (dscops serve).
 *  - Dos proyectos separados (alternativa): define DSCOPS_API_URL con la URL de la API. Se lee al
 *    compilar, porque los rewrites se fijan en el build.
 */
const configured = process.env.DSCOPS_API_URL;
const onVercel = Boolean(process.env.VERCEL);
const apiOrigin = configured
  ? new URL(configured).origin
  : onVercel
    ? null
    : "http://127.0.0.1:8000";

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
    if (!apiOrigin) return [];
    return [
      // /api/v1/check  ->  <API>/v1/check
      { source: "/api/:path*", destination: `${apiOrigin}/:path*` },
      // Swagger UI de FastAPI y el esquema que carga.
      { source: "/docs", destination: `${apiOrigin}/docs` },
      { source: "/openapi.json", destination: `${apiOrigin}/openapi.json` },
    ];
  },
};

export default nextConfig;
