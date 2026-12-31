import test from 'node:test'
import assert from 'node:assert/strict'
import { caseMeta, proseSections, readableEvidence, ruleName } from '../src/casePresentation.ts'

test('case summaries count only valid executed passes', () => {
  const passed = { text: 'check', passed: true }
  assert.equal(caseMeta(186000, [passed, {...passed, skipped: true}, null]), '3 分 6 秒 · 1/3 条断言满足')
  assert.equal(caseMeta(undefined, []), '')
  assert.equal(caseMeta(1200), '1.2 秒')
})

test('replay instructions separate scope, request, requirements and file rules', () => {
  const prompt = '本次为本地回放。按顺序检查。原请求：核对订单。每条调用必须使用示例数据。文件回放规则：仅查看已有附件。'
  assert.deepEqual(proseSections(prompt), [
    {title:'评测范围', lines:['本次为本地回放。','按顺序检查。']},
    {title:'业务请求', lines:['核对订单。']},
    {title:'执行要求', lines:['每条调用必须使用示例数据。']},
    {title:'文件回放', lines:['仅查看已有附件。']},
  ])
})

test('preserve Markdown and structured data and avoid inventing missing sections', () => {
  for (const value of ['## 输出要求\n- 逐案核对', '输入：\n|列|\n|---|\n|输入：|', '{"text":"输入：示例。"}', '简短的说明']) {
    assert.deepEqual(proseSections(value), [])
  }
  assert.deepEqual(proseSections('任务目标：核对明细。\n输出格式：表格。'), [
    {title:'任务目标', lines:['核对明细。']}, {title:'输出格式', lines:['表格。']},
  ])
  assert.equal(ruleName('script: ./checks/report.py'), '脚本判分')
  assert.equal(readableEvidence('not evaluated: expect gate failed'), '前置条件未满足，已跳过')
  assert.equal(ruleName('constructor'), 'constructor')
})
