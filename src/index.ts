import {worker} from './worker.ts'
import {load} from './targets.ts'
import {defaultModelLog,setModelLog} from './modelLog.ts'
import {setTimeout as wait} from 'node:timers/promises'

const [name='zhongtong',mode,...flags]=process.argv.slice(2)
setModelLog(defaultModelLog())
const driver=worker()
process.once('SIGINT',()=>{driver.close(); process.exit(130)})
try {
  const target=await load(name)
  await driver.call('ping')
  const action=mode ?? target.defaultMode ?? 'read'
  if(action!==target.launchMode){
    console.error('请在 5 秒内将目标窗口切到前台，Ctrl+C 停止')
    await wait(5000)
  }
  await target.run(driver,action,flags)
} catch(e){
  console.error(e instanceof Error?e.message:'任务失败')
  process.exitCode=1
} finally { driver.close() }
