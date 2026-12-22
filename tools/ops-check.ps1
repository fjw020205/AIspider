param([string]$WorkFile = '')

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
if (-not $WorkFile) { $WorkFile = Join-Path $root 'WORK.md' }
if (-not (Test-Path -LiteralPath $WorkFile)) {
  Write-Output "ops-check: 错误：工作文件不存在：$WorkFile"
  exit 1
}

$text = Get-Content -Raw -Encoding UTF8 -LiteralPath $WorkFile
$match = [regex]::Match($text, '(?s)<!--\s*ops-check:begin\s*-->(.*?)<!--\s*ops-check:end\s*-->')
if (-not $match.Success) {
  Write-Output 'ops-check: 错误：未找到巡检区（ops-check:begin / ops-check:end）'
  exit 1
}

$rows = @()
foreach ($line in ($match.Groups[1].Value -split "`r?`n")) {
  $trim = $line.Trim()
  if (-not $trim.StartsWith('|')) { continue }
  $cells = $trim.Trim('|') -split '\|'
  if ($cells.Count -lt 2) { continue }
  $name = $cells[0].Trim()
  if (-not $name -or $name -eq '检查项' -or $name -match '^---+$') { continue }
  $command = $cells[1].Trim().Trim('`').Trim()
  $whenDown = if ($cells.Count -ge 3) { $cells[2].Trim() } else { 'FAIL' }
  if (-not $command) { continue }
  $rows += [pscustomobject]@{ Name = $name; Command = $command; WhenDown = $whenDown }
}
if ($rows.Count -eq 0) {
  Write-Output 'ops-check: 错误：巡检区没有可执行的检查项'
  exit 1
}

$pass = 0; $fail = 0; $skip = 0
$failures = @()
foreach ($row in $rows) {
  $encoded = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($row.Command))
  $output = (& powershell.exe -NoProfile -EncodedCommand $encoded 2>&1 | Out-String)
  $code = $LASTEXITCODE
  if ($null -eq $code) { $code = 0 }
  $state = 'FAIL'
  if ($code -eq 0) { $state = 'PASS' }
  elseif ($code -eq 2) { $state = 'SKIP' }
  elseif ($row.WhenDown -match '^SKIP$') { $state = 'SKIP' }
  if ($state -eq 'PASS') { $pass++ }
  elseif ($state -eq 'SKIP') { $skip++ }
  else {
    $fail++
    $detail = ($output -replace '\s+$', '').Trim()
    if ($detail) { $failures += "FAIL [$($row.Name)] $detail" } else { $failures += "FAIL [$($row.Name)] 命令退出码 $code" }
  }
}

if ($fail -eq 0) {
  Write-Output "ops-check: PASS $pass / SKIP $skip"
  exit 0
}
Write-Output "ops-check: FAIL $fail / PASS $pass / SKIP $skip"
foreach ($f in $failures) { Write-Output $f }
exit 1
