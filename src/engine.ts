export type EngineDriver={call(action:string,args?:Record<string,unknown>):Promise<any>}
export type EngineControl={checkpoint():Promise<void>}
export type EngineOptions={
  control?:EngineControl
  log?:(message:string)=>void
  now?:()=>number
  sleep?:(ms:number)=>Promise<void>
}
export type LocateOptions={
  mode?:'bind'|'focus'
  waiting?:boolean
  timeoutMs?:number
  pollMs?:number
  retry?:(error:unknown)=>boolean
}
export type RecognizedItem={role:string,text:string,x:number,y:number,[key:string]:unknown}
export type RecognizeOptions<T=RecognizedItem>={
  area:readonly number[]
  method?:'auto'|'uia'|'ocr'
  accept?:(item:T)=>boolean
  extra?:Record<string,unknown>
}
export type VerifyStep=(result:any)=>boolean|Promise<boolean>
export type ClickOptions={
  area?:readonly number[]
  rule:Record<string,unknown>
  expectedDraft?:string
  adaptive?:boolean
  verify:VerifyStep
  verifyFailure?:string
  label?:string
}
export type InputOptions={
  area?:readonly number[]
  rule:Record<string,unknown>
  text:string
  adaptive?:boolean
  verify:VerifyStep
  verifyFailure?:string
  label?:string
}
export type WaitOptions={timeoutMs?:number,pollMs?:number,timeoutMessage?:string}

const validArea=(area:unknown):area is readonly number[]=>
  Array.isArray(area)&&area.length===4&&area.every(value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1)

const validNumber=(value:number,min:number)=>
  typeof value==='number'&&Number.isFinite(value)&&value>=min

const isItem=(value:unknown):value is RecognizedItem=>
  !!value&&typeof value==='object'&&typeof (value as Record<string,unknown>).text==='string'

