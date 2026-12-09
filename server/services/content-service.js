import path from 'node:path'
import { CONTENT_KINDS, KIND_LABELS, KIND_REQUIRED_FIELDS } from '../lib/content-kinds.js'
import { badRequest, notFound } from '../lib/http-error.js'
import { createId } from '../lib/ids.js'
import { parseMaterial } from '../parsers/material-parser.js'
import { getDb } from '../repositories/db.js'
import {
  findContent,
  insertContent,
  markContentDeleted,
  removeContent,
  restoreContent as restoreContentRecord,
  updateContent,
} from '../repositories/contents.js'
import {
  cleanupUploadedFiles,
  humanFileSize,
  removeStoredFile,
  toAbsolutePath,
  toCoverUrl,
  toStoredPath,
} from '../storage/local-storage.js'
import { requestJsonCompletion } from './llm-service.js'

const TITLE_MAX = 80
const SUMMARY_MAX = 300
const CATEGORY_MAX = 30
const BODY_MAX = 20000

/** 表单字段清洗：统一转成字符串并去首尾空白 */
function readText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** 复选框在 multipart 里是字符串 "true" / "false"，这里统一成布尔值 */
function readBoolean(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value === 'boolean') return value
  return value === 'true' || value === '1' || value === 'on'
}

/** 标签支持“逗号/中文逗号/空格”混合输入，去重后最多保留 8 个 */
function readTags(value) {
  const raw = Array.isArray(value) ? value.join(',') : readText(value)
  if (!raw) return []
  const unique = new Set()
  for (const part of raw.split(/[,，、\s]+/)) {
    const tag = part.trim()
    if (tag) unique.add(tag.slice(0, 20))
  }
  return [...unique].slice(0, 8)
}

