import { get } from 'node:http';

import { Option } from 'commander';

import { agentHeaders } from '../review/agentStatus.js';
import type { OpenedReview, ReviewOptions } from '../types/reviews.js';

import { ensureHub, hubUrl } from './hub.js';

export const reviewOption = () =>
  new Option('--review <id>', 'the review, as printed at launch').makeOptionMandatory();

export const reviewUrl = (id: string, path = ''): string =>
  `${hubUrl()}/r/${encodeURIComponent(id)}${path}`;

export function failCommand(error: unknown): never {
  const isUnreachable = error instanceof TypeError && error.message.includes('fetch failed');
  const reason = error instanceof Error ? error.message : 'Unknown error';
  console.error(
    `Error: ${isUnreachable ? `Cannot connect to reins on ${hubUrl()}. Is it running?` : reason}`,
  );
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
