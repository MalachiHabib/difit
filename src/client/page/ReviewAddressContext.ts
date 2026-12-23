import { createContext, useContext } from 'react';

export const ReviewAddressContext = createContext('');

export const useReviewAddress = () => useContext(ReviewAddressContext);
