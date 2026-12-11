/**
 * Reading a model's JSON answer (post-model parsing only, AGENTS.md): the gateway answers
 * OpenAI-shaped (`choices[0].message.content`), the content may be wrapped in markdown fences. The
 * same parsing the core's judges use (src/lib/server/ontology/llm-json.ts, memory/llm-json-content.ts),
 * kept in the module because it is pure and a module imports no core code.
 */
export function extractChatContent(response: unknown): string {
  if (!response || typeof response !== 'object') {
    throw new Error('LLM response is not an object')
  }
  const choices = (response as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new Error('LLM response has no choices')
  }
  const message = (choices[0] as { message?: unknown }).message
  if (!message || typeof message !== 'object') {
    throw new Error('LLM response has no message')
  }
  const content = (message as { content?: unknown }).content
  if (typeof content !== 'string') {
    throw new Error('LLM message content must be a string')
  }
  return content
}

/** Strip optional markdown fences and parse the JSON payload. */
export function parseLlmJsonPayload(content: string): unknown {
  return JSON.parse(
    content
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim(),
  )
}
