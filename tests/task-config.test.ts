import test from 'node:test'
import assert from 'node:assert/strict'
import {TASK_CONFIG_KEY,parseTaskConfig} from '../src/taskConfig.ts'

test('C67-1 空值、坏 JSON、非对象返回空配置',()=>{
  assert.equal(TASK_CONFIG_KEY,'aispider.taskConfig.v1')
  assert.deepEqual(parseTaskConfig(null,['zhongtong','notepad']),{})
  assert.deepEqual(parseTaskConfig('',['zhongtong']),{})
  assert.deepEqual(parseTaskConfig('{bad',['zhongtong']),{})
  assert.deepEqual(parseTaskConfig('[]',['zhongtong']),{})
  assert.deepEqual(parseTaskConfig('"text"',['zhongtong']),{})
})

test('C67-2 合法配置完整恢复',()=>{
  const raw=JSON.stringify({target:'notepad',strategy:'uia',goal:'查询网点电话',order:'ZT123456',turns:'12',timeout:'90'})
  assert.deepEqual(parseTaskConfig(raw,['zhongtong','notepad']),{target:'notepad',strategy:'uia',goal:'查询网点电话',order:'ZT123456',turns:'12',timeout:'90'})
})

test('C67-3 未知业务与非法字段逐项丢弃，不影响其它字段',()=>{
  const raw=JSON.stringify({target:'removed-business',strategy:'vision',goal:'目标',order:123,turns:'51',timeout:'4'})
  assert.deepEqual(parseTaskConfig(raw,['zhongtong','notepad']),{goal:'目标'})
  const raw2=JSON.stringify({target:'zhongtong',strategy:'ocr',turns:'0',timeout:'301'})
  assert.deepEqual(parseTaskConfig(raw2,['zhongtong']),{target:'zhongtong',strategy:'ocr'})
  const raw3=JSON.stringify({target:'zhongtong',turns:' 8 ',timeout:' 60 '})
  assert.deepEqual(parseTaskConfig(raw3,['zhongtong']),{target:'zhongtong',turns:'8',timeout:'60'})
})

test('C67-4 轮次与超时边界值 1/50 与 5/300 接受',()=>{
  const raw=JSON.stringify({target:'zhongtong',turns:'1',timeout:'5'})
  assert.deepEqual(parseTaskConfig(raw,['zhongtong']),{target:'zhongtong',turns:'1',timeout:'5'})
  const raw2=JSON.stringify({target:'zhongtong',turns:'50',timeout:'300'})
  assert.deepEqual(parseTaskConfig(raw2,['zhongtong']),{target:'zhongtong',turns:'50',timeout:'300'})
})
