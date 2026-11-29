#!/usr/bin/env bash
# Comprueba un despliegue de DSCOPS en Vercel.
#   Un solo proyecto (Vercel Services):  scripts/verify-deploy.sh https://dscops.vercel.app
#   Dos proyectos separados:             scripts/verify-deploy.sh <url-web> <url-api>
set -euo pipefail

WEB="${1:?uso: $0 <url> [<url-api>]}"
WEB="${WEB%/}"
API="${2:-$WEB/api}"   # sin segundo argumento, la API cuelga de /api del mismo dominio
API="${API%/}"

fail() { echo "FALLO: $1" >&2; exit 1; }
ok() { echo "ok     $1"; }

body="$(curl -fsS --max-time 30 "$API/health")" || fail "la API no responde en $API/health (¿protección de despliegues activa o servicio api sin desplegar?)"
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
