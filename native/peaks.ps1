$ErrorActionPreference='Stop'
Add-Type -Path (Join-Path $env:MYRIX_NATIVE 'NAudio.dll')
$enum=New-Object NAudio.CoreAudioApi.MMDeviceEnumerator
while($true){
  $sources=@()
  $refs=@()
  foreach($flow in @('Render','Capture')){
    try{
      $device=$enum.GetDefaultAudioEndpoint($flow,'Multimedia')
      $refs+=$device
      $sources+=@{key=$flow;meter=$device.AudioMeterInformation}
      if($flow -eq 'Render'){
        $list=$device.AudioSessionManager.Sessions
        for($i=0;$i -lt $list.Count;$i++){
          try{
            $s=$list[$i]
            $refs+=$s
            $sources+=@{key=[string]$s.GetProcessID;meter=$s.AudioMeterInformation}
          }catch{}
        }
      }
    }catch{}
  }
  for($k=0;$k -lt 36;$k++){
    $levels=@{}
    foreach($src in $sources){
      try{
        $level=[int](100*[Math]::Sqrt($src.meter.MasterPeakValue))
        if($level -gt $levels[$src.key]){$levels[$src.key]=$level}
      }catch{}
    }
    [Console]::WriteLine((ConvertTo-Json -Compress -InputObject $levels))
    Start-Sleep -Milliseconds 135
  }
  foreach($ref in $refs){try{$ref.Dispose()}catch{}}
}
