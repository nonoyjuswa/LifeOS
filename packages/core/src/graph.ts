import { activeAreas } from "./area";
import { extractLinkedIds } from "./links";
import type { Area, Item, TaskDoc } from "./types";

export type GraphNode =
  | { id: string; kind: "area"; label: string; color: string }
  | { id: string; kind: "item"; label: string; color: string; status: Item["status"]; areaId?: string };

export type GraphEdge = {
  id: string;
  source: string;
  target: string;
  kind: "area" | "link";
};

export type LifeGraph = { nodes: GraphNode[]; edges: GraphEdge[] };

export function buildGraph(areas: Area[], items: Item[], docs: TaskDoc[]): LifeGraph {
  const visibleAreas = activeAreas(areas);
  const areaNodes = visibleAreas.map<GraphNode>((area) => ({
    id: `area:${area.id}`,
    kind: "area",
    label: area.name,
    color: area.color,
  }));
  const areaById = new Map(visibleAreas.map((area) => [area.id, area]));
  const visibleItems = items.filter((item) =>
    !item.deletedAt && item.status !== "archived"
  );
  const itemNodes = visibleItems.map<GraphNode>((item) => ({
    id: `item:${item.id}`,
    kind: "item",
    label: item.text,
    color: areaById.get(item.areaId ?? "")?.color ?? "#8b949e",
    status: item.status,
    areaId: item.areaId,
  }));
  const nodes = [...areaNodes, ...itemNodes];
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges: GraphEdge[] = [];
  const edgeIds = new Set<string>();

  function addEdge(source: string, target: string, kind: GraphEdge["kind"]): void {
    if (source === target || !nodeIds.has(source) || !nodeIds.has(target)) return;
    const [first, second] = [source, target].sort();
    const id = JSON.stringify([kind, first, second]);
    if (edgeIds.has(id)) return;
    edgeIds.add(id);
    edges.push({ id, source, target, kind });
  }

  for (const item of visibleItems) {
    if (item.areaId && areaById.has(item.areaId)) {
      addEdge(`item:${item.id}`, `area:${item.areaId}`, "area");
    }
  }

  const itemIds = new Set(visibleItems.map((item) => item.id));
  for (const doc of docs) {
    if (doc.deletedAt || !itemIds.has(doc.itemId)) continue;
    for (const linkedId of extractLinkedIds(doc.body)) {
      if (!itemIds.has(linkedId)) continue;
      addEdge(`item:${doc.itemId}`, `item:${linkedId}`, "link");
    }
  }

  return { nodes, edges };
}
