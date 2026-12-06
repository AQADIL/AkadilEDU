import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw } from 'lucide-react';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '../firebase/config';
import { useNavigate } from 'react-router-dom';

export default function SanaLocal() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const frame = useRef(null);
  const handshake = useRef(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const origin = import.meta.env.VITE_SANA_ORIGIN;
  const language = i18n.resolvedLanguage?.split('-')[0] || 'kk';
  const source = origin ? new URL('/?embedded=1', origin).href : null;

  useEffect(() => {
    if (!origin) return;
    let active = true;
    let generation = 0;
    const syncAuth = async (user) => {
      const current = ++generation;
      try {
        const token = user ? await user.getIdToken() : null;
        if (active && current === generation && handshake.current)
          frame.current?.contentWindow?.postMessage(
            { type: 'sana:auth', token, uid: user?.uid || null },
            origin,
          );
      } catch {
        if (active && current === generation)
          frame.current?.contentWindow?.postMessage(
            { type: 'sana:auth', token: null, uid: null },
            origin,
          );
      }
    };
    const unsubscribe = auth ? onIdTokenChanged(auth, syncAuth) : () => {};
    const sync = () =>
      handshake.current &&
      frame.current?.contentWindow?.postMessage(
        {
          type: 'sana:appearance',
          language,
          dark: document.documentElement.classList.contains('dark'),
        },
        origin,
      );
    const receive = (event) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'sana:login') {
        navigate(
          event.data.destination === 'signup'
            ? '/signup'
            : event.data.destination === 'email-verification-required'
              ? '/email-verification-required'
              : '/login',
          {
            state: { from: '/sana' },
          },
        );
        return;
      }
      if (event.data?.type !== 'sana:ready') return;
      setReady(true);
      setFailed(false);
      handshake.current = true;
      sync();
      syncAuth(auth?.currentUser);
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('message', receive);
    sync();
    const timer = setTimeout(() => setFailed(true), 12000);
    return () => {
      active = false;
      unsubscribe();
      observer.disconnect();
      window.removeEventListener('message', receive);
      clearTimeout(timer);
    };
  }, [origin, language, revision, navigate]);

  return (
    <section
      className="fixed inset-x-0 bottom-0 top-16 lg:left-16 z-10 bg-gray-50 dark:bg-gray-900"
      aria-label={t('sidebar.sanaAI')}
    >
      {source && (
        <iframe
          key={revision}
          ref={frame}
          src={source}
          title={t('sidebar.sanaAI')}
          className="w-full h-full border-0"
          referrerPolicy="same-origin"
          allow="clipboard-write; fullscreen"
        />
      )}
      {!ready && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gray-50 dark:bg-gray-900 text-gray-700 dark:text-gray-200"
          role="status"
        >
          <p>{failed || !source ? t('sana.connectionError') : t('sana.opening')}</p>
          {(failed || !source) && (
            <button
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300"
              onClick={() => {
                handshake.current = false;
                setFailed(false);
                setReady(false);
                setRevision((value) => value + 1);
              }}
            >
              <RotateCcw size={16} />
              {t('sana.retry')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
