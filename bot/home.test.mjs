import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { home } from './home.mjs'
import { sample } from './sample.mjs'

const table = view => view.blocks.find(b => b.type === 'table')?.rows
const summary = view => view.blocks.find(b => b.type === 'section').text.text
function click(view, id) {
  const button = view.blocks.flatMap(b => b.elements ?? [b.accessory])
    .find(item => item?.action_id === 'huddles_' + id)
  return home(sample, JSON.parse(button.value))
}

test('exported Home tabs match the renderer', () => {
  for (const board of ['time', 'streak']) {
    const view = JSON.parse(readFileSync(new URL(board + '.json', import.meta.url)))
    assert.deepEqual(view, home(sample, { board }))
    assert.equal(view.type, 'home')
    assert.equal(table(view).length, board === 'time' ? 25 : 21)
    assert.equal(view.blocks[1].elements.filter(e => e.style === 'primary').length, 1)
  }
})

const selector = view => view.blocks.find(b => b.type === 'section').accessory

test('both boards show 25 members and keep the global rank outside the table', () => {
  const members = Array.from({ length: 30 }, (_, i) => ({
    id: 'U' + i, name: 'Member ' + i, seconds: 30 - i, days: 30 - i
  }))
  for (const board of ['time','streak']) {
    const view = home({ ...sample, members, viewer: 'U26' }, { board })
    assert.equal(view.blocks.filter(b => b.type === 'table').length, 1)
    assert.equal(table(view).length, 26) // header plus 25 people
    assert.equal(table(view)[25][1].text, 'Member 24')
    assert.match(summary(view), /#27 of 30/)
    assert.doesNotMatch(JSON.stringify(view), /Member 26|huddles_(find|prev|next)|"page"/)
    const last = home({ ...sample, members, viewer: 'U24' }, { board })
    assert.equal(table(last)[25][1].elements[0].elements[0].style.bold, true)
  }
})

test('ties keep their shared rank on the larger table', () => {
  const streak = home(sample, { board: 'streak' })
  assert.deepEqual(table(streak).slice(3,6).map(row => row[0].text), ['🥉','🥉','5'])
})

test('each menu option reranks and survives refresh and a round trip through streaks', () => {
  const menu = selector(home(sample))
  assert.equal(menu.type, 'static_select')
  assert.deepEqual(menu.options.map(o => o.text.text), ['All time','Past 30 days','Past 7 days','Past 24 hours'])
  const ranks = [14, 8, 4, 1]
  const totals = ['7h 42m','6h 21m','2h 17m','52m']
  menu.options.forEach((option,i) => {
    const view = home(sample, JSON.parse(option.value))
    assert.deepEqual(selector(view).initial_option, option)
    assert.ok(summary(view).includes('#' + ranks[i] + ' of '))
    assert.ok(summary(view).includes(totals[i]))
    assert.equal(table(view).length - 1, [24,23,21,17][i])
    const cells = table(view)[ranks[i]].map(c => c.elements[0].elements[0])
    assert.ok(cells.every(c => c.style.bold))
    assert.equal(cells[1].text, 'Alex Kim (you)')
    assert.equal(cells[2].text, totals[i])
    assert.deepEqual(click(view,'refresh'),view)
    const streak = click(view,'streak')
    assert.equal(selector(streak),undefined)
    assert.match(summary(streak), /#2 of 20 .*8 days/)
    assert.deepEqual(click(streak,'time'),view)
  })
})

test('a ranked lifetime member can be unranked in the selected period', () => {
  const data = {...sample, viewer:'demo24'}
  assert.match(summary(home(data)), /#24 of 24/)
  assert.match(summary(home(data, {period:'day'})), /unranked/)
  assert.equal(table(home({...data, members: data.members.slice(-1)}, {period:'day'})), undefined)
})

test('empty, unranked, in progress and today already counted', () => {
  assert.equal(table(home({...sample, members:[]})), undefined)
  const unknown = home({...sample, viewer: 'new', inHuddle:true})
  assert.match(summary(unknown), /unranked/)
  assert.match(JSON.stringify(unknown), /when you leave/)
  const today = home({...sample, members: sample.members.map(m => ({...m, activeToday:true}))}, {board:'streak'})
  assert.match(summary(today), /tomorrow/)
})
