# Exercise the exact installer. Do not disturb a user's existing installation.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Setup,
    [switch]$Repair,
    [switch]$UpgradeFromV1,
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
    if ($UpgradeFromV1) {
        # Test the one-time move from the original installer, which predates the updater.
        $old = Join-Path $work 'RG-Render-1.0.0-Windows-x64-Setup.exe'
        curl.exe --fail --location --silent --show-error --retry 4 --proto '=https' 'https://github.com/ThomasRohde/rg-machines/releases/download/rg-render-v1.0.0/RG-Render-1.0.0-Windows-x64-Setup.exe' -o $old
        if ($LASTEXITCODE -or (Get-FileHash -LiteralPath $old).Hash -ne '6a6c30235e4d4901cc78f7ca53dc42e6ea25a16600f8200486826b216db523b1') {
            throw 'Cannot verify the original 1.0.0 installer.'
        }
        Invoke-VerifiedSetup $old 'Install-1.0.0' $argsForTest
        if ((Get-ItemProperty -LiteralPath $key).DisplayVersion -ne '1.0.0' -or
            (Get-Item -LiteralPath $bin).VersionInfo.ProductVersion -ne '1.0.0') { throw 'Incorrect baseline installation.' }
        [IO.File]::WriteAllText($sentinel,'preserve me')
        # Like the updater, let the installer locate the current installation.
        Invoke-VerifiedSetup $exe.FullName 'Upgrade' '/NOCLOSEAPPLICATIONS'
        if ([IO.File]::ReadAllText($sentinel) -ne 'preserve me' -or (Test-Path -LiteralPath $desktop)) {
            throw 'Upgrade changed unrelated data or shortcut preferences.'
        }
        Write-Host "Upgraded the released 1.0.0 installation to $version in place."
    } else {
        Invoke-VerifiedSetup $exe.FullName 'Install' $argsForTest
        [IO.File]::WriteAllText($sentinel,'preserve me')
    }
    Test-Payload
    if ($Repair) {
        $missing = Join-Path $dir 'Start here.txt'
        if ((Resolve-Path -LiteralPath $missing).Path -ne "$dir\Start here.txt") { throw 'Unexpected test location.' }
        Remove-Item -LiteralPath $missing
        Invoke-VerifiedSetup $exe.FullName 'Repair' $argsForTest
        Test-Payload
        Write-Host 'Same-version repair restored the missing guide.'
    }
    $runtime = Join-Path $dir 'Runtime'
    $env:RG_FFMPEG = Join-Path $runtime 'bin\ffmpeg.exe'
    $env:RG_FFPROBE = Join-Path $runtime 'bin\ffprobe.exe'
    $node = Join-Path $runtime '.tools\node_modules\node\bin\node.exe'
    $cli = Join-Path $runtime 'renderer\cli.ts'
    foreach ($film in 'Breakfast Bell','Across the Room') {
        & $node $cli inspect (Join-Path $runtime "examples\$film.rgfilm") | Out-Null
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
