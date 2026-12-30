#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
./package-mac.sh
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
ditto "../dist/PicoChat Desktop.app" "$stage/PicoChat Desktop.app"
ln -s /Applications "$stage/Applications"
out="../dist/PicoChat-macOS-$(uname -m).dmg"
hdiutil create -ov -volname 'PicoChat Desktop' -srcfolder "$stage" -format UDZO "$out"
hdiutil verify "$out"
