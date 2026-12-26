import { get } from 'node:http';

import { Option } from 'commander';

import { agentHeaders } from '../review/agentStatus.js';
import type { OpenedReview, ReviewOptions } from '../types/reviews.js';

import { ensureHub, hubUrl } from './hub.js';

export const reviewOption = () =>
  new Option('--review <id>', 'the review, as printed at launch').makeOptionMandatory();

export const reviewUrl = (id: string, path = ''): string =>
  `${hubUrl()}/r/${encodeURIComponent(id)}${path}`;

const isUnreachable = (error: Error): boolean =>
  error.message.includes('fetch failed') ||
  ('code' in error && ['ConnectionRefused', 'ECONNREFUSED'].includes(String(error.code)));

function reasonFor(error: unknown): string {
  if (!(error instanceof Error)) return 'Unknown error';
  return isUnreachable(error)
    ? `Cannot connect to reins on ${hubUrl()}. Is it running?`
    : error.message;
}

export type JsonOption = { json?: boolean };

export const jsonOption = () => new Option('--json', 'print the result, or the error, as JSON');

export function printResult({ json }: JsonOption, text: string, result: object = {}): void {
  console.log(json ? JSON.stringify({ success: true, ...result }) : text);
}

export function failCommand(error: unknown, { json }: JsonOption = {}): never {
  const reason = reasonFor(error);
  console.error(json ? JSON.stringify({ success: false, error: reason }) : `Error: ${reason}`);
  process.exit(1);
}

async function request(id: string, path: string, method: string, body?: unknown) {
  const response = await fetch(reviewUrl(id, path), {
    method,
    headers: { ...agentHeaders(), 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (response.ok) return response;
  const { error } = (await response.json().catch(() => ({}))) as { error?: string };
  throw new Error(error ?? `${response.status} ${response.statusText}`);
}

export const callReview = async <T>(id: string, path: string, method = 'GET', body?: unknown) =>
  (await (await request(id, path, method, body)).json()) as T;

export const readReviewText = async (id: string): Promise<string> =>
  (await request(id, '/api/comments/text', 'GET')).text();

export async function openReview(options: ReviewOptions): Promise<OpenedReview> {
  await ensureHub();
  const response = await fetch(`${hubUrl()}/api/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  const result = (await response.json()) as OpenedReview & { error?: string };
  if (!response.ok) throw new Error(result.error ?? 'Failed to open the review');
  return result;
}

export async function closeReview(id: string): Promise<void> {
  const response = await fetch(`${hubUrl()}/api/reviews/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (response.ok) return;
  const { error } = (await response.json().catch(() => ({}))) as { error?: string };
  throw new Error(error ?? 'Failed to close the review');
}

export function attachTerminal(id: string): Promise<string> {
  return new Promise((resolve, reject) => {
    get(`${hubUrl()}/api/reviews/${encodeURIComponent(id)}/terminal`, (response) => {
      let comments = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => (comments += chunk));
      response.on('end', () => resolve(comments));
      response.on('error', () => reject(new Error('reins stopped')));
    }).on('error', reject);
  });
}
