import { structuredReply, textHistory } from './model.mjs';
import { renderActivity } from './activity-renderer.mjs';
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
  const spec = await structuredReply(
    [
      {
        role: 'system',
        content:
          'Select a supported educational simulation for the learner. Return kind and values. Kinds: circle (area and circumference), fraction (part of ONE whole), linear (y=ax+b), quadratic (y=ax^2+bx+c), probability (equally likely finite outcomes), motion (constant speed s=v*t). Use unsupported for topics outside these definitions, quiz requests, unrelated subjects, wave or acceleration simulations. Values is an integer array in control order; use [] when no specific values are requested. Controls: circle [radius 1..10]; fraction [numerator 0..12, denominator 1..12]; linear [a -5..5,b -10..10,x -5..5]; quadratic [a -3..3,b -6..6,c -10..10,x -5..5]; probability [favorable 0..10,total 1..10]; motion [speed 0..30 m/s,time 0..20 s]. Never fabricate an alternative topic. If requested values are outside the supported ranges, use unsupported. Use the preceding conversation for follow-ups.',
      },
      ...textHistory(history),
    ],
    {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: [
            'circle',
            'fraction',
            'linear',
            'quadratic',
            'probability',
            'motion',
            'unsupported',
          ],
        },
        values: { type: 'array', items: { type: 'integer' }, maxItems: 4 },
      },
      required: ['kind', 'values'],
      additionalProperties: false,
    },
    env,
    signal,
    180,
  );
  if (spec.kind === 'unsupported') return null;
  const rendered = renderActivity(spec, lang);
  return { ...validateActivity(rendered), kind: rendered.kind, values: rendered.values };
}
