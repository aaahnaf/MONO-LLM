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
# what a box already holds; $null when the app does not say
function Val($e,$type,$max){
 $order=[Windows.Automation.ValuePattern]::Pattern,[Windows.Automation.TextPattern]::Pattern
 # a web page gives its address as the "value", so read a document's text first
 if($type -eq 'Document'){$order=$order[1],$order[0]}
 foreach($pattern in $order){
  try{
   $p=$null
   if($e.TryGetCurrentPattern($pattern,[ref]$p)){
    if($pattern -eq [Windows.Automation.TextPattern]::Pattern){$t="$($p.DocumentRange.GetText($max))"}else{$t="$($p.Current.Value)"}
    return ($t -replace '\s+',' ').Trim()
   }
  }catch{}
 }
}
# every word in the window, for when the model is stuck
function Read($h){
 $w=$AE::FromHandle($h)
 $vis=New-Object Windows.Automation.PropertyCondition($AE::IsOffscreenProperty,$false)
 $c=New-Object Windows.Automation.CacheRequest
 foreach($pr in $AE::NameProperty,$AE::ControlTypeProperty,$AE::IsPasswordProperty){$c.Add($pr)}
 $scope=$c.Activate()
 try{$all=$w.FindAll('Descendants',$vis)}finally{$scope.Dispose()}
 $known=New-Object 'System.Collections.Generic.HashSet[string]'
 $out=New-Object Text.StringBuilder
 foreach($e in $all){
  try{
   $i=$e.Cached;if($i.IsPassword){continue}
   $type=$i.ControlType.ProgrammaticName -replace 'ControlType\.',''
   $t="$($i.Name)"
   if($type -eq 'Edit' -or $type -eq 'Document'){$t="$t $(Val $e $type 1500)"}
   $t=($t -replace '\s+',' ').Trim()
   if($t -and $known.Add($t)){[void]$out.AppendLine($t)}
  }catch{}
  if($out.Length -ge 4000){break}
 }
 @{text=$out.ToString()}
}
function See($h){
 $w=$AE::FromHandle($h)
 $types='Button','SplitButton','Edit','Document','ListItem','MenuItem','TabItem','Hyperlink','CheckBox','RadioButton','ComboBox','TreeItem','DataItem','Slider','Spinner','Text'
 $or=[Windows.Automation.OrCondition]::new([Windows.Automation.Condition[]]($types|%{New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty,[Windows.Automation.ControlType]::$_)}))
 $vis=New-Object Windows.Automation.PropertyCondition($AE::IsOffscreenProperty,$false)
 $c=New-Object Windows.Automation.CacheRequest
 foreach($pr in $AE::NameProperty,$AE::ControlTypeProperty,$AE::BoundingRectangleProperty,$AE::IsPasswordProperty,$AE::IsEnabledProperty){$c.Add($pr)}
 $scope=$c.Activate()
 try{$all=$w.FindAll('Descendants',(New-Object Windows.Automation.AndCondition($or,$vis)))}finally{$scope.Dispose()}
 $named=@();$other=@();$words=New-Object Text.StringBuilder
 foreach($e in $all){
  $i=$e.Cached;$r=$i.BoundingRectangle
  if($r.IsEmpty -or $r.Width -lt 3 -or $i.IsPassword -or -not $i.IsEnabled){continue}
  $n="$($i.Name)" -replace '\s+',' ';if($n.Length -gt 120){$n=$n.Substring(0,120)}
  # plain text is not something to click, but it shows whether an action did anything
  if($i.ControlType -eq [Windows.Automation.ControlType]::Text){if($words.Length -lt 1500){[void]$words.Append("$n|")};continue}
  $o=@{type=($i.ControlType.ProgrammaticName -replace 'ControlType\.','');name=$n;x=[int]($r.X+$r.Width/2);y=[int]($r.Y+$r.Height/2)}
  if($o.type -match '^(Edit|Document|ComboBox)$'){
   $v=Val $e $o.type 4000
   # keep the start and the end of long text
   if($null -ne $v){if($v.Length -gt 300){$v=$v.Substring(0,140)+' ... '+$v.Substring($v.Length-140)};$o.value=$v}
  }elseif($o.type -match '^(CheckBox|RadioButton|TabItem)$'){
   try{
    $p=$null
    if($e.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern,[ref]$p)){$o.state="$($p.Current.ToggleState)".ToLower()}
    elseif($e.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern,[ref]$p)){if($p.Current.IsSelected){$o.state='selected'}}
   }catch{}
  }
  if($n -or $o.type -match 'Edit|Document|Combo'){$named+=$o}else{$other+=$o}
  if($named.Count -ge 90){break}
 }
 $f='';try{$f="$($AE::FocusedElement.Current.Name)"}catch{}
 @{hwnd="$h";title="$($w.Current.Name)";focused=$f;words=$words.ToString();items=@(@($named)+@($other|Select-Object -First 10))}
}
function Run($a){
 if($a.hwnd -and $a.op -ne 'see'){if(-not (Front ([IntPtr][long]$a.hwnd))){return @{stale=$true}}}
 switch($a.op){
  'fg'{return @{hwnd="$([W.U]::GetForegroundWindow())"}}
  'see'{if($a.hwnd){[void](Front ([IntPtr][long]$a.hwnd))};$f=[W.U]::GetForegroundWindow()
   for($n=0;$n -lt 20 -and $f -eq [IntPtr]::Zero;$n++){Start-Sleep -m 100;$f=[W.U]::GetForegroundWindow()}
   if($f -eq [IntPtr]::Zero){throw 'no window is active'}
   return See $f}
  'read'{return Read ([W.U]::GetForegroundWindow())}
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
    # the browser that was asked for, or the usual one if it is not installed
    if($a.browser -match '^(firefox|chrome|msedge|brave)$'){try{Start-Process $a.browser $a.text}catch{Start-Process $a.text}}else{Start-Process $a.text}
    Start-Sleep -m 1500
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
