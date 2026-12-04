#!/bin/bash
# Adds the customer app's public OIDC client for local development only.
set -euo pipefail

realm="${KEYCLOAK_REALM:-erp}"
client="erp-customer-mobile"
kc=/opt/keycloak/bin/kcadm.sh
cfg=/tmp/kcadm-customer-mobile.config
client_rep=/tmp/erp-customer-mobile-client.json
mapper_rep=/tmp/erp-customer-mobile-audience.json
logout_redirects='erpcustomer://auth##http://localhost:8082/auth'
trap 'rm -f "$cfg" "$client_rep" "$mapper_rep"' EXIT

$kc config credentials --server "${KC_ADMIN_SERVER_URL:-http://localhost:8080/auth}" --realm master \
  --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" --config "$cfg" >/dev/null

id=$($kc get clients -r "$realm" -q "clientId=$client" --fields id --format csv --noquotes --config "$cfg")
id_field=""
if [ -n "$id" ]; then
  id_field="\"id\":\"$id\","
fi

cat >"$client_rep" <<EOF
{
  $id_field
  "clientId": "$client",
  "name": "ERP customer mobile (local development)",
  "enabled": true,
  "protocol": "openid-connect",
  "publicClient": true,
  "standardFlowEnabled": true,
  "implicitFlowEnabled": false,
  "directAccessGrantsEnabled": false,
  "serviceAccountsEnabled": false,
  "redirectUris": ["erpcustomer://auth", "http://localhost:8082/auth"],
  "webOrigins": ["http://localhost:8082"]
}
EOF

if [ -z "$id" ]; then
  id=$($kc create clients -r "$realm" -i --config "$cfg" -f "$client_rep")
  echo "created local development client $client"
else
  $kc update "clients/$id" -r "$realm" --config "$cfg" -f "$client_rep"
  echo "updated local development client $client"
fi

attributes="{\"pkce.code.challenge.method\":\"S256\",\"post.logout.redirect.uris\":\"$logout_redirects\"}"
$kc update "clients/$id" -r "$realm" --config "$cfg" -s "attributes=$attributes"

if ! $kc get "clients/$id/protocol-mappers/models" -r "$realm" --config "$cfg" | grep -Fq 'erp-api-audience'; then
  cat >"$mapper_rep" <<'EOF'
{
  "name": "erp-api-audience",
  "protocol": "openid-connect",
  "protocolMapper": "oidc-audience-mapper",
  "config": {
    "included.custom.audience": "erp-api",
    "access.token.claim": "true",
    "id.token.claim": "false",
    "introspection.token.claim": "true"
  }
}
EOF
  $kc create "clients/$id/protocol-mappers/models" -r "$realm" --config "$cfg" -f "$mapper_rep"
fi

echo "PKCE/S256 and erp-api audience configured"
