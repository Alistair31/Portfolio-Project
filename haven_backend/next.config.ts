import type { NextConfig } from "next";

// En-têtes de sécurité envoyés sur toutes les réponses. Le backend ne sert
// quasiment que du JSON à l'app Flutter, donc on peut être strict.
const securityHeaders = [
  // Force HTTPS pendant 2 ans une fois qu'un navigateur a vu le site en HTTPS.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // Empêche le navigateur de "deviner" un type MIME différent de Content-Type.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Interdit d'afficher le site dans une iframe (clickjacking).
  { key: "X-Frame-Options", value: "DENY" },
  // N'envoie pas l'URL complète (qui peut contenir un id de signalement) aux sites tiers.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Coupe l'accès aux API sensibles du navigateur, inutiles ici.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

// L'API ne renvoie que du JSON : aucune ressource (script, image, style) ne doit
// jamais être chargée depuis une de ses réponses.
const apiHeaders = [
  { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" },
  // Les réponses contiennent des données personnelles : pas de cache partagé.
  { key: "Cache-Control", value: "no-store" },
];

const nextConfig: NextConfig = {
  reactCompiler: true,
  // Retire l'en-tête "X-Powered-By: Next.js" qui renseigne un attaquant sur la stack.
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: apiHeaders },
    ];
  },
};

export default nextConfig;
