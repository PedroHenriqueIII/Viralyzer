#!/bin/bash
# Fix PostgreSQL Docker setup for Windows host connectivity
PG_HBA="/var/lib/postgresql/data/pg_hba.conf"
PG_CONF="/var/lib/postgresql/data/postgresql.conf"

echo "=== CURRENT pg_hba.conf trust rules ==="
grep trust "$PG_HBA"

echo ""
echo "=== CURRENT listen_addresses ==="
grep "^listen_addresses" "$PG_CONF"

echo ""
echo "=== Fixing listen_addresses to accept all ==="
# Enable listen on all addresses (for Docker port forwarding)
sed -i 's/^#\?listen_addresses.*/listen_addresses = '\''*'\''/' "$PG_CONF"

echo "=== Replacing pg_hba.conf with universal trust ==="
# Write a simple pg_hba.conf with only trust rules
cat > "$PG_HBA" << 'PGHBA_EOF'
# TYPE  DATABASE        USER            ADDRESS                 METHOD
local   all             all                                     trust
host    all             all             127.0.0.1/32            trust
host    all             all             ::1/128                 trust
host    all             all             0.0.0.0/0               trust
PGHBA_EOF

# Restart postgres to apply changes
pg_ctlcluster 16 main restart 2>/dev/null || pg_ctl restart -D /var/lib/postgresql/data 2>/dev/null || true

echo "=== Done. New pg_hba.conf ==="
cat "$PG_HBA"
echo ""
echo "=== New listen_addresses ==="
grep "^listen_addresses" "$PG_CONF"
