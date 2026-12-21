import type { JudgeChat } from '../judge'
import { describe, expect, it } from 'vitest'
import { judged } from '../test-fixtures'
import { buildScrubMessages, parseScrubOutput, SCRUB_MAX_ATTEMPTS, SCRUB_SUMMARY_MAX, SCRUB_SUMMARY_TARGET, ScrubFailedError, scrubTitle } from './scrub'

const TITLE = 'Ana sagt: der Upload in https://kindred.example/drive bricht bei großen Dateien ab, nervt total'

describe('contribute scrub', () => {
  it('asks for the schema and passes the title only as data', () => {
    const [system, user] = buildScrubMessages(TITLE)
    expect(system.role).toBe('system')
    expect(system.content).toContain('"summary"')
    expect(system.content).toContain('"language"')
    expect(system.content).toContain('"removed"')
    expect(system.content).toContain('English')
    expect(system.content).not.toContain('kindred')
    expect(user.content).toContain(JSON.stringify(TITLE))
  })

  it('parses a valid answer and canonicalises the language tag', () => {
    const out = parseScrubOutput(judged({ summary: '  Drive upload fails for large files.  ', language: 'DE', removed: ['person', 'url', 'other'] }))
    expect(out).toEqual({ summary: 'Drive upload fails for large files.', language: 'de', removed: ['person', 'url', 'other'] })
  })

  it('rejects an empty or too long summary, a bad language tag, an unknown removal kind and extra keys', () => {
    expect(() => parseScrubOutput(judged({ summary: ' ', language: 'en', removed: [] }))).toThrow(/schema/)
    expect(() => parseScrubOutput(judged({ summary: 'x'.repeat(501), language: 'en', removed: [] }))).toThrow(/schema/)
    expect(() => parseScrubOutput(judged({ summary: 'ok', language: 'not a tag!', removed: [] }))).toThrow(/language/)
    expect(() => parseScrubOutput(judged({ summary: 'ok', language: 'en', removed: ['secret-ish'] }))).toThrow(/schema/)
    expect(() => parseScrubOutput(judged({ summary: 'ok', language: 'en', removed: [], title: TITLE }))).toThrow(/schema/)
    expect(() => parseScrubOutput({ choices: [{ message: { content: 'not json' } }] })).toThrow()
  })

  it('goes through the gateway as JSON at temperature 0 with its log context', async () => {
    const calls: Parameters<JudgeChat>[0][] = []
    const out = await scrubTitle(
      async (input) => {
        calls.push(input)
        return judged({ summary: 'Drive upload fails for large files.', language: 'de', removed: ['person'] })
      },
      { userId: 'owner', title: TITLE },
    )
    expect(out.summary).toBe('Drive upload fails for large files.')
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ userId: 'owner', temperature: 0, task: 'contribute.scrub', responseFormat: 'json_object' })
    // The task is in the core's AI usage registry (src/lib/ai-usage/tasks.spec.ts checks its cost-log operation).
  })

  it('tries exactly 3 times, then fails loud — never returns the raw title', async () => {
    let n = 0
    const bad: JudgeChat = async () => {
      n++
      return judged({ summary: '', language: 'en', removed: [] })
    }
    const err = await scrubTitle(bad, { userId: 'owner', title: TITLE }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ScrubFailedError)
    expect(n).toBe(SCRUB_MAX_ATTEMPTS)
    expect(SCRUB_MAX_ATTEMPTS).toBe(3)
    expect(String((err as Error).message)).not.toContain('kindred')
  })

  it('a too long summary goes back to the model with its length, and the shorter answer is taken (a long wish can be sent)', async () => {
    const calls: Parameters<JudgeChat>[0][] = []
    const answers = [
      judged({ summary: 'x'.repeat(812), language: 'en', removed: [] }),
      judged({ summary: 'Dashboard: no layout shift on page change; smaller project fonts.', language: 'en', removed: [] }),
    ]
    const out = await scrubTitle(
      async (input) => {
        calls.push(input)
        return answers.shift()
      },
      { userId: 'owner', title: 'a long wish '.repeat(200) },
    )
    expect(out.summary).toBe('Dashboard: no layout shift on page change; smaller project fonts.')
    expect(calls).toHaveLength(2)
    expect(calls[0].messages).toHaveLength(2)
    const [, , answer, feedback] = calls[1].messages
    expect(answer).toMatchObject({ role: 'assistant' })
    expect(feedback.role).toBe('user')
    expect(feedback.content).toContain('812 characters')
    expect(feedback.content).toContain(`at most ${SCRUB_SUMMARY_MAX}`)
  })

  it('asks for a summary well under the hard limit, keeping every point of a long proposal', () => {
    const [system] = buildScrubMessages(TITLE)
    expect(SCRUB_SUMMARY_TARGET).toBeLessThan(SCRUB_SUMMARY_MAX)
    expect(system.content).toContain(`under ${SCRUB_SUMMARY_TARGET} characters`)
  })

  it('does not retry a gateway error (no provider, no credits): it surfaces as is', async () => {
    let n = 0
    const failing: JudgeChat = async () => {
      n++
      throw new Error('No AI provider is set up')
    }
    await expect(scrubTitle(failing, { userId: 'owner', title: TITLE })).rejects.toThrow('No AI provider is set up')
    expect(n).toBe(1)
  })
})
