import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Attendance } from './attendance.mjs'
import { handler } from './handler.mjs'

const day = 86400
const now = 20000 * day
const db = () => new Attendance(':memory:', 'T', now - day)
function event(at, call, state = call ? 'in_a_huddle' : 'default_unset') {
  return { event_id: String(at), team_id: 'T', event: {
    type: 'user_huddle_changed', event_ts: String(at),
    user: { id: 'U', team_id: 'T', profile: { display_name: 'Alex', huddle_state: state, huddle_state_call_id: call } }
  } }
}
const score = (store, t) => store.snapshot('U',t).members[0]

test('duplicate and late events, multiple calls, unmatched boundaries, restart', t => {
  const dir = mkdtempSync(join(tmpdir(),'huddles-'))
  t.after(() => rmSync(dir,{recursive:true}))
  const open = () => new Attendance(join(dir,'test.db'),'T',now)
  let s = open()
  const events = [event(now,'a'),event(now+60,'a'),event(now+600,null),event(now+900,'a'),event(now+1200)]
  for (const i of [3,1,0,3,2]) s.record(events[i],now+1200)
  assert.equal(score(s,now+1200).seconds,900) // 600 settled plus 300 live
  assert.equal(s.db.prepare('SELECT count(*) AS n FROM sessions').get().n,1)
  assert.equal(s.snapshot('U',now+1200).inHuddle,true)
  s.db.close()
  s = open()
  assert.equal(score(s,now+1200).seconds,900)
  for (const e of events.reverse()) s.record(e,now+1200)
  assert.equal(score(s,now+1200).seconds,900)
  assert.equal(s.snapshot('U',now+1200).inHuddle,false)
  s.db.close()
})

test('a switch discards uncertain time, missing states never close, filter other teams and bots', () => {
  const s = db()
  s.record({...event(now-50,'a'), team_id:'X'},now)
  const bot = event(now-10,'a')
  bot.event.user.is_bot = true
  s.record(bot,now)
  assert.equal(s.snapshot('U',now).members.length,0)
  for (const e of [event(now,'a'),event(now+5,'b'),event(now+7,null,'unknown'),
    event(now+15,null,'available_for_huddle'),event(now+16,null,'in_a_huddle'),event(now+19,null)]) s.record(e,now+20)
  assert.equal(score(s,now+20).seconds,13)
})

test('UTC streak grace, clipping at rolling cutoffs, compaction and expiry', () => {
  const s = db()
  s.record(event(now-120,'a'),now)
  s.record(event(now+180,null),now+180)
  const m = score(s,now+180)
  assert.equal(m.days,2)
  assert.equal(m.seconds,300)
  assert.equal(score(s,now+day).days,2)
  assert.equal(score(s,now+day*2).days,0)
  for (const [k,n] of [['day',1],['week',7],['month',30]]) {
    s.compact(now+n*day)
    assert.equal(score(s,now+n*day).recentSeconds[k],180)
  }
  s.compact(now+31*day)
  s.compact(now+32*day)
  const archived = score(s,now+32*day)
  assert.equal(archived.seconds,300)
  assert.equal(archived.recentSeconds.month,0)
  assert.equal(s.db.prepare('select count(*) as n from events').get().n,0)
})

test('an exact midnight exit earns one day, with a gap expiring yesterday’s streak', () => {
  const s = db()
  s.record(event(now-10,'a'),now)
  s.record(event(now,null),now)
  assert.equal(score(s,now).activeToday,false)
  assert.equal(score(s,now).days,1)
  assert.equal(score(s,now+day).days,0)
})

test('Home publishes a private view and restores the last menu choice after reopen', async () => {
  const s = db()
  const published = []
  const handle = handler(s,{views:{publish: async arg => published.push(arg)}})
  let acks = 0
  const ack = async () => { acks++ }
  const open = {ack,type:'events_api',body:{team_id:'T', event:{type:'app_home_opened',tab:'home',user:'U'}}}
  await handle(open)
  const view = published[0].view
  const menu = view.blocks[2].accessory
  await handle({ack,type:'interactive',body:{type:'block_actions',view,user:{id:'U'},team:{id:'T'},
    actions:[{action_id:menu.action_id,selected_option:menu.options[2]}]}})
  await handle(open)
  assert.equal(acks,3)
  assert.equal(published[2].user_id,'U')
  assert.equal(JSON.parse(published[2].view.private_metadata).period,'week')
  assert.equal(s.preference('other'),undefined)
})

test('active time advances in steps and a delayed leave replaces provisional credit', () => {
  const s = db()
  s.record(event(now,'a'),now)
  assert.equal(score(s,now+59).seconds,0)
  for (const t of [60,89,119]) {
    const m = score(s,now+t)
    assert.equal(m.seconds,60)
    assert.deepEqual(m.recentSeconds,{day:60,week:60,month:60})
    assert.equal(m.days,1)
  }
  assert.equal(score(s,now+121).seconds,120)
  s.record(event(now+93,null),now+121)
  assert.equal(score(s,now+180).seconds,93)
  assert.equal(s.snapshot('U',now+180).inHuddle,false)
})

test('custom cadence splits credited time at UTC midnight and expires stale joins', () => {
  const s = new Attendance(':memory:','T',now-day,30)
  s.record(event(now-15,'a'),now)
  assert.equal(score(s,now+14).seconds,0)
  assert.equal(score(s,now+15).days,2)
  assert.equal(score(s,now+15).seconds,30)
  assert.equal(score(s,now+day).seconds,0)
  assert.equal(s.snapshot('U',now+day).inHuddle,false)
  s.record(event(now+day,null),now+day)
  assert.equal(score(s,now+day).seconds,day+15)
  assert.equal(score(s,now+day).recentSeconds.day,day)
})

test('recent viewers get live Home updates and idle viewers expire', async () => {
  let time = now
  const views = []
  const handle = handler(db(),{views:{publish: async ({view}) => views.push(view)}},() => time)
  const send = body => handle({ack:async()=>{},type:'events_api',body})
  await send(event(now,'a'))
  await send({team_id:'T',event:{type:'app_home_opened',tab:'home',user:'U'}})
  assert.match(JSON.stringify(views[0]),/every minute/)
  time += 60
  await handle.refresh()
  assert.match(views[1].blocks[2].text.text,/#1 of 1 .*1m/)
  await send(event(now+61,null))
  time += 60
  await handle.refresh()
  assert.match(views[2].blocks[2].text.text,/1m 1s/)
  time += 600
  await handle.refresh()
  assert.equal(views.length,3)
})
