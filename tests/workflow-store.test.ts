import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import {createWorkflowStore,defaultWorkflowFile} from '../src/workflowStore.ts'

function setup(t: test.TestContext){
  const root=mkdtempSync(join(tmpdir(),'aispider-workflows-'))
  const file=join(root,'nested','workflows.json')
  mkdirSync(dirname(file),{recursive:true})
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  return {root,file,store:createWorkflowStore(file)}
}

const steps=[{id:'r1',type:'action',op:'read',args:{},saveAs:'text'}] as const

test('默认流程文件位于本机目录并可由环境变量隔离', ()=>{
  assert.equal(defaultWorkflowFile({LOCALAPPDATA:'C:/Users/demo/AppData/Local'} as NodeJS.ProcessEnv),
    join('C:/Users/demo/AppData/Local','AIspider','workflows.json'))
  assert.equal(defaultWorkflowFile({LOCALAPPDATA:'C:/x',AISPIDER_WORKFLOW_FILE:'D:/tmp/wf.json'} as NodeJS.ProcessEnv),
    'D:/tmp/wf.json')
})

test('保存、列出、读取、更新与删除流程', (t)=>{
  const {file,store}=setup(t)
  assert.deepEqual(store.list(),[])
  const saved=store.save(' 查件只读 ',[...steps])
  assert.equal(saved.name,'查件只读')
  assert.deepEqual(store.list().map(item=>item.name),['查件只读'])
  assert.deepEqual(store.get('查件只读').steps,[...steps])
  assert.ok(!Number.isNaN(Date.parse(saved.updatedAt)))
  store.save('查件只读',[...steps,{id:'w1',type:'action',op:'wait',args:{timeoutMs:100}}])
  assert.equal(store.get('查件只读').steps.length,2)
  assert.equal(store.list().length,1)
  assert.equal(store.remove('查件只读'),true)
  assert.deepEqual(store.list(),[])
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),[])
})

test('保存前校验流程与名称，非法输入不落盘', (t)=>{
  const {file,store}=setup(t)
  assert.throws(()=>store.save('',[...steps]),/流程名称需为 1–40 个字符/)
  assert.throws(()=>store.save('x'.repeat(41),[...steps]),/流程名称需为 1–40 个字符/)
  assert.throws(()=>store.save('坏流程',[{id:'x',type:'action',op:'click',args:{}}]),/点击 args.text/)
  assert.throws(()=>store.get('不存在'),/流程不存在/)
  assert.throws(()=>store.remove('不存在'),/流程不存在/)
  assert.deepEqual(store.list(),[])
  assert.throws(()=>readFileSync(file,'utf8'),/ENOENT/)
})

test('流程文件损坏时明确报错而不是静默清空', (t)=>{
  const {file,store}=setup(t)
  writeFileSync(file,'{bad json','utf8')
  assert.throws(()=>store.list(),/流程文件格式无效/)
  writeFileSync(file,JSON.stringify({name:'x'}),'utf8')
  assert.throws(()=>store.list(),/流程文件格式无效/)
  writeFileSync(file,JSON.stringify([{name:'重复',steps:[...steps]},{name:'重复',steps:[...steps]}]),'utf8')
  assert.throws(()=>store.list(),/流程名称重复/)
})

test('最多保存 50 个流程，超出时拒绝且不覆盖已有内容', (t)=>{
  const {store}=setup(t)
  for(let i=0;i<50;i++) store.save(`流程-${i}`,[...steps])
  assert.throws(()=>store.save('流程-50',[...steps]),/最多保存 50 个流程/)
  assert.equal(store.list().length,50)
})
