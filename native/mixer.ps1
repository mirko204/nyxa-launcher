$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -Path (Join-Path $env:MYRIX_NATIVE 'NAudio.dll')
$p=ConvertFrom-Json $env:MYRIX_REQUEST
$enum=New-Object NAudio.CoreAudioApi.MMDeviceEnumerator
if($p.choose){
  $selected=$enum.GetDevice($p.id)
  if($selected.State -eq 'Active'){
    Add-Type -Path (Join-Path $env:MYRIX_NATIVE 'endpoint.cs')
    [Myrix.Endpoint]::Set($selected.ID)
  }
}
$rows=@()
foreach ($flow in @('Render','Capture')) {
  try {$def=$enum.GetDefaultAudioEndpoint($flow,'Multimedia')} catch { continue }
  foreach($dev in $enum.EnumerateAudioEndPoints($flow,'Active')){
    $main=$dev.ID -eq $def.ID
    $v=$dev.AudioEndpointVolume
    if($p.id -eq $dev.ID){
      if($null -ne $p.volume){$v.MasterVolumeLevelScalar=[single]($p.volume/100)}
      if($null -ne $p.mute){$v.Mute=[bool]$p.mute}
      if($null -ne $p.balance -and $v.Channels.Count -eq 2){
        $max=[Math]::Max($v.Channels[0].VolumeLevelScalar,$v.Channels[1].VolumeLevelScalar)
        $v.Channels[0].VolumeLevelScalar=[single]($max*(1-[Math]::Max(0,[int]$p.balance)/100))
        $v.Channels[1].VolumeLevelScalar=[single]($max*(1+[Math]::Min(0,[int]$p.balance)/100))
      }
    }
    $balance=0
    if($v.Channels.Count -eq 2){
      $l=$v.Channels[0].VolumeLevelScalar
      $r=$v.Channels[1].VolumeLevelScalar
      if([Math]::Max($l,$r) -gt 0){$balance=[math]::Round(100*($r-$l)/[Math]::Max($l,$r))}
    }
    $rows+=@{id=$dev.ID;balance=$balance;name=$dev.FriendlyName;kind=$flow;main=$main;volume=[math]::Round($v.MasterVolumeLevelScalar*100);mute=$v.Mute;stereo=($v.Channels.Count -eq 2)}
    if($flow -ne 'Render'){continue}
    try {$list=$dev.AudioSessionManager.Sessions} catch {continue}
    for($i=0;$i -lt $list.Count;$i++){
      $s=$list[$i]
      try {
        $key=$s.GetSessionInstanceIdentifier
        $exe=$null
        if($s.GetProcessID){
          $process=Get-Process -Id $s.GetProcessID
          $proc=$process.ProcessName
          try{$exe=$process.Path}catch{}
        }else{$proc='Windows'}
        $vol=$s.SimpleAudioVolume
        if($key -and ($p.id -eq $key -or ($p.app -and $p.app -eq $proc))){
          if($null -ne $p.volume){$vol.Volume=[single]($p.volume/100)}
          if($null -ne $p.mute){$vol.Mute=[bool]$p.mute}
        }
        if($key){$rows+=@{id=$key;exe=$exe;pid=$s.GetProcessID;device=$dev.FriendlyName;name=$proc;kind='App';volume=[math]::Round($vol.Volume*100);mute=$vol.Mute}}
      }catch{continue}
    }
  }
}
ConvertTo-Json -Compress -InputObject $rows
