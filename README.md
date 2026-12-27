# @elberpg/ex-list

Headless React hooks for Expo, React Native and web. [Español](./README_ES.md)

Install with `npm install @elberpg/ex-list` in React 18+.

```tsx
import {useExList, useExWatch, ExController} from '@elberpg/ex-list'

const patients = useExList({
  properties: {search: ''},
  request: async ({page, properties, signal}) => {
    const res = await fetchPatients(page, properties.search, signal)
    return {items: res.rows, total: res.count}
  }
})
const check = useExWatch('patients', patients.refresh)
useFocusEffect(check) // Expo Router

<TextInput {...patients.bind('search', {debounce: 400})} />
<FlatList {...patients.listProps} renderItem={({item}) => <Row item={item} />} />
```

After a successful save call `ExController.invalidate('patients')` before going back.
Each mounted watcher checks its own in-memory versions on focus. Use account-specific keys.
This is not persistent storage. For web use data and loadMore directly.

Return an array for a complete list or use items with hasMore, total or nextCursor.
For plain paged arrays set pagination.pageSize or pagination.stopOnEmpty.
Provide keyExtractor for records without id. Keep dependencies fixed length.
Use setProperties with {fetch:false} then refresh for manual filters.
Pass data for initial local rows. Use scrollProps for ScrollView.
Use useExRequest for a single value, useExSelection for selection and useExDebounce for delayed values.
Cancellation ignores stale results. Only list requests receive an AbortSignal.
No cache or scroll restoration. Native event handling requires validation on device.
