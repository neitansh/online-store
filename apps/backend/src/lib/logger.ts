import { env } from '#/config/env'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const priority: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
}

function enabled(level: LogLevel): boolean {
  return priority[level] >= priority[env.LOG_LEVEL]
}

function write(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  if (!enabled(level)) {
    return
  }

  const line = {
    level,
    time: new Date().toISOString(),
    message,
    ...meta,
  }

  const target = level === 'error' || level === 'warn' ? process.stderr : process.stdout
  target.write(`${JSON.stringify(line)}\n`)
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => write('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => write('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => write('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => write('error', message, meta),
}
