import test from 'node:test'
import assert from 'node:assert/strict'
import {reader} from '../desktop/capture.ts'
import {reviewed} from '../desktop/review.ts'

test('C1 第三种业务只注册即可采集、无客服能力',async()=>{
  const {registry}=await import('../desktop/apps.ts')
  const apps=registry([{id:'sample',label:'样例单据',hint:'选择单据',area:[.1,.2,.9,.8],
    bind:async d=>{await d.call('bind',{target:{title:'样例'}})},sender:()=> '单据'}])
  assert.deepEqual(structuredClone(apps.list()),[{id:'sample',label:'样例单据',hint:'选择单据',area:[.1,.2,.9,.8]}])
  const calls:string[]=[]
  const result=await reader({async call(op,args){
    calls.push(op)
    if(op==='bind') return assert.deepEqual(args?.target,{title:'样例'})
    assert.deepEqual(args?.area,[.1,.2,.9,.8])
    return op==='crop'?'png':[{role:'Text',x:.3,y:.3,text:'样例内容'}]
  }},'sample','auto',()=>{},apps)()
  assert.deepEqual(result.rows,[{sender:'单据',text:'样例内容'}])
  assert.deepEqual(calls,['bind','crop','scan'])
  assert.ok(!apps.get('sample').returnFocus)
  assert.throws(()=>registry([apps.get('sample'),apps.get('sample')]),/重复/)
})
test('D1 同文候选按画面位置区分，标注不跨帧',async()=>{
  const {reviewed}=await import('../desktop/review.ts')
  const read=reader({async call(op){return op==='scan'?[.61,.35].map(y=>({role:'Text',x:.3,y,text:'你好'})):true}},'zhongtong','auto')
  const f=await read()
  assert.equal(f.candidates?.length,2)
  assert.ok(Math.abs(f.candidates![0].y-.25)<.001)
  assert.deepEqual(reviewed(f),[])
  f.candidates![1].side='客服'
  assert.deepEqual(reviewed(f),[{sender:'客服',text:'你好'}])
  assert.deepEqual(reviewed(await read()),[])
})
test('P18 未核对不预演，已排除的行不进入四段输入',async()=>{
  const {preview}=await import('../desktop/review.ts')
  const read=reader({async call(op){return op==='scan'?['菜单','请报单号'].map((text,i)=>({role:'Text',x:.3,y:.3+i*.1,text})):true}},'zhongtong','uia')
  const f=await read()
  f.candidates![1].side='客服'
  assert.equal(preview(f),'请先核对全部候选')
  f.candidates![0].side='非对话'
  assert.equal(preview(f),'目标：查询配送进度\n订单号：700000000016\n客服最新消息：请报单号\n最近对话记录：\n客服：请报单号')
  assert.match(preview({...f,candidates:[],rows:[]}),/开场示例：请问我的快递到哪里了？/)
  assert.equal(preview(await read()),'请先核对全部候选')
})
test('U3 仅中通工作台请求气泡正文',async()=>{
  for(const name of ['zhongtong','notepad']){
    await reader({async call(op,args){
      if(op==='scan'||op==='ocr'){
        assert.equal(args?.dialogueOnly,name==='zhongtong'?true:undefined)
        return []
      }
      return true
    }},name,'auto')()
  }
})
test('I3 仅中通图片识别请求排除菜单',async()=>{
  for(const name of ['zhongtong','notepad']){
    const request=reader({async call(op,args){
      if(op==='ocr'){
        assert.equal(args?.excludeSuggestions,name==='zhongtong'?true:undefined)
        return []
      }
      return true
    }},name,'ocr')
    assert.deepEqual((await request()).rows,[])
  }
})
const bubble={role:'Text',x:.35,y:.4,text:'你好',hint:'客服',bubbleId:'1'}
test('A23 同一编号方向冲突转人工，连续读取不报新增',async()=>{
  let rows=[bubble]
  const read=reader({async call(op){return op==='scan'?rows:true}},'zhongtong','auto')
  await read()
  const other={...bubble,bubbleId:'2'}
  rows=[other,{...other,hint:'我方'}]
  await read()
  const f=await read()
  assert.equal(f.rows[0].sender,'未知')
  assert.ok(f.rows.every(r=>!r.fresh))
  assert.deepEqual(reviewed(f),[])
})
test('B23 首帧 OCR 后历史不报新增，双方同文及菜单分离，新客服气泡只报一次',async()=>{
  let rows:typeof bubble[]=[]
  const read=reader({async call(op){return op==='scan'?rows:op==='ocr'?[{text:'你好',role:'OCR',x:.3,y:.4}]:true}},'zhongtong','auto')
  assert.equal((await read()).method,'UIA → 本地 OCR')
  const menu={...bubble,suggestion:true,bubbleId:'菜单'}
  rows=[bubble,menu,{...bubble,hint:'我方',bubbleId:'2'}]
  assert.deepEqual((await read()).rows.map(r=>r.sender),['客服','我方'])
  assert.ok((await read()).rows.every(r=>!r.fresh))
  rows.push({...bubble,bubbleId:'3'})
  for(const expected of [[],['客服'],[]]) assert.deepEqual((await read()).rows.filter(r=>r.fresh).map(r=>r.sender),expected)
})
test('J2 同卡多行合并，提示不自动核对',async()=>{
  const read=reader({async call(op,args){return op==='scan'?[bubble,{...bubble,y:.41,text:'第二行'},{...bubble,bubbleId:'2'}]:true}},'zhongtong','uia')
  const f=await read()
  assert.deepEqual(f.rows.map(r=>r.text),['你好\n第二行','你好'])
  assert.equal(f.candidates?.length,2)
  assert.equal(f.rows[0].sender,'客服')
  assert.deepEqual(reviewed(f),[])
})
test('J3 首帧基线，断帧和内容变化重计，同文新编号只提示一次',async()=>{
  const next={...bubble,bubbleId:'2'}
  let rows=[bubble]
  const read=reader({async call(op){return op==='scan'?rows:true}},'zhongtong','uia')
  for(const [frame,count] of [[[bubble],0],[[bubble],0],[[bubble,next],0],[[],0],[[next],0],[[{...next,text:'变'}],0],[[next],0],[[next],1],[[next],0]] as const){
    rows=[...frame]
    assert.equal((await read()).rows.filter(r=>r.fresh).length,count)
  }
})
test('K1 跨界卡片仅供核对，不提示新增',async()=>{
  const driver={async call(op:string){
    if(op==='scan') return [{...bubble,clipped:true}]
    if(op==='ocr') return [{role:'OCR',text:'残句',x:.4,y:.23}]
    return true
  }}
  const f=await reader(driver,'zhongtong','auto')()
  assert.equal(f.method,'UIA → 本地 OCR')
  assert.deepEqual(f.rows,[{sender:'未知',text:'残句'}])
  assert.deepEqual(reviewed(f),[])
  const manual=await reader(driver,'zhongtong','uia')()
  assert.match(manual.method,/截断/)
  assert.equal(manual.rows[0].sender,'未知')
})
test('K2 时间占位不阻止回退',async()=>{
  const f=await reader({async call(op){
    if(op==='scan')return [{role:'Text',text:'19:42:13',x:.5,y:.4}]
    if(op==='ocr')return [{role:'OCR',text:'你好',x:.32,y:.5}]
    return true
  }},'zhongtong','auto')()
  assert.deepEqual(f.rows,[{sender:'未知',text:'你好'}])
})
test('K3 两路都空转人工',async()=>{
  const logs:string[]=[]
  const f=await reader({async call(op){return ['scan','ocr'].includes(op)?[]:true}},'zhongtong','auto',s=>logs.push(s))()
  assert.match(logs.join(' '),/人工核对/)
  assert.deepEqual(f.rows,[])
})
test('G2 同文只排除菜单，不推断方向',async()=>{
  const row={role:'Text',x:.3,y:.35,text:'你好'}
  const f=await reader({async call(op){return op==='scan'?[{...row,suggestion:true},{...row,y:.61}]:true}},'zhongtong','auto')()
  assert.equal(f.candidates?.length,1)
  assert.ok(Math.abs(f.candidates![0].y-.75)<.001)
  assert.deepEqual(f.rows,[{text:'你好',sender:'未知'}])
  assert.equal(f.candidates![0].side,'')
})
test('G3 只有菜单不回灌，手动 OCR 仍待核对',async()=>{
  const logs:string[]=[]
  const driver={async call(op:string){
    if(op==='scan') return [{role:'Text',x:.3,y:.35,text:'你好',suggestion:true}]
    if(op==='ocr') return [{role:'OCR',x:.3,y:.35,text:'你好'}]
    return true
  }}
  const f=await reader(driver,'zhongtong','auto',s=>logs.push(s))()
  assert.match(logs.join(' '),/已排除 1 条推荐菜单/)
  assert.deepEqual(f.rows,[])
  assert.equal(f.method,'UIA')
  const manual=await reader(driver,'zhongtong','ocr')()
  assert.equal(manual.candidates![0].side,'')
  assert.equal(manual.rows[0].sender,'未知')
})
test('C2 不允许继承属性或未注册目标触发设备',()=>{
  for(const name of ['constructor','__proto__','sample']) assert.throws(()=>reader({async call(){assert.fail()}},name,'auto'),/未知目标/)
})

