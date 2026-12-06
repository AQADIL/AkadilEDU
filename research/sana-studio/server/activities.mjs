import { randomUUID } from 'node:crypto';
import { Script } from 'node:vm';

export function validateActivity(value) {
  if (typeof value?.html === 'string')
    value = {
      ...value,
      html: value.html
        .replace(/<!doctype[^>]*>/gi, '')
        .replace(/<\/?(?:html|head|body)\b[^>]*>/gi, '')
        .replace(/<meta\s+charset\s*=\s*["'][^"']+["']\s*\/?\s*>/gi, '')
        .replace(
          /<meta\s+name\s*=\s*["']viewport["']\s+content\s*=\s*["'][^"']*["']\s*\/?\s*>/gi,
          '',
        )
        .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, ''),
    };
  if (
    !value ||
    typeof value.title !== 'string' ||
    !value.title.trim() ||
    value.title.length > 120 ||
    typeof value.html !== 'string' ||
    value.html.length > 60000 ||
    !/<(?:div|main|section|canvas|svg)\b/i.test(value.html)
  )
    throw new Error('activity');
  for (const script of value.html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      new Script(script[1]);
    } catch {
      throw new Error('activitySyntax');
    }
  }
  if (
    /<(?:iframe|object|embed|base|form|link|meta)\b|\bon\w+\s*=|\b(?:fetch|XMLHttpRequest|WebSocket|Worker|eval|importScripts)\s*\(|\bimport\s|\b(?:window\s*\.\s*(?:parent|top|opener|location)|(?:parent|top|opener|location|localStorage|sessionStorage)\s*[.[(=])|document\s*\.\s*(?:cookie|domain|write)|https?:\/\/|<script[^>]+src\s*=/i.test(
      value.html,
    )
  )
    throw new Error('activity');
  return { id: randomUUID(), title: value.title.trim(), html: value.html };
}

export async function generateActivity(history, lang, env, signal) {
  const language = { kk: 'Kazakh', ru: 'Russian', en: 'English' }[lang];
  if (!language) throw new Error('request');
  const request = history.slice(-3).map((message) => ({
    role: message.role,
    content: message.content
      .filter((part) => part.type === 'text')
      .map((part) => part.text)
      .join('\n')
      .slice(0, 4000),
  }));
  let repair = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(new URL('/v1/chat/completions', env.SANA_MODEL_URL), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.SANA_MODEL_KEY}`,
      },
      body: JSON.stringify({
        stream: false,
        temperature: 0.2,
        max_tokens: 2600,
        chat_template_kwargs: { enable_thinking: false },
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'learning_activity',
            schema: {
              type: 'object',
              properties: { title: { type: 'string' }, html: { type: 'string' } },
              required: ['title', 'html'],
              additionalProperties: false,
            },
          },
        },
        messages: [
          {
            role: 'system',
            content: `Create one small, complete, working interactive educational HTML activity requested by the learner. All visible text must be in ${language}. Return JSON with title and html. The html is a body fragment with inline style and one inline script, not Markdown. No external libraries, network, URLs, imports, forms, iframes, images, storage, parent/top/window.location access, eval or inline onclick/oninput attributes. Use addEventListener. Use only standard DOM, HTML, CSS, SVG or canvas and simple finite calculations. Implement meaningful input, feedback and reset. For each variable use exactly one range input and an output label; do not create a second number input. Read Number(slider.value) inside update(), register slider.addEventListener("input", update), and call update() initially and after reset. When a slider changes a quantity, its visual representation must change too: use a fixed SVG viewBox or fixed canvas coordinate system, and update the relevant shape radius or position. Never cancel a changing input by dividing by that same input. Use width:100% and max-width for all visual containers; avoid fixed mobile widths. For a game award points only after actual correct answers; never fake progress. Compute answers mathematically, do not make unsupported claims about mastery. Prefer an understandable visual simulation with a slider and formula, or a small quiz. Validate numeric input and handle zero/negative values where relevant. Keep under 120 lines and 12000 characters. Use responsive layout with min-width:0, no fixed page width, touch targets at least 40px, readable contrast, blue accent, system font. Use buttons type=button. Do not use emoji. Do not reproduce unknown course content. If a request lacks a topic, use the preceding math conversation. The enclosing app will isolate the HTML; do not implement security controls inside the activity.`,
          },
          ...request,
          ...repair,
        ],
      }),
    });
    if (!response.ok) throw new Error('unavailable');
    const result = await response.json();
    if (result.choices?.[0]?.finish_reason !== 'stop') throw new Error('activity');
    if (attempt === 0) {
      repair = [
        { role: 'assistant', content: result.choices[0].message.content },
        {
          role: 'user',
          content:
            'Review the activity as a mathematics teacher and JavaScript debugger. Return the complete corrected JSON, not commentary. Independently derive every formula from the original request and verify constants and units. Mentally calculate the output at the minimum, midpoint and maximum inputs. For a circle, area is Math.PI * radius * radius, not radius squared alone. Trace every event handler. Simplify to ONE range input per variable, removing duplicate number inputs. Inside update() read Number(slider.value), update the output label, computed result and shape. Register update on the range input event. Reset the range value and call update. Display decimal results with toFixed(2), not integer rounding. Use a fixed SVG coordinate system; keep the shape centered and its maximum size inside the viewBox with padding. Verify that different inputs visibly change the result and shape. Remove unsupported claims and fix all discovered errors. Keep the original language and task.',
        },
      ];
      continue;
    }
    try {
      return validateActivity(JSON.parse(result.choices[0].message.content));
    } catch (error) {
      if (attempt === 2 || !['activity', 'activitySyntax'].includes(error.message))
        throw new Error('activity');
      repair = [
        { role: 'assistant', content: result.choices[0].message.content },
        {
          role: 'user',
          content:
            'The activity failed validation. Return the complete corrected JSON. Use a body fragment, no metadata or external resources. JavaScript must compile: use actual line breaks, never literal backslash-n outside a string. Use addEventListener and no inline handlers. Keep the original learning task.',
        },
      ];
    }
  }
  throw new Error('activity');
}
