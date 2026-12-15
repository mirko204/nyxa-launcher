; Myrix s'installe toujours dans %LOCALAPPDATA%\Programs\Myrix,
; pour que chaque mise à jour remplace la version en place.
!macro preInit
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\Programs\Myrix"
!macroend

; Si l'ancienne version n'a pas pu être retirée en entier (fichier encore
; ouvert), on installe quand même la nouvelle par-dessus au lieu d'abandonner.
!macro customUnInstallCheck
  ClearErrors
!macroend
!macro customUnInstallCheckCurrentUser
  ClearErrors
!macroend
