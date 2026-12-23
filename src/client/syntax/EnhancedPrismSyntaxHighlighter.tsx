import { type Token } from 'prism-react-renderer';
import React, { useCallback } from 'react';

import { useWordHighlight } from './WordHighlightContext';
import { isWordToken } from './wordDetection';

import { PrismSyntaxHighlighter, type PrismSyntaxHighlighterProps } from './PrismSyntaxHighlighter';

type EnhancedPrismSyntaxHighlighterProps = Omit<
  PrismSyntaxHighlighterProps,
  'renderToken' | 'onMouseOver' | 'onMouseOut'
>;

export const EnhancedPrismSyntaxHighlighter = React.memo(function EnhancedPrismSyntaxHighlighter(
  props: EnhancedPrismSyntaxHighlighterProps,
) {
  const { handleMouseOver, handleMouseOut, isWordHighlighted } = useWordHighlight();

  const renderToken = useCallback(
    (
      token: Token,
      key: number,
      getTokenProps: (options: { token: Token }) => Record<string, unknown>,
    ) => {
      const tokenProps = getTokenProps({ token });

      const parts = token.content.split(/( +)/);

      if (parts.length === 1 && parts[0] && !isWordToken(parts[0])) {
        return <span key={key} {...tokenProps} />;
      }

      const renderedParts = parts.map((part, index) => {
        if (!part) return null;

        if (isWordToken(part)) {
          const trimmedPart = part.trim();
          const isHighlighted = isWordHighlighted(trimmedPart);
          return (
            <span
              key={`${key}-${index}`}
              className={`word-token ${isHighlighted ? 'word-highlight' : ''}`}
              data-word={trimmedPart}
            >
              {part}
            </span>
          );
        }

        return <span key={`${key}-${index}`}>{part}</span>;
      });

      return (
        <span key={key} {...tokenProps}>
          {renderedParts}
        </span>
      );
    },
    [isWordHighlighted],
  );

  return (
    <PrismSyntaxHighlighter
      {...props}
      renderToken={renderToken}
      onMouseOver={handleMouseOver}
      onMouseOut={handleMouseOut}
    />
  );
});
