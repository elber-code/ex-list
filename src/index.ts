import {
  useCallback,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
} from "react";

type Keys = string | string[];
type Change = { key: string; version: number; time: number; payload: unknown };
const changes = new Map<string, Change>();
const listeners = new Map<string, Set<(c: Change) => void>>();
const keysOf = (keys: Keys) => (typeof keys === "string" ? [keys] : keys);
export const ExController = {
  getVersion: (key: string) => changes.get(key)?.version ?? 0,
  getLastChange: (key: string) => changes.get(key),
  invalidate(keys: Keys, payload?: unknown) {
    for (const key of new Set(keysOf(keys))) {
      const change = {
        key,
        version: (changes.get(key)?.version ?? 0) + 1,
        time: Date.now(),
        payload,
      };
      changes.set(key, change);
      listeners.get(key)?.forEach((fn) => fn(change));
    }
  },
  subscribe(key: string, fn: (c: Change) => void) {
    const set = listeners.get(key) ?? new Set();
    listeners.set(key, set);
    set.add(fn);
    return () => {
      set.delete(fn);
      if (!set.size) listeners.delete(key);
    };
  },
};
function useEvent<A extends unknown[], R>(fn: (...args: A) => R) {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}
export function useExWatch(keys: Keys, fn: (changes: Change[]) => unknown) {
  const snapshot = () =>
    new Map(keysOf(keys).map((k) => [k, ExController.getVersion(k)]));
  const [seen] = useState(snapshot);
  return useEvent(() => {
    const pending: Change[] = [];
    for (const [key, v] of snapshot()) {
      if (v > (seen.get(key) ?? 0)) pending.push(changes.get(key)!);
      seen.set(key, v);
    }
    if (pending.length) fn(pending);
  });
}
type Async<T> = T | Promise<T>;
type Base = {
  enabled?: boolean;
  autoFetch?: boolean;
  dependencies?: readonly unknown[];
  keepPreviousData?: boolean;
};
export function useExRequest<T, A extends unknown[] = []>(
  o: Base & {
    request: (...args: A) => Async<T>;
    refreshInterval?: number;
    initialArgs?: A;
  },
) {
  const [state, set] = useState<{
    data?: T;
    error?: unknown;
    loading: boolean;
  }>({ loading: false });
  const ctrl = useRef<AbortController | null>(null);
  const last = useRef(o.initialArgs ?? ([] as unknown as A));
  const cancel = useEvent(() => {
    ctrl.current?.abort();
    set((s) => ({ ...s, loading: false }));
  });
  const execute = useEvent(async (...args: A) => {
    ctrl.current?.abort();
    const c = (ctrl.current = new AbortController());
    last.current = args;
    set((s) => ({
      data: o.keepPreviousData === false ? undefined : s.data,
      loading: true,
    }));
    try {
      const data = await o.request(...args);
      if (!c.signal.aborted) {
        set({ data, loading: false });
        return data;
      }
    } catch (error) {
      if (!c.signal.aborted) set((s) => ({ ...s, error, loading: false }));
    }
  });
  const refresh = useEvent(() => execute(...last.current));
  useEffect(() => {
    if (o.enabled === false) {
      cancel();
      return;
    }
    if (o.autoFetch !== false)
      void execute(...(o.initialArgs ?? ([] as unknown as A)));
    const timer =
      o.refreshInterval && o.refreshInterval > 0
        ? setInterval(refresh, o.refreshInterval)
        : undefined;
    return () => {
      clearInterval(timer);
      ctrl.current?.abort();
    };
  }, [o.enabled, o.autoFetch, o.refreshInterval, ...(o.dependencies ?? [])]);
  return { ...state, execute, cancel, refresh, retry: refresh };
}
type Result<T> =
  | T[]
  | {
      items: T[];
      total?: number;
      hasMore?: boolean;
      nextCursor?: string | null;
    };
