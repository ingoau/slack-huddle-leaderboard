import { mkdirSync } from 'node:fs'
import { SocketModeClient } from '@slack/socket-mode'
import { WebClient } from '@slack/web-api'
import { Attendance } from './attendance.mjs'
import { handler } from './handler.mjs'

const { SLACK_XAPP, SLACK_XOXB, SLACK_TEAM_ID, DATA_DIR = './data' } = process.env
if (!SLACK_XAPP || !SLACK_XOXB || !SLACK_TEAM_ID) throw Error('Missing Slack configuration')
const web = new WebClient(SLACK_XOXB)
const socket = new SocketModeClient({ appToken: SLACK_XAPP })
const report = error => console.error('Slack bot error', error.data?.error ?? error.code ?? error.name)

async function start() {
  const auth = await web.auth.test()
  if (auth.team_id !== SLACK_TEAM_ID) throw Error('Wrong installation')
  mkdirSync(DATA_DIR, { recursive: true })
  const store = new Attendance(DATA_DIR + '/huddles.sqlite', SLACK_TEAM_ID, undefined,
    Number(process.env.HUDDLE_INTERVAL_SECONDS ?? 60))
  store.compact()
  setInterval(() => store.compact(), 3600000).unref()
  const handle = handler(store, web)
  setInterval(() => handle.refresh().catch(report), 60000).unref()
  socket.on('slack_event', message => handle(message).catch(report))
  socket.on('error', report)
  socket.on('connected', () => console.log('Socket Mode connected'))
  socket.on('disconnected', () => process.exit(stopping ? 0 : 1))
  let stopping = false
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal, async () => {
    stopping = true
    await socket.disconnect()
  })
  await socket.start()
}
start().catch(error => { report(error); process.exit(1) })
