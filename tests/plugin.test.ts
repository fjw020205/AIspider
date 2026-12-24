import test from 'node:test'
import assert from 'node:assert/strict'
import {reader} from '../desktop/capture.ts'

test('C24-1 新增流程业务注册配置与流程即可调度，列表不泄露函数',async()=>{
  const {registry,runBusinessFlow}=await import('../desktop/apps.ts')
  const calls:{driver:unknown,options:unknown}[]=[]
  const loginCalls:unknown[]=[]
  const result={status:'done',reason:'已完成',phase:'判断结束',sent:['已处理'],transferAttempts:0,transferConfirmed:false,modelCalls:0,issue:undefined,guide:''}
  const apps=registry([{
    id:'ticket',label:'工单助手',hint:'选择工单',area:[.1,.2,.9,.8],
    capture:{bubbles:true,dialogueOnly:true,excludeSuggestions:true,filterSuggestions:true,mergeBubbles:true},
    flow:{
      order:true,goalLabel:'处理目标',goalPlaceholder:'例如：催单',
      orderLabel:'工单号（可选）',orderPlaceholder:'仅相关任务填写',
      confirmLabel:'我已核对当前工单页面',confirmError:'请先核对当前工单页面，再继续历史任务',preview:false,
      run:async(driver,options)=>{calls.push({driver,options}); return result as never}
    },
    async bind(){},sender:()=> '客户',
    clearLogin:async driver=>{loginCalls.push(driver); return true}
  }])
  const listed=structuredClone(apps.list())
  assert.deepEqual(listed,[{
    id:'ticket',label:'工单助手',hint:'选择工单',area:[.1,.2,.9,.8],
    capture:{bubbles:true,dialogueOnly:true,excludeSuggestions:true,filterSuggestions:true,mergeBubbles:true},
    flow:{
      order:true,goalLabel:'处理目标',goalPlaceholder:'例如：催单',
      orderLabel:'工单号（可选）',orderPlaceholder:'仅相关任务填写',
      confirmLabel:'我已核对当前工单页面',confirmError:'请先核对当前工单页面，再继续历史任务',preview:false
    },
    loginReset:true
  }])
  const entry=apps.get('ticket')
  assert.equal(typeof entry.flow?.run,'function')
  const driver={async call(){return true}}
  const options={goal:'催单',order:'',method:'auto' as const,maxTurns:3,timeoutMs:30000}
  assert.equal(await entry.flow!.run(driver,options),result)
  assert.equal(calls[0].driver,driver)
  assert.equal(calls[0].options,options)
  assert.equal(await runBusinessFlow(driver,'ticket',options,apps),result)
  assert.equal(calls[1].driver,driver)
  const noFlow=registry([{id:'plain',label:'普通单据',hint:'选择单据',area:[.1,.2,.9,.8],async bind(){},sender:()=> '正文'}])
  assert.equal(await runBusinessFlow(driver,'plain',options,noFlow).catch(error=>String(error)),'Error: 该业务不支持自动流程')
  assert.equal(await entry.clearLogin!(driver),true)
  assert.equal(loginCalls[0],driver)
  assert.throws(()=>apps.get('missing'),/未知目标/)
  assert.throws(()=>registry([entry,entry]),/重复/)
})

test('C24-1 内置业务以插件描述声明能力，函数不随列表外泄',async()=>{
  const {apps}=await import('../desktop/apps.ts')
  const z=apps.get('zhongtong'),n=apps.get('notepad')
  assert.equal(typeof z.flow?.run,'function')
  assert.equal(typeof z.clearLogin,'function')
  assert.deepEqual(z.capture,{bubbles:true,dialogueOnly:true,excludeSuggestions:true,filterSuggestions:true,mergeBubbles:true})
  assert.deepEqual(z.actArea,[.2,.74,.98,1])
  assert.deepEqual(n.actArea,[0,0,1,1])
  const bound:any[]=[]
  await n.bind({async call(op:string,args:any){bound.push({op,args})}})
  assert.deepEqual(bound,[{op:'bind',args:{target:{title:'记事本|Notepad',className:'Notepad',dirtyMark:true}}}])
  assert.equal(n.flow,undefined)
  assert.equal(n.clearLogin,undefined)
  const listed=structuredClone(apps.list())
  const zl=listed.find(item=>item.id==='zhongtong')!,nl=listed.find(item=>item.id==='notepad')!
  assert.equal(Object.hasOwn(zl.flow!,'run'),false)
  assert.equal(zl.flow?.goalLabel,'咨询目标')
  assert.equal(zl.flow?.order,true)
  assert.equal(zl.flow?.preview,true)
  assert.equal(zl.loginReset,true)
  assert.equal(Object.hasOwn(zl,'bind')||Object.hasOwn(zl,'sender')||Object.hasOwn(zl,'clearLogin')||Object.hasOwn(zl,'actArea'),false)
  assert.equal(Object.hasOwn(nl,'flow'),false)
  assert.equal(Object.hasOwn(nl,'capture'),false)
  assert.equal(Object.hasOwn(nl,'loginReset'),false)
})

