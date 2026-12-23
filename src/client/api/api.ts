import axios from 'axios';

/** The one axios client. Every call the page makes to the server goes through it, and a refusal throws. */
export const http = axios.create({
  responseType: 'json',
  // An answer that isn't JSON is an error, not a string that looks like data.
  transitional: { silentJSONParsing: false },
});

type Params = Record<string, string | number | boolean | undefined>;
type Options = { params?: Params; signal?: AbortSignal };

export const api = {
  get: async <T>(path: string, options?: Options) => (await http.get<T>(path, options)).data,
  getText: async (path: string) => (await http.get<string>(path, { responseType: 'text' })).data,
  getBlob: async (path: string) => (await http.get<Blob>(path, { responseType: 'blob' })).data,
  post: async <T>(path: string, body?: unknown) => (await http.post<T>(path, body)).data,
  patch: async <T>(path: string, body?: unknown) => (await http.patch<T>(path, body)).data,
  put: async (path: string, body?: unknown) => {
    await http.put(path, body);
  },
  delete: async <T>(path: string) => (await http.delete<T>(path)).data,
  /** Tells the server something as the page closes, when axios's call would be cut off. */
  beacon: (path: string) => navigator.sendBeacon(path),
};
