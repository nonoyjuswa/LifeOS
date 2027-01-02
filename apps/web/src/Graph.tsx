import { useEffect, useMemo, useRef, useState } from "react";
import {
  forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation,
  type Simulation, type SimulationLinkDatum, type SimulationNodeDatum,
} from "d3-force";
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import { buildGraph, type GraphEdge, type GraphNode } from "@lifeos/core";
import { useSnapshot } from "./useSnapshot";
import { useTaskPanel } from "./TaskPanel";

type SimNode = GraphNode & SimulationNodeDatum & { radius: number };
type SimLink = Omit<GraphEdge, "source" | "target"> & {
  source: string | SimNode;
  target: string | SimNode;
} & SimulationLinkDatum<SimNode>;
type Transform = { x: number; y: number; k: number };
type Gesture =
  | { kind: "node"; pointerId: number; nodeId: string; startX: number; startY: number; moved: boolean }
  | { kind: "pan"; pointerId: number; startX: number; startY: number; originX: number; originY: number }
  | { kind: "pinch"; distance: number; midpointX: number; midpointY: number; transform: Transform };

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function Graph({ active }: { active: boolean }) {
  const snap = useSnapshot();
  const { openTask } = useTaskPanel();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const simulationRef = useRef<Simulation<SimNode, SimLink> | undefined>(undefined);
  const nodesRef = useRef<SimNode[]>([]);
  const linksRef = useRef<SimLink[]>([]);
  const positionsRef = useRef(new Map<string, { x?: number; y?: number; vx?: number; vy?: number }>());
  const transformRef = useRef<Transform>({ x: 0, y: 0, k: 1 });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<Gesture | null>(null);
  const selectedRef = useRef<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hideDone, setHideDone] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const graph = useMemo(
    () => buildGraph(snap?.areas ?? [], snap?.items ?? [], snap?.docs ?? []),
    [snap],
  );

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const resize = () => {
      const bounds = host.getBoundingClientRect();
      setCanvasSize({ width: bounds.width, height: bounds.height });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvasSize.width || !canvasSize.height) return;
    const oldNodes = new Map(nodesRef.current.map((node) => [node.id, node]));
    for (const node of nodesRef.current) {
      positionsRef.current.set(node.id, { x: node.x, y: node.y, vx: node.vx, vy: node.vy });
    }
    const sourceNodes = graph.nodes.filter((node) =>
      !hideDone || node.kind !== "item" || node.status !== "done"
    );
    const nodes = sourceNodes.map<SimNode>((node, index) => {
      const previous = oldNodes.get(node.id);
      const position = positionsRef.current.get(node.id);
      const angle = index * Math.PI * (3 - Math.sqrt(5));
      const spread = 14 * Math.sqrt(index);
      return Object.assign(previous ?? {}, node, {
        radius: node.kind === "area" ? 10 : 5.5,
        x: previous?.x ?? position?.x ?? canvasSize.width / 2 + Math.cos(angle) * spread,
        y: previous?.y ?? position?.y ?? canvasSize.height / 2 + Math.sin(angle) * spread,
        vx: previous?.vx ?? position?.vx,
        vy: previous?.vy ?? position?.vy,
      });
    });
    const visible = new Set(nodes.map((node) => node.id));
    const links = graph.edges
      .filter((edge) => visible.has(edge.source) && visible.has(edge.target))
      .map<SimLink>((edge) => ({ ...edge }));

    let simulation = simulationRef.current;
    if (!simulation) {
      simulation = forceSimulation<SimNode, SimLink>();
      simulationRef.current = simulation;
      simulation
        .force("charge", forceManyBody<SimNode>().strength((node) => node.kind === "area" ? -125 : -58))
        .force("link", forceLink<SimNode, SimLink>().id((node) => node.id).distance((link) => link.kind === "area" ? 82 : 100).strength(0.32))
        .force("collide", forceCollide<SimNode>((node) => node.radius + 9).strength(0.9))
        .force("center", forceCenter(canvasSize.width / 2, canvasSize.height / 2).strength(0.035));
    } else {
      simulation.force("center", forceCenter(canvasSize.width / 2, canvasSize.height / 2).strength(0.035));
    }
    nodesRef.current = nodes;
    linksRef.current = links;
    if (selectedRef.current && !visible.has(selectedRef.current)) {
      selectedRef.current = null;
      setSelectedId(null);
    }
    simulation.nodes(nodes);
    simulation.force("link", forceLink<SimNode, SimLink>(links)
      .id((node) => node.id)
      .distance((link) => link.kind === "area" ? 82 : 100)
      .strength(0.32));
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasSize.width * ratio);
    canvas.height = Math.round(canvasSize.height * ratio);
    const context = canvas.getContext("2d");
    if (context) draw(context, canvasSize, ratio, nodes, links, transformRef.current, selectedRef.current);
    simulation.alpha(0.8).alphaTarget(0);
    let driftStarted = false;
    simulation.on("tick", () => {
      const element = canvasRef.current;
      const context = element?.getContext("2d");
      if (!element || !context) return;
      const ratio = window.devicePixelRatio || 1;
      draw(context, canvasSize, ratio, nodesRef.current, linksRef.current, transformRef.current, selectedRef.current);
      if (active && !reducedMotion && !driftStarted && simulation!.alpha() < 0.08) {
        driftStarted = true;
        simulation!.alphaTarget(0.025).restart();
      }
    });

    const onVisibility = () => {
      if (document.hidden || !active || nodes.length === 0) simulation!.stop();
      else simulation!.restart();
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (!active || document.hidden || nodes.length === 0) simulation.stop();
    else simulation.restart();
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      simulation!.stop();
      simulation!.on("tick", null);
      simulationRef.current = undefined;
    };
  }, [active, canvasSize, graph, hideDone, reducedMotion]);

  function setSelection(id: string | null) {
    selectedRef.current = id;
    setSelectedId(id);
    redraw();
  }

  function screenPoint(event: { currentTarget: HTMLCanvasElement; clientX: number; clientY: number }) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function hitTest(point: { x: number; y: number }): SimNode | undefined {
    const transform = transformRef.current;
    const x = (point.x - transform.x) / transform.k;
    const y = (point.y - transform.y) / transform.k;
    return [...nodesRef.current].reverse().find((node) =>
      Math.hypot((node.x ?? 0) - x, (node.y ?? 0) - y) <= Math.max(node.radius + 7, 12 / transform.k)
    );
  }

  function onPointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    const point = screenPoint(event);
    pointersRef.current.set(event.pointerId, point);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointersRef.current.size >= 2) {
      const [a, b] = [...pointersRef.current.values()];
      const midpointX = (a!.x + b!.x) / 2;
      const midpointY = (a!.y + b!.y) / 2;
      gestureRef.current = {
        kind: "pinch",
        distance: Math.max(1, distance(a!, b!)),
        midpointX,
        midpointY,
        transform: { ...transformRef.current },
      };
      const dragged = nodesRef.current.find((node) => node.fx !== undefined);
      if (dragged) dragged.fx = dragged.fy = null;
      simulationRef.current?.alphaTarget(reducedMotion ? 0 : 0.025).restart();
      return;
    }

    const node = hitTest(point);
    if (node) {
      if (node.kind === "item") event.stopPropagation();
      gestureRef.current = {
        kind: "node",
        pointerId: event.pointerId,
        nodeId: node.id,
        startX: point.x,
        startY: point.y,
        moved: false,
      };
      node.fx = node.x;
      node.fy = node.y;
      if (node.kind === "item") simulationRef.current?.alphaTarget(0.12).restart();
    } else {
      gestureRef.current = {
        kind: "pan",
        pointerId: event.pointerId,
        startX: point.x,
        startY: point.y,
        originX: transformRef.current.x,
        originY: transformRef.current.y,
      };
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const point = screenPoint(event);
    pointersRef.current.set(event.pointerId, point);
    const gesture = gestureRef.current;
    if (!gesture) {
      if (event.pointerType !== "touch") setSelection(hitTest(point)?.id ?? null);
      return;
    }
    if (gesture.kind === "pinch") {
      const [a, b] = [...pointersRef.current.values()];
      if (!a || !b) return;
      const midpointX = (a.x + b.x) / 2;
      const midpointY = (a.y + b.y) / 2;
      const k = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, gesture.transform.k * distance(a, b) / gesture.distance));
      const worldX = (gesture.midpointX - gesture.transform.x) / gesture.transform.k;
      const worldY = (gesture.midpointY - gesture.transform.y) / gesture.transform.k;
      transformRef.current = { x: midpointX - worldX * k, y: midpointY - worldY * k, k };
      redraw();
      return;
    }
    if (gesture.pointerId !== event.pointerId) return;
    const dx = point.x - gesture.startX;
    const dy = point.y - gesture.startY;
    if (gesture.kind === "node") {
      if (Math.hypot(dx, dy) > 4) gesture.moved = true;
      const node = nodesRef.current.find((candidate) => candidate.id === gesture.nodeId);
      if (node) {
        node.fx = (point.x - transformRef.current.x) / transformRef.current.k;
        node.fy = (point.y - transformRef.current.y) / transformRef.current.k;
        simulationRef.current?.alpha(0.15).restart();
      }
    } else {
      transformRef.current = {
        ...transformRef.current,
        x: gesture.originX + dx,
        y: gesture.originY + dy,
      };
      redraw();
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    const gesture = gestureRef.current;
    pointersRef.current.delete(event.pointerId);
    if (gesture?.kind === "pinch") {
      gestureRef.current = null;
      return;
    }
    if (gesture && gesture.pointerId === event.pointerId) {
      gestureRef.current = null;
      if (gesture.kind === "node") {
        const node = nodesRef.current.find((candidate) => candidate.id === gesture.nodeId);
        if (node) {
          node.fx = node.fy = null;
          simulationRef.current?.alphaTarget(reducedMotion ? 0 : 0.025).restart();
        }
        if (!gesture.moved) {
          const nodeId = gesture.nodeId;
          if (event.pointerType === "touch") {
            if (selectedRef.current === nodeId && node?.kind === "item") openTask(node.id.slice("item:".length));
            setSelection(nodeId);
          } else {
            setSelection(nodeId);
            if (node?.kind === "item") openTask(node.id.slice("item:".length));
          }
        }
      }
    }
    const remainingPointer = [...pointersRef.current.entries()][0];
    if (remainingPointer) {
      const [pointerId, point] = remainingPointer;
      const node = hitTest(point!);
      gestureRef.current = node
        ? { kind: "node", pointerId, nodeId: node.id, startX: point.x, startY: point.y, moved: false }
        : {
            kind: "pan", pointerId, startX: point.x, startY: point.y,
            originX: transformRef.current.x, originY: transformRef.current.y,
          };
    }
  }

  function onWheel(event: ReactWheelEvent<HTMLCanvasElement>) {
    event.preventDefault();
    const point = screenPoint(event);
    const old = transformRef.current;
    const k = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, old.k * Math.exp(-event.deltaY * 0.001)));
    const worldX = (point.x - old.x) / old.k;
    const worldY = (point.y - old.y) / old.k;
    transformRef.current = { x: point.x - worldX * k, y: point.y - worldY * k, k };
    redraw();
  }

  function redraw() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    draw(context, canvasSize, window.devicePixelRatio || 1, nodesRef.current, linksRef.current, transformRef.current, selectedRef.current);
  }

  function resetView() {
    transformRef.current = { x: 0, y: 0, k: 1 };
    redraw();
  }

  const selected = nodesRef.current.find((node) => node.id === selectedId);
  return (
    <section className="graph-screen">
      <div className="graph-controls">
        <span className="graph-selection" aria-live="polite">{selected?.label ?? "Hover or tap a dot to explore"}</span>
        <label><input type="checkbox" checked={hideDone} onChange={(event) => setHideDone(event.target.checked)} /> Hide done tasks</label>
        <button type="button" className="secondary" onClick={resetView}>Reset view</button>
      </div>
      <div ref={hostRef} className="graph-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="graph-canvas"
          aria-label="Graph of areas, tasks and note links"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={(event) => { if (event.pointerType !== "touch" && !gestureRef.current) setSelection(null); }}
          onWheel={onWheel}
        />
        {(!snap || graph.nodes.length === 0) && (
          <p className="graph-empty">
            {!snap ? "Loading graph…" : "Add areas or tasks to see your graph."}
          </p>
        )}
      </div>
    </section>
  );
}

