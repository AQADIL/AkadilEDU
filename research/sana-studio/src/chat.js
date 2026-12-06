export async function streamReply(request, signal, onText, onMeta, token) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'unavailable');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) throw new Error('interrupted');
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.error) throw new Error(event.error);
        if (event.text) onText(event.text);
        if (event.meta) onMeta?.(event.meta);
        if (event.done) return { truncated: event.truncated };
      }
    }
    signal.throwIfAborted();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function conversationContext(turns, currentContent, retryId) {
  const textLength = (content) =>
    content.reduce((total, part) => total + (part.type === 'text' ? part.text.length : 0), 0);
  let remaining = 14000 - textLength(currentContent);
  if (remaining < 0) throw new Error('context');
  let images = Math.max(0, 5 - currentContent.filter((part) => part.type === 'image_url').length);
  const pairs = [];
  for (const turn of [...turns].reverse()) {
    if (turn.id === retryId || !['complete', 'truncated', 'stopped'].includes(turn.status))
      continue;
    const meta = turn.meta || {};
    const summary = {
      action: meta.action,
      calculation: meta.calculation && {
        operation: meta.calculation.operation,
        input: meta.calculation.input,
        exact: meta.calculation.exact,
      },
      activity: meta.activity && {
        kind: meta.activity.kind,
        title: meta.activity.title,
        values: meta.activity.values,
      },
      diagnostic: meta.diagnostic && {
        text: meta.diagnostic.text,
        options: meta.diagnostic.options,
      },
      feedback: meta.feedback && {
        correct: meta.feedback.correct,
        expected: meta.feedback.expected,
      },
      plan: meta.plan?.topics?.map(({ title, status }) => ({ title, status })),
      identity: meta.identity,
      sources: meta.sources?.map(({ title, excerpt }) => ({ title, excerpt })),
    };
    const answer = turn.answer || JSON.stringify(summary);
    if (!answer.trim() || answer === '{}') continue;
    const content = turn.content.filter((part) => part.type === 'text');
    const cost = textLength(content) + answer.length;
    if (cost > remaining || pairs.length === 9) break;
    if (images && pairs.length === 0) {
      const photos = turn.content.filter((part) => part.type === 'image_url').slice(0, images);
      content.push(...photos);
      images -= photos.length;
    }
    if (!content.length) continue;
    remaining -= cost;
    pairs.unshift([
      { role: 'user', content },
      { role: 'assistant', content: [{ type: 'text', text: answer }] },
    ]);
  }
  return pairs.flat();
}

function imagePart(canvas) {
  return { type: 'image_url', image_url: { url: canvas.toDataURL('image/jpeg', 0.86) } };
}

async function imageContent(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return imagePart(canvas);
  } finally {
    bitmap.close();
  }
}

async function pdfContent(file, signal) {
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  });
  task.onPassword = () => {
    task.destroy();
  };
  const abort = () => {
    task.destroy();
  };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 3) throw new Error('pdfPages');
    const parts = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(index);
      const viewport = page.getViewport({ scale: 1 });
      const scaled = page.getViewport({ scale: 1280 / Math.max(viewport.width, viewport.height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(scaled.width);
      canvas.height = Math.ceil(scaled.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: scaled }).promise;
      parts.push(
        { type: 'text', text: `${file.name} [${index}/${pdf.numPages}]` },
        imagePart(canvas),
      );
      page.cleanup();
    }
    return parts;
  } finally {
    signal.removeEventListener('abort', abort);
    await task.destroy();
  }
}

export async function prepareContent(text, attachments, signal) {
  const content = text.trim() ? [{ type: 'text', text: text.trim() }] : [];
  for (const attachment of attachments) {
    signal.throwIfAborted();
    const file = attachment.file;
    if (file.type.startsWith('image/')) {
      content.push({ type: 'text', text: file.name }, await imageContent(file));
    } else if (file.type === 'text/plain') {
      const body = await file.text();
      if (!body.trim()) throw new Error('file');
      if (body.length > 10000) throw new Error('context');
      content.push({ type: 'text', text: `${file.name}\n${body}` });
    } else if (file.type === 'application/pdf') {
      content.push(...(await pdfContent(file, signal)));
    } else throw new Error('file');
  }
  if (content.filter((part) => part.type === 'image_url').length > 5) throw new Error('context');
  signal.throwIfAborted();
  return content;
}
