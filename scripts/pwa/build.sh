#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
out="${1:?pass an absolute build directory}"
npm exec -- vite build --mode reader --outDir "$out" --emptyOutDir
cp scripts/pwa/{manifest.webmanifest,sw.js,icon-180.png,icon-192.png,icon-512.png} "$out/"
python3 - "$out/index.html" <<'PY2'
from pathlib import Path
import sys
p=Path(sys.argv[1])
p.write_text(p.read_text().replace('</head>', '''  <link rel="manifest" href="./manifest.webmanifest" />
    <link rel="apple-touch-icon" href="./icon-180.png" />
    <script defer src="./register-pwa.js"></script>
  </head>'''))
PY2
printf '%s\n' "if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});" > "$out/register-pwa.js"
