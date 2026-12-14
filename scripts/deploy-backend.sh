#!/usr/bin/env bash
# Deploy backend Agency Hub via clasp: push + update deployment yang sama
# supaya URL /exec tidak berubah. Prasyarat sekali saja: clasp login
# (akun Google pemilik script) dan Apps Script API aktif.
set -euo pipefail
DEPLOYMENT_ID="AKfycbwGELh4b-uozPebzDgyHUKWYVerxv31VTC7YYxxSUODok2EIS7BWWSg8HxffCADSuwObQ"
cd "$(dirname "$0")/../backend"
command -v clasp >/dev/null || { echo "clasp belum terpasang: npm install -g @google/clasp"; exit 1; }
if [ ! -f appsscript.json ]; then
  echo "appsscript.json belum ada. Jalankan sekali: (cd backend && clasp pull)"
  echo "lalu commit appsscript.json hasil pull (manifest asli dari server)."
  exit 1
fi
clasp push --force
# clasp 3.x: create-deployment; clasp 2.x: deploy. Keduanya menerima -i.
if clasp create-deployment --help >/dev/null 2>&1; then
  clasp create-deployment --deploymentId "$DEPLOYMENT_ID" --description "Agency Hub backend $(date +%Y-%m-%d)"
else
  clasp deploy --deploymentId "$DEPLOYMENT_ID" --description "Agency Hub backend $(date +%Y-%m-%d)"
fi
echo "Selesai. Verifikasi: curl -sL 'https://script.google.com/macros/s/$DEPLOYMENT_ID/exec?action=ping'"
