import fs from 'node:fs'
import path from 'node:path'
import { LOG_DIR } from '../config.js'

const LOG_FILE = path.join(LOG_DIR, 'server.log')
const MAX_BYTES = 5 * 1024 * 1024

/**
 * 运行日志。
 *
 * 以前这些信息直接打在窗口里：一屏都是连接、错误、清理，真正要紧的那几行
 * （地址、证书还剩几天）反而被刷走了。现在窗口只留一块启动牌，
 * 其余按行追加到 data/logs/server.log，需要时再翻。
 *
 * 写日志永远不能影响服务本身：任何异常都吞掉。
 */
export function logEvent(message) {
  const line = `${new Date().toISOString()}  ${message}\n`

  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })

    // 超过上限就轮转一份旧的：日志是给"最近出了什么事"用的，不是长期存档
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > MAX_BYTES) {
      fs.renameSync(LOG_FILE, `${LOG_FILE}.1`)
    }

    fs.appendFileSync(LOG_FILE, line, 'utf8')
  } catch {
    // 磁盘满、权限不对……都不该让请求失败
  }
}

/** 启动牌：只打这一次，之后窗口应该安静下来 */
export function printBanner(lines) {
  console.log('')
  for (const line of lines) console.log(line)
  console.log('')
}
