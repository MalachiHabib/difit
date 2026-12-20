import { useCallback, useEffect, useRef, useState } from 'react';

import type { LookPlace } from '../../types/look';
import { isWaiting } from '../../utils/looks';
import { CommentBodyRenderer } from '../components/CommentBodyRenderer';
import type { LookPaneProps } from '../components/LookPane';
import { LookContext, type OpenLook } from '../contexts/LookContext';
import { useLookView } from '../hooks/useLooks';

import { BigButton, BigText, Block, CodeLines, Screen } from './ui';

type Tab = 'talk' | 'code';

const shortName = (file: string) => file.split('/').at(-1) ?? file;

/** Design mode for one spot, a tab for the talk and a tab for the code. Nothing asked here starts a round. */
export function MobileLook(props: LookPaneProps) {
  const { spot, look, syntaxTheme } = props;
  const [tab, setTab] = useState<Tab>(look && look.messages.length > 0 ? 'talk' : 'code');
  // Where you've walked to from the spot; the last one is on screen.
  const [trail, setTrail] = useState<LookPlace[]>([]);
  const [text, setText] = useState('');
  const [hasFailed, setHasFailed] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const at = trail.at(-1);
  const loaded = useLookView(
    at?.file ?? spot.file,
    at?.line ?? spot.start,
    at ? undefined : look?.name,
    props.version,
  );
  const view = loaded?.view;
  const file = view?.file ?? at?.file ?? spot.file;

  const walk = useCallback((place: LookPlace) => {
    setTrail((walked) => [...walked, place]);
    setTab('code');
  }, []);
  // Inside design mode, looking closer walks on from here instead of starting over.
  const walkTo = useCallback<OpenLook>(
    ({ file: target, start }) => walk({ file: target, line: start, name: shortName(target) }),
    [walk],
  );

  const messages = look?.messages ?? [];
  const last = useRef<HTMLDivElement>(null);
  const count = messages.length;
  // A question asked on the way in arrives just after the screen does.
  const [known, setKnown] = useState(count);
  if (known !== count) {
    setKnown(count);
    if (known === 0) setTab('talk');
  }
  // An answer can be taller than the screen, so start at its top.
  useEffect(() => {
    if (tab === 'talk' && count > 0) last.current?.scrollIntoView({ block: 'start' });
  }, [count, tab]);

  const answer = messages.at(-1)?.from === 'agent' ? messages.at(-1) : undefined;
  const body = text.trim();

  const ask = async () => {
    if (!body || isAsking) return;
    setIsAsking(true);
    const isSent = await props.onAsk(
      body,
      at && view
        ? `${view.file}:${view.start}-${view.end}${view.name ? ` ${view.name}` : ''}`
        : undefined,
    );
    setIsAsking(false);
    setHasFailed(!isSent);
    if (isSent) {
      setText('');
      setTab('talk');
    }
  };

  const places = (label: string, list: LookPlace[]) =>
    list.length > 0 && (
      <section aria-label={label} className="space-y-2">
        <h2 className="pt-2 text-sm font-semibold text-github-text-muted">{label}</h2>
        {list.map((place) => (
          <Block key={`${place.file}:${place.line}`} onClick={() => walk(place)}>
            <span className="block truncate font-mono">{place.name}</span>
            {place.name !== shortName(place.file) && (
              <span className="block truncate text-sm text-github-text-muted">
                {shortName(place.file)}
              </span>
            )}
          </Block>
        ))}
      </section>
    );

  return (
    <LookContext.Provider value={walkTo}>
      <Screen
        title={view?.name ?? shortName(file)}
        subtitle={shortName(file)}
        onBack={() => (trail.length > 0 ? setTrail(trail.slice(0, -1)) : props.onClose())}
        footer={
          <>
            <BigText
              rows={1}
              aria-label="Ask about this code"
              placeholder="Ask about this code"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            {hasFailed && (
              <p role="alert" className="text-sm text-github-danger">
                Didn't send. Try again.
              </p>
            )}
            <div className="flex gap-2">
              <BigButton tone="look" disabled={!body || isAsking} onClick={() => void ask()}>
                Ask
              </BigButton>
              {answer && (
                <BigButton tone="main" onClick={() => props.onBuild(answer.id, text)}>
                  Build this
                </BigButton>
              )}
            </div>
          </>
        }
      >
        {count > 0 && (
          <div role="tablist" className="flex gap-2 pt-1">
            {(['talk', 'code'] as const).map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={tab === name}
                onClick={() => setTab(name)}
                className={`min-h-12 flex-1 rounded-2xl text-base font-semibold ${
                  tab === name
                    ? 'bg-[#8957e5] text-white'
                    : 'bg-github-bg-tertiary text-github-text-primary'
                }`}
              >
                {name === 'talk' ? 'Talk' : 'Code'}
              </button>
            ))}
          </div>
        )}
        {tab === 'code' && (
          <>
            {loaded && !view && <Block>Couldn't read this code</Block>}
            {view && (
              <>
                <CodeLines
                  file={view.file}
                  syntaxTheme={syntaxTheme}
                  lines={view.code
                    .split('\n')
                    .map((content) => ({ type: 'normal' as const, content }))}
                />
                {places('Used by', view.usedBy)}
                {places('Uses', view.uses)}
              </>
            )}
          </>
        )}
        {tab === 'talk' && (
          <>
            {messages.map((message, index) => (
              <div key={message.id} ref={index === count - 1 ? last : undefined}>
                <Block
                  className={
                    message.from === 'reviewer' ? '!bg-github-bg-tertiary' : '!bg-transparent !px-0'
                  }
                >
                  <CommentBodyRenderer body={message.body} syntaxTheme={syntaxTheme} />
                </Block>
              </div>
            ))}
            {look && isWaiting(look) && (
              <p role="status" className="text-sm text-github-text-muted">
                {props.agent === 'away' ? 'No agent is here yet' : 'Asked'}
              </p>
            )}
            {look && (
              <button
                type="button"
                onClick={props.onDrop}
                className="min-h-12 px-2 text-sm text-github-text-muted active:text-github-danger"
              >
                Drop this
              </button>
            )}
          </>
        )}
      </Screen>
    </LookContext.Provider>
  );
}
