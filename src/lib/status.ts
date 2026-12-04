import type { ResultStatus } from '../domain/types';

export const STATUS_LABEL: Record<ResultStatus, string> = {
  pending: 'Not started',
  running: 'On course',
  finished: 'Finished',
  cut: 'Cut off',
  dns: 'Did not start',
  medical: 'Safety first',
  cancelled: 'Race cancelled',
};
export const STATUS_TONE: Record<ResultStatus, 'neutral' | 'green' | 'amber' | 'red' | 'blue'> = {
  pending: 'neutral',
  running: 'blue',
  finished: 'green',
  cut: 'amber',
  dns: 'neutral',
  medical: 'blue',
  cancelled: 'neutral',
};
