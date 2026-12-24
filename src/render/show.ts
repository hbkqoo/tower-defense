import type * as THREE from 'three/webgpu';
import type { Sfx } from '../audio';
import type { Fx } from './fx';

/** What a tower or a shot may use to show that something happened. */
export interface Show {
  fx: Fx;
  /** x = board position, for stereo */
  play(name: Sfx, x?: number, gain?: number): void;
  /** middle of an enemy's body, or null when it is gone */
  enemyAt(id: number): THREE.Vector3 | null;
}
