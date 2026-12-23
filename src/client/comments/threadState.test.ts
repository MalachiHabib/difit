import { describe, expect, it } from 'vitest';

import { optionAnswer, parseOptions } from './threadState';

const agent = (body: string) => ({ author: 'Claude', body });
const user = (body: string) => ({ author: 'User', body });
const ASK = 'One event or many?\n\n- (a) one per order (recommended)\n- (b) one per customer';

describe('optionAnswer', () => {
  it('gets the option you answered with a letter', () => {
    expect(optionAnswer({ messages: [agent(ASK), user('(b)')] })?.chosen).toEqual(
      parseOptions(ASK)[1],
    );
  });

  it('has no chosen option when the answer is not a letter', () => {
    expect(optionAnswer({ messages: [agent(ASK), user('neither, do c')] })?.chosen).toBeUndefined();
  });

  it('is undefined when the agent gave no options', () => {
    expect(optionAnswer({ messages: [agent('Done.')] })).toBeUndefined();
  });
});
