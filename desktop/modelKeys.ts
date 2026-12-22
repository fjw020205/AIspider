import {mkdirSync,readFileSync,renameSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import type {safeStorage} from 'electron'
import {checkModel} from '../src/dify.ts'

export function modelKeys(root:string,crypto:Pick<typeof safeStorage,'isEncryptionAvailable'|'encryptString'|'decryptString'>,env:NodeJS.ProcessEnv){
  function load(name:string){
    try {
      if(crypto.isEncryptionAvailable()) return crypto.decryptString(readFileSync(join(root,name+'.bin')))
    } catch { /* 其他账号或损坏的密文需要重新输入 */ }
    return ''
  }
  const keys={Dify:env.DIFY_API_KEY?.trim()||load('Dify'),DeepSeek:env.DEEPSEEK_API_KEY?.trim()||load('DeepSeek')}
  return {
    key:(name:'Dify'|'DeepSeek')=>keys[name],
    status:()=>({Dify:!!keys.Dify,DeepSeek:!!keys.DeepSeek}),
    async check(name:string){
      if(name!=='Dify' && name!=='DeepSeek') throw Error('未知服务')
      const key=keys[name]
      return checkModel(name,key,()=>{
        const tmp=join(root,randomUUID()+'.tmp')
        try {
          if(!crypto.isEncryptionAvailable()) return '未保存：系统加密不可用'
          const encrypted=crypto.encryptString(key)
          mkdirSync(root,{recursive:true})
          writeFileSync(tmp,encrypted,{flag:'wx'})
          renameSync(tmp,join(root,name+'.bin'))
          return '已加密保存'
        } catch {
          try {rmSync(tmp,{force:true})} catch { /* 临时文件也仅含密文 */ }
          return '未保存：请检查本地加密或目录权限'
        }
      })
    }
  }
}
