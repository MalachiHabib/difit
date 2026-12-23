import { createContext, useContext } from 'react';

export type ReviewUrl = (path: string) => string;

/** Gets the address of a path in the open review's API, like `/api/diff`. */
export const ReviewUrlContext = createContext<ReviewUrl>((path) => path);

export const useReviewUrl = (): ReviewUrl => useContext(ReviewUrlContext);
