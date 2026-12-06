import {
  activityControls,
  activityValues,
  calculateActivity,
  mountActivity,
} from '../src/activity-engine.js';
import { messages } from '../src/i18n.js';

const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

export function renderActivity(spec, lang) {
  const labels = messages[lang]?.simulation;
  if (!labels || !activityControls[spec.kind]) throw new Error('activity');
  const values = activityValues(spec.kind, spec.values);
  const controls = activityControls[spec.kind]
    .map(
      ([key, min, max], index) =>
        `<label>${escape(labels.controls[key])}<output data-value="${index}">${values[index]}</output><input aria-label="${escape(labels.controls[key])}" type="range" min="${min}" max="${max}" step="1" value="${values[index]}"></label>`,
    )
    .join('');
  const title = labels.titles[spec.kind];
  const html = `<style>
body{margin:0;background:#f8fafc;color:#16324f;font-family:system-ui;padding:24px}main{max-width:920px;margin:auto}h1{font-size:clamp(20px,4vw,28px);margin:0 0 12px}p{line-height:1.6;color:#52677d}.layout{display:grid;grid-template-columns:minmax(220px,1fr) minmax(0,1.4fr);gap:32px;align-items:center}label{display:block;margin:20px 0;font-size:15px}output{float:right;font-weight:700}input{display:block;width:100%;height:42px;accent-color:#2563eb}svg{width:100%;max-height:360px;background:white;border:1px solid #dbe4ee;border-radius:16px}.answer{font-size:32px;font-weight:700;color:#1d4ed8;margin:12px 0}[data-formula]{font-size:18px}button{min-height:44px;background:#2563eb;color:white;border:0;border-radius:10px;padding:10px 20px;font:inherit;cursor:pointer}@media(max-width:600px){body{padding:16px}.layout{grid-template-columns:1fr;gap:12px}label{margin:10px 0}}
</style><main><h1>${escape(title)}</h1><p>${escape(labels.instructions[spec.kind])}</p><div class="layout"><section>${controls}<button type="button" data-reset>${escape(labels.reset)}</button></section><section><svg viewBox="0 0 320 220" role="img" aria-label="${escape(title)}"></svg><p data-formula></p><div class="answer" data-result aria-live="polite"></div><p data-secondary></p></section></div></main><script>(${mountActivity.toString()})(${json({ kind: spec.kind, values, lang })},${json(labels)},${calculateActivity.toString()},${activityValues.toString()},${json(activityControls)});</script>`;
  return { title, html, kind: spec.kind, values };
}
