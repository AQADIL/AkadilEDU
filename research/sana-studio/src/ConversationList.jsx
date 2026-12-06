import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Check,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
  Pin,
  PinOff,
  X,
} from 'lucide-react';

export default function ConversationList({
  chats,
  activeId,
  disabled,
  loading,
  onAction,
  t,
  lang,
}) {
  const [query, setQuery] = useState('');
  const reduced = useReducedMotion();
  const [editing, setEditing] = useState(null);
  const [title, setTitle] = useState('');
  const [menu, setMenu] = useState(null);
  const [deleting, setDeleting] = useState(null);
  return (
    <section className="history-list" aria-label={t.recent}>
      <label className="history-search">
        <Search size={16} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t.searchChats}
          aria-label={t.searchChats}
        />
      </label>
      <h2>{t.recent}</h2>
      {loading ? (
        <p role="status">{t.loadingChats}</p>
      ) : !chats.length ? (
        <p>{t.emptyChats}</p>
      ) : null}
      {chats.length > 0 &&
        !chats.some((chat) =>
          chat.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
        ) && <p>{t.noChatsFound}</p>}
      <AnimatePresence initial={false}>
        {chats
          .filter((chat) => chat.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
          .map((chat) => (
            <motion.div
              key={chat.id}
              layout="position"
              initial={{ opacity: 0, x: reduced ? 0 : -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: reduced ? 0 : -8 }}
              transition={{ duration: reduced ? 0 : 0.18 }}
              className={`history-item ${activeId === chat.id ? 'active' : ''}`}
            >
              {editing === chat.id ? (
                <form
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (await onAction('rename', chat.id, title)) setEditing(null);
                  }}
                >
                  <input
                    autoFocus
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        event.stopPropagation();
                        setEditing(null);
                      }
                    }}
                    value={title}
                    maxLength={100}
                    aria-label={t.chatTitle}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                  <button disabled={disabled || !title.trim()} aria-label={t.save}>
                    <Check size={16} />
                  </button>
                  <button type="button" aria-label={t.cancel} onClick={() => setEditing(null)}>
                    <X size={16} />
                  </button>
                </form>
              ) : (
                <>
                  <button
                    className="history-open"
                    disabled={disabled}
                    aria-current={activeId === chat.id ? 'page' : undefined}
                    onClick={async () => {
                      if (await onAction('open', chat.id)) {
                        setMenu(null);
                        setDeleting(null);
                      }
                    }}
                  >
                    {chat.pinned ? <Pin size={16} /> : <MessageSquare size={16} />}
                    <span>
                      <strong>{chat.title || t.newChat}</strong>
                      <small>
                        {new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(
                          chat.updatedAt,
                        )}
                      </small>
                    </span>
                  </button>
                  <button
                    className="history-more"
                    disabled={disabled}
                    aria-label={t.chatActions.replace('{title}', chat.title)}
                    aria-expanded={menu === chat.id}
                    onClick={() => {
                      setMenu(menu === chat.id ? null : chat.id);
                      setDeleting(null);
                    }}
                  >
                    <MoreHorizontal size={18} />
                  </button>
                </>
              )}
              {menu === chat.id && editing !== chat.id && (
                <motion.div
                  className="history-actions"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.12 }}
                >
                  {deleting === chat.id ? (
                    <>
                      <p>{t.deleteChatConfirm}</p>
                      <button
                        disabled={disabled}
                        onClick={async () => {
                          if (await onAction('delete', chat.id)) setMenu(null);
                        }}
                      >
                        {t.deleteChat}
                      </button>
                      <button onClick={() => setDeleting(null)}>{t.cancel}</button>
                    </>
                  ) : (
                    <>
                      <button disabled={disabled} onClick={() => onAction('pin', chat.id)}>
                        {chat.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                        {chat.pinned ? t.unpinChat : t.pinChat}
                      </button>
                      <button
                        onClick={() => {
                          setEditing(chat.id);
                          setTitle(chat.title);
                          setMenu(null);
                        }}
                      >
                        <Pencil size={14} />
                        {t.renameChat}
                      </button>
                      <button onClick={() => setDeleting(chat.id)}>
                        <Trash2 size={14} />
                        {t.deleteChat}
                      </button>
                    </>
                  )}
                </motion.div>
              )}
            </motion.div>
          ))}
      </AnimatePresence>
    </section>
  );
}
