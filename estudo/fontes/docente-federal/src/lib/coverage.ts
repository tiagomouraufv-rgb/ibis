import type { Material, Point, PointMaterial, ReadyRule, MaterialState } from '../types';

const STATE_RANK: Record<MaterialState, number> = { arquivado: -1, rascunho: 0, revisao: 1, pronto: 2 };

export interface PointCoverage {
  pointId: string;
  ready: boolean;
  count: number;
  direct: number;
  best: MaterialState | null;
}

export function pointCoverage(
  point: Point, links: PointMaterial[], materials: Map<string, Material>, rule: ReadyRule,
): PointCoverage {
  const mine = links.filter((l) => l.pointId === point.id);
  const mats = mine
    .map((l) => ({ l, m: materials.get(l.materialId) }))
    .filter((x): x is { l: PointMaterial; m: Material } => !!x.m && x.m.state !== 'arquivado');
  const okState = mats.filter((x) => STATE_RANK[x.m.state] >= STATE_RANK[rule.requireState]);
  const direct = okState.filter((x) => x.l.coverage === 'direta').length;
  const best = mats.reduce<MaterialState | null>(
    (acc, x) => (acc === null || STATE_RANK[x.m.state] > STATE_RANK[acc] ? x.m.state : acc), null);
  const ready = okState.length >= rule.minMaterials && (!rule.requireDirect || direct > 0);
  return { pointId: point.id, ready, count: mats.length, direct, best };
}

export function coverageMatrix(
  points: Point[], links: PointMaterial[], materials: Material[], rule: ReadyRule,
) {
  const map = new Map(materials.map((m) => [m.id, m]));
  const rows = points.map((p) => pointCoverage(p, links, map, rule));
  return { rows, ready: rows.filter((r) => r.ready).length, total: rows.length };
}

/** Tipos de material por ponto: ajuda a ver o que falta (ex.: tem aula mas não redação). */
export function typesForPoint(pointId: string, links: PointMaterial[], materials: Map<string, Material>): Set<string> {
  const s = new Set<string>();
  for (const l of links) if (l.pointId === pointId) { const m = materials.get(l.materialId); if (m && m.state !== 'arquivado') s.add(m.type); }
  return s;
}
