#!/bin/sh
set -eu
cd "$(dirname "$0")"
for platform in macOS 'generic/platform=iOS Simulator'; do
  if [ "$platform" = macOS ];then platform="platform=macOS"; fi
  xcodebuild -quiet -scheme PicoChat -project PicoChat.xcodeproj -configuration Release -destination "$platform" -derivedDataPath dist/apple CODE_SIGNING_ALLOWED=NO build
done
