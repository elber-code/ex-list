# @elberpg/ex-list

Hooks para React 18+, Expo y React Native. [Ejemplo de integración](./README.md).

Usa `npm install @elberpg/ex-list` cuando esté publicado.

```tsx
const list = useExList({
  properties: { search: '', active: true },
  request: ({page, properties, signal}) => getRows(page, properties, signal),
  pagination: {pageSize: 20},
  dependencies: [file?.uri, file?.lastModified],
})
const check = useExWatch(['patients', 'payments'], list.refresh)
useFocusEffect(check)
```

Después de guardar con éxito llama a `ExController.invalidate('patients')` antes de volver.
Cada pantalla montada compara sus versiones al recuperar el foco. Las claves viven en memoria.
Para separar cuentas incluye el identificador de cuenta en la clave.

- Devuelve un arreglo completo o {items, hasMore}, {items, total} o {items, nextCursor}.
  Si solo recibes arreglos paginados, usa pageSize o stopOnEmpty. Define keyExtractor si no hay id.
- Cambia filtros con setProperties. Usa {fetch:false} para aplicar después con refresh.
  resetOnChange admite booleano o arreglo de claves. Mantén fijo el largo de dependencies.
- refresh vuelve al inicio, reload repite la página actual, retry reintenta y reset restaura sin consultar.
- listProps para FlatList, scrollProps para ScrollView, data y loadMore para web.
  infiniteScroll admite threshold, requireInteraction, cooldown y fillViewport (hasta cinco cargas adicionales).
- useExRequest para objetos o acciones con autoFetch desactivado y execute.
  El descarte de respuestas tardías no interrumpe el transporte. useExList entrega signal para fetch.
- useExSelection y useExDebounce también se pueden usar por separado.

Sin persistencia ni restauración de posición. Falta validar los eventos en dispositivos.
