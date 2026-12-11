param([string]$Apk=(Join-Path $PSScriptRoot '..\android\output\Applyfolio-1.2.apk'))
$ErrorActionPreference='Stop'
$sdk=if($env:ANDROID_HOME){$env:ANDROID_HOME}else{Join-Path $env:LOCALAPPDATA 'Android\Sdk'}
$bt=Join-Path $sdk 'build-tools\36.0.0'
$apkPath=(Resolve-Path -LiteralPath $Apk).Path
$cert='ec5536a4b28f7b8177e689f51c27f3f63702da56c64cb8aae4530d8a04246398'
$signed=& java -jar "$bt\lib\apksigner.jar" verify --verbose --print-certs $apkPath
if($LASTEXITCODE -or ($signed -join ' ') -notmatch $cert){throw 'Release signature mismatch'}
$signed | Select-String 'v[23] scheme|certificate SHA-256 digest'
$tree=& "$bt\aapt2.exe" dump xmltree --file AndroidManifest.xml $apkPath
if($LASTEXITCODE -or ($tree -join ' ') -notmatch 'android:debuggable\([^)]*\)=false'){throw 'Release must disable debugging'}
$info=& "$bt\aapt2.exe" dump badging $apkPath
if($LASTEXITCODE -or ($info -join ' ') -notmatch "name='app.applyfolio.tracker' versionCode='3' versionName='1.2'"){throw 'Unexpected package/version'}
$perms=@($info | Select-String "^uses-permission: name='android.permission.([^']+)'" | ForEach-Object {$_.Matches[0].Groups[1].Value})
if(Compare-Object $perms @('USE_BIOMETRIC','USE_FINGERPRINT','POST_NOTIFICATIONS','RECEIVE_BOOT_COMPLETED')){throw 'Unexpected permissions'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive=[IO.Compression.ZipFile]::OpenRead($apkPath)
try{
    $names=$archive.Entries.FullName
    foreach($name in $names){
        if($name -cnotmatch '^(AndroidManifest\.xml|classes\.dex|resources\.arsc|res/(drawable/app_icon|mipmap-anydpi-v26/launcher|xml/data_rules)\.xml|assets/index\.html|assets/assets/index-[\w-]+\.(js|css)|META-INF/(MANIFEST\.MF|APPLYFOL\.(SF|RSA)))$'){throw "Unexpected archive entry $name"}
    }
    if(@($names | Where-Object {$_ -like 'assets/*'}).Count -ne 3){throw 'Unexpected asset count'}
}finally{$archive.Dispose()}
$hash=(Get-FileHash -LiteralPath $apkPath -Algorithm SHA256).Hash.ToLower()
if((Get-Content -LiteralPath "$apkPath.sha256" -Raw) -notmatch "^$hash  "){throw 'SHA-256 mismatch'}
Write-Output "PASS release manifest, signing certificate, packaged asset allowlist and SHA-256 $hash"
