import express from 'express'
import { badRequest } from '../lib/http-error.js'
import { asyncHandler } from '../middleware/errors.js'
import { uploadFields } from '../middleware/upload.js'
import { clearLogo, getAdminSettings, saveLogo, saveSettings } from '../services/settings-service.js'

const router = express.Router()

router.get(
  '/',
  asyncHandler(async (request, response) => {
    response.json(getAdminSettings())
  }),
)

router.put(
  '/',
  asyncHandler(async (request, response) => {
    const settings = await saveSettings(request.body ?? {}, {
      ip: request.ip ?? request.socket?.remoteAddress ?? '',
      // 二次确认密码要复用登录那套节流，所以把整个 request 传下去
      request,
    })
    response.json(settings)
  }),
)

/** 上传站点图标 / 头像：同一张图同时用于浏览器标签与页面头像 */
router.post(
  '/logo',
  uploadFields(),
  asyncHandler(async (request, response) => {
    const file = request.files?.logo?.[0]
    if (!file) throw badRequest('没有收到图片文件')
    response.json(await saveLogo(file))
  }),
)

/** 恢复默认图标（内置的「言」） */
router.delete(
  '/logo',
  asyncHandler(async (request, response) => {
    response.json(await clearLogo())
  }),
)

export default router
