import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { structuredReply, textHistory } from './model.mjs';

export async function verifyMath(history, env, signal) {
  const task = await structuredReply(
    [
      {
        role: 'system',
        content:
          'Translate the last math question into one exact symbolic calculation. Do not solve it yourself. Return operation evaluate, solve, differentiate, integrate, simplify, or unsupported. Use unsupported for missing information, geometry proofs, inequalities, systems, questions with images you cannot read, or ambiguous constraints. For solve rewrite lhs=rhs as lhs-(rhs), with result equal to zero. Use explicit *, ** for powers, parentheses, exact fractions, pi, E; sqrt/sin/cos/tan/log/exp/abs accept one argument. One variable x,y,t,r,n only. For a word problem derive the expression using ALL stated numbers and units; do not invent a value. Return expression and variable; for unsupported expression is empty. Examples: percentage increase from 800 to 1000 => evaluate,(1000-800)/800*100; 72 km/h for 10 seconds => evaluate,72*1000/3600*10. Numerical evaluation must contain no variables. Keep original constants and signs.',
      },
      ...textHistory(history),
    ],
    {
      type: 'object',
      properties: {
        operation: {
          type: 'string',
          enum: ['evaluate', 'solve', 'differentiate', 'integrate', 'simplify', 'unsupported'],
        },
        expression: { type: 'string' },
        variable: { type: 'string', enum: ['x', 'y', 't', 'r', 'n'] },
      },
      required: ['operation', 'expression', 'variable'],
      additionalProperties: false,
    },
    env,
    signal,
  );
  if (task.operation === 'unsupported' || !env.SANA_PYTHON) return null;
  return new Promise((resolve) => {
    const process = execFile(
      env.SANA_PYTHON,
      ['-X', 'utf8', fileURLToPath(new URL('./math_engine.py', import.meta.url))],
      { timeout: 8000, maxBuffer: 65536, windowsHide: true, signal },
      (error, stdout) => {
        if (error) return resolve(null);
        try {
          const result = JSON.parse(stdout);
          resolve(result.error ? null : result);
        } catch {
          resolve(null);
        }
      },
    );
    process.stdin.on('error', () => {});
    process.stdin.end(JSON.stringify(task));
  });
}