export function createEngine(driver:EngineDriver,options:EngineOptions={}){
  const now=options.now??Date.now
  const sleep=options.sleep??((ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)))
  const log=options.log??(()=>{})
  const checkpoint=async()=>{await options.control?.checkpoint()}

  async function locate(target:Record<string,unknown>,opts:LocateOptions={}){
    if(!target||typeof target!=='object'||Array.isArray(target)||!Object.keys(target).length) throw Error('窗口定位目标无效')
    const mode=opts.mode??'bind'
    if(mode!=='bind'&&mode!=='focus') throw Error('窗口定位模式无效')
    const timeoutMs=opts.timeoutMs??(mode==='focus'?15000:0)
    const pollMs=opts.pollMs??300
    if(!validNumber(timeoutMs,0)) throw Error('窗口定位超时时间无效')
    if(!validNumber(pollMs,0)) throw Error('窗口定位轮询间隔无效')
    const deadline=now()+timeoutMs
    let attempts=0
    let lastError:unknown
    while(true){
      if(attempts>0&&now()>=deadline){
        if(lastError) throw lastError
        throw Error('等待目标窗口超时，停止且不重复操作')
      }
      await checkpoint()
      attempts++
      const args:Record<string,unknown>={target}
      if(opts.waiting!==undefined) args.waiting=opts.waiting
      let result:unknown
      try{
        result=await driver.call(mode,args)
      }catch(error){
        if(!opts.retry?.(error)) throw error
        lastError=error
        if(now()>=deadline) throw error
        await sleep(pollMs)
        continue
      }
      if(mode==='focus'&&!result){
        lastError=undefined
        if(now()>=deadline) throw Error('等待目标窗口超时，停止且不重复操作')
        await sleep(pollMs)
        continue
      }
      if(mode==='bind'&&result===false) throw Error('窗口绑定失败，已停止')
      log('窗口定位完成')
      return {mode,attempts}
    }
  }

  async function recognize<T=RecognizedItem>(opts:RecognizeOptions<T>):Promise<T[]>{
    if(!opts||!validArea(opts.area)) throw Error('识别区域无效')
    const method=opts.method??'auto'
    if(method!=='auto'&&method!=='uia'&&method!=='ocr') throw Error('未知识别策略')
    const accept=opts.accept??((item:any)=>typeof item?.text==='string'&&item.text.trim().length>0)
    const area=[...opts.area]
    const rowsOf=(value:unknown):T[]=>{
      if(!Array.isArray(value)) throw Error('识别结果格式无效')
      return value.filter(item=>isItem(item)&&accept(item as T)) as T[]
    }
    const ocrArgs=async()=>{
      const args:Record<string,unknown>={area}
      if(opts.extra?.adaptive){
        const layout=await driver.call('layout')
        if(!Array.isArray(layout?.history)||layout.history.length!==4) throw Error('页面布局或缩放不一致，已停止（自适应区域无效）')
        args.area=[...layout.history]
        args.adaptive=true
        args.excludeSuggestions=true
        args.dialogueOnly=true
      }
      return args
    }
    if(method==='ocr'){
      await checkpoint()
      return rowsOf(await driver.call('ocr',await ocrArgs()))
    }
    await checkpoint()
    const scanArgs:Record<string,unknown>={...(opts.extra??{}),area}
    const controls=rowsOf(await driver.call('scan',scanArgs))
    if(method==='uia'||controls.length) return controls
    await checkpoint()
    return rowsOf(await driver.call('ocr',await ocrArgs()))
  }

  async function click(opts:ClickOptions){
    if(!opts||!opts.rule||typeof opts.rule!=='object'||Array.isArray(opts.rule)) throw Error('点击目标无效')
    if(opts.area!==undefined&&!validArea(opts.area)) throw Error('点击区域无效')
    if(typeof opts.verify!=='function') throw Error('点击操作缺少校验')
    const args:Record<string,unknown>={rule:opts.rule}
    if(opts.area!==undefined) args.area=[...opts.area]
    if(opts.expectedDraft!==undefined) args.expectedDraft=opts.expectedDraft
    if(opts.adaptive) args.adaptive=true
    await checkpoint()
    const result=await driver.call('click',args)
    const ok=await opts.verify(result)
    if(!ok) throw Error(opts.verifyFailure??`点击后校验失败${opts.label?`：${opts.label}`:''}`)
    log(opts.label?`已点击并校验：${opts.label}`:'已点击并校验')
    return result
  }

  async function input(opts:InputOptions){
    if(!opts||!opts.rule||typeof opts.rule!=='object'||Array.isArray(opts.rule)) throw Error('输入目标无效')
    if(opts.area!==undefined&&!validArea(opts.area)) throw Error('输入区域无效')
    if(typeof opts.text!=='string'||!opts.text.trim()) throw Error('输入文本不能为空')
    if(typeof opts.verify!=='function') throw Error('输入操作缺少校验')
    const args:Record<string,unknown>={rule:opts.rule,text:opts.text}
    if(opts.area!==undefined) args.area=[...opts.area]
    if(opts.adaptive) args.adaptive=true
    await checkpoint()
    const result=await driver.call('type',args)
    const ok=await opts.verify(result)
    if(!ok) throw Error(opts.verifyFailure??`输入后校验失败${opts.label?`：${opts.label}`:''}`)
    log(opts.label?`已输入并校验：${opts.label}`:'已输入并校验')
    return result
  }

  async function waitFor<T>(read:()=>T|Promise<T>,accept:(value:T)=>boolean|Promise<boolean>,opts:WaitOptions={}){
    if(typeof read!=='function'||typeof accept!=='function') throw Error('等待条件无效')
    const timeoutMs=opts.timeoutMs??10000
    const pollMs=opts.pollMs??900
    if(!validNumber(timeoutMs,0)) throw Error('等待超时时间无效')
    if(!validNumber(pollMs,0)) throw Error('等待轮询间隔无效')
    const deadline=now()+timeoutMs
    let checked=0
    while(true){
      if(checked>0&&now()>=deadline) throw Error(opts.timeoutMessage??'等待结果超时，停止且不重复操作')
      await checkpoint()
      const value=await read()
      checked++
      if(await accept(value)) return value
      if(now()>=deadline) throw Error(opts.timeoutMessage??'等待结果超时，停止且不重复操作')
      await sleep(pollMs)
    }
  }

  async function verify<T>(value:T,accept:(value:T)=>boolean|Promise<boolean>,message='校验失败，停止且不重复操作'){
    if(typeof accept!=='function') throw Error('校验规则无效')
    if(!await accept(value)) throw Error(message)
    return value
  }

  return {locate,recognize,click,input,waitFor,verify}
}
