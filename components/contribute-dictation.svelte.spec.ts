import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page } from 'vitest/browser'
import { FakeMediaRecorder, installVoiceDoubles } from 'eigen-sdk/official/ui/test-doubles'
import ContributeComposer from './contribute-composer.svelte'

// Ported from the core's src/lib/voice/voice-dictation.svelte.spec.ts ("dictation in the text boxes"):
// this module's composer; the mic itself (VoiceDictation) is the UI kit's and covered in the core.

const ok = (transcript: string) => new Response(JSON.stringify({ transcript }), { status: 200 })

describe('dictation in the text boxes', () => {
  let doubles: ReturnType<typeof installVoiceDoubles>
  const fetchMock = vi.fn()

  beforeEach(() => {
    doubles = installVoiceDoubles()
    fetchMock.mockReset()
    fetchMock.mockResolvedValue(ok('and the dashboard'))
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    doubles.restore()
    vi.unstubAllGlobals()
  })

  async function dictate(testid: string) {
    await page.getByTestId(`${testid}-mic`).click()
    await expect.element(page.getByTestId(`${testid}-bar`)).toBeInTheDocument()
    FakeMediaRecorder.instances.at(-1)!.emitChunk([1, 2, 3])
    await page.getByTestId(`${testid}-send`).click()
    await expect.element(page.getByTestId(`${testid}-mic`)).toBeInTheDocument()
  }

  it('contribute composer: dictation fills the proposal', async () => {
    const client = { check: vi.fn(), share: vi.fn(), vote: vi.fn() }
    render(ContributeComposer, { client, boardHref: '/contribute' })
    await dictate('contribute-voice')
    await expect.element(page.getByTestId('contribute-input')).toHaveValue('and the dashboard')
    await expect.element(page.getByTestId('contribute-send')).toBeEnabled()
  })
})
