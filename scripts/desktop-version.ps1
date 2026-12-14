# The renderer CLI and the website have independent versions.
[CmdletBinding()]
param([string]$Tag)
$ErrorActionPreference = 'Stop'
$manifest = Join-Path $PSScriptRoot '..\desktop\rg-render\Cargo.toml'
$metadata = cargo metadata --format-version 1 --manifest-path $manifest --no-deps --locked
if ($LASTEXITCODE) { throw 'Cannot read desktop metadata.' }
$version = ($metadata | ConvertFrom-Json).packages | Where-Object name -eq 'rg-render' | Select-Object -ExpandProperty version
if ($version -cnotmatch '^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$') {
    throw 'Expected a stable three-part desktop version.'
}
foreach ($component in $version.Split('.')) {
    if ([int]$component -gt 65535) { throw 'Windows version components must fit in 16 bits.' }
}
if ($PSBoundParameters.ContainsKey('Tag') -and $Tag -cne "rg-render-v$version") {
    throw "Tag must match the release version rg-render-v$version."
}
$version
