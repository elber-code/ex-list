const test = require("node:test"),
  assert = require("node:assert/strict");
const React = require("react"),
  { act } = React,
  { create } = require("react-test-renderer");
global.IS_REACT_ACT_ENVIRONMENT = true;
const { useExList, useExRequest, useExWatch, ExController } = require(
  process.env.PACKED || "./lib",
);
async function mount(t, hook) {
  let root, out;
  function App() {
    out = hook();
    return null;
  }
  const render = () => React.createElement(App);
  await act(async () => {
    root = create(render());
  });
  t.after(() => act(async () => root.unmount()));
  return {
    get v() {
      return out;
    },
    render: () => act(async () => root.update(render())),
  };
}
for (const strategy of [
  "total",
  "hasMore",
  "cursor",
  "size",
  "empty",
  "array",
]) {
  test(strategy, async (t) => {
    let calls = 0;
    const h = await mount(t, () =>
      useExList({
        pagination:
          strategy === "size"
            ? { pageSize: 1 }
            : strategy === "empty"
              ? { stopOnEmpty: true }
              : undefined,
        request: ({ page, cursor }) => {
          calls++;
          const items = page > 2 ? [] : [page];
          if (strategy === "total") return { items, total: 2 };
          if (strategy === "hasMore") return { items, hasMore: page < 2 };
          if (strategy === "cursor")
            return { items: [cursor ?? "a"], nextCursor: cursor ? null : "b" };
          return items;
        },
      }),
    );
    await act(async () => {
      await Promise.all([h.v.loadMore(), h.v.loadMore()]);
    });
    assert.equal(calls, strategy === "array" ? 1 : 2);
    await act(async () => {
      await h.v.loadMore();
    });
    assert.equal(h.v.hasMore, false);
    assert.deepEqual(
      h.v.data,
      strategy === "array" ? [1] : strategy === "cursor" ? ["a", "b"] : [1, 2],
    );
  });
}
test("focus, multiple keys, independent screens", async (t) => {
  let a = 0,
    b = 0;
  const x = await mount(t, () => useExWatch(["x", "y"], () => a++));
  const y = await mount(t, () => useExWatch("x", () => b++));
  x.v();
  ExController.invalidate("other");
  x.v();
  assert.equal(a, 0);
  ExController.invalidate(["x", "y"]);
  ExController.invalidate("x");
  x.v();
  x.v();
  y.v();
  assert.deepEqual([a, b], [1, 1]);
});
test("late response, manual filters and dependencies", async (t) => {
  let file = "a",
    queue = [];
  const h = await mount(t, () =>
    useExList({
      properties: { id: 1 },
      dependencies: [file],
      request: ({ signal }) =>
        new Promise((resolve) => queue.push({ resolve, signal })),
    }),
  );
  await act(async () => h.v.setProperty("id", 2));
  assert.ok(queue[0].signal.aborted);
  await act(async () => {
    queue[1].resolve([2]);
    queue[0].resolve([1]);
  });
  assert.deepEqual(h.v.data, [2]);
  await act(async () => h.v.setProperty("id", 3, { fetch: false }));
  await h.render();
  assert.equal(queue.length, 2);
  file = "b";
  await h.render();
  assert.equal(queue.length, 3);
});
test("retry preserves prior results and stops duplicate pages", async (t) => {
  let fail = true;
  const h = await mount(t, () =>
    useExList({
      request: ({ page }) => {
        if (page === 2 && fail) throw Error("offline");
        return { items: [Math.min(page, 2)], hasMore: true };
      },
    }),
  );
  await act(h.v.loadMore);
  assert.equal(h.v.error.message, "offline");
  assert.deepEqual(h.v.data, [1]);
  fail = false;
  await act(h.v.retry);
  await act(h.v.loadMore);
  assert.deepEqual(h.v.data, [1, 2]);
  assert.equal(h.v.hasMore, false);
});
test("manual object", async (t) => {
  const h = await mount(t, () =>
    useExRequest({ autoFetch: false, request: (id) => ({ id }) }),
  );
  await act(async () => {
    await h.v.execute(9);
  });
  assert.deepEqual(h.v.data, { id: 9 });
});
test("debounce, interaction, selection and reset", async (t) => {
  let calls = 0;
  const h = await mount(t, () =>
    useExList({
      properties: { q: "" },
      infiniteScroll: { requireInteraction: true },
      request: ({ page }) => {
        calls++;
        return { items: [{ id: page }], total: 2 };
      },
    }),
  );
  await act(async () => {
    h.v.bind("q", { debounce: 5 }).onChangeText("a");
    h.v.bind("q", { debounce: 5 }).onChangeText("ab");
    await new Promise((r) => setTimeout(r, 20));
  });
  assert.equal(calls, 2);
  await act(async () => h.v.listProps.onEndReached());
  assert.equal(calls, 2);
  await act(async () => {
    h.v.listProps.onScrollBeginDrag();
    h.v.listProps.onEndReached();
  });
  await act(async () => h.v.selectAll());
  assert.deepEqual(h.v.selectedIds, [1, 2]);
  await act(async () => h.v.reset());
  assert.deepEqual(h.v.selectedIds, []);
  assert.equal(h.v.properties.q, "");
});
for (const action of ["cancel", "loadMore"])
  test("pending search with " + action, async (t) => {
    let calls = 0;
    const h = await mount(t, () =>
      useExList({ properties: { q: "" }, request: () => [++calls] }),
    );
    await act(async () => {
      h.v.bind("q", { debounce: 5 }).onChangeText("abc");
      h.v[action]();
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(calls, action === "cancel" ? 1 : 2);
  });
