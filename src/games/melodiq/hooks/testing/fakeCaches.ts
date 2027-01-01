/** An in-memory `caches` for tests: happy-dom has none. Holds texts, as a real one holds bytes. */
export function fakeCaches() {
  const stores = new Map<string, Map<string, string>>();
  return {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, string>();
      stores.set(name, store);
      return {
        match: async (url: string) => {
          const text = store.get(url);
          return text === undefined ? undefined : new Response(text);
        },
        put: async (url: string, res: Response) => void store.set(url, await res.text()),
      };
    },
    delete: async (name: string) => stores.delete(name),
  };
}
