[CmdletBinding()]
param(
    [ValidateRange(1,65535)][int]$Port = 4173,
    [switch]$Development,
    [switch]$SkipBuild,
    [ValidateSet('typecheck','build','build:pages','test','test:browser','test:cadence','benchmark','benchmark:parts','thumbnails','review:parts','review','verify:gallery','verify:static','verify:films')]
    [string]$Task
)

$ErrorActionPreference = 'Stop'
$originalPath = $env:Path
Push-Location -LiteralPath $PSScriptRoot
try {
    $projectNode = Join-Path $PSScriptRoot '.tools\node_modules\node\bin'
    if (Test-Path -LiteralPath (Join-Path $projectNode 'node.exe')) {
        $env:Path = "$projectNode;$env:Path"
    }
    $major = [int](& node -p "process.versions.node.split('.')[0]")
    if ($major -ne 24 -and $major -lt 26) {
        throw 'Use Node 24 or 26 LTS. The README includes a project-local setup.'
    }
    # A user-level npm installation can coexist with the Node installer.
    # Resolve only the first matching executable in PATH.
    $npmCommand = Get-Command npm.cmd -CommandType Application | Select-Object -First 1
    $npmRoot = Split-Path -Parent $npmCommand.Source
    $npmCli = Join-Path $npmRoot 'node_modules\npm\bin\npm-cli.js'
    function Invoke-WorkshopNpm {
        if (Test-Path -LiteralPath $npmCli) {
            & node $npmCli @args
        } else {
            & npm.cmd @args
        }
        if ($LASTEXITCODE -ne 0) { throw "npm exited with code $LASTEXITCODE" }
    }
    $vite = Join-Path $PSScriptRoot 'node_modules\vite\bin\vite.js'
    if (-not (Test-Path -LiteralPath $vite)) { Invoke-WorkshopNpm ci }
    if ($Task) {
        Invoke-WorkshopNpm run $Task
        return
    }
    if ($Development) {
        & node $vite --host 127.0.0.1 --port $Port --strictPort
    } else {
        $address = "http://127.0.0.1:$Port/"
        if (-not $SkipBuild -or -not (Test-Path -LiteralPath 'dist\index.html')) {
            Invoke-WorkshopNpm run build
        }
        # A previous invocation may already be serving this exact build.
        # Only reuse a server that returns the same production entry page.
        $existing = $null
        try {
            $existing = Invoke-WebRequest -Uri $address -TimeoutSec 2 -UseBasicParsing -MaximumRedirection 0
        } catch { }
        if ($existing -and $existing.StatusCode -eq 200 -and
            ([string]$existing.Content).Trim() -ceq (Get-Content -Raw -LiteralPath 'dist\index.html').Trim()) {
            Write-Host "RG Machines is already running at $address"
            return
        }
        & node $vite preview --host 127.0.0.1 --port $Port --strictPort
    }
    if ($LASTEXITCODE -ne 0) { throw "Vite exited with code $LASTEXITCODE" }
} finally {
    $env:Path = $originalPath
    Pop-Location
}
