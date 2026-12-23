import { createContext, useContext } from 'react';

/** The open review's address, like `/r/abc`. Every service call about a review starts from it. */
export const ReviewAddressContext = createContext('');

export const useReviewAddress = () => useContext(ReviewAddressContext);
