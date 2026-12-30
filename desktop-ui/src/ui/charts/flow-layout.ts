export interface FlowBranch {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly color: string;
}

export interface FlowNodeSpec {
  readonly key: string;
  readonly label: string;
  readonly realValue: number;
  readonly color: string;
  readonly side: 'source' | 'hub' | 'use';
}

export interface FlowLinkSpec {
  readonly source: string;
  readonly target: string;
  readonly sourceLabel: string;
  readonly targetLabel: string;
  /** Square-root compressed width balanced across both sides of the hub. */
  readonly value: number;
  /** True honest amount displayed in tooltips. */
  readonly realValue: number;
  readonly color: string;
}

export interface FlowGraph {
  readonly nodes: readonly FlowNodeSpec[];
  readonly links: readonly FlowLinkSpec[];
  readonly totalIn: number;
  readonly totalOut: number;
}

/**
 * Builds a balanced 3-column Sankey graph using square-root width compression
 * so small categories stay legible while tooltips preserve honest amounts.
 */
export function buildFlowGraph(
  sources: readonly FlowBranch[],
  uses: readonly FlowBranch[],
  hubLabel: string,
  hubColor: string,
  resolveColor: (color: string) => string,
): FlowGraph | null {
  const validSources = sources.filter((s) => Number.isFinite(s.value) && s.value > 0);
  const validUses = uses.filter((u) => Number.isFinite(u.value) && u.value > 0);
  if (validSources.length === 0 || validUses.length === 0) return null;

  const totalIn = validSources.reduce((sum, s) => sum + s.value, 0);
  const totalOut = validUses.reduce((sum, u) => sum + u.value, 0);

  const compressedUses = validUses.map((u) => ({ branch: u, width: Math.sqrt(u.value) }));
  const compressedSources = validSources.map((s) => ({ branch: s, width: Math.sqrt(s.value) }));

  const sumOut = compressedUses.reduce((sum, u) => sum + u.width, 0);
  const sumIn = compressedSources.reduce((sum, s) => sum + s.width, 0);
  const scaleIn = sumIn > 0 ? sumOut / sumIn : 1;

  const hubKey = 'hub';
  const nodes: FlowNodeSpec[] = [];
  const links: FlowLinkSpec[] = [];

  for (const { branch, width } of compressedSources) {
    const key = `in:${branch.id}`;
    const color = resolveColor(branch.color);
    nodes.push({ key, label: branch.label, realValue: branch.value, color, side: 'source' });
    links.push({
      source: key,
      target: hubKey,
      sourceLabel: branch.label,
      targetLabel: hubLabel,
      value: width * scaleIn,
      realValue: branch.value,
      color,
    });
  }

  nodes.push({
    key: hubKey,
    label: hubLabel,
    realValue: Math.max(totalIn, totalOut),
    color: hubColor,
    side: 'hub',
  });

  for (const { branch, width } of compressedUses) {
    const key = `out:${branch.id}`;
    const color = resolveColor(branch.color);
    nodes.push({ key, label: branch.label, realValue: branch.value, color, side: 'use' });
    links.push({
      source: hubKey,
      target: key,
      sourceLabel: hubLabel,
      targetLabel: branch.label,
      value: width,
      realValue: branch.value,
      color,
    });
  }

  return { nodes, links, totalIn, totalOut };
}

/** Escapes user/category names before embedding in an ECharts HTML tooltip. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
