#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
manifest_path="$project_dir/manifest.json"

version="$(node -e 'const fs=require("fs"); const m=JSON.parse(fs.readFileSync(process.argv[1], "utf8")); if (!/^\d+\.\d+\.\d+$/.test(m.version)) process.exit(1); process.stdout.write(m.version);' "$manifest_path")"
output_path="${1:-$project_dir/dist/image-collector-$version.zip}"
output_dir="$(dirname "$output_path")"
extract_dir="$project_dir/dist/image-collector-$version"

required_files=(
  manifest.json
  popup.html
  ui-tokens.css
  popup.css
  popup.js
  popup-workbench.js
  popup-library-safety.js
  popup-collection-workflow.js
  workbench-core.js
  workbench.js
  library.js
  library-backup.js
  library-analysis.js
  download-lifecycle.js
  media-core.js
  collection-workflow.js
  image-transform.js
  youtube-core.js
  dash-core.js
  mp4-mux.js
  video-core.js
  video-sniffer.js
  x-media-core.js
  x-media-observer.js
  x-media-bridge.js
  service-worker.js
  icons/icon-16.png
  icons/icon-32.png
  icons/icon-48.png
  icons/icon-128.png
)

for file in "${required_files[@]}"; do
  [[ -f "$project_dir/$file" ]] || { echo "Missing extension file: $file" >&2; exit 1; }
  if [[ "$file" == *.js ]]; then node --check "$project_dir/$file"; fi
done

mkdir -p "$output_dir"
rm -f "$output_path"
(
  cd "$project_dir"
  zip -q -r "$output_path" "${required_files[@]}"
)

echo "Created $output_path"
unzip -tq "$output_path"

# Keep a ready-to-load unpacked copy in sync so no manual extraction is needed.
mkdir -p "$extract_dir"
unzip -oq "$output_path" -d "$extract_dir"
echo "Updated $extract_dir (ready for Load unpacked)"
