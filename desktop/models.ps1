$ErrorActionPreference = 'Stop'
function Read-ModelKey($box, $prefix) {
  $value = $box.Text.Trim()
  if (!$value) { return '' }
  if (!$value.StartsWith($prefix, [StringComparison]::Ordinal) -or $value.Substring($prefix.Length) -cnotmatch '^[A-Za-z0-9_-]+$') { return $null }
  return $value
}
Set-Location -LiteralPath (Split-Path $PSScriptRoot)
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
$form = New-Object Windows.Forms.Form
$form.Text = 'AIspider · 本次启动的模型密钥'
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.ClientSize = [Drawing.Size]::new(470,238)
$form.AutoScaleMode = 'Dpi'
$boxes = @()
foreach ($label in 'DeepSeek 官方密钥（sk-）','Dify 工作流密钥（app-）') {
  $y = 15 + 65 * $boxes.Count
  $title = [Windows.Forms.Label]@{Text=$label;Left=18;Top=$y;AutoSize=$true}
  $box = [Windows.Forms.TextBox]@{Left=18;Top=($y+23);Width=430;UseSystemPasswordChar=$true}
  $form.Controls.AddRange(@($title,$box))
  $boxes += $box
}
$hint = [Windows.Forms.Label]@{Text='留空沿用已有配置。检测成功后在本项目加密保存。';Left=18;Top=148;AutoSize=$true}
$ok = [Windows.Forms.Button]@{Text='启动工作台';Left=235;Top=188;Width=110;Height=32}
$cancel = [Windows.Forms.Button]@{Text='取消';Left=358;Top=188;Width=90;Height=32;DialogResult='Cancel'}
$form.Controls.AddRange(@($hint,$ok,$cancel))
$form.AcceptButton=$ok
$form.CancelButton=$cancel
$ok.Add_Click({
  $deep=Read-ModelKey $boxes[0] 'sk-'
  $dify=Read-ModelKey $boxes[1] 'app-'
  if ($null -eq $deep -or $null -eq $dify) {
    $service=if ($null -eq $deep) {'DeepSeek'} else {'Dify'}
    $hint.ForeColor='Firebrick'
    $hint.Text="$service 格式不符，请核对前缀，去掉引号、空格或其他文字。"
    return
  }
  if ($deep) { $env:DEEPSEEK_API_KEY=$deep }
  if ($dify) { $env:DIFY_API_KEY=$dify }
  $form.DialogResult='OK'
})
try {
  if ($form.ShowDialog() -ne 'OK') { return }
  $env:DIFY_BASE_URL = 'https://api.dify.ai/v1'
  $env:DIFY_APP_TYPE = 'workflow'
  $env:DEEPSEEK_BASE_URL = 'https://api.deepseek.com'
  $env:DEEPSEEK_MODEL = 'deepseek-flash'
  $exe = (Resolve-Path '.\node_modules\electron\dist\electron.exe').Path
  if ($env:DIFY_API_KEY -or $env:DEEPSEEK_API_KEY) {
    $windows = @(Get-Process electron -ErrorAction SilentlyContinue | Where-Object {
      $_.Path -eq $exe -and $_.MainWindowTitle -eq 'AIspider · 采集工作台'
    })
    if ($windows.Count) {
      $answer = [Windows.Forms.MessageBox]::Show('换密钥需要重启工作台，会停止当前任务并清空临时结果。是否继续？','AIspider','YesNo','Warning','Button2')
      if ($answer -ne 'Yes') { return }
      foreach ($window in $windows) {
        if (!$window.HasExited -and (!$window.CloseMainWindow() -or !$window.WaitForExit(8000))) {
          [Windows.Forms.MessageBox]::Show('工作台尚未退出，新密钥未应用。请手动关闭后重试。') | Out-Null
          return
        }
      }
    }
  }
  Start-Process -FilePath $exe -ArgumentList 'dist/main.mjs' -WorkingDirectory $PWD.Path
} finally {
  $form.Dispose()
  $env:DIFY_API_KEY = $null
  $env:DEEPSEEK_API_KEY = $null
}