test('C24-3 采集能力由插件配置驱动，非中通业务可复用气泡读取',async()=>{
  const {registry}=await import('../desktop/apps.ts')
  const apps=registry([{
    id:'ticket',label:'工单助手',hint:'选择工单',area:[.1,.2,.9,.8],
    capture:{bubbles:true,dialogueOnly:true,excludeSuggestions:true,filterSuggestions:true,mergeBubbles:true},
    async bind(){},sender:item=>item.hint??'未知'
  },{
    id:'plain',label:'普通单据',hint:'选择单据',area:[.1,.2,.9,.8],
    async bind(){},sender:()=> '正文'
  }])
  let scanArgs:any,ocrArgs:any
  const rows=[
    {role:'Text',x:.3,y:.35,text:'菜单',suggestion:true},
    {role:'Text',x:.3,y:.4,text:'你好',hint:'客服',bubbleId:'1'},
    {role:'Text',x:.3,y:.41,text:'在吗',hint:'客服',bubbleId:'1'}
  ]
  const driver={async call(op:string,args?:any){
    if(op==='scan'){scanArgs=args; return rows}
    if(op==='ocr'){ocrArgs=args; return [{role:'OCR',x:.3,y:.4,text:'兜底'}]}
    if(op==='crop') return 'png'
    if(op==='bind') return true
    assert.fail(op)
  }}
  const logs:string[]=[]
  const frame=await reader(driver,'ticket','auto',s=>logs.push(s),apps)()
  assert.ok(frame)
  assert.deepEqual(scanArgs,{area:[.1,.2,.9,.8],bubbles:true,dialogueOnly:true})
  assert.deepEqual(frame.rows,[{text:'你好\n在吗',sender:'客服',fresh:false}])
  assert.ok(logs.some(s=>s.includes('已排除 1 条推荐菜单')))
  const ocrLogs:string[]=[]
  const ocrFrame=await reader(driver,'ticket','ocr',s=>ocrLogs.push(s),apps)()
  assert.deepEqual(ocrArgs,{area:[.1,.2,.9,.8],excludeSuggestions:true,dialogueOnly:true})
  assert.deepEqual(ocrFrame.rows,[{text:'兜底',sender:'未知'}])
  assert.ok(ocrLogs.some(s=>s.includes('请人工核对')))
  scanArgs=undefined;ocrArgs=undefined
  const plain=await reader(driver,'plain','auto',()=>{},apps)()
  assert.deepEqual(scanArgs,{area:[.1,.2,.9,.8]})
  assert.deepEqual(plain.rows,rows.slice().sort((a,b)=>a.y-b.y).map(row=>({text:row.text,sender:'正文'})))
  assert.equal(ocrArgs,undefined)
})

test('C24-4 未声明登录清理与预演能力的插件不暴露对应开关',async()=>{
  const {registry}=await import('../desktop/apps.ts')
  const apps=registry([{
    id:'plain',label:'普通单据',hint:'选择单据',area:[.1,.2,.9,.8],
    async bind(){},sender:()=> '正文'
  }])
  const [listed]=structuredClone(apps.list())
  assert.equal(listed.loginReset,undefined)
  assert.equal(listed.flow,undefined)
  assert.equal(apps.get('plain').clearLogin,undefined)
})
