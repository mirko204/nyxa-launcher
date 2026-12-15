; Myrix s'installe toujours dans %LOCALAPPDATA%\Programs\Myrix,
; pour que chaque mise à jour remplace la version en place.
!macro preInit
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\Programs\Myrix"
!macroend
