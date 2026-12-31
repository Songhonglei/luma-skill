import assert from 'node:assert/strict'
import test from 'node:test'
import { readRoute, routeHash } from '../src/workspaceRoute.ts'

test('detail/history links survive reload without confusing Skill and set versions', () => {
  const route = readRoute(routeHash('sets', { setId: '11111111-1111-4111-8111-111111111111', setVersionId: '22222222-2222-4222-8222-222222222222', versionId: '99999999-9999-4999-8999-999999999999' }))
  assert.equal(route.selection.setVersionId, '22222222-2222-4222-8222-222222222222')
  assert.equal(route.selection.versionId, undefined)
  assert.equal(route.selection.setId, '11111111-1111-4111-8111-111111111111')
  assert.equal(readRoute(routeHash('sets', { setId: '11111111-1111-4111-8111-111111111111', setsView: 'history' })).selection.setsView, 'history')
  assert.equal(readRoute('#sets/%ZZ').selection.setId, undefined)
  assert.equal(readRoute('#sets/..%2Fapi%2Fsettings').selection.setId, undefined)
  assert.deepEqual(readRoute('#unknown'), { page: 'skills', selection: {} })
})
test('import entry keeps its owning Skill without implicitly choosing a set', () => {
  const route = readRoute(routeHash('sets', { skillId: '33333333-3333-4333-8333-333333333333', action: 'import' }))
  assert.equal(route.selection.skillId, '33333333-3333-4333-8333-333333333333')
  assert.equal(route.selection.action, 'import')
  assert.equal(route.selection.setId, undefined)
})
test('comparison and report links preserve the selected execution', () => {
  const attemptId = '11111111-1111-4111-8111-111111111111'
  const taskId = '22222222-2222-4222-8222-222222222222'
  for (const selection of [{ taskId, attemptId }, { compareId: taskId, attemptId }]) {
    assert.deepEqual(readRoute(routeHash('tasks', selection)), { page: 'tasks', selection })
  }
  assert.deepEqual(readRoute('#tasks/invalid/compare').selection, {})
})

test('standalone report links retain the selected attempt', () => {
  const selection = { taskId: '22222222-2222-4222-8222-222222222222', attemptId: '11111111-1111-4111-8111-111111111111', fullReport: true }
  assert.deepEqual(readRoute(routeHash('tasks', selection)), {page: 'tasks', selection})
})
