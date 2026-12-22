/** One node of Android's accessibility tree that says something: its words and where they are. */
interface UiNode {
  readonly center: { readonly x: number; readonly y: number };
  readonly depth: number;
  readonly role: string;
  readonly text: string;
}

const ENTITIES = new Map([
  ["&amp;", "&"],
  ["&apos;", "'"],
  ["&gt;", ">"],
  ["&lt;", "<"],
  ["&quot;", '"'],
]);

const decode = (value: string) =>
  value
    .replaceAll(/&#(?<code>\d+);/gu, (_, code: string) => String.fromCodePoint(Number(code)))
    .replaceAll(/&(?:amp|apos|gt|lt|quot);/gu, (entity) => ENTITIES.get(entity) ?? entity);

const attributesOf = (tag: string) =>
  new Map(
    [...tag.matchAll(/(?<name>[\w-]+)="(?<value>[^"]*)"/gu)].map(({ groups }) => [
      groups?.name ?? "",
      decode(groups?.value ?? ""),
    ]),
  );

const centerOf = (bounds: string) => {
  const [left = 0, top = 0, right = 0, bottom = 0] = [...bounds.matchAll(/\d+/gu)].map(Number);

  return { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) };
};

const wordsOf = (attributes: ReadonlyMap<string, string>) => {
  const text = attributes.get("text") ?? "";

  return text === "" ? (attributes.get("content-desc") ?? "") : text;
};

/** The nodes with words in a `uiautomator dump`, in reading order. */
export const parseUiTree = (xml: string) => {
  let depth = 0;

  return [...xml.matchAll(/<node (?<attributes>[^>]*?)(?<closed>\/?)>|<\/node>/gu)].flatMap(
    ({ groups }) => {
      if (groups?.attributes === undefined) {
        depth -= 1;

        return [];
      }

      const attributes = attributesOf(groups.attributes);
      const text = wordsOf(attributes);
      const at = depth;

      if (groups.closed !== "/") {
        depth += 1;
      }

      return text === ""
        ? []
        : [
            {
              center: centerOf(attributes.get("bounds") ?? ""),
              depth: at,
              role: (attributes.get("class") ?? "").split(".").at(-1) ?? "",
              text,
            } satisfies UiNode,
          ];
    },
  );
};

/** The tree as text, one node a line, for `a11y.txt`. */
export const outlineOf = (nodes: readonly UiNode[]) => {
  const shallowest = Math.min(...nodes.map(({ depth }) => depth));

  return nodes
    .map(
      ({ depth, role, text }) =>
        `${"  ".repeat(depth - shallowest)}- ${role} ${JSON.stringify(text)}\n`,
    )
    .join("");
};
