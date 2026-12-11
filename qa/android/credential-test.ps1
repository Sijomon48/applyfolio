# Runs only on the named disposable Android 15 QA emulator with the lock case already completed.
$ErrorActionPreference='Stop'
$adb=Join-Path $env:LOCALAPPDATA Android\Sdk\platform-tools\adb.exe
function Device([string[]]$Arguments){& $adb -s emulator-5582 @Arguments}
if((Device @('emu','avd','name') | Select-Object -First 1) -ne 'ApplyfolioQA35'){throw 'Dedicated ApplyfolioQA35 emulator required'}
if((Device @('shell','am','get-current-user')).Trim() -ne '0'){throw 'Expected disposable emulator owner'}
function Screen {
    Device @('shell','uiautomator','dump','/data/local/tmp/applyfolio-lock-qa.xml') | Out-Null
    $xml=[xml]((Device @('shell','cat','/data/local/tmp/applyfolio-lock-qa.xml')) -join '')
    if($xml.OuterXml -match "System UI isn't responding"){
        $wait=$xml.SelectSingleNode("//*[@text='Wait']")
        if($wait.bounds -match '\[(\d+),(\d+)\]\[(\d+),(\d+)\]'){
            Device @('shell','input','tap',"$([int](([int]$Matches[1]+[int]$Matches[3])/2))","$([int](([int]$Matches[2]+[int]$Matches[4])/2))") | Out-Null
            Device @('shell','uiautomator','dump','/data/local/tmp/applyfolio-lock-qa.xml') | Out-Null
            $xml=[xml]((Device @('shell','cat','/data/local/tmp/applyfolio-lock-qa.xml')) -join '')
        }
    }
    $xml
}
function UnlockButton {
    $screen=Screen
    $button=$screen.SelectSingleNode("//*[@text='UNLOCK' or @text='Unlock']")
    if(!$button -or $button.bounds -notmatch '\[(\d+),(\d+)\]\[(\d+),(\d+)\]'){throw 'Expected native Unlock button'}
    $x=[int](([int]$Matches[1]+[int]$Matches[3])/2)
    $y=[int](([int]$Matches[2]+[int]$Matches[4])/2)
    Device @('shell','input','tap',"$x","$y") | Out-Null
    Start-Sleep -Seconds 1
}
$qaPin='613824'
if(((Device @('shell','locksettings','verify','--old',$qaPin)) -join '') -notmatch 'verified'){
    $set=Device @('shell','locksettings','set-pin',$qaPin)
    if(($set -join '') -notmatch 'set to'){throw 'Could not configure the disposable emulator credential'}
}
Device @('shell','settings','put','system','screen_off_timeout','1800000') | Out-Null
Device @('shell','input','keyevent','KEYCODE_WAKEUP') | Out-Null
Device @('shell','wm','dismiss-keyguard') | Out-Null
Start-Sleep -Seconds 2
if(((Device @('shell','dumpsys','window','policy')) -join ' ') -match 'showing=true'){
    Device @('shell','input','text',$qaPin) | Out-Null
    Device @('shell','input','keyevent','KEYCODE_ENTER') | Out-Null
    Start-Sleep -Seconds 2
}
Device @('shell','am','start','-W','-n','app.applyfolio.tracker/.TrackerActivity') | Out-Null
UnlockButton
Device @('shell','input','keyevent','KEYCODE_BACK') | Out-Null
Start-Sleep -Seconds 1
UnlockButton
$before=Screen
if($before.OuterXml -notmatch 'com.android.systemui|com.android.settings'){throw 'Expected Android credential UI'}
Device @('shell','input','text',$qaPin) | Out-Null
Device @('shell','input','keyevent','KEYCODE_ENTER') | Out-Null
for($i=0;$i -lt 12;$i++){
    if((Screen).OuterXml -match 'Application dashboard'){Write-Output 'PASS system prompt cancellation retained lock; valid device credential opened dashboard';return}
    Start-Sleep -Seconds 1
}
throw 'Valid credential dashboard was not observed'
