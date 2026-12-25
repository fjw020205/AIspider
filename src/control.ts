export type ControlState = 'run' | 'paused' | 'stopped' | 'manual'

export function createControl(log: (message: string) => void = console.log) {
  let state: ControlState = 'run'
  const waiters: (() => void)[] = []
  const flush = () => {
    while (waiters.length) waiters.shift()!()
  }
  let attached: NodeJS.ReadStream | undefined
  let listener: ((chunk: string) => void) | undefined
  const control = {
    state: () => state,
    pause() {
      if (state === 'run') {
        state = 'paused'
        log('已暂停，按 p 继续，s 停止，m 人工接管')
      }
    },
    resume() {
      if (state === 'paused') {
        state = 'run'
        log('已继续自动发送')
        flush()
      }
    },
    stop() {
      state = 'stopped'
      flush()
    },
    takeover() {
      state = 'manual'
      flush()
    },
    async checkpoint() {
      while (state === 'paused') await new Promise<void>(resolve => waiters.push(resolve))
      if (state === 'stopped') throw Error('用户已停止自动发送')
      if (state === 'manual') throw Error('已切换人工接管，停止自动发送')
    },
    attach(stream: NodeJS.ReadStream) {
      attached = stream
      listener = chunk => {
        for (const key of String(chunk).toLowerCase()) {
          if (key === 'p') state === 'paused' ? control.resume() : control.pause()
          else if (key === 's' || key === '\u0003') control.stop()
          else if (key === 'm') control.takeover()
        }
      }
      stream.setEncoding('utf8')
      stream.resume()
      stream.setRawMode?.(true)
      stream.on('data', listener)
      log('控制已启用：p 暂停/继续，s 停止，m 人工接管')
    },
    detach() {
      const stream = attached
      const handler = listener
      attached = undefined
      listener = undefined
      if (!stream) return
      if (handler) stream.off?.('data', handler)
      stream.setRawMode?.(false)
      stream.pause?.()
    }
  }
  return control
}
