$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);[DllImport("user32.dll")]public static extern void mouse_event(uint f,int x,int y,uint d,int e);'
[void][W.U]::SetProcessDPIAware()
$a=$env:DESK_ARGS | ConvertFrom-Json
$h=[W.U]::GetForegroundWindow()
$AE=[Windows.Automation.AutomationElement]
if($a.hwnd -and "$h" -ne "$($a.hwnd)"){throw 'the active window changed, stopped'}
switch($a.op){
 'see'{
  $w=$AE::FromHandle($h)
  $c=New-Object Windows.Automation.AndCondition((New-Object Windows.Automation.PropertyCondition($AE::IsOffscreenProperty,$false)),(New-Object Windows.Automation.PropertyCondition($AE::IsEnabledProperty,$true)))
  $list=@()
  foreach($e in $w.FindAll('Descendants',$c)){
   try{
    $i=$e.Current; $t=$i.ControlType.ProgrammaticName -replace 'ControlType.',''
    if($t -notmatch 'Button|Edit|Document|ListItem|MenuItem|TabItem|Hyperlink|CheckBox|RadioButton|ComboBox|TreeItem' -or $i.IsPassword){continue}
    $r=$i.BoundingRectangle; if($r.IsEmpty){continue}
    $n="$($i.Name)"; if($n.Length -gt 50){$n=$n.Substring(0,50)}
    $list+=@{type=$t;name=$n;x=[int]($r.X+$r.Width/2);y=[int]($r.Y+$r.Height/2)}
   }catch{}
   if($list.Count -ge 60){break}
  }
  ConvertTo-Json -Compress -Depth 4 @{hwnd="$h";title=$w.Current.Name;items=$list}
 }
 'click'{[void][W.U]::SetCursorPos($a.x,$a.y);[W.U]::mouse_event(2,0,0,0,0);[W.U]::mouse_event(4,0,0,0,0)}
 'type'{
  if($AE::FocusedElement.Current.IsPassword){throw 'will not type into a password box'}
  [Windows.Forms.SendKeys]::SendWait((($a.text -replace '[\r\n\t]+',' ') -replace '[+^%~(){}\[\]]','{$0}'))
 }
 'key'{[Windows.Forms.SendKeys]::SendWait($a.keys)}
 'open'{
  $all=Get-StartApps | Where-Object {$_.Name -notmatch 'PowerShell|Command Prompt|Terminal|Registry|WSL|Ubuntu|Git Bash'}
  $m=@($all | Where-Object {$_.Name -eq $a.text}) + @($all | Where-Object {$_.Name -like "*$([WildcardPattern]::Escape($a.text))*"})
  if(-not $m){throw "no app called $($a.text)"}
  Start-Process "shell:AppsFolder\$($m[0].AppID)"
 }
}
