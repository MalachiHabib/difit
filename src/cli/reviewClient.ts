import { get } from 'node:http';

import { Option } from 'commander';

import type { OpenedReview, ReviewOptions } from '../types/reviews.js';

import { ensureHub, hubUrl } from './hub.js';
import { fetchFromAgent } from './utils.js';

/** The option every command that talks to a review takes. */
export const reviewOption = () =>
  new Option('--review <id>', 'the review, as printed at launch').makeOptionMandatory();

/** Gets the address of a review's page, or of a path in its API. */
export const reviewUrl = (id: string, path = ''): string =>
  `${hubUrl()}/r/${encodeURIComponent(id)}${path}`;

/** Prints why a command failed and exits. */
export function failCommand(error: unknown): never {
  const isUnreachable = error instanceof TypeError && error.message.includes('fetch failed');
  const reason = error instanceof Error ? error.message : 'Unknown error';
  console.error(
    `Error: ${isUnreachable ? `Cannot connect to reins on ${hubUrl()}. Is it running?` : reason}`,
  );
  process.exit(1);
}

/**
 * Posts to a review's API as an agent, and gives the answer. If the review refuses, throws its
 * reason, or `failure` when it gives none.
 */
export async function postToReview<T>(
  id: string,
  path: string,
  body: unknown,
  failure?: string,
): Promise<T> {
  const response = await fetchFromAgent(reviewUrl(id, path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (response.ok) return result;
  throw new Error(result.error ?? failure ?? `${response.status} ${response.statusText}`);
}

/** Opens a review on the server, starting the server if it isn't running. */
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

/** Closes a review. Its comments stay saved for the next launch. */
export async function closeReview(id: string): Promise<void> {
  const response = await fetch(`${hubUrl()}/api/reviews/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (response.ok) return;
  const { error } = (await response.json().catch(() => ({}))) as { error?: string };
  throw new Error(error ?? 'Failed to close the review');
}

/**
 * Ties a review to this terminal: it ends when this process does. Gives the comments once the
 * review ends. Uses `http` because `fetch` gives up on a quiet response after five minutes.
 */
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
