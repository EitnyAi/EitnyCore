import { afterEach, describe, expect, it, vi } from 'vitest'
import { BAKED_TELEMETRY, isTestRun, resolveTelemetryConfig } from './config.js'

const DSN = 'https://key@o1.ingest.us.sentry.io/42'

describe('BAKED_TELEMETRY', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('is empty outside the release build', () => {
    expect(BAKED_TELEMETRY).toEqual({})
  })

  it('takes what the release build defines', async () => {
    vi.stubGlobal('__ATOMIC_CORE_SENTRY_DSN__', DSN)
    vi.stubGlobal('__ATOMIC_CORE_SENTRY_ENVIRONMENT__', 'production')
    vi.stubGlobal('__ATOMIC_CORE_GIT_SHA__', '97a1e50f00ddeadbeef')
    vi.resetModules()
    const release = await import('./config.js')
    expect(release.BAKED_TELEMETRY).toEqual({
      dsn: DSN,
      environment: 'production',
      gitSha: '97a1e50f00ddeadbeef',
    })
  })
})

describe('isTestRun', () => {
  it('knows vitest and a test NODE_ENV', () => {
    expect(isTestRun({ VITEST: 'true' })).toBe(true)
    expect(isTestRun({ NODE_ENV: 'test' })).toBe(true)
    expect(isTestRun({ NODE_ENV: 'production' })).toBe(false)
  })
})

describe('resolveTelemetryConfig', () => {
  it('reports nowhere from any build that was given no DSN', () => {
    expect(resolveTelemetryConfig({ baked: {}, env: {}, version: '0.3.0' })).toBeNull()
    const baked = { environment: 'production', gitSha: '97a1e50f00ddeadbeef' }
    expect(resolveTelemetryConfig({ baked, env: {}, version: '0.3.0' })).toBeNull()
  })

  it('stays silent under a test runner, but honours an explicit DSN there', () => {
    expect(resolveTelemetryConfig({ baked: {}, env: { VITEST: 'true' }, version: '1' })).toBeNull()
    expect(resolveTelemetryConfig({ baked: {}, env: { NODE_ENV: 'test' }, version: '1' })).toBeNull()
    expect(resolveTelemetryConfig({ baked: {}, env: {}, version: '1', testRun: true })).toBeNull()
    const fake = resolveTelemetryConfig({
      baked: {},
      env: { VITEST: 'true', ATOMIC_CORE_SENTRY_DSN: 'http://k@127.0.0.1:9/7' },
      version: '1',
    })
    expect(fake?.dsn.envelopeUrl).toBe('http://127.0.0.1:9/api/7/envelope/')
  })

  it('uses the baked DSN, environment and commit', () => {
    const config = resolveTelemetryConfig({
      baked: { dsn: DSN, environment: 'production', gitSha: '97a1e50f00ddeadbeef' },
      env: {},
      version: '0.3.0',
    })
    expect(config).toMatchObject({
      environment: 'production',
      release: 'atomic-chat-core@0.3.0',
      dist: '97a1e50f00dd',
    })
    expect(config?.dsn.projectId).toBe('42')
  })

  it('lets the environment override the baked values', () => {
    const config = resolveTelemetryConfig({
      baked: { dsn: DSN },
      env: { ATOMIC_CORE_SENTRY_DSN: 'http://other@127.0.0.1:9/7', ATOMIC_CORE_SENTRY_ENVIRONMENT: 'smoke' },
      version: '1.0.0',
    })
    expect(config?.dsn.envelopeUrl).toBe('http://127.0.0.1:9/api/7/envelope/')
    expect(config?.environment).toBe('smoke')
    expect(config).not.toHaveProperty('dist')
  })

  it('calls a build with a DSN `source` unless the release says otherwise', () => {
    const config = resolveTelemetryConfig({ baked: { dsn: DSN }, env: {}, version: '0.3.0' })
    expect(config).toMatchObject({ environment: 'source', release: 'atomic-chat-core@0.3.0' })
  })

  it('is off in development and for a malformed DSN', () => {
    expect(
      resolveTelemetryConfig({
        baked: { dsn: DSN },
        env: { ATOMIC_CORE_SENTRY_ENVIRONMENT: 'development' },
        version: '1',
      })
    ).toBeNull()
    expect(resolveTelemetryConfig({ baked: { dsn: 'nope' }, env: {}, version: '1' })).toBeNull()
  })
})
