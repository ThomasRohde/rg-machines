# Exercise the exact installer. Do not disturb a user's existing installation.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Setup,
    [switch]$Repair,
    [switch]$Gpu
)
$ErrorActionPreference = 'Stop'
$version = & (Join-Path $PSScriptRoot 'desktop-version.ps1')
$exe = Get-Item -LiteralPath $Setup
if ($exe.Name -cne "RG-Render-$version-Windows-x64-Setup.exe" -or $exe.VersionInfo.ProductVersion.Trim() -ne $version -or $exe.VersionInfo.ProductVersionRaw.ToString() -ne "$version.0") {
    throw 'Unexpected installer identity.'
}
$hash = (Get-FileHash -LiteralPath $exe.FullName).Hash.ToLowerInvariant()
if ((Get-Content -LiteralPath "$($exe.FullName).sha256" -Raw).Trim() -cne "$hash  $($exe.Name)") {
    throw 'Installer SHA-256 mismatch.'
}
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\RG.Machines.Render.Desktop_is1'
$open = 'HKCU:\Software\Classes\RGMachines.Film'
$link = Join-Path ([Environment]::GetFolderPath('Programs')) 'RG Render.lnk'
$desktop = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'RG Render.lnk'
foreach ($path in @($key,$open,$link,$desktop)) {
    if (Test-Path -LiteralPath $path) { throw "An existing installation or shortcut is present at $path. Use a clean test account." }
}
$work = Join-Path $exe.Directory.Parent.FullName ("Install check " + [guid]::NewGuid().ToString('N'))
$dir = Join-Path $work 'RG Render'
New-Item -ItemType Directory -Path $work | Out-Null
$bin = Join-Path $dir 'RG Render.exe'
$env:RG_STUDIO_HOME = Join-Path $work 'Test profile'
function Invoke-VerifiedSetup([string]$File, [string]$Name, [string]$Options) {
    $log = Join-Path $work "$Name.log"
    $p = Start-Process -FilePath $File -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /LOG=""$log"" $Options" -Wait -WindowStyle Hidden -PassThru
    if ($p.ExitCode) {
        if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 30 }
        throw "$Name failed with exit code $($p.ExitCode)"
    }
}
function Test-Payload {
    $item = Get-ItemProperty -LiteralPath $key
    if ($item.DisplayVersion -ne $version -or $item.InstallLocation.TrimEnd('\') -ne $dir -or
        (Get-Item -LiteralPath $bin).VersionInfo.ProductVersion -ne $version) { throw 'Incorrect installed version or location.' }
    if ((Get-Item -LiteralPath "$open\shell\open\command").GetValue('') -ne """$bin"" ""%1""") { throw 'File association mismatch.' }
    if ((New-Object -ComObject WScript.Shell).CreateShortcut($link).TargetPath -ne $bin) { throw 'Start menu shortcut mismatch.' }
    $checks = Get-Content -LiteralPath "$dir\SHA256SUMS.txt"
    if ($checks.Count -lt 50) { throw 'Unexpectedly short manifest.' }
    foreach ($line in $checks) {
        $digest,$relative = $line -split '  ',2
        if ((Get-FileHash -LiteralPath (Join-Path $dir $relative)).Hash -ne $digest) { throw "Failed integrity check for $relative" }
    }
    Write-Host "Verified $($checks.Count) packaged files, file association, version and Start menu shortcut."
}
$sentinel = Join-Path $dir 'Unrelated file.txt'
$uninstall = Join-Path $dir 'unins000.exe'
try {
    $argsForTest = "/DIR=""$dir"" /MERGETASKS=""!desktopicon"""
    Invoke-VerifiedSetup $exe.FullName 'Install' $argsForTest
    [IO.File]::WriteAllText($sentinel,'preserve me')
    Test-Payload
    $runtime = Join-Path $dir 'Runtime'
    if ($Repair) {
        $missing = Join-Path $runtime 'examples\Breakfast Bell.rgfilm'
        if ((Resolve-Path -LiteralPath $missing).Path -ne "$dir\Runtime\examples\Breakfast Bell.rgfilm") { throw 'Unexpected test location.' }
        Remove-Item -LiteralPath $missing
        # Use the same handoff as the updater and recover the installation directory.
        Invoke-VerifiedSetup $exe.FullName 'Repair' '/NOCLOSEAPPLICATIONS'
        Test-Payload
        if ([IO.File]::ReadAllText($sentinel) -ne 'preserve me' -or (Test-Path -LiteralPath $desktop)) {
            throw 'Repair changed unrelated data or shortcut preferences.'
        }
        Write-Host 'Same-version repair restored the missing example.'
    }
    $env:RG_FFMPEG = Join-Path $runtime 'bin\ffmpeg.exe'
    $env:RG_FFPROBE = Join-Path $runtime 'bin\ffprobe.exe'
    $node = Join-Path $runtime '.tools\node_modules\node\bin\node.exe'
    $cli = Join-Path $runtime 'renderer\cli.ts'
    $sums = Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\examples\SHA256SUMS.txt')
    foreach ($film in 'Breakfast Bell','Across the Room') {
        $path = Join-Path $runtime "examples\$film.rgfilm"
        $digest = (Get-FileHash -LiteralPath $path).Hash.ToLowerInvariant()
        if ($sums -cnotcontains "$digest  $film.rgfilm") { throw "Incorrect bundled example for $film" }
        & $node $cli inspect $path | Out-Null
        if ($LASTEXITCODE) { throw "Could not read $film" }
    }
    foreach ($lut in 'AgX_Base_sRGB.cube','luminance_compensation_bt2020.cube') {
        if (!(Test-Path -LiteralPath "$runtime\.tools\native\color\luts\$lut")) { throw "Missing $lut" }
    }
    $encoders = & $env:RG_FFMPEG -hide_banner -encoders
    foreach ($codec in 'libx264','prores_ks','aac','pcm_s16le') {
        if (!($encoders -match "\s$codec\s")) { throw "FFmpeg missing $codec" }
    }
    & $env:RG_FFPROBE -version | Out-Null
    if ($LASTEXITCODE) { throw 'FFprobe failed.' }
    if ($Gpu) {
        & $node $cli doctor --backend rust --denoiser oidn
        if ($LASTEXITCODE) { throw 'GPU diagnostics failed.' }
    }
    Write-Host 'Both example inputs, colour tables and required FFmpeg programs are ready.'
} finally {
    if ((Test-Path -LiteralPath $uninstall) -and (Test-Path -LiteralPath $key) -and
        (Get-ItemProperty -LiteralPath $key).InstallLocation.TrimEnd('\') -eq $dir) {
        Invoke-VerifiedSetup $uninstall 'Uninstall' ''
    }
}
foreach ($removed in @($key,$link,$open,$bin,$uninstall,"$dir\Runtime\bin\ffmpeg.exe","$dir\Runtime\renderer\native\target\release\rg-native.exe")) {
    if (Test-Path -LiteralPath $removed) { throw "Unexpected file or registration after uninstall at $removed" }
}
if ([IO.File]::ReadAllText($sentinel) -ne 'preserve me') { throw 'Uninstaller changed an unrelated file.' }
Write-Host 'Uninstalled cleanly and preserved unrelated data.'
