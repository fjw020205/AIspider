import type {TaskRecord,TaskResult,TaskRow} from './taskStore.ts'

export type MonitorSnapshot = {phase: string, steps: string[], rows: TaskRow[], result?: TaskResult, state: string}

export function latestMonitor(list: TaskRecord[], target: string): MonitorSnapshot | undefined {
  const record = list
    .filter(item => (!item.target || item.target === target) && (!!item.result || !!item.phase || item.steps.length > 0 || item.rows.length > 0))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]
  if (!record) return undefined
  const status = record.result?.status ?? ''
  const state = record.status === 'stopped' || status === 'stopped' ? '已停止'
    : record.status === 'done' || status === 'done' ? '流程完成'
    : record.status === 'manual' || status === 'manual' ? '待人工接管'
    : record.status === 'error' ? '流程失败'
    : '待命'
  return {
    phase: record.phase ?? '',
    steps: record.steps.slice(),
    rows: record.rows.map(row => ({...row})),
    result: record.result ? {...record.result, sent: record.result.sent.slice()} : undefined,
    state
  }
}
