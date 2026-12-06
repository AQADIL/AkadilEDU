import { motion } from 'framer-motion';
import { AlignLeft, ArrowUpRight, FileText, Image, X } from 'lucide-react';

export default function AttachmentDock({ dragging, reduced, t, onBrowse, onClose }) {
  const cards = [
    { Icon: Image, label: t.imageType, kind: 'image', x: -36, rotate: -13 },
    { Icon: AlignLeft, label: t.textType, kind: 'text', x: 36, rotate: 13 },
    { Icon: FileText, label: t.pdfType, kind: 'pdf', x: 0, rotate: -2 },
  ];
  return (
    <motion.section
      id="attachment-dock"
      className={`attachment-dock ${dragging ? 'receiving' : ''}`}
      aria-label={t.attach}
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="dock-content">
        <div className="file-fan" aria-hidden="true">
          <span className="fan-shadow" />
          {cards.map(({ Icon, label, kind, x, rotate }, index) => (
            <motion.div
              key={kind}
              className={`fan-sheet sheet-${kind}`}
              initial={{ x: reduced ? x : 0, y: reduced ? 0 : 9, rotate: 0 }}
              animate={{
                x: dragging ? x * 1.22 : x,
                y: dragging && index === 2 ? -9 : 0,
                rotate: dragging ? rotate * 1.3 : rotate,
              }}
              transition={
                reduced ? { duration: 0 } : { type: 'spring', stiffness: 320, damping: 25 }
              }
            >
              <Icon size={23} strokeWidth={1.5} />
              <span>{label}</span>
              <i />
            </motion.div>
          ))}
        </div>
        <motion.div
          className="dock-copy"
          initial={{ opacity: reduced ? 1 : 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduced ? 0 : 0.18 }}
        >
          <h2 aria-live="polite">{dragging ? t.drop : t.uploadTitle}</h2>
          <p>{t.uploadHint}</p>
          <div className="dock-actions">
            {dragging ? (
              <span className="drop-cue">
                <span />
                {t.dropAction}
              </span>
            ) : (
              <button type="button" className="browse-files" onClick={onBrowse} autoFocus>
                {t.browseFiles}
                <ArrowUpRight size={15} />
              </button>
            )}
            <span className="file-limits">{t.dropSub}</span>
          </div>
        </motion.div>
        {!dragging && (
          <button
            type="button"
            className="dock-close icon-button"
            aria-label={t.closeUpload}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        )}
      </div>
    </motion.section>
  );
}
