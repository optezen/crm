import { AiProviderError, type ChatMessage, type CompleteRequest, type CompleteResponse, type ModelProvider, type StreamEvent } from './provider.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

// Preserve Gemini 3.x thoughtSignature across multi-turn tool calls (bounded cache).
const thoughtSignatures = new Map<string, string>();
function rememberThoughtSignature(id: string, sig: string | undefined) {
  if (!sig) return;
  if (thoughtSignatures.size > 500) {
    const first = thoughtSignatures.keys().next().value;
    if (first) thoughtSignatures.delete(first);
  }
  thoughtSignatures.set(id, sig);
}

function cleanSchemaForGemini(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== 'object') return { type: 'OBJECT', properties: {} };
  const s = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (typeof s.type === 'string') out.type = s.type.toUpperCase();
  if (typeof s.description === 'string') out.description = s.description;
  if (Array.isArray(s.enum)) out.enum = s.enum;
  if (Array.isArray(s.required)) out.required = s.required;
  if (s.properties && typeof s.properties === 'object') {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(s.properties as Record<string, unknown>)) {
      props[k] = cleanSchemaForGemini(v);
    }
    out.properties = props;
  }
  if (s.items && typeof s.items === 'object') out.items = cleanSchemaForGemini(s.items);
  return out;
}

function toGeminiContents(messages: ChatMessage[]) {
  const idToName = new Map<string, string>();
  const contents: { role: 'user' | 'model'; parts: Record<string, unknown>[] }[] = [];

  for (const m of messages) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    if (typeof m.content === 'string') {
      contents.push({ role, parts: [{ text: m.content }] });
      continue;
    }
    const parts: Record<string, unknown>[] = [];
    for (const b of m.content) {
      if (b.type === 'text') {
        parts.push({ text: b.text });
      } else if (b.type === 'tool_use') {
        idToName.set(b.id, b.name);
        const sig = thoughtSignatures.get(b.id) ?? 'skip_thought_signature_validator';
        parts.push({
          functionCall: { id: b.id, name: b.name, args: b.input ?? {} },
          thoughtSignature: sig,
        });
      } else if (b.type === 'tool_result') {
        const name = idToName.get(b.tool_use_id) || 'tool';
        let parsed: unknown = b.content;
        try { parsed = JSON.parse(b.content); } catch { /* keep string */ }
        parts.push({
          functionResponse: { id: b.tool_use_id, name, response: { result: parsed } },
        });
      }
    }
    if (parts.length > 0) contents.push({ role, parts });
  }
  return contents;
}

/** How long to wait before the single retry of a throttled or overloaded call; null when waiting would not help (a daily quota) or would take too long. */
export function geminiRetryDelay(status: number, body: string): number | null {
  if (status === 503) return 1_000;
  if (status !== 429 || /PerDay/i.test(body)) return null;
  const hinted = /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(body)?.[1];
  const ms = hinted ? Math.ceil(Number(hinted) * 1000) + 250 : 2_000;
  return ms <= 10_000 ? ms : null;
}

/** Google Gemini REST adapter implementing Optezen's ModelProvider (with full tool-calling). */
export class GeminiProvider implements ModelProvider {
  readonly id = 'gemini';
  readonly model: string;
  private readonly apiKey: string;

  constructor(apiKey: string, model?: string) {
    this.apiKey = apiKey;
    this.model = model || DEFAULT_GEMINI_MODEL;
  }

  async complete(req: CompleteRequest & { signal?: AbortSignal }): Promise<CompleteResponse> {
    const timeout = AbortSignal.timeout(req.timeoutMs ?? 45_000);
    const signal = req.signal ? AbortSignal.any([timeout, req.signal]) : timeout;

    const payload: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: toGeminiContents(req.messages),
      generationConfig: { maxOutputTokens: req.maxTokens, temperature: 0.2 },
    };

    if (req.tools.length > 0) {
      payload.tools = [
        {
          functionDeclarations: req.tools.map((t) => ({
            name: t.name,
            description: t.description.slice(0, 500),
            parameters: cleanSchemaForGemini(t.input_schema),
          })),
        },
      ];
    }

    if (req.toolChoice) payload.toolConfig = { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: [req.toolChoice.name] } };

    let res: Response;
    try {
      const send = () => fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`,
        { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal },
      );
      res = await send();
      const wait = res.ok ? null : geminiRetryDelay(res.status, await res.clone().text());
      if (wait !== null) {
        await new Promise<void>((resolve, reject) => {
          const stop = () => { clearTimeout(timer); reject(signal.reason); };
          const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, wait);
          if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
        });
        res = await send();
      }
    } catch (e) {
      if (req.signal?.aborted) throw new AiProviderError('The request was cancelled.', 'cancelled');
      const isTimeout = (e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError';
      throw new AiProviderError(isTimeout ? 'The AI service took too long to respond.' : 'The AI service could not be reached.', isTimeout ? 'timeout' : 'unreachable');
    }

    if (!res.ok) {
      const kind = res.status === 401 || res.status === 403 ? 'auth' : res.status === 429 ? 'rate_limit' : res.status >= 500 ? 'overloaded' : 'http';
      throw new AiProviderError(`The AI service returned an error (${res.status}).`, kind, res.status);
    }

    const body = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string; thoughtSignature?: string; functionCall?: { id?: string; name: string; args?: unknown } }[] }; finishReason?: string }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const parts = body?.candidates?.[0]?.content?.parts ?? [];
    const content: CompleteResponse['content'] = [];
    let hasToolUse = false;
    let idx = 0;
    for (const p of parts) {
      if (typeof p.text === 'string' && p.text) content.push({ type: 'text', text: p.text });
      if (p.functionCall?.name) {
        hasToolUse = true;
        const callId = p.functionCall.id || `gem_${Date.now()}_${idx++}`;
        rememberThoughtSignature(callId, p.thoughtSignature);
        content.push({ type: 'tool_use', id: callId, name: p.functionCall.name, input: p.functionCall.args ?? {} });
      }
    }
    return {
      content,
      stopReason: hasToolUse ? 'tool_use' : 'end_turn',
      usage: {
        inputTokens: Number(body?.usageMetadata?.promptTokenCount ?? 0) || 0,
        outputTokens: Number(body?.usageMetadata?.candidatesTokenCount ?? 0) || 0,
      },
    };
  }

  async stream(req: CompleteRequest & { signal?: AbortSignal }, onEvent: (e: StreamEvent) => void): Promise<CompleteResponse> {
    const out = await this.complete(req);
    for (const b of out.content) {
      if (b.type === 'text' && b.text) onEvent({ type: 'text', text: b.text });
    }
    return out;
  }
}
