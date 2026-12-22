#Requires -Version 5.1
param([switch]$IncludeBrowser,[switch]$KeepBrowser)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$all = @(Get-CimInstance Win32_Process)
$electron = @($all | Where-Object {
  $_.Name -eq 'electron.exe' -and $_.ExecutablePath -and
  $_.ExecutablePath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)
})
$worker = @($all | Where-Object {
  $_.Name -in @('python.exe', 'pythonw.exe') -and $_.ExecutablePath -and
  $_.ExecutablePath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -and
  $_.CommandLine -match 'python[\\/]worker\.py'
})
$closeBrowser = $IncludeBrowser -or -not $KeepBrowser
$browser = @()
if ($closeBrowser) {
  $profile = Join-Path $env:LOCALAPPDATA 'AIspider\zhongtong\browser'
  $browser = @($all | Where-Object {
    $_.Name -in @('msedge.exe', 'chrome.exe') -and $_.CommandLine -and
    $_.CommandLine -match '--user-data-dir=' -and
    $_.CommandLine.IndexOf($profile, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
  })
}

if ($electron.Count -eq 0 -and $worker.Count -eq 0 -and $browser.Count -eq 0) {
  Write-Host '没有正在运行的 AIspider 进程。'
  exit 0
}

function Close-WindowThenWait($ids, $seconds) {
  foreach ($id in $ids) {
    $gp = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($gp -and $gp.MainWindowHandle -ne 0) {
      try { [void]$gp.CloseMainWindow() } catch {}
    }
  }
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    $alive = @($ids | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
    if ($alive.Count -eq 0) { return }
    Start-Sleep -Milliseconds 200
  }
}

$electronMain = @($electron | Where-Object { $_.CommandLine -notmatch '--type=' } | ForEach-Object { $_.ProcessId })
if ($electronMain.Count -gt 0) { Close-WindowThenWait $electronMain 5 }

$force = @()
foreach ($p in @($electron + $worker)) {
  if (Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue) { $force += $p.ProcessId }
}
if ($browser.Count -gt 0) {
  $browserMain = @($browser | Where-Object { $_.CommandLine -notmatch '--type=' } | ForEach-Object { $_.ProcessId })
  $browserIds = @($browser | ForEach-Object { $_.ProcessId })
  if ($browserMain.Count -gt 0) { Close-WindowThenWait $browserMain 3 }
  foreach ($id in $browserIds) {
    if (Get-Process -Id $id -ErrorAction SilentlyContinue) { $force += $id }
  }
}
foreach ($id in ($force | Select-Object -Unique)) {
  Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Milliseconds 300

$left = @()
foreach ($p in @($electron + $worker + $browser)) {
  if (Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue) { $left += $p.ProcessId }
}
if ($left.Count -gt 0) {
  Write-Host "仍有进程未能关闭：$($left -join ', ')"
  exit 1
}

$stopped = "已关闭：工作台 $($electron.Count) 个进程、Python 执行器 $($worker.Count) 个进程"
if ($closeBrowser) { $stopped += "、专用浏览器 $($browser.Count) 个进程" } else { $stopped += '（按 -KeepBrowser 保留专用浏览器）' }
Write-Host $stopped
exit 0
