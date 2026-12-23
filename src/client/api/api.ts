import axios from 'axios';

export const http = axios.create({
  responseType: 'json',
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
  put: async <T>(path: string, body?: unknown) => (await http.put<T>(path, body)).data,
  delete: async <T>(path: string) => (await http.delete<T>(path)).data,
  beacon: (path: string) => navigator.sendBeacon(path),
};
