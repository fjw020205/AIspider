import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {validateReleaseConfig,launcherScript,releaseNote,testReport,stageRelease,releaseSteps} from '../tools/release.ts'

const root=fileURLToPath(new URL('..',import.meta.url))

function fixture(extra?:{(dir:string):void}){
  const dir=mkdtempSync(join(tmpdir(),'aispider-release-'))
  mkdirSync(join(dir,'config'),{recursive:true})
  mkdirSync(join(dir,'dist'),{recursive:true})
  mkdirSync(join(dir,'desktop'),{recursive:true})
  mkdirSync(join(dir,'python'),{recursive:true})
  writeFileSync(join(dir,'package.json'),JSON.stringify({name:'aispider-app',version:'1.2.3'}))
  writeFileSync(join(dir,'config','release.json'),JSON.stringify({
    name:'AIspider',version:'1.2.3',entry:'dist/main.mjs',artifact:'AIspider-{version}',
    files:['dist/main.mjs','dist/preload.cjs','dist/ui.js','desktop/index.html','desktop/style.css','python/*.py'],
    runtime:{electron:'node_modules/electron/dist',python:'.venv'}
  }))
  for(const f of ['dist/main.mjs','dist/preload.cjs','dist/ui.js']) writeFileSync(join(dir,f),'// '+f)
  writeFileSync(join(dir,'desktop','index.html'),'<html></html>')
  writeFileSync(join(dir,'desktop','style.css'),'body{}')
  writeFileSync(join(dir,'python','worker.py'),'print(1)')
  extra?.(dir)
  return dir
}

const okChecks=[{name:'Node 单测',command:'npm.cmd test',ok:true,summary:'130 pass'},{name:'构建',command:'npm.cmd run build',ok:true,summary:'退出 0'}]

test('C26-1 发布配置校验拒绝非法版本、越界路径、空清单与入口未登记',()=>{
  const valid=validateReleaseConfig({
    name:'AIspider',version:'1.0.0',entry:'dist/main.mjs',artifact:'AIspider-{version}',
    files:['dist/main.mjs','desktop/index.html'],runtime:{electron:'node_modules/electron/dist',python:'.venv'}
  })
  assert.equal(valid.version,'1.0.0')
  assert.equal(valid.artifact,'AIspider-{version}')
  assert.throws(()=>validateReleaseConfig({name:'AIspider',version:'1.0',entry:'dist/main.mjs',files:['dist/main.mjs']}),/版本号/)
  assert.throws(()=>validateReleaseConfig({name:'AIspider',version:'1.0.0',entry:'dist/main.mjs',files:['dist/main.mjs','../secret']}),/路径/)
  assert.throws(()=>validateReleaseConfig({name:'AIspider',version:'1.0.0',entry:'dist/main.mjs',files:['dist/main.mjs','C:/secret']}),/路径/)
  assert.throws(()=>validateReleaseConfig({name:'AIspider',version:'1.0.0',entry:'dist/main.mjs',files:[]}),/清单/)
  assert.throws(()=>validateReleaseConfig({name:'AIspider',version:'1.0.0',entry:'dist/other.mjs',files:['dist/main.mjs']}),/入口/)
  assert.throws(()=>validateReleaseConfig({name:'AIspider',version:'1.0.0',entry:'dist/main.mjs',files:['dist/main.mjs'],runtime:{python:'../.venv'}}),/路径/)
})

