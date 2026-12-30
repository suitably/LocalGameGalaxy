; Installs Nexumia Host for the current user, without administrator rights.
; build.sh calls: makensis -DVERSION=1.2.3 installer.nsi (needs ../../build/app)
Unicode true
!include "MUI2.nsh"

!define NAME "Nexumia Host"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${NAME}"
!define RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

Name "${NAME}"
OutFile "nexumia-host-windows-setup.exe"
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
InstallDirRegKey HKCU "${UNINSTALL_KEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "FileDescription" "${NAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "LocalGameGalaxy contributors, AGPL-3.0-or-later"

!define MUI_ICON "..\..\internal\tray\icons\icon.ico"
!define MUI_UNICON "..\..\internal\tray\icons\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\nexumia-host.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "German"

; An update replaces the files, so the running app has to end first (its server ends with it).
!macro CloseApp
  nsExec::Exec 'taskkill /F /IM nexumia-host.exe'
  Pop $0
  Sleep 1000
!macroend

Section
  !insertmacro CloseApp
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\server"
  File /r "..\..\build\app\*.*"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\nexumia-host.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\nexumia-host.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

; Songs, settings and paired devices stay ($LOCALAPPDATA\Nexumia Host).
Section "Uninstall"
  !insertmacro CloseApp
  Delete "$INSTDIR\nexumia-host.exe"
  Delete "$INSTDIR\uninstall.exe"
  RMDir /r "$INSTDIR\server"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\${NAME}.lnk"
  DeleteRegValue HKCU "${RUN_KEY}" "${NAME}"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
SectionEnd
