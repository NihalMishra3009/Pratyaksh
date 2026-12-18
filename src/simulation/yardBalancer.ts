import {
  containerMap,
  ensureLedgerInitialized,
  getYardBlockContainerCount,
  YARD_BLOCK_CAPACITIES,
  type ContainerEntity,
  type YardBlockId,
} from './containerLedger';

export interface RebalanceColumnInfo {
  blockId: YardBlockId;
  row: number;
  bay: number;
  height: number;
  topContainer: ContainerEntity | null;
}

export interface RebalanceMoveTask {
  id: string;
  mode: 'REACH_STACKER' | 'TRUCK_SHUTTLE';
  donorBlock: YardBlockId;
  donorRow: number;
  donorBay: number;
  donorHeight: number;
  receiverBlock: YardBlockId;
  receiverRow: number;
  receiverBay: number;
  receiverHeight: number;
  containerId: string;
  colorHex: string;
  assignedAgentId?: string;
}

export interface BlockBalanceStatus {
  blockId: YardBlockId;
  minTier: number;
  maxTier: number;
  avgTier: number;
  utilizationPct: number;
  statusLabel: string;
}

const MAIN_YARD_BLOCKS: YardBlockId[] = ['BLOCK-A', 'BLOCK-B', 'BLOCK-C', 'BLOCK-D'];

const pendingTasks: RebalanceMoveTask[] = [];
export const blockBalanceMap = new Map<YardBlockId, BlockBalanceStatus>();

let lastEvalTimeSec = -5;
let taskSeq = 1;

/** Band Z range helper for matching reach stackers to adjacent Open Yard columns */
function isReachStackerCompatible(a: YardBlockId, b: YardBlockId): boolean {
  if (a === b) return true;
  const idxA = MAIN_YARD_BLOCKS.indexOf(a);
  const idxB = MAIN_YARD_BLOCKS.indexOf(b);
  return idxA >= 0 && idxB >= 0 && Math.abs(idxA - idxB) <= 1;
}

/**
 * Live Balance Scanner: scans every (yardBlock, row, bay) column height & block utilization %
 * from containerLedger.ts and queues physical REBALANCE_MOVE tasks whenever tall/heavy stacks
 * exceed shorter/under-filled stacks by >= 2 tiers or >= 15% block utilization.
 */
