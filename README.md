# @elberpg/ex-list

Manage pagination, search and selection with React hooks. Keep your own list component and HTTP client.

[![npm version](https://img.shields.io/npm/v/@elberpg/ex-list.svg)](https://www.npmjs.com/package/@elberpg/ex-list)
[![license](https://img.shields.io/npm/l/@elberpg/ex-list.svg)](./LICENSE)
[![platform](https://img.shields.io/badge/platform-React%20Native%20%7C%20Expo-blue.svg)](https://reactnative.dev)

> **Spanish docs** · [README_ES.md](https://github.com/elber-code/ex-list/blob/main/README_ES.md)

---

## Preview

| Contacts | Choose two contacts | Search without accents | Create a contact |
|:-:|:-:|:-:|:-:|
| ![20/60](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-list.png) | ![✓ 2](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-selection.png) | ![Lucia](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-search.png) | ![Ana Gil](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-form.png) |

The demo starts with 60 contacts. Searching for `Lucia` finds all five entries for Lucía. Saving Ana Gil clears the filter and reloads once. Scroll to load 40 of 61 contacts. The panel below the list shows the last action and request count.

| After saving | Load more |
|:-:|:-:|
| ![20/61](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-created.png) | ![40/61](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-page.png) |

## Installation

```bash
npm install @elberpg/ex-list
```

React 18+ · TypeScript included · No native modules required.

## Quick start

Paste this into an Expo screen. The sample runs with 60 local records. Type a number, tap a row to select it or scroll to load more.

```tsx
import React from 'react'
import { FlatList, Text, TextInput, View } from 'react-native'
import { useExList } from '@elberpg/ex-list'

const rows = Array.from({ length: 60 }, (_, i) => ({
  id: i + 1, name: 'Item ' + (i + 1),
}))

export default function Catalog() {
  const list = useExList<(typeof rows)[number], { search: string; size: number }>({
    properties: { search: '', size: 20 },
    keyExtractor: row => row.id,
    request: ({ page, properties }) => {
      const { search, size } = properties
      const matches = rows.filter(row => row.name.includes(search))
      const start = (page - 1) * size
      return { items: matches.slice(start, start + size), total: matches.length }
    },
  })

  return (
    <View style={{ flex: 1, padding: 24 }}>
      <TextInput {...list.bind('search', { debounce: 300 })} placeholder="Search" />
      <Text>{list.data.length} / {list.total ?? 0}</Text>
      <FlatList
        {...list.listProps}
        renderItem={({ item }) => (
          <Text style={{ padding: 18 }} onPress={() => list.toggle(item.id)}>
            {list.selectedIds.includes(item.id) ? '✓ ' : ''}{item.name}
          </Text>
        )}
      />
    </View>
  )
}
```

## Pagination recipes

Replace the request in the example above. The following functions represent your own data source. Check HTTP errors before returning results.

### Laravel · `hasMore`

```ts
request: async ({ page, properties, signal }) => {
  const res = await getProducts({ page, per_page: properties.size, signal })
  return { items: res.data, hasMore: res.current_page < res.last_page }
}
```

### Django · `total`

```ts
request: async ({ page, signal }) => {
  const { results, count } = await getProducts({ page, signal })
  return { items: results, total: count }
}
```

### Cursor · Firebase

This mock uses a document ID as a string cursor. In a real query, use a stable ordering and translate the cursor in your data layer. Return null at the end.

```tsx
const catalog = useExList({
  request: ({ cursor }) => {
    const start = cursor ? rows.findIndex(r => String(r.id) === cursor) + 1 : 0
    const items = rows.slice(start, start + 10)
    const nextCursor = start + items.length < rows.length
      ? String(items[items.length - 1].id) : null
    return { items, nextCursor }
  },
})
```

### Arrays

```tsx
const all = useExList({ request: () => rows })
const pages = useExList({
  properties: { size: 10 },
  pagination: { pageSize: p => p.size },
  request: ({ page, properties: p }) => rows.slice((page - 1) * p.size, page * p.size),
})
```

A plain array ends pagination by default. With a fixed size, a short page ends it. Exact multiples need one extra request. For unknown sizes use `pagination: { stopOnEmpty: true }`. A page with no new keys stops pagination.

## Filters and dependencies

```tsx
list.setProperty('search', '12')
list.setProperties({ search: '2', size: 5 }, { fetch: false })
list.refresh()
list.resetProperties()
```

Each change normally restarts pagination and fetches. For an Apply button set `fetchOnChange: false`. Use `resetOnChange: ['search']` to restart only for specific fields. Other changes reload the current page, so use this only when earlier pages remain valid.

```tsx
const files = useExList({
  dependencies: [file?.uri, file?.lastModified],
  enabled: Boolean(file),
  request: ({ signal }) => readRows(file, signal),
})
```

Keep the dependency count stable. Use primitive identifiers. Inspect `previousProperties`, `changedProperties`, `hasChanges` or `getState()` for the latest snapshot.

## Refresh on focus

```tsx
import { useFocusEffect } from 'expo-router'
import { ExController, useExWatch } from '@elberpg/ex-list'

// List screen
const check = useExWatch(['products', 'prices'], list.refresh)
useFocusEffect(check)

// Editor screen
async function save() {
  await saveProduct()
  ExController.invalidate('products')
  goBack()
}
```

Call invalidate only after saving succeeds. Each mounted watcher tracks its own versions. Multiple changes before focus trigger a single callback. Cancel without invalidating to preserve the list. Keys live in memory. Include account IDs when sharing a runtime.

## List components

`FlatList`, `FlashList` and `LegendList` accept the same basic props. Install alternative components separately. Always use stable keys for changing data.

```tsx
<FlashList {...list.listProps} renderItem={renderRow} />
<LegendList {...list.listProps} renderItem={renderRow} />
```

```tsx
const { data, ...events } = list.listProps
<SectionList {...events} sections={[{ title: 'Items', data }]} renderItem={renderRow} />
```

```tsx
<ScrollView {...list.scrollProps}>
  {list.data.map(row => <Text key={row.id}>{row.name}</Text>)}
</ScrollView>
```

For large collections prefer a virtualized list. On web render `list.data` and call `list.loadMore()` from a button.

| Option | Default | Behavior |
|---|---|---|
| `infiniteScroll.threshold` | 0.3 | Fraction of the visible length before the end |
| `requireInteraction` | false | Wait for drag before automatic end events |
| `cooldown` | 0 | Minimum interval in ms between end events |
| `fillViewport` | false | Up to five extra loads for short content |

## Errors and retries

```tsx
if (list.loading) return <ActivityIndicator />
if (list.error && !list.data.length) return <Button title="Retry" onPress={list.retry} />

return (
  <FlatList
    {...list.listProps}
    renderItem={renderRow}
    ListFooterComponent={list.error
      ? <Button title="Retry" onPress={list.retry} />
      : list.loadingMore ? <ActivityIndicator /> : null}
  />
)
```

| Method | Behavior |
|---|---|
| `refresh()` | Start at initialPage (default 1) |
| `reload()` | Replace the current page |
| `retry()` | Repeat the last operation |
| `cancel()` | Abort the signal and pending search |
| `clear()` | Empty results and keep filters |
| `reset()` | Restore initial state without fetching |

## Local edits and selection

```tsx
const local = useExList({ data: rows, selection: 'multiple' })
local.prepend({ id: 0, name: 'First' })
local.append({ id: 61, name: 'Last' })
local.update(1, { name: 'Updated' })
local.remove(2)
local.toggle(1)
local.selectAll()
local.clearSelection()
```

Call these methods in event handlers. Changes are local and do not update a server count. Selection covers loaded rows. Read `selectedIds` or `selectedItems`.

## Independent hooks

```tsx
import { useExRequest, useExSelection, useExDebounce } from '@elberpg/ex-list'

const profile = useExRequest({
  autoFetch: false,
  request: async (id: number) => ({ id, name: 'Demo' }),
})
const selection = useExSelection(rows, row => row.id, 'single')
const query = useExDebounce(search, 300)

<Button title="Load" onPress={() => profile.execute(7)} />
```

Read `profile.data`, `loading` and `error`. Manual requests can use `retry()`. Cancellation discards late results. Only list requests receive an AbortSignal. No persistent cache or automatic scroll restoration.

## Compatibility and development

17 scenarios passed on each platform with Expo Go, React Native 0.88.2 and simulated data. The tests used real list components and simulated backend responses.

| Android | iOS |
|:-:|:-:|
| ![Android](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-android.png) | ![iOS](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-ios.png) |

```bash
npm ci
npm run typecheck
npm run build
npm test
```

MIT · [LICENSE](./LICENSE)
