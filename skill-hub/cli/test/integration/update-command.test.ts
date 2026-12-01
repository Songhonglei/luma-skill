import { expect, test } from 'bun:test'
import { runCli } from '../helpers/run-cli'

test('update directs source builds to the Luma checkout without npm', async () => {
  const result = await runCli(['update', '--check', '--json'])
  expect(result.exitCode).toBe(5)
  expect(result.stdout).toBe('')
  expect(JSON.parse(result.stderr)).toMatchObject({
    ok: false,
    message: expect.stringContaining('Update the Luma checkout')
  })
})
