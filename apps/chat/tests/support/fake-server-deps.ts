// Stand-ins for `@/lib/db/client`, `@/lib/session` and `@/lib/setup` so tests can
// call the real server actions in app/actions/chat.ts without Neon or Neon Auth.
// Wired up by ./app-module-hooks.ts.

type Operation = "delete" | "insert" | "select" | "update";

export const fakeServer = {
  operations: [] as Operation[],
  results: {} as Partial<Record<Operation, unknown>>,
  viewer: { email: "viewer@example.com", id: "viewer_a", image: null, name: "Viewer A" },
  reset(results: Partial<Record<Operation, unknown>>) {
    this.operations = [];
    this.results = results;
  },
};

// Every query-builder method (from/where/limit/set/values/returning/...) chains,
// and awaiting the chain resolves to the configured rows for its root operation.
function queryChain(operation: Operation): unknown {
  fakeServer.operations.push(operation);

  const chain: unknown = new Proxy(() => {}, {
    get(_, prop) {
      if (prop === "then") {
        const rows = Promise.resolve(fakeServer.results[operation]);

        return rows.then.bind(rows);
      }

      return () => chain;
    },
  });

  return chain;
}

export const db = {
  delete: () => queryChain("delete"),
  insert: () => queryChain("insert"),
  select: () => queryChain("select"),
  update: () => queryChain("update"),
};

export async function getSetupStatus() {
  return { appReady: true, authMode: "neon", storageMode: "database" };
}

export async function getServerViewer() {
  return fakeServer.viewer;
}
