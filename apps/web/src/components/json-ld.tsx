import { serializeJsonLd } from "#/lib/agent/structured-data.ts";

import type { JsonLdNode } from "#/lib/agent/structured-data.ts";

export const JsonLd = ({ node }: { node: JsonLdNode }) => (
  <script type="application/ld+json">{serializeJsonLd(node)}</script>
);
