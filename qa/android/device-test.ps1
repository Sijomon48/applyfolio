param([string]$Serial="emulator-5582",[switch]$Resume,[string[]]$Cases)
$ErrorActionPreference="Stop"
$sdk=Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$bt=Join-Path $sdk 'build-tools\36.0.0'
$adb=Join-Path $sdk 'platform-tools\adb.exe'
if($Serial -notin @("emulator-5580","emulator-5582")){throw "QA emulator serial required"}
$name=(& $adb -s $Serial emu avd name | Select-Object -First 1).Trim()
if($name -notin @("ApplyfolioQA26","ApplyfolioQA35")){throw "Dedicated Applyfolio AVD required"}
function Run([string]$cmd,[string[]]$arguments){& $cmd @arguments;if($LASTEXITCODE){throw "Command failed: $cmd"}}
$root=Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$work=Join-Path $env:TEMP ("applyfolio-instrument-"+[guid]::NewGuid())
New-Item -ItemType Directory -Force $work,"$work\classes","$work\dex" | Out-Null
$platform=Join-Path $sdk 'platforms\android-36\android.jar'
$jdk=(Get-ChildItem 'C:\Program Files\Java' -Directory -Filter 'jdk*' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
foreach($n in @("Vault","JobRules")){(Get-Content -Raw "$root\android\src\$n.java").Replace("package app.applyfolio.tracker;","package app.applyfolio.tracker.qa;") | Set-Content "$work\$n.java" -Encoding ascii}
Run "$jdk\bin\javac.exe" @('-source','8','-target','8','-bootclasspath',"$platform;$bt\core-lambda-stubs.jar",'-d',"$work\classes","$work\Vault.java","$work\JobRules.java","$PSScriptRoot\DeviceChecks.java")
Run "$jdk\bin\jar.exe" @('cf',"$work\classes.jar",'-C',"$work\classes",'.')
Run "$jdk\bin\java.exe" @('-cp',"$bt\lib\d8.jar",'com.android.tools.r8.D8','--min-api','26','--lib',$platform,'--output',"$work\dex","$work\classes.jar")
Run "$bt\aapt2.exe" @('link','-I',$platform,'--manifest',"$PSScriptRoot\AndroidManifest.xml",'-o',"$work\test.apk")
Run "$jdk\bin\jar.exe" @('uf',"$work\test.apk",'-C',"$work\dex",'classes.dex')
Run "$bt\zipalign.exe" @('4',"$work\test.apk","$work\aligned.apk")
$keys=Join-Path $env:LOCALAPPDATA 'Applyfolio\signing'
try{$env:APPLYFOLIO_SIGN_PASS=(Import-Clixml -LiteralPath "$keys\password.xml").GetNetworkCredential().Password
Run "$jdk\bin\java.exe" @('-jar',"$bt\lib\apksigner.jar",'sign','--ks',"$keys\applyfolio.p12",'--ks-pass','env:APPLYFOLIO_SIGN_PASS','--out',"$work\qa.apk","$work\aligned.apk")
}finally{Remove-Item Env:APPLYFOLIO_SIGN_PASS -ErrorAction SilentlyContinue}
function Instrument([string]$mode){
 $result=& $adb -s $Serial shell am instrument -w -e mode $mode 'app.applyfolio.tracker.qa/.DeviceChecks'
 $result | Write-Output
 if(($result -join ' ') -notmatch 'summary=PASS'){throw "Instrumentation failed: $mode"}
}
if($Resume){
    if(!$Cases){throw "Specify QA cases to resume"}
    Run $adb @('-s',$Serial,'install','-r',"$work\qa.apk")
    if($Cases -contains "seed"){Instrument seed;$Cases=@($Cases | Where-Object {$_ -ne "seed"})}
    Run $adb @('-s',$Serial,'install','-r',"$root\android\output\Applyfolio-1.2.apk")
    foreach($case in $Cases){Instrument $case}; return
}
if((& $adb -s $Serial shell pm list packages app.applyfolio.tracker) -match 'package:app.applyfolio.tracker$'){throw "Use a fresh disposable AVD. Never clear an existing installation."}
Run $adb @('-s',$Serial,'install',"$root\android\output\Applyfolio.apk")
Run $adb @('-s',$Serial,'install',"$work\qa.apk")
Instrument seed
Run $adb @('-s',$Serial,'install','-r',"$root\android\output\Applyfolio-1.2.apk")
Instrument storage
Instrument migration
$provider=((& $adb -s $Serial shell dumpsys webviewupdate) -join " ")
if($name -eq "ApplyfolioQA26" -and ($provider -notmatch 'Current WebView package[^\r\n]*?\([^,]+, ([0-9]+)\.' -or [int]$Matches[1] -lt 109)){
    Instrument gate
    Instrument fixtureUpgrade
    Instrument reminders
    Instrument lock
    return
}
Instrument upgrade
Instrument ui
Instrument picker
Instrument reminders
Instrument lock