function validateLink(value, label) {
  const link = readText(value)
  if (!link) return ''
  // 只接受站内绝对路径或 http(s) 链接，避免 javascript: 之类的伪协议
  if (link.startsWith('/')) return link
  if (/^https?:\/\//i.test(link)) return link
  throw badRequest(`${label}必须以 http://、https:// 或 / 开头`)
}

/** 把表单字段校验成可入库的结构；缺必填时抛出 400 */
function normalizeInput(body) {
  const kind = readText(body.kind) || 'other'
  if (!CONTENT_KINDS.includes(kind)) {
    throw badRequest(`未知的内容类型：${kind}`)
  }

  const title = readText(body.title)
  const summary = readText(body.summary)

  if (!title) throw badRequest('标题不能为空')
  if (title.length > TITLE_MAX) throw badRequest(`标题不能超过 ${TITLE_MAX} 个字`)
  if (!summary) throw badRequest('简介不能为空，卡片和搜索结果都要用它')
  if (summary.length > SUMMARY_MAX) throw badRequest(`简介不能超过 ${SUMMARY_MAX} 个字`)

  const bodyText = readText(body.body ?? '')
  if (bodyText.length > BODY_MAX) {
    throw badRequest(`正文不能超过 ${BODY_MAX} 个字（当前 ${bodyText.length} 字）`)
  }

  const category = readText(body.category).slice(0, CATEGORY_MAX)
  const requiredFields = KIND_REQUIRED_FIELDS[kind] ?? []
  if (requiredFields.includes('category') && !category) {
    throw badRequest(`${KIND_LABELS[kind]}必须选择分类`)
  }

  return {
    kind,
    kindLabel: KIND_LABELS[kind],
    title,
    summary,
    category,
    tags: readTags(body.tags),
    body: bodyText,
    jumpUrl: validateLink(body.jumpUrl, '跳转链接'),
    published: readBoolean(body.published, true),
    pinned: readBoolean(body.pinned, false),
  }
}

/** 从 multer 的 files 里取出某字段的文件 */
function pickFile(files, field) {
  return files?.[field]?.[0] ?? null
}

/** 对外输出：把内部字段转成前端直接可用的形状 */
export function toPublicContent(record, { includeBody = true } = {}) {
  const item = {
    id: record.id,
    kind: record.kind,
    kindLabel: KIND_LABELS[record.kind] ?? '其他',
    title: record.title,
    summary: record.summary,
    category: record.category ?? '',
    tags: record.tags ?? [],
    coverUrl: toCoverUrl(record.coverPath),
    jumpUrl: record.jumpUrl ?? '',
    downloadUrl: record.filePath ? `/api/download/${record.id}` : '',
    fileName: record.fileName ?? '',
    fileSize: record.fileSize ?? 0,
    fileSizeText: humanFileSize(record.fileSize ?? 0),
    published: Boolean(record.published),
    pinned: Boolean(record.pinned),
    publishedAt: record.publishedAt ?? record.createdAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    deletedAt: record.deletedAt ?? '',
  }

  // 列表不需要全文：现在只有几条，等写到两百条时列表接口会把正文一起背出来。
  // 详情页单独请求 /api/contents/:id，正文在那里拿。
  if (includeBody) item.body = record.body ?? ''

  return item
}

/** 新建内容：先校验，再落库；任何一步失败都清掉刚上传的文件 */
export async function createContent(body, files) {
  const input = normalizeInput(body)
  const now = new Date().toISOString()
  const cover = pickFile(files, 'cover')
  const attachment = pickFile(files, 'file')

  const record = {
    id: createId('content'),
    ...input,
    coverPath: cover ? toStoredPath(cover.path) : '',
    filePath: attachment ? toStoredPath(attachment.path) : '',
    fileName: attachment ? attachment.originalname : '',
    fileSize: attachment ? attachment.size : 0,
    publishedAt: input.published ? now : '',
    createdAt: now,
    updatedAt: now,
  }

  try {
    await insertContent(record)
  } catch (error) {
    await cleanupUploadedFiles([cover, attachment].filter(Boolean))
    throw error
  }

  return record
}

/** 编辑内容：没传新文件时保留旧文件；勾选移除才真正删除 */
export async function reviseContent(id, body, files) {
  const existing = findContent(id)
  if (!existing || existing.deletedAt) {
    await cleanupUploadedFiles([pickFile(files, 'cover'), pickFile(files, 'file')].filter(Boolean))
    throw notFound('要编辑的内容不存在（可能在回收站里）')
  }

  const input = normalizeInput(body)
  const now = new Date().toISOString()
  const newCover = pickFile(files, 'cover')
  const newAttachment = pickFile(files, 'file')
  const removeCover = readBoolean(body.removeCover, false)
  const removeFile = readBoolean(body.removeFile, false)

  const patch = {
    ...input,
    updatedAt: now,
  }

  if (newCover) patch.coverPath = toStoredPath(newCover.path)
  else if (removeCover) patch.coverPath = ''

  if (newAttachment) {
    patch.filePath = toStoredPath(newAttachment.path)
    patch.fileName = newAttachment.originalname
    patch.fileSize = newAttachment.size
  } else if (removeFile) {
    patch.filePath = ''
    patch.fileName = ''
    patch.fileSize = 0
  }

  // 首次上架时补发布时间；下架不清空，方便重新上架后保持顺序
  if (!existing.publishedAt && input.published) patch.publishedAt = now

  try {
    const updated = await updateContent(id, patch)
    if (!updated) throw notFound('要编辑的内容不存在')

    // 旧文件在新记录写成功后删除，避免中途失败导致文件丢失
    if (patch.coverPath !== undefined && existing.coverPath && existing.coverPath !== patch.coverPath) {
      await removeStoredFile(existing.coverPath)
    }
    if (patch.filePath !== undefined && existing.filePath && existing.filePath !== patch.filePath) {
      await removeStoredFile(existing.filePath)
    }

    return updated
  } catch (error) {
    await cleanupUploadedFiles([newCover, newAttachment].filter(Boolean))
    throw error
  }
}

/**
 * 删除内容：先放进回收站（保留记录与文件），需要彻底删除时再调 purgeContent。
 * 这样误删可以恢复，也不会因为一次手滑丢掉上传的附件。
 */
export async function destroyContent(id) {
  const removed = await markContentDeleted(id)
  if (!removed) throw notFound('要删除的内容不存在')
  return removed
}

/** 从回收站恢复：保持下架状态，避免未经确认就重新出现在公开页面 */
export async function restoreContent(id) {
  const restored = await restoreContentRecord(id)
  if (!restored) throw notFound('要恢复的内容不存在')
  return restored
}

/** 彻底删除：记录连文件一起清掉，不可恢复 */
export async function purgeContent(id) {
  const existing = findContent(id)
  if (!existing) throw notFound('要删除的内容不存在')

  const removed = await removeContent(id)
  if (!removed) throw notFound('要删除的内容不存在')

  await removeStoredFile(removed.coverPath)
  await removeStoredFile(removed.filePath)
  return removed
}

/** 切换上架 / 置顶这类轻量状态 */
export async function patchContentState(id, patch) {
  const existing = findContent(id)
  if (!existing || existing.deletedAt) throw notFound('内容不存在（可能在回收站里）')

  const nextPatch = { ...patch }
  if (nextPatch.published === true && !existing.publishedAt) {
    nextPatch.publishedAt = new Date().toISOString()
  }

  const updated = await updateContent(id, nextPatch)
  if (!updated) throw notFound('内容不存在')
  return updated
}

/* ---------------- AI 起草 ---------------- */

/** 喂给模型的资料正文上限：太长既慢又容易超出预算 */
const DRAFT_TEXT_BUDGET = 12000

/** 能抽出正文的附件类型；其余格式只能按文件名与已填线索来写 */
const READABLE_EXTENSIONS = new Set(['.pdf', '.docx', '.txt', '.md'])

const DRAFT_SYSTEM_PROMPT = `你在帮作者填写一条「内容发布」表单，产物会直接展示给访客。

铁律：
1. 只写资料里能确认的信息，不要编造版本号、功能、时间、作者、奖项、数据。
2. 资料不足时宁可留空，也不要猜。
3. 全部用中文，不要出现「资料」「文件」「根据上传内容」这类元信息。
4. 只输出 JSON，不要解释。

字段要求：
- title：一行标题，具体、不加引号或书名号，不超过 40 字。
- summary：1–2 句话说明「这是什么、能做什么」，不超过 120 字。
- category：优先从给定分类里原样选一个；都不合适就填空字符串。
- tags：2–5 个短词（每个不超过 8 字），不要重复。
- body：按类型写 2–5 句要点（包含什么、怎么用、注意什么）；资料不足就留空。

输出 JSON：
{"title":"","summary":"","category":"","tags":[""],"body":""}`

/** 把模型返回的字段收敛成表单能直接用的形状 */
function normalizeDraft(raw, categories) {
  const text = (value, limit) =>
    typeof value === 'string' ? value.trim().slice(0, limit) : ''

  const rawCategory = text(raw?.category, CATEGORY_MAX)
  // 只接受设置里已有的分类，避免生成一个访客筛选条里不存在的分类
  const category = categories.includes(rawCategory) ? rawCategory : ''

  const tags = []
  if (Array.isArray(raw?.tags)) {
    for (const item of raw.tags) {
      if (typeof item !== 'string') continue
      const tag = item.trim().slice(0, 20)
      if (tag && !tags.includes(tag)) tags.push(tag)
      if (tags.length >= 8) break
    }
  }

  return {
    title: text(raw?.title, TITLE_MAX),
    summary: text(raw?.summary, SUMMARY_MAX),
    category,
    tags,
    body: text(raw?.body, BODY_MAX),
  }
}

/**
 * 让模型根据附件正文起草表单字段。
 *
 * 为什么必须走后端：浏览器解析不了 PDF/DOCX，只有服务端能把文件变成文字。
 * 上传的临时文件用完立即删除，避免留下孤儿文件。
 */
export async function generateContentDraft({ body, files }) {
  const kind = readText(body?.kind) || 'other'
  if (!CONTENT_KINDS.includes(kind)) throw badRequest(`未知的内容类型：${kind}`)

  const clues = {
    title: readText(body?.title).slice(0, TITLE_MAX),
    summary: readText(body?.summary).slice(0, SUMMARY_MAX),
    category: readText(body?.category).slice(0, CATEGORY_MAX),
    tags: readTags(body?.tags),
  }

  const uploaded = files?.file?.[0] ?? null
  const uploadedFiles = Object.values(files ?? {}).flat()
  const existingId = readText(body?.contentId)

  // 源文件优先用本次上传的；编辑态没重传文件时，退回已保存的附件
  let sourcePath = ''
  let sourceName = ''
  if (uploaded) {
    sourcePath = uploaded.path
    sourceName = uploaded.originalname
  } else if (existingId) {
    const existing = findContent(existingId)
    if (existing?.filePath) {
      try {
        sourcePath = toAbsolutePath(existing.filePath)
        sourceName = existing.fileName || ''
      } catch {
        sourcePath = ''
      }
    }
  }

  try {
    const hasClue =
      Boolean(clues.title || clues.summary || clues.category) || clues.tags.length > 0
    if (!sourcePath && !hasClue) {
      throw badRequest('先选择要上传的文件，或至少填一个标题/简介，AI 才有依据可写')
    }

    let materialText = ''
    let note = ''

    if (sourcePath) {
      const ext = path.extname(sourceName || sourcePath).toLowerCase()
      if (!READABLE_EXTENSIONS.has(ext)) {
        note = `${ext || '这个'} 格式读不出正文，只能按文件名和你已填的信息来写，请核对后再用`
      } else {
        try {
          const parsed = await parseMaterial(sourcePath)
          materialText = String(parsed?.text ?? '').trim().slice(0, DRAFT_TEXT_BUDGET)
          if (!materialText) {
            note = '文件里没有提取到文字，只能按文件名和你已填的信息来写，请核对后再用'
          }
        } catch (error) {
          note = `读取文件失败（${error.message}），只能按已填信息来写，请核对后再用`
        }
      }
    }

    const { settings } = getDb()
    const categories = (settings.categories ?? []).slice(0, 30)

    const brief = [
      `内容类型：${KIND_LABELS[kind] ?? '其他'}`,
      sourceName ? `文件名：${sourceName}` : '',
      clues.title ? `已填标题：${clues.title}` : '',
      clues.summary ? `已填简介：${clues.summary}` : '',
      clues.category ? `已填分类：${clues.category}` : '',
      clues.tags.length ? `已填标签：${clues.tags.join('、')}` : '',
      categories.length ? `可选分类：${categories.join('、')}` : '（还没有配置分类，category 请留空）',
    ]
      .filter(Boolean)
      .join('\n')

    const parsed = await requestJsonCompletion({
      messages: [
        { role: 'system', content: DRAFT_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `${brief}

${materialText ? `【文件正文】\n${materialText}` : '（没有可读取的正文）'}

请按上面的规则输出 JSON。`,
        },
      ],
      maxTokens: 2000,
      temperature: 0.4,
    })

    if (!parsed) throw new Error('模型没有返回可用的内容，稍后再试一次')

    return { ...normalizeDraft(parsed, categories), kind, note }
  } finally {
    // 起草只临时用一下文件，用完立刻删，避免在附件目录里留孤儿
    if (uploadedFiles.length > 0) await cleanupUploadedFiles(uploadedFiles)
  }
}
