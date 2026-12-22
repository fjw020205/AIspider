import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'

test('本机密码框：跳过、去空格、拒绝错位或乱码且不回显', {skip:process.platform!=='win32'},()=>{
  const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-STA','-Command',`
    $ErrorActionPreference='Stop'
    $scriptText=[IO.File]::ReadAllText((Resolve-Path 'desktop/models.ps1'))
    $ast=[scriptblock]::Create($scriptText).Ast
    $func=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Read-ModelKey'},$true)
    if(!$func){throw 'missing input validation'}
    . ([scriptblock]::Create($func.Extent.Text))
    Add-Type -AssemblyName System.Windows.Forms
    $box=New-Object Windows.Forms.TextBox
    foreach($sample in '  sk-demo  ','app-demo','sk-bad key',('sk-'+[char]0xfffd),''){
      $box.Text=$sample
      $key=Read-ModelKey $box 'sk-'
      if($sample -eq '  sk-demo  '){if($key -ne 'sk-demo'){exit 1}}
      elseif(!$sample){if($key -ne ''){exit 2}}
      elseif($null -ne $key){exit 3}
    }
    $box.Text='app-demo'; if((Read-ModelKey $box 'app-') -ne 'app-demo'){exit 4}
  `],{encoding:'utf8',timeout:15000})
  assert.equal(result.status,0,result.stderr)
  assert.equal(result.stdout.trim(),'')
})
