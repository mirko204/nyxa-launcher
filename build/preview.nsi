Unicode True
!include "MUI2.nsh"
Name "Myrix 0.5"
OutFile "../dist/Myrix-0.5.0-Windows-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\Myrix-0.5"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
!define MUI_WELCOMEPAGE_TITLE "Installer Myrix 0.5"
!define MUI_WELCOMEPAGE_TEXT "Ferme toutes les instances de Myrix avant de commencer.$\r$\n$\r$\nCette version de test sera installée séparément pour ton compte Windows. Elle crée des raccourcis sur le Bureau et dans le menu Démarrer.$\r$\n$\r$\nLe lancement automatique et le replay restent désactivés par défaut."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Myrix.exe"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\MyrixPreview05"
Section
 SetOutPath "$INSTDIR"
 File /r "../dist/win-unpacked/*"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateShortcut "$DESKTOP\Myrix 0.5.lnk" "$INSTDIR\Myrix.exe"
 CreateShortcut "$SMPROGRAMS\Myrix 0.5.lnk" "$INSTDIR\Myrix.exe"
 WriteRegStr HKCU "${REG}" "DisplayName" "Myrix 0.5"
 WriteRegStr HKCU "${REG}" "DisplayVersion" "0.5.0"
 WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\Myrix.exe"
 WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
 Delete "$DESKTOP\Myrix 0.5.lnk"
 Delete "$SMPROGRAMS\Myrix 0.5.lnk"
 DeleteRegKey HKCU "${REG}"
 DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "MyrixPreview05"
 !include "../dist/clean.nsh"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
SectionEnd
