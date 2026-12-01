import { describe, expect, test } from 'bun:test'
import { resolveRegistry, resolveToken } from '../../../src/services/registry-service'

describe('registry-service', () => {
  test('resolves registry by cli arg, env, config, default order', () => {
    expect(resolveRegistry({ registry: 'https://arg.example.com' }, {}, { registry: 'https://config.example.com' }))
      .toBe('https://arg.example.com')
    expect(resolveRegistry({}, { SKILLHUB_REGISTRY: 'https://env.example.com' }, { registry: 'https://config.example.com' }))
      .toBe('https://env.example.com')
    expect(resolveRegistry({}, {}, { registry: 'https://config.example.com' })).toBe('https://config.example.com')
    expect(() => resolveRegistry({}, {}, {})).toThrow('Set --registry or SKILLHUB_REGISTRY')
  })

  test('resolves token by cli arg, env, credentials order', () => {
    const registry = 'https://skills.example.com/team'
    const env = { SKILLHUB_TOKEN: 'env', SKILLHUB_REGISTRY: registry + '/' }
    expect(resolveToken({ token: 'arg' }, env, registry, 'stored')).toBe('arg')
    expect(resolveToken({}, env, registry, 'stored')).toBe('env')
    expect(resolveToken({}, {}, registry, 'stored')).toBe('stored')
    expect(resolveToken({}, env, 'https://skills.example.com/other', 'stored')).toBe('stored')
    expect(resolveToken({}, { SKILLHUB_TOKEN: 'unbound' }, registry)).toBeUndefined()
  })
})
