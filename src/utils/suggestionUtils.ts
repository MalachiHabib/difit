interface SuggestionBlock {
  suggestedCode: string;
  startIndex: number;
  endIndex: number;
}

export function hasSuggestionBlock(body: string): boolean {
  return /```suggestion\n([\s\S]*?)```/.test(body);
}

export function parseSuggestionBlocks(body: string): SuggestionBlock[] {
  const blocks: SuggestionBlock[] = [];
  const regex = /```suggestion\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(body)) !== null) {
    blocks.push({
      suggestedCode: match[1].replace(/\n$/, ''),
      startIndex: match.index,
      endIndex: match.index + match[0].length,
    });
  }

  return blocks;
}
