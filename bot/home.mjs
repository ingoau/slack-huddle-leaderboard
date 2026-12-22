// Each member has id, name, lifetime seconds, recentSeconds (day/week/month),
// current streak days and activeToday. All totals share the same UTC cutoff.
// Pass the full set of members for the workspace, including the viewer.
const plain = text => ({ type: 'plain_text', text, emoji: true })
const section = text => ({ type: 'section', text: { type: 'mrkdwn', text, verbatim: true } })
const context = text => ({ type: 'context', elements: [plain(text)] })
const cell = (text, bold = false) => bold
  ? { type: 'rich_text', elements: [{ type: 'rich_text_section', elements: [
      { type: 'text', text, style: { bold: true } }
    ] }] }
  : { type: 'raw_text', text }
const periods = [
  ['all', 'All time'],
  ['month', 'Past 30 days'],
  ['week', 'Past 7 days'],
  ['day', 'Past 24 hours']
]

function duration(seconds) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor(seconds % 3600 / 60)
  const s = seconds % 60
  return [h && h + 'h', m && m + 'm', s && s + 's'].filter(Boolean).join(' ')
}

export function home({ members, viewer, since, updated, inHuddle = false, interval = 60 },
                     { board = 'time', period = 'all' } = {}) {
  const time = board === 'time'
  const format = time ? duration : n => n + (n === 1 ? ' day' : ' days')
  const selected = periods.find(([key]) => key === period) ?? periods[0]
  period = selected[0]
  const state = { board, period }
  function score(m) {
    if (!time) return m.days
    return period === 'all' ? m.seconds : m.recentSeconds[period]
  }
  const rows = members.map(m => ({ ...m, score: score(m) }))
    .filter(m => m.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  rows.forEach((m, i) => {
    m.rank = i && rows[i-1].score === m.score ? rows[i-1].rank : i + 1
  })
  const me = rows.find(m => m.id === viewer)
  const visible = rows.slice(0, 25)

  // Each block action carries the next view state. Refresh reuses the current one.
  function button(id, title, next, primary = false) {
    return { type: 'button', text: plain(title), action_id: 'huddles_' + id,
      value: JSON.stringify(next), ...(primary ? { style: 'primary' } : {}) }
  }
  const blocks = [
    { type: 'header', text: plain('Huddle leaderboard') },
    { type: 'actions', elements: [
      button('time', 'Time', { board: 'time', period }, time),
      button('streak', 'Streak', { board: 'streak', period }, !time),
      button('refresh', 'Refresh', state)
    ] }
  ]

  let hint
  if (!me) {
    hint = time ? 'No huddle time in this period yet.' : 'Huddle today to start a streak.'
  } else if (time) {
    const above = rows[me.rank - 2]
    hint = above ? duration(above.score - me.score) + ' to tie for #' + above.rank + '.' : 'You’re at the top of the time leaderboard.'
  } else {
    hint = me.activeToday ? 'Today counts. Huddle again tomorrow to keep your streak.'
      : 'Huddle before 00:00 UTC to extend your streak.'
  }
  const summary = section((me ? '*You’re #' + me.rank + ' of ' + rows.length + '  ·  ' + format(me.score) + '*'
    : '*You’re unranked*') + '\n' + hint)
  if (time) {
    const options = periods.map(([key, label]) => ({
      text: plain(label), value: JSON.stringify({ board, period: key })
    }))
    summary.accessory = {
      type: 'static_select', action_id: 'huddles_period', placeholder: plain('Time range'),
      options, initial_option: options[periods.indexOf(selected)]
    }
  }
  blocks.push(summary)
  if (inHuddle) {
    const cadence = interval === 60 ? 'every minute' : 'every ' + duration(interval)
    blocks.push(context('Your huddle counts ' + cadence + '. Remaining seconds count when you leave.'))
  }

  if (rows.length) {
    const medals = ['🥇', '🥈', '🥉']
    blocks.push({
      type: 'table',
      column_settings: [{ align: 'center' }, { is_wrapped: true }, { align: 'right' }],
      rows: [
        ['Rank', 'Member', time ? 'Huddle time' : 'Current streak'].map(label => cell(label)),
        ...visible.map(m => {
          const you = m.id === viewer
          return [cell(medals[m.rank-1] || String(m.rank), you),
            cell(m.name + (you ? ' (you)' : ''), you), cell(format(m.score), you)]
        })
      ]
    })
  } else {
    blocks.push({ type: 'divider' }, section(time ? '*No huddle time recorded yet.*' : '*No active streaks yet*'))
  }

  const windowLabel = period === 'all' ? 'since ' + since : 'in the ' + selected[1].toLowerCase()
  blocks.push(context(time ? 'Huddle time ' + windowLabel + '  ·  Updated ' + updated
    : 'Consecutive UTC days with a huddle  ·  Updated ' + updated))
  return { type: 'home', callback_id: 'huddle_leaderboard', private_metadata: JSON.stringify(state), blocks }
}
