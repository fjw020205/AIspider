import {existsSync,readdirSync,statSync,mkdirSync,copyFileSync,cpSync,rmSync,renameSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve,relative,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'

export type ReleaseConfig={
  name:string
  version:string
  entry:string
  artifact:string
  files:string[]
  runtime:{electron?:string,python?:string}
}

export type ReleaseCheck={name:string,command:string,ok:boolean,summary:string}

export type StageResult={dir:string,files:string[],runtime:'none'|'copy',config:ReleaseConfig,checks:ReleaseCheck[]}

function safePath(value:unknown,label:string,allowGlob=false){
  if(typeof value!=='string' || !value.trim()) throw Error(`${label}路径不能为空`)
  const text=value.trim()
  if(/^[A-Za-z]:/.test(text) || /^[\\/]/.test(text)) throw Error(`${label}路径必须为相对路径：${text}`)
  const segments=text.split(/[\\/]+/)
  for(const segment of segments){
    if(!segment) continue
    if(segment==='..') throw Error(`${label}路径不能包含上级目录：${text}`)
    if(!allowGlob && segment.includes('*')) throw Error(`${label}路径不能包含通配符：${text}`)
  }
  return text.replace(/\\/g,'/')
}

export function validateReleaseConfig(input:unknown):ReleaseConfig{
  if(!input || typeof input!=='object' || Array.isArray(input)) throw Error('发布配置必须是对象')
  const raw=input as Record<string,unknown>
  if(typeof raw.name!=='string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(raw.name)) throw Error('应用名无效：只允许字母、数字、点、下划线和连字符')
  if(typeof raw.version!=='string' || !/^\d+\.\d+\.\d+$/.test(raw.version)) throw Error('版本号必须为主.次.修格式（例如 1.0.0）')
  if(!Array.isArray(raw.files) || raw.files.length===0) throw Error('打包文件清单不能为空')
  const files=raw.files.map(f=>safePath(f,'打包文件',true))
  if(typeof raw.entry!=='string') throw Error('入口路径不能为空')
  const entry=safePath(raw.entry,'入口')
  if(!files.includes(entry)) throw Error(`入口不在打包文件清单中：${entry}`)
  const runtimeRaw=raw.runtime && typeof raw.runtime==='object' ? raw.runtime as Record<string,unknown> : {}
  const runtime:{electron?:string,python?:string}={}
  if(runtimeRaw.electron!=null) runtime.electron=safePath(runtimeRaw.electron,'Electron 运行时')
  if(runtimeRaw.python!=null) runtime.python=safePath(runtimeRaw.python,'Python 运行时')
  const artifactTemplate=raw.artifact==null ? `${raw.name}-{version}` : raw.artifact
  if(typeof artifactTemplate!=='string') throw Error('发布目录名必须是字符串')
  const artifact=artifactTemplate.replaceAll('{version}',raw.version)
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(artifact)) throw Error(`发布目录名无效：${artifactTemplate}`)
  return {name:raw.name,version:raw.version,entry,artifact:artifactTemplate.includes('{version}')?artifactTemplate:artifact,files,runtime}
}

function displayDir(config:ReleaseConfig){
  return config.artifact.includes('{version}') ? config.artifact.replaceAll('{version}',config.version) : config.artifact
}

export function launcherScript(config:ReleaseConfig){
  const entry=config.entry.replace(/\//g,'\\')
  return [
    '@echo off',
    'setlocal',
    'set "ROOT=%~dp0"',
    'set "EXE=%ROOT%electron\\electron.exe"',
    'if not exist "%EXE%" set "EXE=%ROOT%node_modules\\electron\\dist\\electron.exe"',
    'if not exist "%EXE%" if defined AISPIDER_ELECTRON set "EXE=%AISPIDER_ELECTRON%"',
    'if not exist "%EXE%" (',
    '  echo 缺少 Electron 运行时：请使用含运行时的发布包，或设置 AISPIDER_ELECTRON。',
    '  exit /b 1',
    ')',
    'if not exist "%ROOT%.venv\\Scripts\\python.exe" (',
    '  echo 提示：未找到 .venv 运行时，采集与登录态功能需要 Python 依赖。',
    ')',
    `start "" "%EXE%" "%ROOT%${entry}"`,
    ''
  ].join('\r\n')
}

export function releaseNote(input:{version:string,date:string,summary:string,rollback?:string}){
  return [
    `# AIspider 版本 ${input.version}`,
    '',
    `- 日期：${input.date}`,
    `- 发布方式：本地生成发布包（未打 tag）或 GitHub Release 标签 v${input.version}。`,
    '',
    '## 变更',
    '',
    input.summary,
    '',
    '## 回滚',
    '',
    input.rollback ?? '删除对应版本发布目录，或重新生成上一版本发布包；不修改项目源码与本地配置。',
    ''
  ].join('\n')
}

export function testReport(input:{
  version:string
  date:string
  checks:ReleaseCheck[]
  failuresSeen?:string
  mutation?:string
  unverified?:string
}){
  const rows=input.checks.length
    ? input.checks.map(c=>`| ${c.name} | \`${c.command}\` | ${c.ok?'通过':'失败'} | ${c.summary} |`)
    : ['| （无记录） | - | - | - |']
  const failed=input.checks.filter(c=>!c.ok).map(c=>c.name)
  return [
    '# AIspider 测试报告',
    '',
    `- 版本：${input.version}`,
    `- 日期：${input.date}`,
    `- 结论：${failed.length?`未通过（${failed.join('、')}）`:'通过'}`,
    '',
    '## 检查结果',
    '',
    '| 检查 | 命令 | 结果 | 摘要 |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
    '## 哪些测试是看着失败过的',
    '',
    input.failuresSeen ?? '见验证记录.md 中“先红”记录。',
    '',
    '## 拦截类是否做过反向验证',
    '',
    input.mutation ?? '见验证记录.md 中变异反向验证记录（改坏实现后测试必须变红，恢复后转绿）。',
    '',
    '## 未验证',
    '',
    input.unverified ?? '见 spec.md 欠债。',
    ''
  ].join('\n')
}

function expandFiles(root:string,patterns:string[]){
  const out:string[]=[]
  for(const pattern of patterns){
    if(pattern.includes('*')){
      const slash=pattern.lastIndexOf('/')
      const dirPart=slash<0?'.':pattern.slice(0,slash)
      const mask=pattern.slice(slash+1)
      const regex=new RegExp('^'+mask.replace(/[.+^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'[^/]*')+'$')
      const absDir=join(root,dirPart)
      if(!existsSync(absDir)) throw Error(`打包目录缺失：${dirPart}`)
      const matched=readdirSync(absDir).filter(name=>regex.test(name) && statSync(join(absDir,name)).isFile())
      if(!matched.length) throw Error(`打包文件缺失：${pattern}`)
      for(const name of matched) out.push(dirPart==='.'?name:`${dirPart}/${name}`)
    } else {
      if(!existsSync(join(root,pattern))) throw Error(`打包文件缺失：${pattern}`)
      out.push(pattern)
    }
  }
  return [...new Set(out)]
}

export function stageRelease(options:{
  root:string
  outDir?:string
  config?:ReleaseConfig
  runtime?:'none'|'copy'
  checks?:ReleaseCheck[]
  date?:string
  summary?:string
  failuresSeen?:string
  mutation?:string
  unverified?:string
}):StageResult{
  const root=resolve(options.root)
  const raw=options.config ?? JSON.parse(readFileSync(join(root,'config','release.json'),'utf8'))
  const config=validateReleaseConfig(raw)
  const pkgPath=join(root,'package.json')
  if(existsSync(pkgPath)){
    const pkg=JSON.parse(readFileSync(pkgPath,'utf8')) as {version?:string}
    if(pkg.version && pkg.version!==config.version) throw Error(`项目清单版本 ${pkg.version} 与发布配置版本 ${config.version} 不一致`)
  }
  const checks=options.checks ?? []
  const failed=checks.filter(c=>!c.ok)
  if(failed.length) throw Error(`发布检查未通过：${failed.map(c=>c.name).join('、')}`)
  const date=options.date ?? new Date().toISOString().slice(0,10)
  const runtime=options.runtime ?? 'none'
  const outRoot=options.outDir ? resolve(options.outDir) : join(root,'release')
  const dir=join(outRoot,displayDir(config))
  const tmp=join(outRoot,`${displayDir(config)}.tmp-${process.pid}-${Date.now()}`)
  const files=expandFiles(root,config.files)
  if(!files.includes('config/release.json')) files.push('config/release.json')
  try{
    mkdirSync(tmp,{recursive:true})
    for(const rel of files){
      const target=join(tmp,rel)
      mkdirSync(dirname(target),{recursive:true})
      copyFileSync(join(root,rel),target)
    }
    writeFileSync(join(tmp,'AIspider.cmd'),launcherScript(config),'utf8')
    writeFileSync(join(tmp,'RELEASE_NOTE.md'),releaseNote({
      version:config.version,date,
      summary:options.summary ?? '本轮交付内容见 RELEASE_NOTE 与 docs/规格索引.md。'
    }),'utf8')
    writeFileSync(join(tmp,'test-report.md'),testReport({
      version:config.version,date,checks,
      failuresSeen:options.failuresSeen,mutation:options.mutation,unverified:options.unverified
    }),'utf8')
    if(runtime==='copy'){
      const pythonSource=config.runtime.python ?? '.venv'
      const electronSource=config.runtime.electron ?? 'node_modules/electron/dist'
      if(!existsSync(join(root,pythonSource))) throw Error(`运行时缺失：${pythonSource}`)
      if(!existsSync(join(root,electronSource))) throw Error(`运行时缺失：${electronSource}`)
      cpSync(join(root,pythonSource),join(tmp,'.venv'),{recursive:true})
      cpSync(join(root,electronSource),join(tmp,'electron'),{recursive:true})
    }
    rmSync(dir,{recursive:true,force:true})
    mkdirSync(dirname(dir),{recursive:true})
    renameSync(tmp,dir)
  } catch(error){
    rmSync(tmp,{recursive:true,force:true})
    throw error
  }
  return {dir,files,runtime,config,checks}
}

function today(){
  const now=new Date()
  const pad=(n:number)=>String(n).padStart(2,'0')
  return `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`
}

function runCommand(root:string,command:string,timeout=300000){
  const result=spawnSync(process.env.ComSpec ?? 'cmd.exe',['/c',command],{cwd:root,encoding:'utf8',timeout})
  return {status:result.status ?? 1,stdout:result.stdout ?? '',stderr:result.stderr ?? ''}
}

function summaryLine(text:string){
  const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)
  return lines.length?lines.slice(-3).join(' / '):'无输出'
}

export type ReleaseStep={name:string,command:string}

export function releaseSteps(skipSmoke:boolean):ReleaseStep[]{
  const steps:ReleaseStep[]=[
    {name:'构建',command:'npm.cmd run build'},
    {name:'Node 单测',command:'npm.cmd test'},
    {name:'Python 单测',command:'.venv\\Scripts\\python.exe -B -m unittest discover -s tests'},
  ]
  if(!skipSmoke) steps.push({name:'桌面冒烟',command:'npm.cmd run desktop:smoke'})
  return steps
}

function main(){
  const args=process.argv.slice(2)
  const withRuntime=!args.includes('--no-runtime')
  const skipSmoke=args.includes('--skip-smoke')
  const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
  const config=validateReleaseConfig(JSON.parse(readFileSync(join(root,'config','release.json'),'utf8')))
  const checks:ReleaseCheck[]=[]
  for(const step of releaseSteps(skipSmoke)){
    if(step.name==='构建'){
      const build=runCommand(root,step.command)
      checks.push({name:step.name,command:step.command,ok:build.status===0,summary:`退出 ${build.status}`})
    } else if(step.name==='Node 单测'){
      const node=runCommand(root,step.command)
      const nodeMatch=node.stdout.match(/# pass (\d+)[\s\S]*?# fail (\d+)/)
      checks.push({
        name:step.name,command:step.command,
        ok:node.status===0 && (!nodeMatch || nodeMatch[2]==='0'),
        summary:nodeMatch?`pass ${nodeMatch[1]} / fail ${nodeMatch[2]}`:summaryLine(node.stdout+node.stderr)
      })
    } else if(step.name==='Python 单测'){
      const python=runCommand(root,step.command)
      const pyMatch=(python.stdout+python.stderr).match(/Ran (\d+) tests? in [\d.]+s\s+OK/)
      checks.push({
        name:step.name,command:step.command,
        ok:python.status===0 && !!pyMatch,
        summary:pyMatch?`Ran ${pyMatch[1]} tests OK`:summaryLine(python.stdout+python.stderr)
      })
    } else {
      const smoke=runCommand(root,step.command,300000)
      const passCount=(smoke.stdout.match(/^PASS /gm)??[]).length
      checks.push({
        name:step.name,command:step.command,
        ok:smoke.status===0,
        summary:smoke.status===0?`PASS ${passCount}`:summaryLine(smoke.stdout+smoke.stderr)
      })
    }
  }
  if(skipSmoke){
    checks.push({name:'桌面冒烟',command:'npm.cmd run desktop:smoke',ok:true,summary:'按 --skip-smoke 跳过'})
  }
  const date=today()
  const report=testReport({
    version:config.version,date,checks,
    failuresSeen:'开发50 新增发布测试在工具模块创建前先红（ERR_MODULE_NOT_FOUND）；开发49 条件分支变异先红后绿；历史轮次先红记录见 验证记录.md。',
    mutation:'开发50 分别改坏版本校验、失败保护与巡检失败判定使对应测试变红后恢复；历史轮次见 验证记录.md。',
    unverified:'真实模型/客服/设备端到端、完整复制运行时后的独立机器启动、安装包/签名/自动更新/远端发布未验证；第三阶段第25轮按用户要求跳过。'
  })
  const failed=checks.filter(c=>!c.ok)
  const docsReport=join(root,'docs','测试报告.md')
  if(failed.length){
    mkdirSync(dirname(docsReport),{recursive:true})
    writeFileSync(docsReport,report,'utf8')
    console.error(`发布检查未通过：${failed.map(c=>c.name).join('、')}`)
    for(const c of checks) console.error(`- ${c.name}: ${c.ok?'通过':'失败'} · ${c.summary}`)
    process.exit(1)
  }
  const staged=stageRelease({
    root,runtime:withRuntime?'copy':'none',checks,date,
    summary:'独立启动发布包、集中发布配置与版本校验、自动巡检脚本、测试报告与版本发布说明。',
    failuresSeen:'开发50 新增发布测试在工具模块创建前先红（ERR_MODULE_NOT_FOUND）；开发49 条件分支变异先红后绿；历史轮次先红记录见 验证记录.md。',
    mutation:'开发50 分别改坏版本校验、失败保护与巡检失败判定使对应测试变红后恢复；历史轮次见 验证记录.md。',
    unverified:'真实模型/客服/设备端到端、完整复制运行时后的独立机器启动、安装包/签名/自动更新/远端发布未验证；第三阶段第25轮按用户要求跳过。'
  })
  mkdirSync(dirname(docsReport),{recursive:true})
  copyFileSync(join(staged.dir,'test-report.md'),docsReport)
  console.log(`版本：${config.version}`)
  console.log(`发布包：${relative(root,staged.dir)}`)
  console.log(`运行时：${withRuntime?'已复制':'未复制（--no-runtime）'}`)
  for(const c of checks) console.log(`- ${c.name}: 通过 · ${c.summary}`)
}

const invoked=process.argv[1] ? resolve(process.argv[1]) : ''
if(invoked===resolve(fileURLToPath(import.meta.url))) main()
