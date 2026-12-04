export type RunnerKind = 'cutoff' | 'time';
export type Destination = 'charity' | 'refund';
export type ResultStatus = 'pending' | 'running' | 'finished' | 'cut' | 'dns' | 'medical' | 'cancelled';
export type PledgeKind = 'milestone' | 'time_gate' | 'jiayou';

export interface Runner {
  id: string;
  name: string;
  kind: RunnerKind;
  unreleasedDestination: Destination;
  selfStakeCents: number;
  participantId?: string | null;
}

export interface Checkpoint {
  id: string;
  seq: number;
  name: string;
  km: number;
  nominalCutoff: string | null; // 'HH:MM' SGT, display only
  isFinish: boolean;
}

export interface TimeGate {
  id: string;
  runnerId: string;
  seq: number;
  label: string;
  targetSeconds: number | null; // null for the Finish gate
  isFinishGate: boolean;
  isPbGate: boolean;
}

export interface Pledge {
  id: string;
  runnerId: string;
  participantId: string;
  kind: PledgeKind;
  amountCents: number;
  checkpointId: string | null;
  timeGateId: string | null;
}

export interface Result {
  runnerId: string;
  status: ResultStatus;
  lastClearedSeq: number;
  finishSeconds: number | null;
}

export const FINAL_STATUSES: ResultStatus[] = ['finished', 'cut', 'dns', 'medical', 'cancelled'];
export const isFinal = (s: ResultStatus) => FINAL_STATUSES.includes(s);
