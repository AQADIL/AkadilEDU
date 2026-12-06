const MAX_BODY = 12 * 1024 * 1024;
import { basePrompt, prepareAssistant, assistantState } from './assistant.mjs';
import { authenticate, accessState, reserveRequest, recordForeground } from './access.mjs';
import { beginTurn, manageConversations } from './conversations.mjs';

export function validateMessages(value) {
  if (!Array.isArray(value) || !value.length || value.length > 20) throw new Error('context');
  let textLength = 0;
  let images = 0;
  const messages = value.map((message, index) => {
    if (message?.role !== (index % 2 ? 'assistant' : 'user')) throw new Error('request');
    if (!Array.isArray(message.content) || !message.content.length || message.content.length > 12)
      throw new Error('request');
    const content = message.content.map((part) => {
      if (part?.type === 'text' && typeof part.text === 'string' && part.text.trim()) {
        textLength += part.text.length;
        return { type: 'text', text: part.text };
      }
      if (message.role === 'user' && part?.type === 'image_url') {
        const url = part.image_url?.url;
        if (
          typeof url !== 'string' ||
          url.length > 2 * 1024 * 1024 ||
          !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(url)
        )
          throw new Error('file');
        const bytes = Buffer.from(url.split(',')[1], 'base64');
        if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) throw new Error('file');
        images++;
        return { type: 'image_url', image_url: { url } };
      }
      throw new Error('request');
    });
    return { role: message.role, content };
  });
  if (textLength > 14000 || images > 5 || messages.at(-1).role !== 'user')
    throw new Error('context');
  return messages;
}

export function systemPrompt(lang, context = {}) {
  return basePrompt(lang, context);
}

export async function* readEvents(body) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      if (data) yield JSON.parse(data);
    }
  }
}

