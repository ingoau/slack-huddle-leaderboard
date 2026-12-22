import { home } from './home.mjs'

function selection(action) {
  if (!['huddles_period','huddles_time','huddles_streak','huddles_refresh'].includes(action?.action_id)) return
  try {
    const { board, period } = JSON.parse(action.selected_option?.value ?? action.value)
    if (['time','streak'].includes(board) && ['all','month','week','day'].includes(period)) return { board, period }
  } catch { /* Ignore malformed or stale interactions. */ }
}

export function handler(store, web, clock = () => Date.now() / 1000) {
  // Serialize updates per viewer, so slower publishes cannot replace newer choices.
  const pending = new Map()
  const recent = new Map()
  async function handle({ body, ack, type }) {
    if (type === 'events_api' && body.event?.type === 'user_huddle_changed') {
      store.record(body, clock())
    }
    await ack()
    if ((body.team_id ?? body.team?.id) !== store.team) return
    let user, state
    if (type === 'events_api' && body.event?.type === 'app_home_opened' && body.event.tab === 'home') {
      user = body.event.user
    } else if (body.type === 'block_actions' && body.view?.callback_id === 'huddle_leaderboard') {
      user = body.user.id
      state = selection(body.actions?.[0])
      if (!state) return
    }
    if (!user) return
    recent.delete(user)
    recent.set(user, clock())
    // Slack does not send a Home close event. Bound background traffic and
    // leave capacity for interactive views even in a busy workspace.
    if (recent.size > 40) recent.delete(recent.keys().next().value)
    await publish(user, state)
  }

  async function publish(user, state) {
    const previous = pending.get(user) ?? Promise.resolve()
    const task = previous.catch(() => {}).then(async () => {
      const view = home(store.snapshot(user, clock()), store.preference(user, state))
      await web.views.publish({ user_id: user, view })
      console.log('Home published')
    })
    pending.set(user, task)
    try { await task }
    finally { if (pending.get(user) === task) pending.delete(user) }
  }

  handle.refresh = async () => {
    const tasks = []
    for (const [user, seen] of recent) {
      if (clock() - seen > 600) recent.delete(user)
      else if (!pending.has(user)) tasks.push(publish(user))
    }
    await Promise.all(tasks)
  }
  return handle
}