export function evaluateRebalanceTasks(simTimeSec: number): void {
  if (simTimeSec - lastEvalTimeSec < 1.0) return;
  lastEvalTimeSec = simTimeSec;
  ensureLedgerInitialized();

  // Prune completed or stale tasks
  for (let i = pendingTasks.length - 1; i >= 0; i--) {
    const t = pendingTasks[i];
    const box = containerMap.get(t.containerId);
    if (!box || (box.state !== 'IN_YARD' && box.state !== 'ON_REACH_STACKER' && box.state !== 'ON_TRUCK')) {
      pendingTasks.splice(i, 1);
    }
  }

  const colsByBlock = new Map<YardBlockId, Map<string, RebalanceColumnInfo>>();
  const blockPcts = new Map<YardBlockId, number>();

  for (const id of MAIN_YARD_BLOCKS) {
    colsByBlock.set(id, new Map());
    const occ = getYardBlockContainerCount(id);
    const cap = YARD_BLOCK_CAPACITIES[id] ?? 1800;
    blockPcts.set(id, Math.round((occ / Math.max(1, cap)) * 100));
  }

  for (const c of containerMap.values()) {
    if (c.state !== 'IN_YARD' || !c.location.yardBlock) continue;
    const blk = c.location.yardBlock;
    if (!colsByBlock.has(blk)) continue;
    const row = c.location.yardRow ?? 1;
    const bay = c.location.yardBay ?? 1;
    const tier = c.location.yardTier ?? 1;
    const key = `${row}:${bay}`;
    const map = colsByBlock.get(blk)!;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { blockId: blk, row, bay, height: tier, topContainer: c });
    } else if (tier > existing.height) {
      existing.height = tier;
      existing.topContainer = c;
    }
  }

  // Update live per-block tier spread & status telemetry
  for (const blk of MAIN_YARD_BLOCKS) {
    const map = colsByBlock.get(blk)!;
    let minT = 5;
    let maxT = 0;
    let sumT = 0;
    for (const col of map.values()) {
      if (col.height < minT) minT = col.height;
      if (col.height > maxT) maxT = col.height;
      sumT += col.height;
    }
    const cnt = Math.max(1, map.size);
    const activeRebal = pendingTasks.some(
      (t) => (t.donorBlock === blk || t.receiverBlock === blk) && Boolean(t.assignedAgentId)
    );
    blockBalanceMap.set(blk, {
      blockId: blk,
      minTier: map.size > 0 ? minT : 0,
      maxTier: maxT,
      avgTier: +(sumT / cnt).toFixed(1),
      utilizationPct: blockPcts.get(blk) ?? 0,
      statusLabel: activeRebal
        ? 'Rebalancing -1 → +1'
        : maxT - minT >= 2
          ? `Spread T${minT}–T${maxT} · Queued`
          : 'Balanced',
    });
  }

  if (pendingTasks.length >= 12) return;

  // Find candidate donor columns (height >= 4 tiers or block >= 75%) & receivers (height <= 2 tiers or <= 55%)
  const donors: RebalanceColumnInfo[] = [];
  const receivers: RebalanceColumnInfo[] = [];

  for (const blk of MAIN_YARD_BLOCKS) {
    const pct = blockPcts.get(blk) ?? 0;
    const cols = colsByBlock.get(blk)!;
    for (const col of cols.values()) {
      const box = col.topContainer;
      if (!box || box.reservedByTruckId || box.reservedByCraneId) continue;
      if (col.height >= 4 || (pct >= 75 && col.height >= 3)) {
        donors.push(col);
      } else if (col.height <= 2 || (pct <= 55 && col.height <= 3)) {
        receivers.push(col);
      }
    }
  }

  donors.sort((a, b) => b.height - a.height || (blockPcts.get(b.blockId) ?? 0) - (blockPcts.get(a.blockId) ?? 0));
  receivers.sort((a, b) => a.height - b.height || (blockPcts.get(a.blockId) ?? 0) - (blockPcts.get(b.blockId) ?? 0));

  for (let i = 0; i < donors.length && pendingTasks.length < 12; i++) {
    const d = donors[i];
    const box = d.topContainer;
    if (!box || pendingTasks.some((t) => t.containerId === box.id)) continue;

    // Pick matching receiver with height gap >= 2 OR block pct gap >= 15%
    const dPct = blockPcts.get(d.blockId) ?? 0;
    const rec = receivers.find((r) => {
      if (r.row === d.row && r.bay === d.bay && r.blockId === d.blockId) return false;
      const rPct = blockPcts.get(r.blockId) ?? 0;
      return d.height - r.height >= 2 || dPct - rPct >= 15;
    });
    if (!rec) continue;

    const useReachStacker =
      isReachStackerCompatible(d.blockId, rec.blockId) &&
      pendingTasks.filter((t) => t.mode === 'REACH_STACKER').length < 8;

    pendingTasks.push({
      id: `REB-${taskSeq++}`,
      mode: useReachStacker ? 'REACH_STACKER' : 'TRUCK_SHUTTLE',
      donorBlock: d.blockId,
      donorRow: d.row,
      donorBay: d.bay,
      donorHeight: d.height,
      receiverBlock: rec.blockId,
      receiverRow: rec.row,
      receiverBay: rec.bay,
      receiverHeight: rec.height,
      containerId: box.id,
      colorHex: box.colorHex,
    });
  }
}

export function claimRebalanceTask(
  mode: 'REACH_STACKER' | 'TRUCK_SHUTTLE',
  agentId: string,
  preferredBlocks?: YardBlockId[]
): RebalanceMoveTask | null {
  for (let i = 0; i < pendingTasks.length; i++) {
    const t = pendingTasks[i];
    if (t.mode !== mode || t.assignedAgentId) continue;
    if (preferredBlocks && !preferredBlocks.includes(t.donorBlock)) continue;
    const box = containerMap.get(t.containerId);
    if (!box || box.state !== 'IN_YARD' || box.reservedByTruckId || box.reservedByCraneId) continue;
    box.reservedByTruckId = agentId;
    t.assignedAgentId = agentId;
    return t;
  }
  // Fallback ignoring preferred block filter
  if (preferredBlocks) {
    for (let i = 0; i < pendingTasks.length; i++) {
      const t = pendingTasks[i];
      if (t.mode !== mode || t.assignedAgentId) continue;
      const box = containerMap.get(t.containerId);
      if (!box || box.state !== 'IN_YARD' || box.reservedByTruckId || box.reservedByCraneId) continue;
      box.reservedByTruckId = agentId;
      t.assignedAgentId = agentId;
      return t;
    }
  }
  return null;
}

export function completeRebalanceTask(taskId: string): void {
  const idx = pendingTasks.findIndex((t) => t.id === taskId);
  if (idx >= 0) pendingTasks.splice(idx, 1);
}

export function getBlockBalanceSnapshot(blockId: YardBlockId): BlockBalanceStatus {
  return (
    blockBalanceMap.get(blockId) ?? {
      blockId,
      minTier: 2,
      maxTier: 4,
      avgTier: 3.1,
      utilizationPct: 68,
      statusLabel: 'Balanced',
    }
  );
}
