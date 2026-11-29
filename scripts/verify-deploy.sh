#!/usr/bin/env bash
# Comprueba un despliegue de DSCOPS en Vercel.
#   scripts/verify-deploy.sh https://dscops-api.vercel.app https://dscops-web.vercel.app
set -euo pipefail

API="${1:?uso: $0 <url-api> <url-web>}"
WEB="${2:?uso: $0 <url-api> <url-web>}"
API="${API%/}"
WEB="${WEB%/}"

fail() { echo "FALLO: $1" >&2; exit 1; }
ok() { echo "ok     $1"; }

body="$(curl -fsS --max-time 30 "$API/health")" || fail "la API no responde en $API/health (¿está desactivada la protección de despliegues?)"
echo "$body" | grep -q '"status":"ok"' || fail "respuesta inesperada de la API: $body"
ok "API: $body"

curl -fsS --max-time 30 -o /dev/null "$WEB/playground" || fail "el front no responde en $WEB/playground"
ok "Front: /playground"

via_web="$(curl -fsS --max-time 30 "$WEB/api/health")" || fail "el front no llega a la API: revisa DSCOPS_API_URL y redespliega"
echo "$via_web" | grep -q '"status":"ok"' || fail "el rewrite /api devolvió: $via_web"
ok "Front -> API: $via_web"

source='service web { image: \"nginx:1.27\" port: 80 user: \"101:101\" resources: { cpu: \"100m\", memory: \"64Mi\" } }'
compiled="$(curl -fsS --max-time 30 -X POST "$WEB/api/v1/compile" -H 'Content-Type: application/json' \
  -d "{\"source\": \"$source\", \"targets\": [\"compose\", \"kubernetes\"]}")" || fail "POST /api/v1/compile falló"
echo "$compiled" | grep -q '"ok":true' || fail "la compilación de prueba no fue ok: $compiled"
ok "Compilación de prueba: compose.yaml y k8s.yaml"

curl -fsS --max-time 30 -o /dev/null "$WEB/docs" || fail "$WEB/docs no abre la referencia OpenAPI"
ok "Referencia OpenAPI: /docs"

storage="$(curl -fsS --max-time 30 "$WEB/api/v1/storage")"
echo "ok     Almacenamiento: $storage"
echo "Todo listo."
