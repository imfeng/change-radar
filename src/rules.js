import { matchesGlob, posix } from 'node:path';

export const DEFAULT_RULES = {
  patterns: ['**/migrations/**', '**/contracts/**', '**/infra/**', '**/terraform/**', '**/.github/workflows/**'],
  testPatterns: ['**/tests/**', '**/test/**', '**/*.test.*', '**/*.spec.*', '**/test_*.py', '**/*_test.go'],
  largeDiffLines: 400
};

export function validateRules(input) {
  const result = {};
  for (const field of ['patterns', 'testPatterns']) {
    const rows = typeof input?.[field] === 'string' ? input[field].split('\n').map(row => row.trim()).filter(Boolean) : input?.[field];
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 20 ||
        rows.some(row => typeof row !== 'string' || !/^[a-zA-Z0-9_./*?-]{1,100}$/.test(row) || row.startsWith('/') || row.split('/').includes('..'))) {
      throw new Error('Enter 1–20 relative glob patterns per list. Use *, **, or ? for wildcards.');
    }
    result[field] = [...new Set(rows)];
  }
  const threshold = Number(input?.largeDiffLines);
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 100000) {
    throw new Error('Large diff threshold must be between 1 and 100,000 lines.');
  }
  result.largeDiffLines = threshold;
  return result;
}

export function repoPath(value) {
  if (typeof value !== 'string' || value.length > 240 || /[\x00-\x1f\x7f\\]/.test(value) || value.startsWith('/')) return null;
  const normalized = posix.normalize(value).replace(/\/$/, '');
  return normalized && normalized !== '.' && normalized !== '..' && !normalized.startsWith('../') ? normalized : null;
}

export function scoreChange(change, rules) {
  const signals = [];
  const unknown = [];
  if (change?.paths?.length) {
    const riskyPaths = change.paths.filter(path => rules.patterns.some(pattern => matchesGlob(path, pattern)));
    if (riskyPaths.length) signals.push({ code: 'risk-path', points: 3, detail: riskyPaths.slice(0, 8).join(', ') });
    if (change.pathsComplete && !change.paths.some(path => rules.testPatterns.some(pattern => matchesGlob(path, pattern)))) {
      signals.push({ code: 'no-test-files', points: 2, detail: 'No test files matched in the recorded diff.' });
    }
  }
  if (!change?.pathsComplete || !change.paths?.length) unknown.push('Complete changed-file list');
  if (change?.issueKeys?.length === 0) signals.push({ code: 'no-linked-issue', points: 2, detail: 'Change source recorded zero linked Jira issues.' });
  if (!change?.issueKeys) unknown.push('Linked issues');
  if (change?.lines >= rules.largeDiffLines) signals.push({ code: 'large-diff', points: 2, detail: `${change.lines} lines changed (threshold ${rules.largeDiffLines}).` });
  if (change?.lines == null) unknown.push('Diff size');

  const score = signals.reduce((sum, signal) => sum + signal.points, 0);
  return { score, signals, unknown };
}
