import { useEffect, useRef, useState } from 'react';
import { Code2, Play, RotateCcw, Square, Copy, Check, Maximize2, Minimize2 } from 'lucide-react';
import { activityDocument } from './activity';

export default function ActivityPreview({ activity, t }) {
  const [running, setRunning] = useState(false);
  const [code, setCode] = useState(false);
  const [revision, setRevision] = useState(0);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [viewError, setViewError] = useState(false);
  const container = useRef(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const change = () => setExpanded(document.fullscreenElement === container.current);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  return (
    <section ref={container} className="activity" aria-label={activity.title}>
      <div className="activity-header">
        <div>
          <span className="learning-caption">{t.interactiveActivity}</span>
          <h3>{activity.title}</h3>
        </div>
        <div className="activity-header-actions">
          {document.fullscreenEnabled && (
            <button
              className="icon-button"
              aria-label={expanded ? t.collapseActivity : t.expandActivity}
              onClick={async () => {
                try {
                  if (expanded) await document.exitFullscreen();
                  else await container.current.requestFullscreen();
                  setViewError(false);
                } catch {
                  setViewError(true);
                }
              }}
            >
              {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          )}
          <button
            className="icon-button"
            aria-label={t.showCode}
            aria-pressed={code}
            onClick={() => setCode((value) => !value)}
          >
            <Code2 size={18} />
          </button>
        </div>
      </div>
      {viewError && (
        <p role="alert" className="learning-caption">
          {t.fullscreenError}
        </p>
      )}
      {code ? (
        <div className="activity-code">
          <pre>
            <code>{activity.html}</code>
          </pre>
          <button
            className="text-button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(activity.html);
                setCopied(true);
                setCopyError(false);
              } catch {
                setCopyError(true);
              }
            }}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? t.copied : t.copyCode}
          </button>
          {copyError && <p role="alert">{t.copyError}</p>}
        </div>
      ) : running ? (
        <iframe
          key={revision}
          title={activity.title}
          srcDoc={activityDocument(activity.html)}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
        />
      ) : (
        <button className="activity-launch" onClick={() => setRunning(true)}>
          <Play size={22} />
          <span>{t.startActivity}</span>
        </button>
      )}
      {running && (
        <div className="activity-actions">
          <button
            className="text-button"
            onClick={() => {
              setRevision((value) => value + 1);
              setCode(false);
            }}
          >
            <RotateCcw size={15} />
            {t.resetActivity}
          </button>
          <button className="text-button" onClick={() => setRunning(false)}>
            <Square size={14} />
            {t.stopActivity}
          </button>
        </div>
      )}
    </section>
  );
}
