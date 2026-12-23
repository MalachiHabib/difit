import type { ReviewSubmissions } from '../utils/agentStatus.js';

// `comment wait` polls every 1.5s by default, so 5s without a poll means no agent is listening.
const LISTENING_GRACE_MS = 5000;
// An agent is working after a send while it keeps calling reins, and goes quiet when it stops.
// Any agent works this way, with or without a `comment wait` running.
const WORKING_GRACE_MS = 3 * 60_000;

/** Counts the reviewer's sends, and works out from an agent's calls what it is doing. */
export class AgentPresence {
  /** How many times the reviewer sent something, so an agent can wait for the next one. */
  sends = 0;
  lastSubmittedAt: string | null = null;

  // An agent is working from a send, or a call it makes, until it reports idle or goes quiet for
  // the grace. So an agent that never runs `comment wait` still stops showing as working.
  private isIdle = true;
  private lastActivityAt = 0;
  private workingSince: string | null = null;
  // When the agent last called reins at all, so the review can say how long ago it was seen.
  private lastSeenAt = 0;
  // `comment wait` polls with ?agent=1, so a recent poll means an agent is listening.
  private lastPollAt = 0;
  // The name the agent gave on its last call, so the page and hub can say which agent it is.
  private name: string | null = null;

  /** Counts a send. It only sets the agent working if one is listening, since otherwise nothing picks it up. */
  wake(): void {
    this.sends += 1;
    if (this.isListening()) this.markWorking();
  }

  markWorking(): void {
    if (!this.isWorking()) this.workingSince = new Date().toISOString();
    this.isIdle = false;
    this.lastActivityAt = Date.now();
  }

  markIdle(): void {
    this.isIdle = true;
    this.workingSince = null;
  }

  /** Notes a poll from `comment wait`. */
  notePoll(name: string): void {
    this.lastPollAt = Date.now();
    this.noteSeen(name);
  }

  /**
   * Notes any other call an agent makes, which shows it is at work. A call made while its
   * `comment wait` is listening doesn't count, since the agent is waiting on the reviewer.
   */
  noteCall(name: string): void {
    this.noteSeen(name);
    if (!this.isListening()) this.markWorking();
  }

  /** Describes the agent for the page, with how many `questions` no agent has picked up yet. */
  state(questions: number): ReviewSubmissions {
    const working = this.isWorking();
    return {
      count: this.sends,
      working,
      workingSince: working ? this.workingSince : null,
      lastSubmittedAt: this.lastSubmittedAt,
      agentListening: this.isListening(),
      agentName: this.name,
      agentLastSeen: this.lastSeenAt ? new Date(this.lastSeenAt).toISOString() : null,
      questions,
    };
  }

  private isWorking(): boolean {
    return !this.isIdle && Date.now() - this.lastActivityAt < WORKING_GRACE_MS;
  }

  private isListening(): boolean {
    return Date.now() - this.lastPollAt < LISTENING_GRACE_MS;
  }

  private noteSeen(name: string): void {
    this.lastSeenAt = Date.now();
    this.name = name.trim().slice(0, 32) || this.name;
  }
}
