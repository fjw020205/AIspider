import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {dirname,join} from 'node:path'
import type {FlowState} from './flow.ts'

export const MAX_TASKS = 20
export const MAX_ROWS = 100

export type TaskStatus = 'running' | 'done' | 'manual' | 'stopped' | 'error' | 'interrupted'
export type TaskMethod = 'auto' | 'uia' | 'ocr'
export type TaskConfig = {goal: string, order: string, method: TaskMethod, maxTurns: number, timeoutMs: number}
export type TaskRow = {side: string, text: string}
export type TaskResult = {
  status: string, reason: string, transferAttempts: number, transferConfirmed: boolean,
  modelCalls: number, sent: string[], issue?: string, guide?: string,
  outcome?: string, evidence?: {lastAgentReply: string, fields: {phone?: string, status?: string, branchEntry?: boolean}, turns: number, sentCount: number}
}
export type TaskRecord = {
  id: string
  startedAt: string
  updatedAt: string
  endedAt?: string
  target?: string
  traceId?: string
  config: TaskConfig
  status: TaskStatus
  phase?: string
  steps: string[]
  rows: TaskRow[]
  checkpoint?: FlowState
  result?: TaskResult
  error?: string
  issue?: string
  guide?: string
  resumedFrom?: string
}

export function defaultTaskStore(env: NodeJS.ProcessEnv = process.env) {
  const custom = env.FLOW_TASK_STORE?.trim()
  if (custom) return custom
  const local = env.LOCALAPPDATA?.trim() || join(homedir(), '.local', 'share')
  return join(local, 'AIspider', 'zhongtong', 'tasks.json')
}

export function createTaskStore(file: string) {
  let warned = false
  const read = (): TaskRecord[] => {
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'))
      if (!Array.isArray(data)) return []
      return data.filter((item): item is TaskRecord =>
        !!item && typeof item === 'object' && typeof item.id === 'string')
    } catch {
      return []
    }
  }
  const write = (list: TaskRecord[]) => {
    try {
      mkdirSync(dirname(file), {recursive: true})
      const temp = file + '.tmp'
      writeFileSync(temp, JSON.stringify(list, null, 2), 'utf8')
      renameSync(temp, file)
      return true
    } catch (error) {
      if (!warned) {
        warned = true
        console.warn(`任务历史写入失败：${error instanceof Error ? error.message : String(error)}`)
      }
      return false
    }
  }
  const list = () => read().sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const save = (record: TaskRecord) => {
    const rest = read().filter(item => item.id !== record.id)
    return write([record, ...rest].slice(0, MAX_TASKS))
  }
  const get = (id: string) => list().find(item => item.id === id)
  const recoverInterrupted = () => {
    let changed = false
    const next = read().map(item => {
      if (item.status !== 'running') return item
      changed = true
      return {...item, status: 'interrupted' as TaskStatus, updatedAt: new Date().toISOString()}
    })
    if (changed) write(next)
    return list()
  }
  const clear = () => {
    if (!read().length) return false
    return write([])
  }
  return {list, save, get, recoverInterrupted, clear}
}