test('C26-2 生成独立启动包，启动器优先包内运行时，复制运行时可选',()=>{
  const dir=fixture(d=>{
    mkdirSync(join(d,'.venv','Scripts'),{recursive:true})
    writeFileSync(join(d,'.venv','Scripts','python.exe'),'stub')
    mkdirSync(join(d,'node_modules','electron','dist'),{recursive:true})
    writeFileSync(join(d,'node_modules','electron','dist','electron.exe'),'stub')
  })
  try{
    const light=stageRelease({root:dir,runtime:'none',checks:okChecks,date:'2026-12-22',summary:'打包交付'})
    assert.equal(light.dir,join(dir,'release','AIspider-1.2.3'))
    for(const f of ['dist/main.mjs','dist/preload.cjs','dist/ui.js','desktop/index.html','desktop/style.css','python/worker.py','config/release.json','AIspider.cmd','RELEASE_NOTE.md','test-report.md']){
      assert.equal(existsSync(join(light.dir,f)),true,f)
    }
    assert.equal(existsSync(join(light.dir,'.venv')),false)
    assert.equal(existsSync(join(light.dir,'electron')),false)
    const cmd=readFileSync(join(light.dir,'AIspider.cmd'),'utf8')
    assert.match(cmd,/electron\\electron\.exe/)
    assert.match(cmd,/AISPIDER_ELECTRON/)
    assert.match(cmd,/缺少 Electron 运行时/)
    assert.match(cmd,/dist\\main\.mjs/)
    assert.doesNotMatch(cmd,/sk-[A-Za-z0-9]{16,}|app-[A-Za-z0-9]{16,}/)
    const note=readFileSync(join(light.dir,'RELEASE_NOTE.md'),'utf8')
    assert.match(note,/1\.2\.3/)
    assert.match(note,/2026-12-22/)
    assert.match(note,/回滚/)
    assert.match(note,/未打 tag|不打 tag/)
    assert.match(note,/GitHub Release 标签 v1\.2\.3/)
    const report=readFileSync(join(light.dir,'test-report.md'),'utf8')
    assert.match(report,/npm\.cmd test/)
    assert.match(report,/看着失败过/)
    assert.match(report,/反向验证/)

    writeFileSync(join(dir,'dist','main.mjs'),'// updated')
    const full=stageRelease({root:dir,runtime:'copy',checks:okChecks,date:'2026-12-22',summary:'打包交付'})
    assert.equal(readFileSync(join(full.dir,'dist','main.mjs'),'utf8'),'// updated')
    assert.equal(existsSync(join(full.dir,'.venv','Scripts','python.exe')),true)
    assert.equal(existsSync(join(full.dir,'electron','electron.exe')),true)
  } finally { rmSync(dir,{recursive:true,force:true}) }
})

