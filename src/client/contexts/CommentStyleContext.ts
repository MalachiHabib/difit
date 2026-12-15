import { createContext, useContext } from 'react';

import type { CommentStyle } from '../components/SettingsModal';

const CommentStyleContext = createContext<CommentStyle>('classic');

export const CommentStyleProvider = CommentStyleContext.Provider;

/** Gets the comment style the reviewer picked in settings. */
export function useCommentStyle(): CommentStyle {
  return useContext(CommentStyleContext);
}
