import { PartySyncTarget } from '../models/watch-party.model';

// Acima disso pula direto; entre a tolerância e o salto, acelera ou freia um pouco
const SEEK_THRESHOLD_S = 2;
const DRIFT_TOLERANCE_S = 0.3;
const PAUSED_TOLERANCE_S = 0.5;
const CATCH_UP_RATE = 1.05;
const SLOW_DOWN_RATE = 0.95;

export interface SyncCorrection {
  seekTo: number | null;
  rate: number;
}

export function expectedPosition(target: PartySyncTarget, now: number): number {
  return target.state === 'playing' ? target.position + (now - target.receivedAt) / 1000 : target.position;
}

export function syncCorrection(target: PartySyncTarget, currentTime: number, now: number): SyncCorrection {
  const expected = expectedPosition(target, now);
  const drift = expected - currentTime;
  if (target.state === 'paused') {
    return { seekTo: Math.abs(drift) > PAUSED_TOLERANCE_S ? expected : null, rate: 1 };
  }
  if (Math.abs(drift) > SEEK_THRESHOLD_S) return { seekTo: expected, rate: 1 };
  if (Math.abs(drift) > DRIFT_TOLERANCE_S) return { seekTo: null, rate: drift > 0 ? CATCH_UP_RATE : SLOW_DOWN_RATE };
  return { seekTo: null, rate: 1 };
}
