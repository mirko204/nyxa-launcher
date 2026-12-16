[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -Name Pads -Namespace Myrix -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("xinput1_4.dll")]
public static extern uint XInputGetBatteryInformation(uint index, byte type, out ushort battery);
'@
$rows=@()
foreach ($i in 0..3) {
  $bat=[UInt16]0
  if([Myrix.Pads]::XInputGetBatteryInformation($i,0,[ref]$bat) -eq 0){
    $kind=$bat -band 255
    if($kind -eq 1){$v='USB'}elseif($kind -in 2,3){$v=@('Vide','Faible','Moyenne','Haute')[$bat -shr 8]}else{continue}
    $rows+=@{name=('XInput '+($i+1));level=$v}
  }
}
Get-PnpDevice -PresentOnly -Class Bluetooth -ErrorAction SilentlyContinue | ForEach-Object {
 $b=Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' -ErrorAction SilentlyContinue
 if($null -ne $b.Data -and $b.Data -is [byte]){$rows+=@{name=$_.FriendlyName;level=([string]$b.Data+' %')}}
}
ConvertTo-Json -Compress -InputObject $rows
