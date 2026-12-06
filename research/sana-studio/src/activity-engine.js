export const activityControls = {
  circle: [['radius', 1, 10, 5]],
  fraction: [
    ['numerator', 0, 12, 3],
    ['denominator', 1, 12, 4],
  ],
  linear: [
    ['a', -5, 5, 2],
    ['b', -10, 10, 1],
    ['x', -5, 5, 1],
  ],
  quadratic: [
    ['a', -3, 3, 1],
    ['b', -6, 6, 0],
    ['c', -10, 10, 0],
    ['x', -5, 5, 1],
  ],
  probability: [
    ['favorable', 0, 10, 3],
    ['total', 1, 10, 6],
  ],
  motion: [
    ['speed', 0, 30, 5],
    ['time', 0, 20, 4],
  ],
};

export function activityValues(kind, values, controls = activityControls) {
  const definition = controls[kind];
  if (!definition || !Array.isArray(values) || values.length > definition.length)
    throw new Error('activity');
  const normalized = definition.map(([, min, max, initial], index) => {
    const value = values[index] ?? initial;
    if (!Number.isFinite(value) || !Number.isInteger(value) || value < min || value > max)
      throw new Error('activity');
    return value;
  });
  if (['fraction', 'probability'].includes(kind))
    normalized[0] = Math.min(normalized[0], normalized[1]);
  return normalized;
}

export function calculateActivity(kind, values) {
  const [a, b, c, x] = values;
  if (kind === 'circle')
    return { value: Math.PI * a * a, secondary: 2 * Math.PI * a, formula: `S = π × ${a}²` };
  if (kind === 'fraction' || kind === 'probability') {
    if (b <= 0 || a < 0 || a > b) throw new Error('activity');
    return { value: a / b, secondary: (a / b) * 100, formula: `${a} / ${b}` };
  }
  if (kind === 'linear') return { value: a * c + b, formula: `y = ${a} × (${c}) + (${b})` };
  if (kind === 'quadratic')
    return {
      value: a * x * x + b * x + c,
      formula: `y = ${a} × (${x})² + (${b}) × (${x}) + (${c})`,
    };
  if (kind === 'motion') return { value: a * b, formula: `s = ${a} × ${b}` };
  throw new Error('activity');
}

export function mountActivity(spec, labels, calculate, normalize, definitions) {
  const initial = normalize(spec.kind, spec.values, definitions);
  const inputs = Array.from(document.querySelectorAll('input[type=range]'));
  const svg = document.querySelector('svg');
  const result = document.querySelector('[data-result]');
  const formula = document.querySelector('[data-formula]');
  const secondary = document.querySelector('[data-secondary]');
  const shape = (tag, attributes) => {
    const element = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    svg.appendChild(element);
    return element;
  };
  const update = () => {
    const values = normalize(
      spec.kind,
      inputs.map((input) => Number(input.value)),
      definitions,
    );
    inputs.forEach((input, index) => {
      input.value = values[index];
      document.querySelector(`[data-value="${index}"]`).textContent = values[index];
    });
    const answer = calculate(spec.kind, values);
    result.textContent = new Intl.NumberFormat(spec.lang, { maximumFractionDigits: 4 }).format(
      answer.value,
    );
    result.dataset.numeric = String(answer.value);
    formula.textContent = answer.formula;
    secondary.textContent =
      answer.secondary === undefined
        ? ''
        : `${labels.secondary[spec.kind]}: ${new Intl.NumberFormat(spec.lang, { maximumFractionDigits: 2 }).format(answer.secondary)}`;
    svg.replaceChildren();
    if (spec.kind === 'circle') {
      shape('circle', {
        cx: 160,
        cy: 110,
        r: 9 * values[0],
        fill: '#dbeafe',
        stroke: '#2563eb',
        'stroke-width': 2,
      });
      shape('line', {
        x1: 160,
        y1: 110,
        x2: 160 + 9 * values[0],
        y2: 110,
        stroke: '#1e40af',
        'stroke-width': 2,
      });
    } else if (spec.kind === 'fraction' || spec.kind === 'probability') {
      for (let index = 0; index < values[1]; index++)
        shape('rect', {
          x: 20 + (index % 6) * 48,
          y: 60 + Math.floor(index / 6) * 55,
          width: 40,
          height: 40,
          rx: 6,
          fill: index < values[0] ? '#2563eb' : '#eff6ff',
          stroke: '#93c5fd',
        });
    } else if (spec.kind === 'motion') {
      shape('line', { x1: 20, y1: 135, x2: 300, y2: 135, stroke: '#94a3b8', 'stroke-width': 2 });
      shape('rect', {
        x: 20 + (answer.value / 600) * 250,
        y: 105,
        width: 30,
        height: 24,
        rx: 6,
        fill: '#2563eb',
      });
    } else {
      const fn = (v) =>
        spec.kind === 'linear'
          ? values[0] * v + values[1]
          : values[0] * v * v + values[1] * v + values[2];
      const samples = Array.from({ length: 101 }, (_, index) => ({
        x: -5 + index / 10,
        y: fn(-5 + index / 10),
      }));
      const limit = Math.max(1, ...samples.map((point) => Math.abs(point.y))) * 1.15;
      shape('line', { x1: 20, y1: 110, x2: 300, y2: 110, stroke: '#94a3b8' });
      shape('line', { x1: 160, y1: 10, x2: 160, y2: 210, stroke: '#94a3b8' });
      shape('polyline', {
        points: samples
          .map((point) => `${160 + point.x * 28},${110 - (point.y / limit) * 90}`)
          .join(' '),
        fill: 'none',
        stroke: '#2563eb',
        'stroke-width': 3,
      });
      const inputX = values[spec.kind === 'linear' ? 2 : 3];
      shape('circle', {
        cx: 160 + inputX * 28,
        cy: 110 - (answer.value / limit) * 90,
        r: 5,
        fill: '#b45309',
      });
    }
  };
  inputs.forEach((input) => input.addEventListener('input', update));
  document.querySelector('[data-reset]').addEventListener('click', () => {
    inputs.forEach((input, index) => {
      input.value = initial[index];
    });
    update();
  });
  update();
}
