# Akkhara launcher for PowerShell.
#   .\start.ps1            -> local mode: opens a backend window and a frontend window
#   .\start.ps1 docker     -> Docker mode: docker compose up --build
# Ollama runs on the host in both modes. Override models with env vars, e.g.
#   $env:OLLAMA_CHAT_MODEL = "qwen2.5-coder:7b"; .\start.ps1
param([ValidateSet("local", "docker")][string]$Mode = "local")
$ErrorActionPreference = "Stop"

$ChatModel = if ($env:OLLAMA_CHAT_MODEL) { $env:OLLAMA_CHAT_MODEL } else { "qwen3:8b" }
$EmbedModel = if ($env:OLLAMA_EMBEDDING_MODEL) { $env:OLLAMA_EMBEDDING_MODEL } else { "embeddinggemma" }
$Root = $PSScriptRoot

# 1. Ollama must be running with both models installed (never pulled automatically).
if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
    Write-Host "ollama not found. Start the Ollama app or add it to PATH." -ForegroundColor Red; exit 1
}
$models = (& ollama list 2>$null) -join "`n"
if ($LASTEXITCODE -ne 0) {
    Write-Host "Ollama is not running. Open the Ollama app from the Start menu." -ForegroundColor Red; exit 1
}
foreach ($m in @($ChatModel, $EmbedModel)) {
    if ($models -notmatch "(?m)^$([regex]::Escape($m))[: ]") {
        Write-Host "Model '$m' is not installed. Run: ollama pull $m" -ForegroundColor Red; exit 1
    }
}
Write-Host "Ollama OK: chat=$ChatModel  embedding=$EmbedModel" -ForegroundColor Green

# 2a. Docker mode
if ($Mode -eq "docker") {
    $env:OLLAMA_CHAT_MODEL = $ChatModel
    $env:OLLAMA_EMBEDDING_MODEL = $EmbedModel
    # The frontend image needs a sign-in secret. Kept in this process only (no file); sessions end on the next run
    # unless you put AUTH_SECRET in .env.
    if (-not $env:AUTH_SECRET) {
        $bytes = New-Object byte[] 48; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        $env:AUTH_SECRET = [Convert]::ToBase64String($bytes)
    }
    Set-Location $Root
    docker compose up --build
    exit $LASTEXITCODE
}

# 2b. Local mode: each server gets its own window (close the window or press Ctrl+C to stop it).
$backendCmd = @"
`$env:OLLAMA_CHAT_MODEL = '$ChatModel'; `$env:OLLAMA_EMBEDDING_MODEL = '$EmbedModel'
Set-Location '$Root\backend'
uv sync; if (`$LASTEXITCODE -ne 0) { Read-Host 'uv sync failed. Press Enter'; exit 1 }
uv run alembic upgrade head; if (`$LASTEXITCODE -ne 0) { Read-Host 'Migration failed. Press Enter'; exit 1 }
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
"@
$frontendCmd = @"
Set-Location '$Root\frontend'
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
pnpm install; if (`$LASTEXITCODE -ne 0) { Read-Host 'pnpm install failed. Press Enter'; exit 1 }
pnpm dev
"@

Start-Process powershell -ArgumentList "-NoExit", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", $backendCmd
Start-Process powershell -ArgumentList "-NoExit", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", $frontendCmd

Write-Host ""
Write-Host "Backend and frontend are starting in two new windows."
Write-Host "App:      http://localhost:3000  (first visit: create your account at /register - the first account is the admin)"
Write-Host "API docs: http://localhost:8000/docs"
Write-Host "To stop: press Ctrl+C in each window, or close them."
