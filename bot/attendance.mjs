import { DatabaseSync } from 'node:sqlite'

const DAY = 86400
const dayOf = seconds => Math.floor(seconds / DAY)
const states = new Set(['in_a_huddle', 'default_unset', 'available_for_huddle'])

// Only matched exits are stored permanently. Replay in Slack order, including after retries.
export function pair(events) {
  const sessions = []
  let open
  for (const event of events) {
    const conflict = open?.call && event.call && open.call !== event.call
    if (event.active) {
      if (!open || conflict) open = { ...event }
      else open.call ??= event.call
    } else {
      if (open && !conflict && event.at > open.at) {
        sessions.push({ start: open.at, end: event.at, id: event.id })
      }
      open = undefined
    }
  }
  return { sessions, open }
}

export class Attendance {
  constructor(path, team, now = Date.now() / 1000, interval = 60) {
    if (!Number.isSafeInteger(interval) || interval < 1) throw Error('Invalid huddle interval')
    this.interval = interval
    this.db = new DatabaseSync(path)
    this.team = team
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS workspace(singleton INTEGER PRIMARY KEY CHECK(singleton=1), team TEXT, since INTEGER);
      CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, name TEXT, updated REAL, joined REAL);
      CREATE TABLE IF NOT EXISTS preferences(id TEXT PRIMARY KEY, board TEXT, period TEXT);
      CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, member TEXT, at REAL, active INTEGER, call TEXT);
      CREATE INDEX IF NOT EXISTS timeline ON events(member, at);
      CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, member TEXT, start REAL, end REAL);
      CREATE INDEX IF NOT EXISTS ends ON sessions(end);
      CREATE TABLE IF NOT EXISTS history(member TEXT, day INTEGER, seconds REAL, PRIMARY KEY(member,day));
    `)
    this.db.prepare('INSERT OR IGNORE INTO workspace VALUES(1,?,?)').run(team, Math.floor(now))
    const workspace = this.db.prepare('SELECT * FROM workspace').get()
    if (workspace.team !== team) throw Error('Workspace mismatch')
    this.since = workspace.since
  }

  transaction(work) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      work()
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  record(body, now = Date.now() / 1000) {
    const { event, event_id, team_id } = body
    const user = event?.user
    const profile = user?.profile
    if (team_id !== this.team || event?.type !== 'user_huddle_changed' || !event_id || !user?.id ||
        user.team_id && user.team_id !== this.team || user.is_bot || user.is_app_user) return
    const at = Number(event.event_ts ?? body.event_time)
    if (!Number.isFinite(at) || at < this.since || at < now - 7 * DAY || at > now + 60) return
    if (!states.has(profile?.huddle_state)) return
    const active = Number(profile.huddle_state === 'in_a_huddle')
    const name = (profile.display_name || profile.real_name || user.name || user.id).slice(0, 100)
    this.transaction(() => {
      const added = this.db.prepare('INSERT OR IGNORE INTO events VALUES(?,?,?,?,?)')
        .run(event_id, user.id, at, active, profile.huddle_state_call_id || null)
      if (!added.changes) return
      const events = this.db.prepare('SELECT * FROM events WHERE member=? ORDER BY at,id').all(user.id)
      const { sessions, open } = pair(events)
      // Only recompute exits still inside the replay log. Archived scores stay intact.
      this.db.prepare('DELETE FROM sessions WHERE id IN (SELECT id FROM events WHERE member=?)').run(user.id)
      const insert = this.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)')
      for (const s of sessions) insert.run(s.id, user.id, s.start, s.end)
      this.db.prepare(`INSERT INTO members VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET
        name=CASE WHEN excluded.updated >= updated THEN excluded.name ELSE name END,
        updated=max(updated,excluded.updated), joined=excluded.joined`)
        .run(user.id, name, at, open?.at ?? null)
    })
  }

  // Keep the join for any session straddling the replay boundary. Discard stale
  // unmatched joins. Older intervals only need per-day totals for streaks.
  compact(now = Date.now() / 1000) {
    this.transaction(() => {
      const cutoff = now - 7 * DAY
      const prune = this.db.prepare('DELETE FROM events WHERE member=? AND at<=?')
      for (const row of this.db.prepare('SELECT member,max(at) AS at FROM events WHERE at<? AND active=0 GROUP BY member').all(cutoff)) {
        prune.run(row.member, row.at)
      }
      this.db.prepare('DELETE FROM events WHERE member IN (SELECT id FROM members WHERE updated<?)').run(cutoff)
      this.db.prepare('UPDATE members SET joined=NULL WHERE updated<?').run(cutoff)
      const archive = this.db.prepare(`INSERT INTO history VALUES(?,?,?)
        ON CONFLICT(member,day) DO UPDATE SET seconds=seconds+excluded.seconds`)
      const before = now - 30 * DAY
      for (const s of this.db.prepare('SELECT * FROM sessions WHERE end<=?').all(before)) {
        splitDays(s, (day, seconds) => archive.run(s.member, day, seconds))
      }
      this.db.prepare('DELETE FROM sessions WHERE end<=?').run(before)
    })
  }

  preference(id, state) {
    if (state) this.db.prepare('INSERT OR REPLACE INTO preferences VALUES(?,?,?)').run(id, state.board, state.period)
    return this.db.prepare('SELECT board,period FROM preferences WHERE id=?').get(id)
  }

  snapshot(viewer, now = Date.now() / 1000) {
    const today = dayOf(now)
    const entries = new Map()
    for (const { id, name, joined, updated } of this.db.prepare('SELECT * FROM members').iterate()) {
      const m = { id, name, seconds: 0, dates: new Set(), recentSeconds: { day: 0, week: 0, month: 0 } }
      entries.set(id, m)
      // Recompute provisional time from the join each time. A late leave replaces
      // it automatically. Stop projecting stale joins after a day without a signal.
      if (joined != null && joined <= now && updated > now - DAY) {
        m.live = true
        const elapsed = Math.floor((now - joined) / this.interval) * this.interval
        if (elapsed > 0) credit(m, { start: joined, end: joined + elapsed }, now)
      }
    }
    for (const h of this.db.prepare('SELECT * FROM history').iterate()) {
      const m = entries.get(h.member)
      m.seconds += h.seconds
      m.dates.add(h.day)
    }
    for (const s of this.db.prepare('SELECT * FROM sessions').iterate()) {
      credit(entries.get(s.member), s, now)
    }
    const members = []
    for (const { id, name, dates, seconds, recentSeconds } of entries.values()) {
      const activeToday = dates.has(today)
      let days = 0
      for (let d = activeToday ? today : today - 1; dates.has(d); d--) days++
      for (const key in recentSeconds) recentSeconds[key] = Math.floor(recentSeconds[key])
      members.push({ id, name, days, activeToday, seconds: Math.floor(seconds), recentSeconds })
    }
    return {
      members, viewer, inHuddle: entries.get(viewer)?.live === true, interval: this.interval,
      since: new Date(this.since * 1000).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }),
      updated: new Date(now * 1000).toISOString().slice(11,16) + ' UTC'
    }
  }
}

function credit(member, session, now) {
  member.seconds += session.end - session.start
  splitDays(session, day => member.dates.add(day))
  for (const [period, days] of [['day',1],['week',7],['month',30]]) {
    member.recentSeconds[period] += Math.max(0, session.end - Math.max(session.start, now - days * DAY))
  }
}

function splitDays({ start, end }, visit) {
  while (start < end) {
    const day = dayOf(start)
    const next = Math.min(end, (day + 1) * DAY)
    visit(day, next - start)
    start = next
  }
}