function draw(
  context: CanvasRenderingContext2D,
  size: { width: number; height: number },
  ratio: number,
  nodes: SimNode[],
  links: SimLink[],
  transform: Transform,
  selectedId: string | null,
): void {
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, size.width, size.height);
  const visible = new Set(nodes.map((node) => node.id));
  const neighbors = new Set<string>();
  if (selectedId) {
    neighbors.add(selectedId);
    for (const link of links) {
      const source = typeof link.source === "string" ? link.source : link.source.id;
      const target = typeof link.target === "string" ? link.target : link.target.id;
      if (source === selectedId) neighbors.add(target);
      if (target === selectedId) neighbors.add(source);
    }
  }
  context.save();
  context.translate(transform.x, transform.y);
  context.scale(transform.k, transform.k);
  for (const link of links) {
    const source = typeof link.source === "string" ? nodes.find((node) => node.id === link.source) : link.source;
    const target = typeof link.target === "string" ? nodes.find((node) => node.id === link.target) : link.target;
    if (!source || !target || !visible.has(source.id) || !visible.has(target.id)) continue;
    const highlighted = !!selectedId && (source.id === selectedId || target.id === selectedId);
    context.globalAlpha = selectedId ? (highlighted ? 0.95 : 0.12) : (link.kind === "link" ? 0.62 : 0.3);
    context.strokeStyle = link.kind === "link" ? "#b6d7ff" : "#697586";
    context.lineWidth = link.kind === "link" ? 1.5 : 0.9;
    context.beginPath();
    context.moveTo(source.x ?? 0, source.y ?? 0);
    context.lineTo(target.x ?? 0, target.y ?? 0);
    context.stroke();
  }
  for (const node of nodes) {
    context.globalAlpha = selectedId
      ? (neighbors.has(node.id) ? (node.kind === "item" && node.status === "done" ? 0.58 : 1) : 0.18)
      : (node.kind === "item" && node.status === "done" ? 0.42 : 1);
    context.fillStyle = node.color;
    context.beginPath();
    context.arc(node.x ?? 0, node.y ?? 0, node.radius, 0, Math.PI * 2);
    context.fill();
    if (node.id === selectedId) {
      context.globalAlpha = 1;
      context.strokeStyle = "#ffffff";
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(node.x ?? 0, node.y ?? 0, node.radius + 3, 0, Math.PI * 2);
      context.stroke();
    }
  }
  context.restore();
}
