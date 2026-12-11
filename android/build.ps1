param([int]$VersionCode = 3)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$tools = Join-Path $sdk 'build-tools\36.0.0'
$platform = Join-Path $sdk 'platforms\android-36\android.jar'
$work = Join-Path ([IO.Path]::GetTempPath()) ("applyfolio-apk-" + [guid]::NewGuid())
$out = Join-Path $PSScriptRoot 'output'
$keys = Join-Path $env:LOCALAPPDATA 'Applyfolio\signing'
$jdk = (Get-Command javac.exe).Source
$javaHomePath = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { (Get-ChildItem "C:\Program Files\Java" -Directory -Filter "jdk*" | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName }
function Invoke-Checked($exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "Build step failed: $exe" }
}
New-Item -ItemType Directory -Force -Path $work,"$work\classes","$work\dex",$out | Out-Null
Push-Location $root
try {
    Invoke-Checked npm.cmd @('run','build')
    Invoke-Checked "$tools\aapt2.exe" @('compile','--dir',"$PSScriptRoot\res",'-o',"$work\res.zip")
    Invoke-Checked "$tools\aapt2.exe" @('link','-I',$platform,'--manifest',"$PSScriptRoot\AndroidManifest.xml",'--version-code',"$VersionCode",'-o',"$work\app.apk","$work\res.zip")
    New-Item -ItemType Directory -Force "$work\assets\assets" | Out-Null
    Copy-Item -LiteralPath "$root\dist\index.html" -Destination "$work\assets\index.html"
    $references = [regex]::Matches((Get-Content "$root\dist\index.html" -Raw),'(?:src|href)="/assets/([a-zA-Z0-9_-]+\.(?:js|css))"')
    if($references.Count -lt 2){throw 'Expected Vite JavaScript and CSS entry points.'}
    foreach($reference in $references){
        $name=$reference.Groups[1].Value
        Copy-Item -LiteralPath "$root\dist\assets\$name" -Destination "$work\assets\assets\$name"
    }
    $sources = @(Get-ChildItem "$PSScriptRoot\src" -Filter "*.java" | ForEach-Object FullName)
    Invoke-Checked $jdk (@('-encoding','UTF-8','-source','8','-target','8','-bootclasspath',"$platform;$tools\core-lambda-stubs.jar",'-d',"$work\classes") + $sources)
    Invoke-Checked "$javaHomePath\bin\jar.exe" @('cf',"$work\classes.jar",'-C',"$work\classes",'.')
    Invoke-Checked "$javaHomePath\bin\java.exe" @('-cp',"$tools\lib\d8.jar",'com.android.tools.r8.R8','--release','--pg-conf',"$PSScriptRoot\release-rules.pro",'--min-api','26','--lib',$platform,'--output',"$work\dex","$work\classes.jar")
    Invoke-Checked "$javaHomePath\bin\jar.exe" @('uf',"$work\app.apk",'-C',"$work\dex",'classes.dex','-C',$work,'assets')
    Invoke-Checked "$tools\zipalign.exe" @('-f','4',"$work\app.apk","$work\aligned.apk")
    $keyFile = Join-Path $keys 'applyfolio.p12'
    $passFile = Join-Path $keys 'password.xml'
    if (!(Test-Path $keyFile) -or !(Test-Path $passFile)) {throw 'Original release signing identity unavailable.'}
    $env:APPLYFOLIO_SIGN_PASS = (Import-Clixml -LiteralPath $passFile).GetNetworkCredential().Password
    $apk = Join-Path $out 'Applyfolio-1.2.apk'
    Invoke-Checked "$javaHomePath\bin\java.exe" @('-jar',"$tools\lib\apksigner.jar",'sign','--ks',$keyFile,'--ks-pass','env:APPLYFOLIO_SIGN_PASS','--out',$apk,"$work\aligned.apk")
    Invoke-Checked "$javaHomePath\bin\java.exe" @('-jar',"$tools\lib\apksigner.jar",'verify','--verbose',$apk)
    $cert = (& "$javaHomePath\bin\java.exe" -jar "$tools\lib\apksigner.jar" verify --print-certs $apk | Select-String 'certificate SHA-256 digest:').Line
    if($cert -notmatch 'ec5536a4b28f7b8177e689f51c27f3f63702da56c64cb8aae4530d8a04246398$'){throw 'Unexpected signing identity.'}
    ((Get-FileHash $apk -Algorithm SHA256).Hash.ToLower() + '  ' + [IO.Path]::GetFileName($apk)) | Set-Content "$apk.sha256" -Encoding ascii
    Write-Output "Installable APK: $apk"
} finally {
    Remove-Item Env:APPLYFOLIO_SIGN_PASS -ErrorAction SilentlyContinue
    Pop-Location
}




