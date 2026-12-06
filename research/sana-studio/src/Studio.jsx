import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  ArrowUpRight,
  BookOpen,
  ScanLine,
  LineChart,
  FileText,
  FolderOpen,
  Menu,
  MessageSquare,
  Moon,
  Paperclip,
  Plus,
  Route,
  RotateCcw,
  Square,
  Sun,
  X,
} from 'lucide-react';
import { messages } from './i18n';
import { fileError, formatFileSize, MAX_FILES } from './files';
import AttachmentDock from './AttachmentDock';
import ConversationList from './ConversationList';
import ComposerEdge from './ComposerEdge';
import ChatResponse from './ChatResponse';
import LearningTools, { StudyPlan } from './LearningTools';
import { prepareContent, streamReply, conversationContext } from './chat';
import './style.css';

export default function Studio() {
  const embedded = new URLSearchParams(window.location.search).get('embedded') === '1';
  const [lang, setLang] = useState(() => {
    const value = new URLSearchParams(window.location.search).get('lang');
    return messages[value] ? value : 'ru';
  });
  const t = messages[lang];
  const [token, setToken] = useState(embedded ? undefined : null);
  const [access, setAccess] = useState(null);
  const [loginReason, setLoginReason] = useState(null);
  const account = useRef(null);
  const [dark, setDark] = useState(false);
  const [learning, setLearning] = useState(null);
  const [stateError, setStateError] = useState(false);
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState([]);
  const [chats, setChats] = useState([]);
  const [chatId, setChatId] = useState(() => crypto.randomUUID());
  const [historyReady, setHistoryReady] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [copiedTurn, setCopiedTurn] = useState(null);
  const [showLatest, setShowLatest] = useState(false);
  const completion = useRef(Promise.resolve());
  const historyRequest = useRef(null);
  const drafts = useRef(new Map());
  const rail = useRef(null);
  const menuButton = useRef(null);
  const transcript = useRef(null);
  const copyTimer = useRef(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const historyOwner = useRef(undefined);
  const [busy, setBusy] = useState(false);
  const request = useRef(null);
  const latest = useRef(null);
  const [files, setFiles] = useState([]);
  const [panel, setPanel] = useState(null);
  const [menu, setMenu] = useState(false);
  const [drag, setDrag] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const attachButton = useRef(null);
  const [error, setError] = useState('');
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef(null);
  const [selected, setSelected] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const input = useRef(null);
  const textarea = useRef(null);
  const depth = useRef(0);
  const dialog = useRef(null);
  const urls = useRef(new Set());
  const reduced = useReducedMotion();
  const animation = reduced ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 30 };

  useEffect(() => {
    if (!embedded || !import.meta.env.VITE_SANA_PARENT_ORIGIN) return;
    const origin = import.meta.env.VITE_SANA_PARENT_ORIGIN;
    const receive = (event) => {
      if (event.origin !== origin || event.source !== window.parent) return;
      if (event.data?.type === 'sana:auth') {
        if (account.current !== event.data.uid) {
          request.current?.abort();
          historyRequest.current?.abort();
          drafts.current.clear();
          setMenu(false);
          setCopiedTurn(null);
          setTurns([]);
          setChats([]);
          setHistoryReady(false);
          historyOwner.current = undefined;
          urls.current.forEach((url) => URL.revokeObjectURL(url));
          urls.current.clear();
          setFiles([]);
          setDraft('');
          setSelected(null);
          setPanel(null);
          setAccess(null);
          setLearning(null);
          setLoginReason(null);
          setError('');
          account.current = event.data.uid;
        }
        setToken(typeof event.data.token === 'string' ? event.data.token : null);
        return;
      }
      if (event.data?.type !== 'sana:appearance') return;
      if (messages[event.data.language]) setLang(event.data.language);
      if (typeof event.data.dark === 'boolean') setDark(event.data.dark);
    };
    window.addEventListener('message', receive);
    window.parent.postMessage({ type: 'sana:ready' }, origin);
    return () => window.removeEventListener('message', receive);
  }, [embedded]);

  useEffect(() => {
    if (token === undefined) return;
    const controller = new AbortController();
    fetch('/api/state', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: '{}',
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error('unavailable');
        return response.json();
      })
      .then((state) => {
        setAccess(state.access);
        setStateError(false);
        setLearning(state);
      })
      .catch(() => {
        if (!controller.signal.aborted) setStateError(true);
      });
    return () => controller.abort();
  }, [token, historyVersion]);

  useEffect(() => {
    if (token === undefined || !access || historyOwner.current === account.current) return;
    const controller = new AbortController();
    fetch('/api/conversations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action: 'list' }),
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error('history');
        return response.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        historyOwner.current = account.current;
        setChats(data.chats);
        setChatId(data.activeId || crypto.randomUUID());
        setTurns(
          (data.chat?.turns || []).map((turn) => ({
            ...turn,
            status: turn.status === 'pending' ? 'stopped' : turn.status,
          })),
        );
        setHistoryReady(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(messages[lang].historyError);
          setHistoryReady(false);
        }
      });
    return () => controller.abort();
  }, [token, lang, access, historyVersion]);

  async function historyAction(action, id, title) {
    if (action === 'open' && id === chatId) {
      setMenu(false);
      setPanel(null);
      return true;
    }
    if (historyRequest.current || token === undefined) return false;
    const controller = new AbortController();
    historyRequest.current = controller;
    const owner = account.current;
    setHistoryBusy(true);
    try {
      if (request.current && ['open', 'new', 'delete'].includes(action)) {
        request.current.abort();
        await completion.current;
      }
      controller.signal.throwIfAborted();
      const response = await fetch('/api/conversations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action, id, title }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('history');
      const data = await response.json();
      if (owner !== account.current || controller.signal.aborted) return false;
      setChats(data.chats);
      if (action === 'open' || action === 'new' || (action === 'delete' && id === chatId)) {
        if (action === 'open') drafts.current.set(chatId, { text: draft, files });
        else drafts.current.delete(action === 'delete' ? id : chatId);
        reset(action === 'open');
        const nextId = data.activeId || crypto.randomUUID();
        const nextDraft = drafts.current.get(nextId);
        setDraft(nextDraft?.text || '');
        setFiles(nextDraft?.files || []);
        setChatId(nextId);
        setShowLatest(false);
        setTurns(
          (data.chat?.turns || []).map((turn) => ({
            ...turn,
            status: turn.status === 'pending' ? 'stopped' : turn.status,
          })),
        );
      }
      return true;
    } catch {
      if (!controller.signal.aborted && owner === account.current) setError(t.historyError);
      return false;
    } finally {
      if (historyRequest.current === controller) {
        historyRequest.current = null;
        setHistoryBusy(false);
      }
    }
  }

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [lang, dark]);
  useEffect(
    () => () => {
      clearTimeout(typingTimer.current);
      clearTimeout(copyTimer.current);
      historyRequest.current?.abort();
    },
    [],
  );
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);
  useEffect(() => {
    const key = (event) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        if (uploadOpen) attachButton.current?.focus();
        setUploadOpen(false);
        depth.current = 0;
        setDrag(false);
        setPanel(null);
        setMenu(false);
        setSelected(null);
        setConfirm(false);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [uploadOpen]);

  useEffect(() => {
    const preventFileNavigation = (event) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
      if (event.type === 'drop') {
        depth.current = 0;
        setDrag(false);
      }
    };
    const cancelDrag = () => {
      depth.current = 0;
      setDrag(false);
    };
    window.addEventListener('dragover', preventFileNavigation);
    window.addEventListener('drop', preventFileNavigation);
    window.addEventListener('dragend', cancelDrag);
    window.addEventListener('blur', cancelDrag);
    return () => {
      window.removeEventListener('dragover', preventFileNavigation);
      window.removeEventListener('drop', preventFileNavigation);
      window.removeEventListener('dragend', cancelDrag);
      window.removeEventListener('blur', cancelDrag);
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    const previous = document.activeElement;
    const node = rail.current;
    const target =
      node?.querySelector('.history-open[aria-current="page"]') || node?.querySelector('.new-chat');
    target?.focus();
    const trap = (event) => {
      if (event.key !== 'Tab' || (!embedded && window.innerWidth > 760)) return;
      const focusable = Array.from(
        node.querySelectorAll('button:not(:disabled), input, a[href]'),
      ).filter((item) => item.getClientRects().length);
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    node?.addEventListener('keydown', trap);
    return () => {
      node?.removeEventListener('keydown', trap);
      previous?.focus();
    };
  }, [menu, embedded]);

  async function copyAnswer(turn) {
    const calculation = turn.meta?.calculation;
    const text =
      turn.answer ||
      (calculation
        ? calculation.steps
            ?.map((step) => `${t.mathSteps[step.label]}\n${step.latex}`)
            .join('\n\n') || `${calculation.input} = ${calculation.latex}`
        : '');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTurn(turn.id);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopiedTurn(null), 1800);
    } catch {
      setError(t.copyError);
    }
  }

  function scrollLatest() {
    transcript.current?.scrollTo({
      top: transcript.current.scrollHeight,
      behavior: reduced ? 'instant' : 'smooth',
    });
    setShowLatest(false);
  }

  function attach(incoming) {
    if (request.current) return;
    let rejection = '';
    const accepted = [];
    for (const file of incoming) {
      const problem = fileError(file, files.length + accepted.length);
      if (problem) {
        rejection = t.fileErrors[problem];
        continue;
      }
      if (
        [...files, ...accepted].some(
          (x) => x.name === file.name && x.size === file.size && x.modified === file.lastModified,
        )
      )
        continue;
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      accepted.push({
        id: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        modified: file.lastModified,
        type: file.type,
        file,
        url,
      });
    }
    setFiles((current) => [...current, ...accepted]);
    if (accepted.length) {
      setUploadOpen(false);
      textarea.current?.focus();
    }
    setError(rejection);
  }
  function remove(id) {
    const file = files.find((x) => x.id === id);
    if (file) {
      URL.revokeObjectURL(file.url);
      urls.current.delete(file.url);
    }
    setFiles((current) => current.filter((x) => x.id !== id));
  }
  function reset(keepFiles = false) {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setTurns([]);
    if (!keepFiles)
      files.forEach((file) => {
        URL.revokeObjectURL(file.url);
        urls.current.delete(file.url);
      });
    setFiles([]);
    setUploadOpen(false);
    setDraft('');
    setError('');
    setConfirm(false);
    setMenu(false);
    textarea.current?.focus();
  }
  async function send(retryId, diagnosticAnswer, message, practiceLessonId) {
    if (token === undefined || !historyReady || historyBusy) return;
    if (!access?.authenticated && access?.remaining === 0) {
      setLoginReason('guestLimit');
      return;
    }
    if (request.current || (!retryId && !message && !draft.trim() && !files.length)) return;
    const controller = new AbortController();
    let finish;
    completion.current = new Promise((resolve) => {
      finish = resolve;
    });
    const requestAccount = account.current;
    request.current = controller;
    setBusy(true);
    setError('');
    setUploadOpen(false);
    const id = retryId || crypto.randomUUID();
    const question = message || draft.trim();
    try {
      const existing = retryId ? turns.find((turn) => turn.id === retryId) : null;
      const answerPayload = existing?.answerPayload || diagnosticAnswer;
      const content =
        existing?.content || (await prepareContent(question, files, controller.signal));
      controller.signal.throwIfAborted();
      const history = conversationContext(turns, content, id);
      if (existing)
        setTurns((current) =>
          current.map((turn) =>
            turn.id === id ? { ...turn, answer: '', meta: null, status: 'pending' } : turn,
          ),
        );
      else {
        setTurns((current) => [
          ...current,
          {
            id,
            question,
            content,
            answerPayload,
            practiceLessonId,
            names: files.filter((file) => !file.type.startsWith('image/')).map((file) => file.name),
            answer: '',
            status: 'pending',
          },
        ]);
        setDraft('');
        drafts.current.delete(chatId);
        files.forEach((file) => {
          URL.revokeObjectURL(file.url);
          urls.current.delete(file.url);
        });
        setFiles([]);
      }
      requestAnimationFrame(() =>
        latest.current?.scrollIntoView({
          block: 'start',
          behavior: reduced ? 'instant' : 'smooth',
        }),
      );
      const result = await streamReply(
        {
          lang,
          chatId,
          turnId: id,
          question: existing?.question ?? question,
          names:
            existing?.names ||
            files.filter((file) => !file.type.startsWith('image/')).map((file) => file.name),
          answer: answerPayload,
          practiceLessonId: existing?.practiceLessonId || practiceLessonId,
          messages: [...history, { role: 'user', content }],
        },
        controller.signal,
        (text) => {
          setTurns((current) =>
            current.map((turn) =>
              turn.id === id ? { ...turn, answer: turn.answer + text } : turn,
            ),
          );
        },
        (meta) => {
          if (controller.signal.aborted || requestAccount !== account.current) return;
          if (meta.access) setAccess(meta.access);
          setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, meta } : turn)));
          if (meta.plan) setLearning((current) => ({ ...current, plan: meta.plan }));
        },
        token,
      );
      setTurns((current) =>
        current.map((turn) =>
          turn.id === id ? { ...turn, status: result.truncated ? 'truncated' : 'complete' } : turn,
        ),
      );
    } catch (cause) {
      const stopped = controller.signal.aborted;
      setTurns((current) =>
        current.map((turn) =>
          turn.id === id ? { ...turn, status: stopped ? 'stopped' : 'failed' } : turn,
        ),
      );
      if (!stopped) {
        if (['authRequired', 'verifyEmail', 'guestLimit'].includes(cause.message))
          setLoginReason(cause.message);
        else setError(t.chatErrors[cause.message] || t.chatErrors.unavailable);
      }
    } finally {
      finish();
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
        fetch('/api/conversations', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ action: 'list' }),
        })
          .then((response) => (response.ok ? response.json() : Promise.reject()))
          .then((data) => {
            if (account.current === requestAccount && !historyRequest.current) setChats(data.chats);
          })
          .catch(() => {
            if (account.current === requestAccount) setError(t.historyError);
          });
      }
    }
  }
  function practice(topic) {
    if (!access?.authenticated || !access.verified) {
      setLoginReason(access?.authenticated ? 'verifyEmail' : 'authRequired');
      return;
    }
    setPanel(null);
    send(null, null, t.practiceTopic.replace('{topic}', topic.title), topic.lessonId);
  }
  function signIn(destination = 'login') {
    if (destination === 'login' && access?.authenticated && !access.verified)
      destination = 'email-verification-required';
    const origin = import.meta.env.VITE_SANA_PARENT_ORIGIN;
    if (!origin) return;
    if (embedded) window.parent.postMessage({ type: 'sana:login', destination }, origin);
    else window.location.assign(new URL(`/${destination}`, origin));
  }
  function openPanel(value) {
    setPanel(value === panel ? null : value);
    setMenu(false);
  }
  const sheet = selected || confirm;
  useEffect(() => {
    if (!sheet) return;
    const previousFocus = document.activeElement;
    dialog.current?.showModal();
    return () => previousFocus?.focus();
  }, [sheet]);

  return (
    <MotionConfig reducedMotion="user" transition={animation}>
      <div className={`studio ${embedded ? 'embedded' : ''}`}>
        <AnimatePresence>
          {menu && (
            <motion.button
              key="scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="nav-scrim"
              aria-label={t.close}
              onClick={() => setMenu(false)}
            />
          )}
        </AnimatePresence>
        <aside ref={rail} className={`rail ${menu ? 'mobile-open' : ''}`} aria-label={t.recent}>
          <button
            className="icon-button rail-close"
            aria-label={t.close}
            onClick={() => setMenu(false)}
          >
            <X size={18} />
          </button>
          <a
            className="brand"
            aria-label={t.brand}
            href="#"
            onClick={(event) => {
              event.preventDefault();
              setPanel(null);
            }}
          >
            <span className="brand-logo">
              <img src="/academy-logo.png" alt="" />
            </span>
          </a>
          <button
            className="new-chat"
            disabled={historyBusy || !historyReady}
            onClick={() => (draft || files.length ? setConfirm(true) : historyAction('new'))}
          >
            <Plus size={18} />
            {t.newChat}
          </button>
          <nav>
            {[
              [null, MessageSquare, 'chat'],
              ['materials', FolderOpen, 'materials'],
              ['plan', Route, 'plan'],
            ].map(([key, Icon, label]) => (
              <button
                key={label}
                className={panel === key ? 'nav-item active' : 'nav-item'}
                onClick={() => {
                  setPanel(key);
                  setMenu(false);
                }}
              >
                <Icon size={19} />
                {t[label]}
                {panel === key && <motion.span layoutId="nav-active" className="nav-dot" />}
              </button>
            ))}
          </nav>
          <ConversationList
            chats={chats}
            activeId={chatId}
            disabled={historyBusy}
            loading={!historyReady}
            onAction={historyAction}
            t={t}
            lang={lang}
          />
        </aside>
        <div className="workspace">
          <header>
            <div className="header-left">
              <button
                ref={menuButton}
                className="icon-button mobile-menu"
                onClick={() => setMenu(!menu)}
                aria-label={t.recent}
                aria-expanded={menu}
              >
                <Menu />
              </button>
              <span className="mobile-brand brand-logo">
                <img src="/academy-logo.png" alt={t.brand} />
              </span>
              <span className="sana-word">
                {t.name}
                <span className="word-dot" />
              </span>
              <span className="subtitle">{t.subtitle}</span>
            </div>
            <div className="header-right">
              {embedded && (
                <button
                  className="icon-button"
                  aria-label={t.newChat}
                  disabled={historyBusy || !historyReady}
                  onClick={() => (draft || files.length ? setConfirm(true) : historyAction('new'))}
                >
                  <Plus size={19} />
                </button>
              )}
              <button
                className="plan-toggle"
                aria-pressed={panel === 'plan'}
                onClick={() => openPanel('plan')}
              >
                <Route size={18} />
                <span>{t.plan}</span>
              </button>
              <select
                aria-label={t.language}
                value={lang}
                onChange={(event) => setLang(event.target.value)}
              >
                <option value="kk">ҚАЗ</option>
                <option value="ru">РУС</option>
                <option value="en">ENG</option>
              </select>
              <button
                className="icon-button theme-switch"
                aria-label={t.theme}
                onClick={() => setDark(!dark)}
              >
                {dark ? <Sun size={19} /> : <Moon size={19} />}
              </button>
              <button
                className={`icon-button ${panel ? 'selected' : ''}`}
                aria-label={t.materials}
                onClick={() => openPanel('materials')}
              >
                <FolderOpen size={19} />
              </button>
            </div>
          </header>
          <div className="workarea">
            <main className={`conversation ${turns.length ? 'has-conversation' : ''}`}>
              {!turns.length && (
                <motion.section
                  key="welcome"
                  className="welcome"
                  initial={{ opacity: 0, y: reduced ? 0 : 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: reduced ? 0 : -15 }}
                >
                  <div className="welcome-top">
                    <div className="welcome-copy">
                      <h1>{t.title}</h1>
                      <p>{t.intro}</p>
                    </div>
                    <motion.div
                      className="mascot"
                      whileHover={reduced ? {} : { rotate: -3, y: -6 }}
                    >
                      <img src="/sana.png" alt={t.mascot} />
                    </motion.div>
                  </div>
                  <div className="prompt-list">
                    {t.prompts.map((prompt, index) => (
                      <motion.button
                        key={index}
                        initial={{ opacity: 0, x: reduced ? 0 : -12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: reduced ? 0 : index * 0.06 }}
                        onClick={() => {
                          setDraft(prompt.text);
                          textarea.current?.focus();
                        }}
                      >
                        {index === 0 ? (
                          <BookOpen size={18} />
                        ) : index === 1 ? (
                          <ScanLine size={18} />
                        ) : (
                          <LineChart size={18} />
                        )}
                        <span>
                          <strong>{prompt.label}</strong>
                          <small>{prompt.hint}</small>
                        </span>
                      </motion.button>
                    ))}
                  </div>
                </motion.section>
              )}
              {turns.length > 0 && (
                <motion.section
                  key={chatId}
                  ref={transcript}
                  className="chat-transcript"
                  aria-label={t.chat}
                  initial={{ opacity: reduced ? 1 : 0.6 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.18 }}
                  onScroll={(event) => {
                    const node = event.currentTarget;
                    setShowLatest(node.scrollHeight - node.scrollTop - node.clientHeight > 180);
                  }}
                >
                  {turns.map((turn, index) => (
                    <motion.article
                      initial={{ opacity: reduced ? 1 : 0.5, y: reduced ? 0 : 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18 }}
                      className="chat-turn"
                      key={turn.id}
                      ref={index === turns.length - 1 ? latest : null}
                    >
                      <div className="question-message">
                        {turn.content?.some((part) => part.type === 'image_url') && (
                          <div className="message-images">
                            {turn.content
                              .filter((part) => part.type === 'image_url')
                              .map((part, n) => (
                                <button
                                  key={n}
                                  aria-label={t.openImage}
                                  onClick={() =>
                                    setSelected({
                                      name: t.attachedImage,
                                      type: 'image/jpeg',
                                      url: part.image_url.url,
                                    })
                                  }
                                >
                                  <img
                                    src={part.image_url.url}
                                    alt={t.attachedImage}
                                    loading="lazy"
                                  />
                                </button>
                              ))}
                          </div>
                        )}
                        {turn.names.length > 0 && (
                          <div className="message-files">
                            {turn.names.map((name, n) => (
                              <span key={n}>
                                <FileText size={14} />
                                {name}
                              </span>
                            ))}
                          </div>
                        )}
                        {turn.question && <p>{turn.question}</p>}
                      </div>
                      <div className="answer-message" aria-busy={turn.status === 'pending'}>
                        <img className="answer-logo" src="/academy-logo.png" alt={t.name} />
                        <div className="answer-body">
                          {turn.answer ? (
                            <ChatResponse text={turn.answer} />
                          ) : turn.status === 'pending' ? (
                            <div className="answer-pending" role="status">
                              <span className="answer-pulse" />
                              {t.answering}
                            </div>
                          ) : null}
                          <LearningTools
                            meta={turn.meta}
                            onPractice={practice}
                            t={t}
                            disabled={busy || index !== turns.length - 1}
                            onAnswer={(question, choice) =>
                              send(
                                null,
                                { token: question.token, questionId: question.id, choice },
                                question.options[choice],
                              )
                            }
                          />
                          {turn.status === 'complete' &&
                            (turn.answer || turn.meta?.calculation) && (
                              <button
                                className="copy-answer"
                                onClick={() => copyAnswer(turn)}
                                aria-label={copiedTurn === turn.id ? t.copied : t.copyAnswer}
                              >
                                {copiedTurn === turn.id ? <Check size={15} /> : <Copy size={15} />}
                                <span>{copiedTurn === turn.id ? t.copied : t.copyAnswer}</span>
                              </button>
                            )}
                          {['stopped', 'truncated', 'failed'].includes(turn.status) && (
                            <p className="answer-status">{t[turn.status]}</p>
                          )}
                          {index === turns.length - 1 && !busy && turn.status !== 'complete' && (
                            <button className="retry-answer" onClick={() => send(turn.id)}>
                              <RotateCcw size={15} />
                              {t.retry}
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.article>
                  ))}
                </motion.section>
              )}
              <div className="composer-zone">
                <AnimatePresence>
                  {showLatest && turns.length > 0 && (
                    <motion.button
                      key="latest"
                      className="latest-answer"
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      onClick={scrollLatest}
                    >
                      <ArrowDown size={16} />
                      {t.latestAnswer}
                    </motion.button>
                  )}
                </AnimatePresence>
                {(!historyReady || stateError) && (
                  <div className="history-recovery" role="status">
                    <span>{stateError ? t.historyError : t.loadingChats}</span>
                    <button
                      onClick={() => {
                        historyOwner.current = undefined;
                        setStateError(false);
                        setHistoryVersion((value) => value + 1);
                      }}
                    >
                      {t.retry}
                    </button>
                  </div>
                )}

                {(loginReason || (!access?.authenticated && access?.remaining === 0)) && (
                  <div className="auth-prompt" role="status">
                    <p>{t.accessReasons[loginReason || 'guestLimit']}</p>
                    <div>
                      <button type="button" onClick={() => signIn()}>
                        {t.signIn}
                      </button>
                      <button type="button" onClick={() => signIn('signup')}>
                        {t.signUp}
                      </button>
                    </div>
                  </div>
                )}
                <motion.form
                  layout
                  className={`composer ${files.length ? 'has-files' : ''} ${drag ? 'is-dragging' : ''} ${uploadOpen ? 'upload-open' : ''} ${typing ? 'is-typing' : ''}`}
                  onDragEnter={(event) => {
                    if (event.dataTransfer.types.includes('Files')) {
                      event.preventDefault();
                      depth.current++;
                      setDrag(true);
                    }
                  }}
                  onDragLeave={(event) => {
                    event.preventDefault();
                    if (--depth.current <= 0) {
                      depth.current = 0;
                      setDrag(false);
                    }
                  }}
                  onDragOver={(event) => {
                    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    depth.current = 0;
                    setDrag(false);
                    attach(Array.from(event.dataTransfer.files));
                  }}

                  onSubmit={(event) => {
                    event.preventDefault();
                    send();
                  }}
                >
                  <ComposerEdge />
                  <AnimatePresence initial={false}>
                    {(drag || uploadOpen) && (
                      <AttachmentDock
                        dragging={drag}
                        reduced={reduced}
                        t={t}
                        onBrowse={() => input.current?.click()}
                        onClose={() => {
                          setUploadOpen(false);
                          attachButton.current?.focus();
                        }}
                      />
                    )}
                  </AnimatePresence>
                  <AnimatePresence initial={false}>
                    {files.length > 0 && (
                      <motion.div
                        className="attachment-tray"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                      >
                        {files.map((file) => (
                          <motion.div
                            layout
                            key={file.id}
                            className="attachment"
                            initial={{ opacity: 0, scale: reduced ? 1 : 0.96, y: reduced ? 0 : 8 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
                          >
                            <button
                              className="attachment-open"
                              onClick={() => setSelected(file)}
                              type="button"
                              aria-label={`${t.inspect}: ${file.name}`}
                            >
                              {file.type.startsWith('image/') ? (
                                <img src={file.url} alt="" />
                              ) : (
                                <FileText size={22} />
                              )}
                              <span>
                                {file.name}
                                <small>{formatFileSize(file.size, lang)}</small>
                              </span>
                            </button>
                            <button
                              type="button"
                              className="remove"
                              aria-label={`${t.remove}: ${file.name}`}
                              onClick={() => remove(file.id)}
                            >
                              <X size={13} />
                            </button>
                          </motion.div>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <label className="sr-only" htmlFor="message">
                    {t.label}
                  </label>
                  <textarea
                    ref={textarea}
                    id="message"
                    value={draft}
                    rows={2}
                    maxLength={12000}
                    placeholder={t.placeholder}
                    onChange={(event) => {
                      setDraft(event.target.value);
                      setTyping(true);
                      clearTimeout(typingTimer.current);
                      typingTimer.current = setTimeout(() => setTyping(false), 1100);
                    }}
                    onBlur={() => {
                      clearTimeout(typingTimer.current);
                      setTyping(false);
                    }}
                    onPaste={(event) => {
                      const pasted = Array.from(event.clipboardData.files);
                      if (pasted.length) {
                        event.preventDefault();
                        attach(pasted);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.key === 'Enter' &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        send();
                      }
                    }}
                  />
                  <div className="composer-toolbar">
                    <div className="tools">
                      <button
                        type="button"
                        ref={attachButton}
                        className={`icon-button attach-button ${uploadOpen ? 'expanded' : ''}`}
                        aria-expanded={uploadOpen}
                        aria-controls="attachment-dock"
                        aria-label={t.attach}
                        disabled={busy || files.length >= MAX_FILES}
                        onClick={() => setUploadOpen(!uploadOpen)}
                      >
                        <Plus size={21} />
                      </button>
                    </div>
                    <motion.button
                      whileTap={reduced ? {} : { scale: 0.88 }}
                      className="send"
                      aria-label={busy ? t.stop : t.send}
                      type={busy ? 'button' : 'submit'}
                      onClick={busy ? () => request.current?.abort() : undefined}
                      disabled={
                        !busy && (!historyReady || historyBusy || (!draft.trim() && !files.length))
                      }
                    >
                      {busy ? <Square size={16} fill="currentColor" /> : <ArrowUp size={20} />}
                    </motion.button>
                  </div>
                </motion.form>
                <AnimatePresence>
                  {error && (
                    <motion.div
                      className="notice"
                      role="alert"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                    >
                      <p>{error}</p>
                      <button
                        className="icon-button"
                        aria-label={t.clearError}
                        onClick={() => setError('')}
                      >
                        <X size={16} />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
                <p className="footnote">
                  {access && !access.authenticated && access.remaining > 0
                    ? t.guestRemaining.replace('{count}', access.remaining)
                    : t.foot}
                </p>
              </div>
            </main>
            <AnimatePresence>
              {panel && (
                <motion.aside
                  className="context-panel"
                  initial={{ width: 0, opacity: 0 }}
                  animate={{ width: 320, opacity: 1 }}
                  exit={{ width: 0, opacity: 0 }}
                >
                  <div className="panel-inner">
                    <div className="panel-heading">
                      <h2>{t[panel]}</h2>
                      <button
                        className="icon-button"
                        aria-label={t.close}
                        onClick={() => setPanel(null)}
                      >
                        <X size={18} />
                      </button>
                    </div>
                    {panel === 'materials' ? (
                      <>
                        {learning?.catalog?.courses.map((course) => (
                          <a
                            className="catalog-row"
                            key={course.id}
                            href={course.href || undefined}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <strong>{course.title}</strong>
                            <small>{t.lessonCount.replace('{count}', course.lessons)}</small>
                          </a>
                        ))}
                        {stateError && <p className="learning-caption">{t.catalogError}</p>}
                        {files.map((file) => (
                          <button
                            className="file-row"
                            key={file.id}
                            onClick={() => setSelected(file)}
                          >
                            <FileText size={19} />
                            <span>{file.name}</span>
                            <ArrowUpRight size={15} />
                          </button>
                        ))}
                        <button className="text-button" onClick={() => input.current?.click()}>
                          <Paperclip size={16} />
                          {t.attach}
                        </button>
                      </>
                    ) : access && (!access.authenticated || !access.verified) ? (
                      <div className="panel-empty">
                        <p>
                          {t.accessReasons[access.authenticated ? 'verifyEmail' : 'authRequired']}
                        </p>
                        <button className="text-button" onClick={() => signIn()}>
                          {t.signIn}
                        </button>
                        {!access.authenticated && (
                          <button className="text-button" onClick={() => signIn('signup')}>
                            {t.signUp}
                          </button>
                        )}
                      </div>
                    ) : learning?.plan ? (
                      <StudyPlan
                        plan={learning.plan}
                        t={t}
                        heading={false}
                        onPractice={practice}
                        disabled={busy}
                      />
                    ) : (
                      <div className="panel-empty">
                        <Route size={38} />
                        <h3>{t.emptyPlan}</h3>
                        <p>{t.planHint}</p>
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => {
                            setPanel(null);
                            send(null, null, t.startDiagnosticPrompt);
                          }}
                        >
                          {t.startDiagnostic}
                        </button>
                      </div>
                    )}
                  </div>
                </motion.aside>
              )}
            </AnimatePresence>
          </div>
        </div>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
          onChange={(event) => {
            attach(Array.from(event.target.files));
            event.target.value = '';
          }}
        />
        {sheet && (
          <div
            className="modal-backdrop"
            onClick={() => {
              setSelected(null);
              setConfirm(false);
            }}
          >
            <dialog
              ref={dialog}
              onCancel={() => {
                setSelected(null);
                setConfirm(false);
              }}
              aria-modal="true"
              aria-label={selected?.name || t.deleteDraft}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                autoFocus
                className="icon-button modal-close"
                aria-label={t.close}
                onClick={() => {
                  setSelected(null);
                  setConfirm(false);
                }}
              >
                <X />
              </button>
              {selected ? (
                <>
                  <h2>{selected.name}</h2>
                  {selected.type.startsWith('image/') ? (
                    <img className="file-preview" src={selected.url} alt={selected.name} />
                  ) : (
                    <p>{t.noPreview}</p>
                  )}
                  <a href={selected.url} download={selected.name} className="text-button">
                    {t.download}
                  </a>
                </>
              ) : (
                <>
                  <h2>{t.deleteDraft}</h2>
                  <div className="dialog-actions">
                    <button onClick={() => setConfirm(false)}>{t.cancel}</button>
                    <button onClick={() => historyAction('new')}>{t.confirm}</button>
                  </div>
                </>
              )}
            </dialog>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
