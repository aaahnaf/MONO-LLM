$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
Add-Type -Namespace W -Name U -MemberDefinition @'
[DllImport("user32.dll")]public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr h,int c);
[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
[DllImport("user32.dll")]public static extern void mouse_event(uint f,int x,int y,int d,int e);
[DllImport("user32.dll")]public static extern void keybd_event(byte k,byte s,uint f,int e);
'@
[void][W.U]::SetProcessDpiAwarenessContext([IntPtr](-4))
$AE=[Windows.Automation.AutomationElement]
function Front($h){
 if([W.U]::IsIconic($h)){[void][W.U]::ShowWindowAsync($h,9)}
 foreach($try in 1,2){
  if([W.U]::GetForegroundWindow() -eq $h){return $true}
  if($try -eq 2){[W.U]::keybd_event(18,0,0,0);[W.U]::keybd_event(18,0,2,0)}
  [void][W.U]::SetForegroundWindow($h); Start-Sleep -m 150
 }
 [W.U]::GetForegroundWindow() -eq $h
}
function Guard{
 $p=[uint32]0;[void][W.U]::GetWindowThreadProcessId([W.U]::GetForegroundWindow(),[ref]$p)
 if((Get-Process -Id $p).ProcessName -match '^(cmd|powershell|pwsh|WindowsTerminal|regedit|wsl|mintty)$'){throw 'I do not control terminals or the registry'}
}
function See($h){
 $w=$AE::FromHandle($h)
 $types='Button','SplitButton','Edit','Document','ListItem','MenuItem','TabItem','Hyperlink','CheckBox','RadioButton','ComboBox','TreeItem','DataItem','Slider','Spinner'
 $or=[Windows.Automation.OrCondition]::new([Windows.Automation.Condition[]]($types|%{New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty,[Windows.Automation.ControlType]::$_)}))
 $vis=New-Object Windows.Automation.PropertyCondition($AE::IsOffscreenProperty,$false)
 $c=New-Object Windows.Automation.CacheRequest
 foreach($pr in $AE::NameProperty,$AE::ControlTypeProperty,$AE::BoundingRectangleProperty,$AE::IsPasswordProperty,$AE::IsEnabledProperty){$c.Add($pr)}
 $scope=$c.Activate()
 try{$all=$w.FindAll('Descendants',(New-Object Windows.Automation.AndCondition($or,$vis)))}finally{$scope.Dispose()}
 $named=@();$other=@()
 foreach($e in $all){
  $i=$e.Cached;$r=$i.BoundingRectangle
  if($r.IsEmpty -or $r.Width -lt 3 -or $i.IsPassword -or -not $i.IsEnabled){continue}
  $n="$($i.Name)" -replace '\s+',' ';if($n.Length -gt 120){$n=$n.Substring(0,120)}
  $o=@{type=($i.ControlType.ProgrammaticName -replace 'ControlType\.','');name=$n;x=[int]($r.X+$r.Width/2);y=[int]($r.Y+$r.Height/2)}
  if($n -or $o.type -match 'Edit|Document|Combo'){$named+=$o}else{$other+=$o}
  if($named.Count -ge 90){break}
 }
 $f='';try{$f="$($AE::FocusedElement.Current.Name)"}catch{}
 @{hwnd="$h";title="$($w.Current.Name)";focused=$f;items=@(@($named)+@($other|Select-Object -First 10))}
}
function Run($a){
 if($a.hwnd -and $a.op -ne 'see'){if(-not (Front ([IntPtr][long]$a.hwnd))){return @{stale=$true}}}
 switch($a.op){
  'fg'{return @{hwnd="$([W.U]::GetForegroundWindow())"}}
  'see'{if($a.hwnd){[void](Front ([IntPtr][long]$a.hwnd))};$f=[W.U]::GetForegroundWindow()
   for($n=0;$n -lt 20 -and $f -eq [IntPtr]::Zero;$n++){Start-Sleep -m 100;$f=[W.U]::GetForegroundWindow()}
   if($f -eq [IntPtr]::Zero){throw 'no window is active'}
   return See $f}
  'click'{[void][W.U]::SetCursorPos($a.x,$a.y);Start-Sleep -m 60;[W.U]::mouse_event(2,0,0,0,0);[W.U]::mouse_event(4,0,0,0,0);if($a.double){Start-Sleep -m 80;[W.U]::mouse_event(2,0,0,0,0);[W.U]::mouse_event(4,0,0,0,0)}}
  'scroll'{[void][W.U]::SetCursorPos($a.x,$a.y);[W.U]::mouse_event(0x800,0,0,$a.d,0)}
  'type'{
   Guard;if($AE::FocusedElement.Current.IsPassword){throw 'will not type into a password box'}
   if($a.replace){[Windows.Forms.SendKeys]::SendWait('^a')}
   $lines=$a.text -split "`r?`n"
   for($k=0;$k -lt $lines.Count;$k++){
    if($k){[Windows.Forms.SendKeys]::SendWait('+{ENTER}')}
    if($lines[$k]){[Windows.Forms.SendKeys]::SendWait(($lines[$k] -replace '[+^%~(){}\[\]]','{$0}'))}
   }
  }
  'key'{Guard;[Windows.Forms.SendKeys]::SendWait($a.keys)}
  'open'{
   if($a.text -match '^(https?://|spotify:)'){
    Start-Process $a.text;Start-Sleep -m 1500
    if($a.text -like 'spotify:*'){$p=Get-Process Spotify -ErrorAction SilentlyContinue|?{$_.MainWindowHandle -ne 0}|Select-Object -First 1;if($p){[void](Front $p.MainWindowHandle)}}
    return @{}
   }
   foreach($fresh in $false,$true){
   if($fresh -or -not $script:all){$script:all=@(Get-StartApps)}
   $apps=$script:all|?{$_.Name -notmatch 'PowerShell|Command Prompt|Terminal|Registry|^Run$|WSL|Ubuntu|Git Bash'}
   $q=[WildcardPattern]::Escape($a.text)
   $m=@($apps|?{$_.Name -eq $a.text})+@($apps|?{$_.Name -like "$q*"})+@($apps|?{$_.Name -like "*$q*"})
   if($m){break}
   }
   if(-not $m){throw "no app called $($a.text)"}
   $before=[W.U]::GetForegroundWindow()
   Start-Process "shell:AppsFolder\$($m[0].AppID)"
   foreach($k in 1..20){Start-Sleep -m 250;if([W.U]::GetForegroundWindow() -ne $before){return @{}}}
   $p=Get-Process|?{$_.MainWindowTitle -like "*$q*"}|Select-Object -First 1
   if($p){[void](Front $p.MainWindowHandle)}
  }
 }
 @{}
}
while($null -ne ($line=[Console]::In.ReadLine())){
 try{$a=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line))|ConvertFrom-Json;$res=@{id=$a.id;ok=(Run $a)}}
 catch{$res=@{id=$a.id;err=$_.Exception.Message}}
 [Console]::Out.WriteLine((ConvertTo-Json $res -Compress -Depth 6))
}
