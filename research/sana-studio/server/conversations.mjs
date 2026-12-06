import path from 'node:path';
import { getSession } from './learning.mjs';

const validId = (value) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);

function storage(req, res, env) {
  const session = getSession(req, res, {
    ...env,
    SANA_SESSION_DIR: path.join(env.SANA_SESSION_DIR, 'conversations'),
  });
  session.state.chats ||= [];
  return session;
}

function overview(state) {
  return {
    activeId: state.activeId || null,
    chats: state.chats
      .map(({ id, title, updatedAt, pinned }) => ({ id, title, updatedAt, pinned: !!pinned }))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt),
  };
}

export function manageConversations(req, res, env, body) {
  const session = storage(req, res, env);
  const { state } = session;
  const chat = state.chats.find((item) => item.id === body.id);
  switch (body.action) {
    case 'list':
      return {
        ...overview(state),
        chat: state.chats.find((item) => item.id === state.activeId) || null,
      };
    case 'open':
      if (!chat) throw new Error('request');
      state.activeId = chat.id;
      break;
    case 'new':
      state.activeId = null;
      break;
    case 'rename':
      if (!chat || typeof body.title !== 'string' || !body.title.trim() || body.title.length > 100)
        throw new Error('request');
      chat.title = body.title.trim();
      break;
    case 'pin':
      if (!chat) throw new Error('request');
      chat.pinned = !chat.pinned;
      break;
    case 'delete':
      if (!chat) throw new Error('request');
      state.chats = state.chats.filter((item) => item.id !== chat.id);
      if (state.activeId === chat.id) state.activeId = null;
      break;
    default:
      throw new Error('request');
  }
  session.save();
  return {
    ...overview(state),
    chat: state.chats.find((item) => item.id === state.activeId) || null,
  };
}

export function beginTurn(req, res, env, body, content) {
  if (!validId(body.chatId) || !validId(body.turnId)) throw new Error('request');
  const session = storage(req, res, env);
  let chat = session.state.chats.find((item) => item.id === body.chatId);
  const question = typeof body.question === 'string' ? body.question.slice(0, 14000) : '';
  const names = Array.isArray(body.names)
    ? body.names
        .filter((name) => typeof name === 'string')
        .slice(0, 5)
        .map((name) => name.slice(0, 255))
    : [];
  if (!chat) {
    if (session.state.chats.length >= 200) throw new Error('historyFull');
    chat = {
      id: body.chatId,
      title: (question || names[0] || content.find((part) => part.text)?.text || '').slice(0, 80),
      turns: [],
    };
    session.state.chats.push(chat);
  }
  if (chat.turns.length >= 200 && !chat.turns.some((turn) => turn.id === body.turnId))
    throw new Error('historyFull');
  const turn = {
    id: body.turnId,
    question,
    names,
    content,
    answer: '',
    status: 'pending',
    meta: null,
  };
  if (body.answer && typeof body.answer === 'object' && JSON.stringify(body.answer).length < 2048)
    turn.answerPayload = body.answer;
  if (typeof body.practiceLessonId === 'string')
    turn.practiceLessonId = body.practiceLessonId.slice(0, 255);
  const previous = chat.turns.findIndex((item) => item.id === turn.id);
  if (previous >= 0) chat.turns[previous] = turn;
  else chat.turns.push(turn);
  chat.updatedAt = Date.now();
  session.state.activeId = chat.id;
  if (Buffer.byteLength(JSON.stringify(session.state)) > 100 * 1024 * 1024)
    throw new Error('historyFull');
  session.save();
  return {
    save(answer, meta, status) {
      const current = storage(req, { setHeader() {} }, env);
      const stored = current.state.chats.find((item) => item.id === chat.id);
      const target = stored?.turns.find((item) => item.id === turn.id);
      if (!target) return;
      Object.assign(target, { answer, meta, status });
      stored.updatedAt = Date.now();
      current.save();
    },
  };
}
