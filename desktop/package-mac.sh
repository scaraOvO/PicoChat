#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mode=${1:-release}
dest="$PWD/../dist"
app="$dest/PicoChat Desktop.app"
mkdir -p "$app/Contents/"{MacOS,Resources}
cp "target/$mode/picochat" "$app/Contents/MacOS/PicoChatDesktop"
cat >"$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>PicoChatDesktop</string>
<key>CFBundleIdentifier</key><string>chat.picochat.desktop</string>
<key>CFBundleName</key><string>PicoChat Desktop</string>
<key>CFBundleShortVersionString</key><string>0.11</string>
<key>CFBundleVersion</key><string>11</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleIconFile</key><string>PicoChat</string>
<key>NSMicrophoneUsageDescription</key><string>录制要发送的语音消息</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
mkdir -p "$dest/PicoChat.iconset"
for size in 16 32 128 256 512; do
 for scale in 1 2; do
 suffix=""
 if [ "$scale" = 2 ]; then suffix="@2x"; fi
 cp "../Assets.xcassets/AppIcon.appiconset/mac$((size*scale)).png" "$dest/PicoChat.iconset/icon_${size}x${size}${suffix}.png"
 done
done
iconutil -c icns "$dest/PicoChat.iconset" -o "$app/Contents/Resources/PicoChat.icns"
cp LICENSE-APACHE LICENSE-LUCIDE "$app/Contents/Resources/"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
if [ "$mode" = release ]; then
 ditto -c -k --keepParent "$app" "$dest/PicoChat-0.11-macOS-$(uname -m).zip"
fi
