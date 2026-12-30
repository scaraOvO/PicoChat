Unicode true
!include "MUI2.nsh"
!ifndef BINARY
!define BINARY "target\release\picochat.exe"
!endif
Name "PicoChat Desktop"
OutFile "../dist/PicoChat-Windows-x64-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\PicoChat Desktop"
RequestExecutionLevel user
!define MUI_ICON "pico.ico"
!define MUI_UNICON "pico.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\PicoChat.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PicoChatDesktop"
Section
  SetOutPath "$INSTDIR"
  File /oname=PicoChat.exe "${BINARY}"
  File "LICENSE-APACHE"
  File "LICENSE-LUCIDE"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\PicoChat Desktop.lnk" "$INSTDIR\PicoChat.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "PicoChat Desktop"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\PicoChat.exe"
  WriteRegStr HKCU "${KEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
SectionEnd
Section "Uninstall"
  Delete "$SMPROGRAMS\PicoChat Desktop.lnk"
  Delete "$INSTDIR\PicoChat.exe"
  Delete "$INSTDIR\LICENSE-APACHE"
  Delete "$INSTDIR\LICENSE-LUCIDE"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
