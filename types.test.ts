import { useExList } from "./src";
const x = useExList({
  properties: { search: "", id: 1 },
  request: ({ properties }) => [{ id: properties.id }],
});
x.data[0].id.toFixed();
x.setProperty("id", 1);
// @ts-expect-error
x.setProperty("id", "bad");
// @ts-expect-error
x.setProperty("unknown", 1);
