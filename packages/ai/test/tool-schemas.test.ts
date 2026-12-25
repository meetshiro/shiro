import { Ajv2020 } from 'ajv/dist/2020'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { explainError } from '../src/errors'
import { toolSpecs } from '../src/agent/tools'
import { APP_TOOLS } from '../src/mcp/app-tools'
import { HOST_TOOLS } from '../src/mcp/host-tools'

// Claude rejects a whole request when any tool's input schema is not valid JSON Schema
// draft 2020-12 ("tools.N.custom.input_schema: JSON schema is invalid"). The maps tool's
// [x, y] tuple once broke every Claude chat this way, so every tool is checked here.
describe('tool schemas', () => {
  const ajv = new Ajv2020({ strict: false, validateSchema: true })

  // Shiro's own tools, then the app's (chat-tools.ts converts them the same way): the publish
  // tool's age range was a tuple and refused every chat on a host that offers it.
  const appSpecs = [...APP_TOOLS, ...HOST_TOOLS].map((t) => {
    const schema = z.toJSONSchema(t.schema, { target: 'draft-7' }) as Record<string, unknown>
    delete schema.$schema
    return { name: `app ${t.name}`, parameters: schema }
  })
  for (const spec of [...toolSpecs(), ...appSpecs]) {
    it(`${spec.name} is a valid draft 2020-12 schema`, () => {
      expect(ajv.validateSchema(spec.parameters), JSON.stringify(ajv.errors)).toBe(true)
      expect(() => ajv.compile(spec.parameters)).not.toThrow()
      expect(spec.parameters.type).toBe('object')
    })
  }

  it('keeps map points as two numbers', () => {
    const maps = toolSpecs(['maps'])[0]!
    const v = ajv.compile(maps.parameters)
    expect(
      v({
        action: 'zone',
        points: [
          [0.1, 0.2],
          [0.3, 0.4],
          [0.5, 0.6],
        ],
      }),
    ).toBe(true)
    expect(v({ action: 'zone', points: [[0.1]] })).toBe(false)
  })

  it('keeps an age range as two numbers', () => {
    const publish = appSpecs.find((s) => s.name === 'app publish')!
    const v = ajv.compile(publish.parameters)
    expect(v({ action: 'set', fields: { ageRange: { age: [8, 12], grade: [3, 7] } } })).toBe(true)
    expect(v({ action: 'set', fields: { ageRange: { age: [8] } } })).toBe(false)
    expect(v({ action: 'set', fields: { ageRange: null } })).toBe(true)
  })
})

describe('explainError', () => {
  it('reads an Anthropic 400 with a request id', () => {
    const e = explainError(
      '400 {"type":"error","error":{"type":"invalid_request_error","message":"tools.10.custom.input_schema: JSON schema is invalid."},"request_id":"req_011"}',
    )
    expect(e).toEqual({
      kind: 'request',
      detail: 'tools.10.custom.input_schema: JSON schema is invalid.',
      requestId: 'req_011',
    })
  })

  it('sorts the usual failures', () => {
    expect(
      explainError(
        '401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}',
      ).kind,
    ).toBe('key')
    expect(
      explainError(
        '400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low"}}',
      ).kind,
    ).toBe('credit')
    expect(
      explainError('429 {"type":"error","error":{"type":"rate_limit_error","message":"slow"}}')
        .kind,
    ).toBe('rate')
    expect(
      explainError(
        '529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
      ).kind,
    ).toBe('busy')
    expect(
      explainError('404 {"type":"error","error":{"type":"not_found_error","message":"model: x"}}')
        .kind,
    ).toBe('model')
    expect(
      explainError(
        '400 {"type":"error","error":{"type":"invalid_request_error","message":"prompt is too long: 300000 tokens"}}',
      ).kind,
    ).toBe('tooLong')
    expect(explainError('fetch failed').kind).toBe('network')
    expect(explainError('Something odd').kind).toBe('other')
  })
})