test('定时只绑定一次，限定中通域名、区域与只读动作',async()=>{
  const calls:string[]=[]
  const read=reader({async call(op,args:any){
    calls.push(op)
    if(op==='focus') return true
    if(op==='bind') return assert.equal(args.target.host,'kf.zto.com')
    assert.deepEqual(args.area,[.2,.22,.97,.74])
    if(op==='crop') return 'png'
    if(op==='scan') return [{role:'Text',x:.8,y:.6,text:'乙'},{role:'Text',x:.3,y:.3,text:'甲'}]
    assert.fail(op)
  }},'zhongtong','auto')
  assert.deepEqual((await read()).rows,[{text:'甲',sender:'未知'},{text:'乙',sender:'未知'}])
  await read()
  assert.deepEqual(calls,['focus','bind','crop','scan','crop','scan'])
})
for(const found of [false,true]) test(found?'V2 复查命中直接采集':'V1 独立复验未命中不进入官网',async()=>{
  const calls:string[]=[]
  const read=reader({async call(op,args:any){
    calls.push(op)
    if(op==='focus'){
      assert.equal(args.target.host,'kf.zto.com')
      return found && calls.length===2
    }
    if(op==='scan') return []
    if(op==='bind'||op==='crop') return true
    assert.fail(op)
  }},'zhongtong','uia')
  if(found) await read()
  else await assert.rejects(read,/未定位到已有客服/)
  assert.deepEqual(calls,found?['focus','focus','bind','crop','scan']:['focus','focus'])
})
test('工作台无客服时只点一次官网入口，不调用模型',async t=>{
  t.mock.method(globalThis,'fetch',()=>assert.fail('不允许联网调用模型'))
  const calls:string[]=[]
  const read=reader({async call(op,args:any){
    calls.push(op)
    if(op==='focus') return calls.includes('open') && args.target.host==='www.zto.com' && args.path==='/'
    if(op==='open') assert.equal(args.url,'https://www.zto.com/')
    if(op==='click') assert.equal(args.rule.text,'在线客服')
    if(op==='scan') return []
    return true
  }},'zhongtong','uia',undefined,undefined,'start')
  assert.deepEqual((await read()).rows,[])
  assert.deepEqual(calls,['focus','focus','focus','focus','open','focus','bind','find','click','bind','crop','scan'])
})
test('歧义或停止后不读取、不点击',async()=>{
  for(const reason of ['多个客服窗口','执行器忙或已停止']){
    const read=reader({async call(op){if(op==='focus') throw Error(reason); assert.fail(op)}},'zhongtong','auto')
    await assert.rejects(read(),new RegExp(reason))
  }
})
test('UIA 空结果降级本地 OCR，标记转换到截图坐标',async()=>{
  const driver={async call(op:string){return op==='scan'?[]:op==='ocr'?[{role:'OCR',x:.5,y:.545,text:'样本'}]:'png'}}
  const frame=await reader(driver,'notepad','auto')()
  assert.equal(frame.rows[0].sender,'正文')
  assert.ok(Math.abs(frame.marks[0].y-.5)<.001)
  assert.equal((await reader(driver,'notepad','uia')()).rows.length,0)
})
test('非法目标与策略拒绝，前台变化不重试',async()=>{
  const driver={async call(op:string){if(op==='crop') throw Error('前台变化')}}
  assert.throws(()=>reader(driver,'open' as never,'auto'))
  assert.throws(()=>reader(driver,'notepad','vision' as never))
  await assert.rejects(reader(driver,'notepad','ocr')(),/前台变化/)
})
