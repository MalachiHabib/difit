import { describe, expect, it } from 'vitest';

import { asksSomething, chosenOption, parseOptions, threadState } from './threadState';

const agent = (body: string) => ({ author: 'Claude', body });
const user = (body: string) => ({ author: 'User', body });
const ASK =
  'One event or many?\n\n- (a) one per application (recommended)\n- (b) one per applicant';

describe('threadState', () => {
  it('needs you when the agent asks a question', () => {
    expect(threadState({ messages: [agent(ASK)] })).toBe('needs-you');
    expect(
      threadState({ messages: [user('what if it is missing?'), agent('It throws. Skip it?')] }),
    ).toBe('needs-you');
  });

  it('is with the agent when you spoke last', () => {
    expect(threadState({ messages: [agent(ASK), user('a')] })).toBe('with-agent');
  });

  it('is done when the agent replies to you without asking anything', () => {
    expect(threadState({ messages: [agent(ASK), user('a'), agent('Done in abc123.')] })).toBe(
      'done',
    );
    expect(threadState({ messages: [user('rename it'), agent('Done.')] })).toBe('done');
  });

  it('is a note when the agent wrote alone and asks nothing', () => {
    expect(threadState({ messages: [agent('Start here. The main change is in `Foo`.')] })).toBe(
      'note',
    );
  });
});

describe('asksSomething', () => {
  it('ignores question marks inside code', () => {
    expect(asksSomething('Uses `a ?? b` and\n```ts\nx?.y\n```')).toBe(false);
  });
});

describe('chosenOption', () => {
  it('gets the option you answered with a letter', () => {
    expect(chosenOption({ messages: [agent(ASK), user('(b)')] })).toEqual(parseOptions(ASK)[1]);
  });

  it('is undefined when the answer is not a letter', () => {
    expect(chosenOption({ messages: [agent(ASK), user('neither, do c')] })).toBeUndefined();
  });
});
