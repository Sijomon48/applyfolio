$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$out=Join-Path $root 'android\output\Applyfolio-1.2-source.zip'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$paths=@('package.json','package-lock.json','tsconfig.json','vite.config.mjs','index.html','src.tsx','storage.ts','phone.ts','model.ts','backup.ts','PhoneBackup.tsx','style.css','.gitignore','android/AndroidManifest.xml','android/build.ps1','android/release-rules.pro','android/RELEASE.md','android/QA.md')
foreach($directory in @('android/src','android/res','qa','diagrams')){
    foreach($file in (Get-ChildItem (Join-Path $root $directory) -Recurse -File)){
        if($file.Extension -in @('.java','.xml','.mjs','.cjs','.ps1','.svg')){$paths+=$file.FullName.Substring($root.Length+1).Replace('\','/')}
    }
}
$temp="$out.$([guid]::NewGuid()).tmp"
$archive=[IO.Compression.ZipFile]::Open($temp,[IO.Compression.ZipArchiveMode]::Create)
try{
    foreach($entry in $paths){[void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,(Join-Path $root $entry),$entry)}
}finally{$archive.Dispose()}
Copy-Item -LiteralPath $temp -Destination $out -Force
Remove-Item -LiteralPath $temp
Write-Output "Packaged $($paths.Count) source and documentation files."
