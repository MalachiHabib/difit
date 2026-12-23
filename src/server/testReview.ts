import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import express from 'express';

import type { ReviewOptions } from '../types/reviews.js';

import { createReview } from './review.js';

/** Serves one review on a free port, for tests of its API. */
export async function serveReview(options: ReviewOptions): Promise<{
  port: number;
  url: string;
  isEmpty: boolean;
  server: Server;
}> {
  const review = await createReview(options, 215);
  const app = express().use(review.router);
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, 'localhost', () => resolve(listening));
  });
  server.on('close', () => void review.close());
  const { port } = server.address() as AddressInfo;
  return { port, url: `http://localhost:${port}`, isEmpty: review.isEmpty, server };
}
