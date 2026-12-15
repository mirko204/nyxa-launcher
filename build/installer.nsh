; Journal de l'installation, dans %TEMP%\myrix-setup.log,
; pour comprendre une mise à jour qui ne passe pas.
!macro MyrixLog TEXT
  Push $9
  FileOpen $9 "$TEMP\myrix-setup.log" a
  FileSeek $9 0 END
  FileWrite $9 "${TEXT}$\r$\n"
  FileClose $9
  Pop $9
!macroend

; Myrix s'installe toujours dans %LOCALAPPDATA%\Programs\Myrix,
; pour que chaque mise à jour remplace la version en place.
!macro preInit
  !insertmacro MyrixLog "--- Myrix ${VERSION} : début, ligne de commande $CMDLINE"
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\Programs\Myrix"
!macroend

!macro customInit
  !insertmacro MyrixLog "dossier : $INSTDIR"
!macroend

; Si l'ancienne version n'a pas pu être retirée en entier (fichier encore
; ouvert), on installe quand même la nouvelle par-dessus au lieu d'abandonner.
!macro customUnInstallCheck
  !insertmacro MyrixLog "ancienne version retirée, code $R0"
  ClearErrors
!macroend
!macro customUnInstallCheckCurrentUser
  !insertmacro MyrixLog "ancienne version (compte) retirée, code $R0"
  ClearErrors
!macroend

!macro customInstall
  !insertmacro MyrixLog "fichiers installés dans $INSTDIR"
!macroend