type Options<T, P> = Base & {
  request?: (ctx: {
    page: number;
    cursor?: string;
    properties: P;
    signal: AbortSignal;
  }) => Async<Result<T>>;
  selection?: "single" | "multiple";
  data?: T[];
  properties?: P;
  initialPage?: number;
  fetchOnChange?: boolean;
  resetOnChange?: boolean | (keyof P)[];
  keyExtractor?: (item: T) => string | number;
  pagination?: {
    pageSize?: number | ((p: P) => number);
    stopOnEmpty?: boolean;
  };
  infiniteScroll?: {
    threshold?: number;
    requireInteraction?: boolean;
    cooldown?: number;
    fillViewport?: boolean;
  };
};
type Mode = "refresh" | "more" | "reload";
type Update = { fetch?: boolean; reset?: boolean };
export function useExList<T, P extends object = {}>(o: Options<T, P>) {
  const first = o.initialPage ?? 1;
  const initial = useRef(o.properties ?? ({} as P)).current;
  const fresh = () => ({
    data: o.data ?? ([] as T[]),
    page: first,
    properties: initial,
    previousProperties: initial,
    hasMore: false,
    total: undefined as number | undefined,
    cursor: undefined as string | undefined,
    loading: false,
    loadingMore: false,
    refreshing: false,
    error: undefined as unknown,
  });
  const [state, set] = useState(fresh);
  const ref = useRef(state);
  function patch(delta: Partial<typeof state>) {
    set((ref.current = { ...ref.current, ...delta }));
  }
  const ctrl = useRef<AbortController | null>(null);
  const last = useRef<Mode>("refresh");
  const currentCursor = useRef<string | undefined>(undefined);
  const prefix = useRef<T[]>([]);
  const key = (x: T) => o.keyExtractor?.(x) ?? (x as any)?.id ?? x;
  const idle = { loading: false, loadingMore: false, refreshing: false };
  const cancel = useEvent(() => {
    ctrl.current?.abort();
    timers.forEach(clearTimeout);
    timers.clear();
    patch(idle);
  });
  const run = useEvent(async (mode: Mode) => {
    const s = ref.current;
    if (!o.request || o.enabled === false) return;
    if (
      mode === "more" &&
      (timers.size > 0 ||
        !s.hasMore ||
        s.loading ||
        s.loadingMore ||
        s.refreshing)
    )
      return;
    ctrl.current?.abort();
    const c = (ctrl.current = new AbortController());
    timers.forEach(clearTimeout);
    timers.clear();
    last.current = mode;
    const page = mode === "refresh" ? first : s.page + Number(mode === "more");
    const cursor =
      mode === "more"
        ? s.cursor
        : mode === "reload"
          ? currentCursor.current
          : undefined;
    const base =
      mode === "more" ? s.data : mode === "reload" ? prefix.current : [];
    patch({
      loading: mode !== "more" && !s.data.length,
      refreshing: mode !== "more" && !!s.data.length,
      loadingMore: mode === "more",
      error: undefined,
      ...(mode === "refresh" && o.keepPreviousData === false
        ? { data: [] }
        : {}),
    });
    try {
      const result = await o.request({
        page,
        cursor,
        properties: s.properties,
        signal: c.signal,
      });
      if (c.signal.aborted) return;
      const r = Array.isArray(result) ? { items: result } : result;
      const map = new Map(base.map((x) => [key(x), x]));
      const before = map.size;
      for (const x of r.items) map.set(key(x), x);
      const data = [...map.values()];
      const size = o.pagination?.pageSize;
      const limit = typeof size === "function" ? size(s.properties) : size;
      const more =
        r.hasMore ??
        ("nextCursor" in r
          ? !!r.nextCursor && cursor !== r.nextCursor
          : r.total != null
            ? data.length < r.total
            : limit
              ? r.items.length >= limit
              : !!o.pagination?.stopOnEmpty);
      prefix.current = base;
      currentCursor.current = cursor;
      patch({
        ...idle,
        data,
        page,
        total: r.total,
        cursor: r.nextCursor ?? undefined,
        hasMore: map.size > before && more,
      });
    } catch (error) {
      if (!c.signal.aborted) patch({ ...idle, error });
    }
  });
  const refresh = useEvent(() => {
    scroll.touched = false;
    scroll.fills = 0;
    scroll.time = 0;
    return run("refresh");
  });
  const loadMore = useEvent(() => run("more"));
  const reload = useEvent(() => run("reload"));
  const retry = useEvent(() => run(last.current));
  const clear = useEvent(() => {
    timers.forEach(clearTimeout);
    timers.clear();
    selection.clearSelection();
    cancel();
    prefix.current = [];
    currentCursor.current = undefined;
    last.current = "refresh";
    patch({ ...fresh(), data: [], properties: ref.current.properties });
  });
  const reset = useEvent(() => {
    clear();
    patch(fresh());
  });
  useEffect(() => {
    if (o.enabled !== false && o.autoFetch !== false) void refresh();
    else cancel();
    return () => ctrl.current?.abort();
  }, [o.enabled, o.autoFetch, ...(o.dependencies ?? [])]);
  const setProperties = useEvent((delta: Partial<P>, opts: Update = {}) => {
    const prev = ref.current.properties;
    const changed = (Object.keys(delta) as (keyof P)[]).filter(
      (k) => !Object.is(prev[k], delta[k]),
    );
    if (!changed.length) return;
    cancel();
    const rule = o.resetOnChange;
    const restart =
      opts.reset ??
      (Array.isArray(rule)
        ? changed.some((k) => rule.includes(k))
        : rule !== false);
    if (restart) {
      scroll.touched = false;
      scroll.fills = 0;
      scroll.time = 0;
      prefix.current = [];
      currentCursor.current = undefined;
      last.current = "refresh";
    }
    patch({
      properties: { ...prev, ...delta },
      previousProperties: prev,
      ...(restart
        ? { page: first, cursor: undefined, hasMore: false, total: undefined }
        : {}),
    });
    if (opts.fetch ?? o.fetchOnChange ?? true)
      void run(restart ? "refresh" : "reload");
  });
  const setProperty = useEvent(
    <K extends keyof P>(k: K, value: P[K], opts?: Update) =>
      setProperties({ [k]: value } as unknown as Partial<P>, opts),
  );
  const timers = useRef(
    new Map<keyof P, ReturnType<typeof setTimeout>>(),
  ).current;
  useEffect(
    () => () => {
      timers.forEach(clearTimeout);
      timers.clear();
    },
    [],
  );
  function bind<K extends keyof P>(k: K, { debounce = 0 } = {}) {
    return {
      value: String(state.properties[k] ?? ""),
      onChangeText: (v: string) => {
        clearTimeout(timers.get(k));
        if (!debounce) return setProperty(k, v as P[K]);
        setProperty(k, v as P[K], { fetch: false });
        timers.set(
          k,
          setTimeout(() => {
            timers.delete(k);
            if (o.fetchOnChange !== false) void refresh();
          }, debounce),
        );
      },
    };
  }
  const scroll = useRef({
    touched: false,
    time: 0,
    height: 0,
    content: 0,
    fills: 0,
  }).current;
  const end = useEvent(() => {
    if (o.infiniteScroll?.requireInteraction && !scroll.touched) return;
    if (Date.now() - scroll.time < (o.infiniteScroll?.cooldown ?? 0)) return;
    if (!ref.current.hasMore || ref.current.loadingMore) return;
    scroll.time = Date.now();
    void loadMore();
  });
  const fill = useEvent(() => {
    if (
      o.infiniteScroll?.fillViewport &&
      scroll.height &&
      scroll.content <= scroll.height &&
      scroll.fills < 5 &&
      ref.current.hasMore &&
      !ref.current.loadingMore
    ) {
      scroll.fills++;
      void loadMore();
    }
  });
  useEffect(() => {
    fill();
  }, [state.data]);
  const common = {
    onScrollBeginDrag: () => {
      scroll.touched = true;
    },
    onLayout: (e: { nativeEvent: { layout: { height: number } } }) => {
      scroll.height = e.nativeEvent.layout.height;
      fill();
    },
    onContentSizeChange: (_: number, h: number) => {
      scroll.content = h;
      fill();
    },
  };
  const threshold = o.infiniteScroll?.threshold ?? 0.3;
  const selection = useExSelection(state.data, (x) => key(x), o.selection);
  const listProps = {
    extraData: selection.selectedIds,
    ...common,
    data: state.data,
    onEndReached: end,
    onEndReachedThreshold: threshold,
    refreshing: state.refreshing,
    onRefresh: refresh,
    ...(o.keyExtractor ? { keyExtractor: (x: T) => String(key(x)) } : {}),
  };
  const scrollProps = {
    ...common,
    scrollEventThrottle: 32,
    onScroll: (e: {
      nativeEvent: {
        contentOffset: { y: number };
        contentSize: { height: number };
        layoutMeasurement: { height: number };
      };
    }) => {
      const n = e.nativeEvent;
      if (
        n.contentOffset.y + n.layoutMeasurement.height * (1 + threshold) >=
        n.contentSize.height
      )
        end();
    },
  };
  const modify = useEvent((fn: (items: T[]) => T[]) => {
    prefix.current = fn(prefix.current);
    patch({ data: fn(ref.current.data) });
  });
  const hasChanged = (k: keyof P) =>
    !Object.is(initial[k], state.properties[k]);
  const changedProperties = (
    Object.keys(state.properties) as (keyof P)[]
  ).filter(hasChanged);
  return {
    ...state,
    ...selection,
    listProps,
    scrollProps,
    bind,
    clear,
    reset,
    refresh,
    reload,
    retry,
    cancel,
    loadMore,
    setProperties,
    setProperty,
    changedProperties,
    hasChanged,
    hasChanges: !!changedProperties.length,
    getState: () => ref.current,
    getProperty: <K extends keyof P>(k: K) => ref.current.properties[k],
    resetProperty: (k: keyof P) => setProperty(k, initial[k]),
    resetProperties: () => setProperties(initial),
    append: (x: T) => patch({ data: [...ref.current.data, x] }),
    prepend: (x: T) => patch({ data: [x, ...ref.current.data] }),
    remove: (id: string | number) =>
      modify((xs) => xs.filter((x) => key(x) !== id)),
    update: (id: string | number, delta: Partial<T>) =>
      modify((xs) => xs.map((x) => (key(x) === id ? { ...x, ...delta } : x))),
    isEmpty: !state.loading && !state.data.length,
  };
}
export function useExSelection<T>(
  data: T[],
  key: (item: T) => string | number,
  mode: "single" | "multiple" = "multiple",
) {
  const [ids, set] = useState<(string | number)[]>([]);
  const available = new Set(data.map(key));
  const selectedIds = ids.filter((id) => available.has(id));
  const select = useEvent((id: string | number) =>
    set((old) => (mode === "single" ? [id] : [...new Set([...old, id])])),
  );
  const toggle = useEvent((id: string | number) =>
    set((old) =>
      old.includes(id)
        ? old.filter((k) => k !== id)
        : mode === "single"
          ? [id]
          : [...old, id],
    ),
  );
  const selected = new Set(selectedIds);
  return {
    selectedIds,
    selectedItems: data.filter((x) => selected.has(key(x))),
    select,
    toggle,
    selectAll: () =>
      set(data.slice(0, mode === "single" ? 1 : data.length).map(key)),
    clearSelection: () => set([]),
  };
}
export function useExDebounce<T>(value: T, delay = 300) {
  const [result, set] = useState(() => value);
  useEffect(() => {
    const id = setTimeout(() => set(() => value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return result;
}
