import { api } from './api';

export type ClientSettings = Record<string, unknown>;

const PATH = '/api/user-settings';

/** The settings kept on the server (~/.reins/config.json), the same for every review. */
export const settingsService = {
  get: () => api.get<{ client?: unknown }>(PATH),
  save: (client: ClientSettings) => api.put(PATH, { client }),
};
