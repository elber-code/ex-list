# @elberpg/ex-list

Gestiona paginación, búsqueda y selección con hooks de React. Conserva tu componente de lista y tu cliente HTTP.

[![npm version](https://img.shields.io/npm/v/@elberpg/ex-list.svg)](https://www.npmjs.com/package/@elberpg/ex-list)
[![license](https://img.shields.io/npm/l/@elberpg/ex-list.svg)](./LICENSE)
[![platform](https://img.shields.io/badge/platform-React%20Native%20%7C%20Expo-blue.svg)](https://reactnative.dev)

> **English docs** · [README.md](https://github.com/elber-code/ex-list/blob/main/README.md)

---

## Vista previa

| Contactos | Seleccionar dos contactos | Buscar sin acentos | Crear un contacto |
|:-:|:-:|:-:|:-:|
| ![20/60](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-list.png) | ![✓ 2](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-selection.png) | ![Lucia](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-search.png) | ![Ana Gil](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-form.png) |

La demo empieza con 60 contactos. Buscar `Lucia` encuentra las cinco entradas de Lucía. Al guardar a Ana Gil, se limpia el filtro y se vuelve a consultar una sola vez. Al desplazarte verás 40 de 61 contactos. El panel inferior muestra la última acción y el número de consultas.

| Después de guardar | Cargar más |
|:-:|:-:|
| ![20/61](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-created.png) | ![40/61](https://raw.githubusercontent.com/elber-code/ex-list/main/screenshots/v101-page.png) |

## Instalación

```bash
npm install @elberpg/ex-list
```

React 18 o posterior · Tipos incluidos · Sin módulos nativos obligatorios.

## Inicio rápido

Copia este ejemplo en una pantalla de Expo. Funciona con 60 registros locales. Busca un número, toca una fila para seleccionarla o desplázate para cargar más.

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

## Formas de paginar

Sustituye la consulta del ejemplo anterior. Las funciones siguientes representan tu propia fuente de datos. Comprueba los errores HTTP antes de devolver resultados.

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

Esta simulación usa el ID de un documento como cursor de texto. En una consulta real, usa un orden estable y traduce el cursor en tu capa de datos. Devuelve null al terminar.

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

### Arreglos

```tsx
const all = useExList({ request: () => rows })
const pages = useExList({
  properties: { size: 10 },
  pagination: { pageSize: p => p.size },
  request: ({ page, properties: p }) => rows.slice((page - 1) * p.size, page * p.size),
})
```

Un arreglo termina la paginación por defecto. Con tamaño fijo, una página incompleta indica el final. Los múltiplos exactos requieren una consulta adicional. Si desconoces el tamaño usa `pagination: { stopOnEmpty: true }`. Una página sin claves nuevas detiene la carga.

## Filtros y dependencias

```tsx
list.setProperty('search', '12')
list.setProperties({ search: '2', size: 5 }, { fetch: false })
list.refresh()
list.resetProperties()
```

Cada cambio normalmente reinicia la paginación y consulta. Para un botón Aplicar usa `fetchOnChange: false`. Con `resetOnChange: ['search']` solo reinicias al cambiar ese campo. Los demás cambios recargan la página actual, así que úsalo cuando las páginas anteriores sigan siendo válidas.

```tsx
const files = useExList({
  dependencies: [file?.uri, file?.lastModified],
  enabled: Boolean(file),
  request: ({ signal }) => readRows(file, signal),
})
```

Mantén constante la cantidad de dependencias. Usa identificadores primitivos. Consulta `previousProperties`, `changedProperties`, `hasChanges` o `getState()` para leer el estado actual.

## Actualizar al volver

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

Llama a invalidate solo después de guardar con éxito. Cada pantalla montada conserva sus propias versiones. Varios cambios antes de volver producen una sola llamada. Al cancelar, vuelve sin invalidar para conservar la lista. Las claves viven en memoria. Incluye el ID de cuenta cuando se comparta el proceso.

## Componentes de lista

`FlatList`, `FlashList` y `LegendList` aceptan las mismas propiedades básicas. Instala los componentes alternativos por separado. Usa claves estables para datos que cambian.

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

Para colecciones grandes usa una lista virtualizada. En web muestra `list.data` y llama a `list.loadMore()` desde un botón.

| Opción | Inicial | Comportamiento |
|---|---|---|
| `infiniteScroll.threshold` | 0.3 | Fracción visible antes del final |
| `requireInteraction` | false | Espera el arrastre antes de paginar por fin de lista |
| `cooldown` | 0 | Intervalo mínimo en ms entre eventos de fin |
| `fillViewport` | false | Hasta cinco cargas adicionales si falta contenido |

## Errores y reintentos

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

| Método | Comportamiento |
|---|---|
| `refresh()` | Vuelve a initialPage (1 por defecto) |
| `reload()` | Reemplaza la página actual |
| `retry()` | Repite la última operación |
| `cancel()` | Cancela la señal y la búsqueda pendiente |
| `clear()` | Vacía los datos y conserva filtros |
| `reset()` | Restaura el estado inicial sin consultar |

## Cambios locales y selección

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

Llama a estos métodos desde eventos. Los cambios son locales y no actualizan el total del servidor. La selección abarca las filas cargadas. Consulta `selectedIds` o `selectedItems`.

## Hooks independientes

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

Consulta `profile.data`, `loading` y `error`. Puedes repetir consultas manuales con `retry()`. Cancelar descarta respuestas tardías. Solo las consultas de lista reciben AbortSignal. No hay caché persistente ni restauración automática del desplazamiento.

## Compatibilidad y desarrollo

Pasaron 17 escenarios por plataforma con Expo Go, React Native 0.88.2 y datos simulados. Las pruebas usaron componentes reales de listas y respuestas de backend simuladas.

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