test('C26-3 测试报告与版本说明固定字段，检查失败不覆盖旧发布包',()=>{
  const report=testReport({
    version:'1.2.3',date:'2026-12-22',checks:okChecks,
    failuresSeen:'模块缺失先红；条件分支变异先红后绿',
    mutation:'条件分支改坏 → C25-1 失败 → 恢复通过',
    unverified:'真实模型与设备未验证'
  })
  assert.match(report,/# AIspider 测试报告/)
  assert.match(report,/130 pass/)
  assert.match(report,/\| Node 单测 \| `npm\.cmd test` \| 通过 \| 130 pass \|/)
  assert.match(report,/模块缺失先红/)
  assert.match(report,/反向验证/)
  assert.match(report,/真实模型与设备未验证/)
  const note=releaseNote({version:'1.2.3',date:'2026-12-22',summary:'发布配置与巡检',rollback:'删除目录并回退到 1.2.2'})
  assert.match(note,/# AIspider 版本 1\.2\.3/)
  assert.match(note,/删除目录并回退到 1\.2\.2/)

  const dir=fixture()
  try{
    const first=stageRelease({root:dir,runtime:'none',checks:okChecks,date:'2026-12-22',summary:'首版'})
    writeFileSync(join(first.dir,'sentinel.txt'),'keep')
    assert.throws(()=>stageRelease({
      root:dir,runtime:'none',date:'2026-12-22',summary:'失败版',
      checks:[...okChecks,{name:'桌面冒烟',command:'npm.cmd run desktop:smoke',ok:false,summary:'PASS 检查失败'}]
    }),/发布检查未通过：桌面冒烟/)
    assert.equal(readFileSync(join(first.dir,'sentinel.txt'),'utf8'),'keep')
    assert.equal(existsSync(join(first.dir,'RELEASE_NOTE.md')),true)
    assert.match(readFileSync(join(first.dir,'RELEASE_NOTE.md'),'utf8'),/首版/)
  } finally { rmSync(dir,{recursive:true,force:true}) }
})

test('C26-4 巡检脚本读取巡检区并输出三态摘要或失败详情',()=>{
  const dir=mkdtempSync(join(tmpdir(),'aispider-ops-'))
  try{
    const passFile=join(dir,'pass.md')
    writeFileSync(passFile,[
      '# WORK','<!-- ops-check:begin -->',
      '| 检查项 | 怎么查 | 服务没启动时 |','| --- | --- | --- |',
      '| 通过项 | `exit 0` | FAIL |',
      '| 跳过项 | `exit 2` | FAIL |',
      '| 未启动项 | `exit 1` | SKIP |',
      '<!-- ops-check:end -->'
    ].join('\n'))
    const ok=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',join(root,'tools','ops-check.ps1'),'-WorkFile',passFile],{cwd:root,encoding:'utf8'})
    assert.equal(ok.status,0,ok.stdout+ok.stderr)
    assert.match(ok.stdout,/ops-check: PASS 1 \/ SKIP 2/)
    assert.doesNotMatch(ok.stdout,/FAIL \[/)

    const failFile=join(dir,'fail.md')
    writeFileSync(failFile,[
      '<-- ops-check:begin -->'.replace('<--','<!--'),
      '| 检查项 | 怎么查 | 服务没启动时 |','| --- | --- | --- |',
      '| 通过项 | `exit 0` | FAIL |',
      "| 失败项 | `Write-Output 'boom'; exit 1` | FAIL |",
      '<!-- ops-check:end -->'
    ].join('\n'))
    const bad=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',join(root,'tools','ops-check.ps1'),'-WorkFile',failFile],{cwd:root,encoding:'utf8'})
    assert.equal(bad.status,1,bad.stdout+bad.stderr)
    assert.match(bad.stdout,/ops-check: FAIL 1 \/ PASS 1 \/ SKIP 0/)
    assert.match(bad.stdout,/FAIL \[失败项\]/)
    assert.match(bad.stdout,/boom/)

    const emptyFile=join(dir,'empty.md')
    writeFileSync(emptyFile,'# WORK\n没有巡检区\n')
    const missing=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',join(root,'tools','ops-check.ps1'),'-WorkFile',emptyFile],{cwd:root,encoding:'utf8'})
    assert.notEqual(missing.status,0)
    assert.match(missing.stdout+missing.stderr,/巡检/)
  } finally { rmSync(dir,{recursive:true,force:true}) }
})

test('C26-5 真实发布配置与项目清单版本一致且登记文件存在',()=>{
  const raw=JSON.parse(readFileSync(join(root,'config','release.json'),'utf8'))
  const config=validateReleaseConfig(raw)
  const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'))
  assert.equal(pkg.version,config.version)
  for(const pattern of config.files){
    if(pattern.includes('*')) continue
    assert.equal(existsSync(join(root,pattern)),true,pattern)
  }
  const launcher=launcherScript(config)
  assert.match(launcher,/dist\\main\.mjs/)
  assert.doesNotMatch(launcher,/sk-[A-Za-z0-9]{16,}|app-[A-Za-z0-9]{16,}/)
  assert.match(readFileSync(join(root,'README.md'),'utf8'),/npm\.cmd run release|npm run release/)
  assert.match(readFileSync(join(root,'README.md'),'utf8'),/ops:check/)
})

test('C26-6 发布检查先构建再跑单测，跳过冒烟时仍保留构建与单测',()=>{
  assert.deepEqual(releaseSteps(false).map(step=>step.name),['构建','Node 单测','Python 单测','桌面冒烟'])
  assert.deepEqual(releaseSteps(true).map(step=>step.name),['构建','Node 单测','Python 单测'])
  assert.equal(releaseSteps(false)[0].command,'npm.cmd run build')
  assert.equal(releaseSteps(false)[1].command,'npm.cmd test')
})
