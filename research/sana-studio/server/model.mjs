export async function structuredReply(messages, schema, env, signal, maxTokens = 450) {
  const response = await fetch(new URL('/v1/chat/completions', env.SANA_MODEL_URL), {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.SANA_MODEL_KEY}` },
    body: JSON.stringify({
      messages,
      stream: false,
      temperature: 0,
      max_tokens: maxTokens,
      chat_template_kwargs: { enable_thinking: false },
      response_format: { type: 'json_schema', json_schema: { name: 'sana_tool', schema } },
    }),
  });
  if (!response.ok) throw new Error('unavailable');
  const result = await response.json();
  if (result.choices?.[0]?.finish_reason !== 'stop') throw new Error('unavailable');
  return JSON.parse(result.choices[0].message.content);
}

export function textHistory(history, limit = 3) {
  return history.slice(-limit).map(({ role, content }) => ({
    role,
    content: content
      .filter((part) => part.type === 'text')
      .map((part) => part.text)
      .join('\n')
      .slice(0, 4000),
  }));
}
