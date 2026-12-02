import cors from 'cors'
import express from 'express'
import multer from 'multer'
import nodemailer from 'nodemailer'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = express()
const port = process.env.PORT || process.env.API_PORT || 8787
const distDirectory = fileURLToPath(new URL('./dist/', import.meta.url))
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
})

app.use(cors())
app.use(express.json({ limit: '60mb' }))
app.get('/api/health', (_request, response) => {
  response.json({ ok: true, service: 'swing-lab-analysis-api' })
})

app.post('/api/analyze', upload.single('video'), (request, response) => {
  if (!request.file) {
    return response.status(400).json({ error: '動画ファイルがありません。' })
  }

  const { height, weight, battingType, bodyType, frameRate } = request.body
  response.json({
    ok: true,
    status: 'accepted',
    measured: false,
    message: '動画を受け付けました。姿勢推定とバット追跡は未接続です。',
    input: {
      fileName: request.file.originalname,
      mimeType: request.file.mimetype,
      sizeBytes: request.file.size,
      height: height || null,
      weight: weight || null,
      battingType: battingType || null,
      bodyType: bodyType || null,
      frameRate: frameRate || null,
    },
    nextStep: 'Connect pose estimation and bat tracking here.',
  })
})

app.post('/api/analyze/chatgpt', async (request, response) => {
  const { prompt, images = [] } = request.body
  if (!process.env.OPENAI_API_KEY) {
    return response.status(503).json({ ok: false, configured: false, error: 'OPENAI_API_KEYが設定されていません。' })
  }
  if (!prompt || !Array.isArray(images) || images.length === 0) {
    return response.status(400).json({ ok: false, error: 'promptと静止画imagesが必要です。' })
  }
  try {
    const content = [{ type: 'text', text: prompt }, ...images.slice(0, 64).map((image) => ({ type: 'image_url', image_url: { url: image, detail: 'low' } }))]
    const openAiResponse = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: process.env.OPENAI_VISION_MODEL || 'gpt-4o-mini', temperature: 0.2, messages: [{ role: 'system', content: 'あなたは高校野球の打撃専門コーチです。動画静止画のフォームを、構え、テイクバック、インパクト、フォロー、立ち位置、下半身、バット軌道の順に具体的かつ安全に分析してください。断定せず、画像から確認できる事実と推測を分けてください。', }, { role: 'user', content }] }),
    })
    if (!openAiResponse.ok) return response.status(502).json({ ok: false, error: 'ChatGPT APIから応答を取得できませんでした。' })
    const result = await openAiResponse.json()
    response.json({ ok: true, configured: true, analysis: result.choices?.[0]?.message?.content || '' })
  } catch {
    response.status(502).json({ ok: false, error: 'ChatGPT APIへの接続に失敗しました。' })
  }
})

app.post('/api/send-report', async (request, response) => {
  const { email, report, battingType, height, weight, bodyType, frameRate } = request.body
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    return response.status(400).json({ ok: false, error: '有効なメールアドレスを入力してください。' })
  }
  if (!report) {
    return response.status(400).json({ ok: false, error: '送信する解析結果がありません。' })
  }
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) {
    return response.status(503).json({ ok: false, configured: false, error: 'メール送信は未設定です。SMTP環境変数を設定してください。' })
  }
  try {
    const transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT),
      secure: Number(SMTP_PORT) === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    })
    const profile = [`打撃タイプ: ${battingType || '未入力'}`, `身長: ${height || '未入力'}cm`, `体重: ${weight || '未入力'}kg`, `体形: ${bodyType || '未入力'}`, `撮影fps: ${frameRate || '未入力'}`].join('\n')
    await transporter.sendMail({
      from: SMTP_FROM,
      to: email,
      subject: 'SWING LAB | スイング解析結果',
      text: `SWING LAB スイング解析結果\n\n${profile}\n\n--- AIコーチレビュー ---\n${report}`,
    })
    response.json({ ok: true, message: '解析結果をメールで送信しました。' })
  } catch {
    response.status(502).json({ ok: false, error: 'メール送信に失敗しました。SMTP設定を確認してください。' })
  }
})

app.use((error, _request, response, _next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return response.status(413).json({ error: '動画サイズは200MB以下にしてください。' })
  }
  response.status(500).json({ error: '解析APIでエラーが発生しました。' })
})

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(distDirectory))
  app.get('/{*path}', (request, response, next) => {
    if (request.path === '/api' || request.path.startsWith('/api/')) {
      next()
      return
    }
    response.sendFile(join(distDirectory, 'index.html'), (error) => {
      if (error) next(error)
    })
  })
}

app.listen(port, '0.0.0.0', () => {
  console.log(`Swing Lab API listening on http://localhost:${port}`)
})
