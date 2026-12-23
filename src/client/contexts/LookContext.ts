import { createContext } from 'react';

import type { LookSpot } from '../../review/model';

/** Opens the design pane on a spot, with a first question when there is one. Null where it can't. */
export type OpenLook = (spot: LookSpot, question?: string) => void;

export const LookContext = createContext<OpenLook | null>(null);
