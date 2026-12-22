#Requires -Version 5.1
param([switch]$NoBuild)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

function Get-WorkbenchProcesses {
  @(Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object {
    $_.ExecutablePath -and $_.ExecutablePath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)
  })
}

$existing = Get-WorkbenchProcesses
if ($existing.Count -gt 0) {
  $main = $existing | Where-Object { $_.CommandLine -notmatch '--type=' } | Select-Object -First 1
  if ($main) { $id = $main.ProcessId } else { $id = $existing[0].ProcessId }
  Write-Host "工作台已在运行：PID $id，未重复启动。"
  exit 0
}

$exe = Join-Path $root 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path -LiteralPath $exe)) {
  Write-Host '缺少 Electron 依赖：请先在项目根执行 npm.cmd ci。'
  exit 1
}
if (-not (Test-Path -LiteralPath (Join-Path $root '.venv\Scripts\python.exe'))) {
  Write-Host '提示：未找到 .venv 运行时，采集与登录态功能需要 Python 依赖。'
}

if (-not $NoBuild) {
  Write-Host '正在构建桌面工作台...'
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) {
    Write-Host '构建失败，未启动工作台。'
    exit 1
  }
}

$entry = Join-Path $root 'dist\main.mjs'
if (-not (Test-Path -LiteralPath $entry)) {
  Write-Host '缺少构建产物 dist\main.mjs，未启动工作台。'
  exit 1
}

try {
  $p = Start-Process -FilePath $exe -ArgumentList ('"' + $entry + '"') -WorkingDirectory $root -PassThru
} catch {
  Write-Host "启动工作台失败：$($_.Exception.Message)"
  exit 1
}
Start-Sleep -Milliseconds 1500
$p.Refresh()
if ($p.HasExited) {
  Write-Host "工作台启动后立即退出，退出码 $($p.ExitCode)。"
  exit 1
}

Write-Host "已启动工作台：PID $($p.Id)（窗口稍后出现）。"
Write-Host 'Python 执行器会在开始采集、自动流程或测试连接时按需启动。'
Write-Host '关闭工作台、Python 执行器与专用浏览器：stop.cmd（或 tools\stop.ps1）；仅保留专用浏览器用 stop.cmd -KeepBrowser。'
exit 0
