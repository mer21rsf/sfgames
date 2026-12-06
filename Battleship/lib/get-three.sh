#!/bin/sh
# Downloads the one Three.js file the 3D styles need, into this folder.
# Run once on the server:   sh /var/www/html/Battleship/lib/get-three.sh
cd "$(dirname "$0")" || exit 1
URL="https://unpkg.com/three@0.160.0/build/three.module.js"
if command -v curl >/dev/null 2>&1; then
  curl -fL -o three.module.js "$URL"
else
  wget -O three.module.js "$URL"
fi
if head -c 2000 three.module.js | grep -q "REVISION"; then
  echo "OK: three.module.js saved in $(pwd)"
else
  echo "Download failed. Get $URL on another computer and copy it here as three.module.js"
  exit 1
fi
