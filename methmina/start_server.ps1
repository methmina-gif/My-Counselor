param([int]$Port=8080)

Set-Location $PSScriptRoot
$env:PORT = "$Port"

$nodePath = $null
try {
    $nodePath = (Get-Command node -ErrorAction Stop).Source
} catch {
    $defaultNodePath = 'C:\Program Files\nodejs\node.exe'
    if (Test-Path $defaultNodePath) {
        $nodePath = $defaultNodePath
    } else {
        throw "Node.js was not found. Install Node.js or update start_server.ps1 with the correct node.exe path."
    }
}

Write-Host "Starting My Counselor local server supervisor on http://localhost:$Port..."
Write-Host "Press Ctrl+C to stop the server."

while ($true) {
    try {
        & $nodePath "$PSScriptRoot\serve.js"
        $exitCode = $LASTEXITCODE
        Write-Host "Server exited with code $exitCode. Restarting in 2 seconds..." -ForegroundColor DarkYellow
    } catch {
        Write-Host "Server encountered a critical error: $($_.Exception.Message)" -ForegroundColor DarkYellow
    }
    Start-Sleep -Seconds 2
}

