import { createContext } from 'react';

import type { LookSpot } from '../../review/model';

export type OpenLook = (spot: LookSpot, question?: string) => void;

export const LookContext = createContext<OpenLook | null>(null);
