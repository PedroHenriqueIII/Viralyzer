#!/bin/bash
PG_HBA="/var/lib/postgresql/data/pg_hba.conf"

# Add trust for Docker bridge networks BEFORE the scram-sha-256 catch-all
grep -q "172.17.0.0/16" "$PG_HBA" && echo "Regra ja existe" && exit 0

# Insert trust rules before the scram catch-all
sed -i '/^host all all all scram-sha-256$/i\host all all 172.17.0.0/16 trust' "$PG_HBA"

echo "Regra adicionada:"
grep "172.17" "$PG_HBA"
echo ""
echo "pg_hba.conf atualizado. Reinicie Postgres..."