export function chatMiddleware(
  env,
  services = { prepare: prepareAssistant, state: assistantState },
) {
  let busy = false;
  let activeCompletion = Promise.resolve();
  return async (req, res, next) => {
    if (!['/api/chat', '/api/state', '/api/conversations'].includes(req.url)) return next();
    const fail = (status, code) => {
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) return res.end(JSON.stringify({ error: code }) + '\n');
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: code }));
    };
    if (req.method !== 'POST') return fail(405, 'request');
    if (
      !env.SANA_ORIGIN ||
      req.headers.origin !== env.SANA_ORIGIN ||
      req.headers.host !== new URL(env.SANA_ORIGIN).host
    )
      return fail(403, 'request');
    if (!req.headers['content-type']?.startsWith('application/json')) return fail(415, 'request');
    if (req.url === '/api/conversations') {
      try {
        await (services.authenticate || authenticate)(req, env);
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 4096) throw new Error('request');
          chunks.push(chunk);
        }
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!body || typeof body !== 'object') throw new Error('request');
        if (['open', 'new', 'list'].includes(body.action)) await activeCompletion;
        const payload = manageConversations(req, res, env, body);
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(payload));
      } catch (error) {
        fail(
          error.message === 'authRequired' ? 401 : 400,
          error.message === 'authRequired' ? 'authRequired' : 'request',
        );
      }
      return;
    }
    if (req.url === '/api/state') {
      try {
        await (services.authenticate || authenticate)(req, env);
        const state = await services.state(req, res, env);
        const payload = JSON.stringify({
          ...state,
          access: (services.accessState || accessState)(req, env),
        });
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(payload);
      } catch (error) {
        fail(
          error.message === 'authRequired' ? 401 : 503,
          error.message === 'authRequired' ? 'authRequired' : 'unavailable',
        );
      }
      return;
    }
    if (busy) return fail(429, 'busy');
    if (!env.SANA_MODEL_URL || !env.SANA_MODEL_KEY) return fail(503, 'unavailable');
    const endpoint = new URL(env.SANA_MODEL_URL);
    if (
      endpoint.protocol !== 'http:' ||
      !['127.0.0.1', '[::1]', 'localhost'].includes(endpoint.hostname)
    )
      return fail(503, 'unavailable');
    busy = true;
    let finishRequest;
    activeCompletion = new Promise((resolve) => {
      finishRequest = resolve;
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    const abort = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', abort);
    let refund = () => {};
    let completed = false;
    let releaseForeground = () => {};
    let savedTurn;
    let savedMeta = null;
    let content = '';
    let finalStatus = 'stopped';
    try {
      if (!services.background) releaseForeground = recordForeground(env);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) throw new Error('context');
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!body || typeof body !== 'object') throw new Error('request');
      const history = validateMessages(body.messages);
      systemPrompt(body.lang);
      await (services.authenticate || authenticate)(req, env);
      refund = (services.reserveRequest || reserveRequest)(req, env);
      if (body.chatId) savedTurn = beginTurn(req, res, env, body, history.at(-1).content);
      const prepared = await services.prepare(req, res, body, history, env, controller.signal);
      savedMeta = prepared.event;
      const prompt = systemPrompt(body.lang, prepared.context);
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.write(
        JSON.stringify({
          meta: { ...prepared.event, access: (services.accessState || accessState)(req, env) },
        }) + '\n',
      );
      if (prepared.direct) {
        savedTurn?.save('', savedMeta, 'complete');
        savedTurn = null;
        completed = true;
        res.end(JSON.stringify({ done: true, truncated: false }) + '\n');
        return;
      }
      const upstream = await fetch(new URL('/v1/chat/completions', endpoint), {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(env.SANA_MODEL_KEY ? { Authorization: `Bearer ${env.SANA_MODEL_KEY}` } : {}),
        },
        body: JSON.stringify({
          messages: [{ role: 'system', content: prompt }, ...history],
          stream: true,
          temperature: 0.2,
          top_p: 0.9,
          max_tokens:
            prepared.context.action === 'solve' && !prepared.context.calculation ? 1300 : 900,
          reasoning_format: 'deepseek',
          reasoning_budget_tokens: 256,
          chat_template_kwargs: {
            enable_thinking: prepared.context.action === 'solve' && !prepared.context.calculation,
          },
        }),
      });
      if (!upstream.ok) throw new Error(upstream.status === 400 ? 'context' : 'unavailable');

      let finish = null;
      for await (const event of readEvents(upstream.body)) {
        if (event.error) throw new Error('unavailable');
        const choice = event.choices?.[0];
        const delta = choice?.delta?.content;
        if (typeof delta === 'string' && delta) {
          content += delta;
          res.write(JSON.stringify({ text: delta }) + '\n');
        }
        if (choice?.finish_reason) finish = choice.finish_reason;
      }
      if (!content.trim() || !finish) throw new Error('interrupted');
      finalStatus = finish === 'length' ? 'truncated' : 'complete';
      savedTurn?.save(content, savedMeta, finalStatus);
      savedTurn = null;
      completed = true;
      res.end(JSON.stringify({ done: true, truncated: finish === 'length' }) + '\n');
    } catch (error) {
      const allowed = [
        'context',
        'request',
        'file',
        'interrupted',
        'noQuestions',
        'staleQuestion',
        'activity',
        'authRequired',
        'verifyEmail',
        'guestLimit',
        'historyFull',
      ];
      const code =
        error instanceof SyntaxError
          ? 'request'
          : controller.signal.aborted
            ? 'timeout'
            : allowed.includes(error.message)
              ? error.message
              : 'unavailable';
      if (!res.destroyed) {
        if (res.headersSent) res.end(JSON.stringify({ error: code }) + '\n');
        else
          fail(
            ['authRequired', 'verifyEmail', 'guestLimit'].includes(code)
              ? 401
              : ['request', 'file', 'context'].includes(code)
                ? 400
                : 503,
            code,
          );
      }
    } finally {
      try {
        savedTurn?.save(content, savedMeta, controller.signal.aborted ? 'stopped' : 'failed');
      } catch {
        completed = false;
      }
      releaseForeground();
      if (!completed) refund();
      clearTimeout(timer);
      res.off('close', abort);
      busy = false;
      finishRequest();
    }
  };
}
