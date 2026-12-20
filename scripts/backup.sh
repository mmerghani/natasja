#!/usr/bin/env bash
# Export the remote D1 database to backups/ (git-ignored). Keeps a local SQL copy.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
FILE="backups/natasja-shop-$(date +%Y%m%d-%H%M%S).sql"
npx wrangler d1 export natasja-shop --remote --output="$FILE"
echo "Backup written to $FILE"
