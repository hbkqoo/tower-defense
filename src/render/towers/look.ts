import type * as THREE from 'three/webgpu';
import type { Branch } from '../../sim/config';
import type { Enemy, Projectile, Tower } from '../../sim/game';
import type { Rig } from '../characters';
import type { CrewId } from '../looks/crew';
import type { Show } from '../show';
import type { Workshop } from './workshop';

/** Somebody standing on a tower. */
export interface Seat {
  look: CrewId; x: number; y: number; z: number;
  /** clips: while waiting, and when the tower fires. fireTime = seconds the second one takes (default: its own length) */
  idle: string; fire: string; fireTime?: number;
  /** what follows the attack before he waits again, one after the other: reloading, taking up another axe */
  then?: [clip: string, seconds: number][];
  /** turned to one side: marksmen do not stand square to their target */
  yaw?: number;
  /** seconds into the attack at which this person acts; for crews that do not move as one */
  delay?: number;
}
/** A tower as built by assemble(). Everything stands on y = 0, the tower's axis is x = z = 0, and "forward" is +z. */
export interface Model {
  root: THREE.Group;
  /** Moving parts by name; everything else is merged. 'turret' turns towards the target and carries the crew, 'arm' swings when firing. */
  parts: Record<string, THREE.Object3D>;
  /** parts that turn by themselves (radians per second) and float up and down */
  spin: { part: string; speed: number; bob?: number }[];
  /** Where shots leave; with several, they take turns. They turn with the turret. */
  muzzles: THREE.Vector3[];
  /** names of moving parts: shots then leave from where these are at that moment, one for each muzzle */
  muzzleParts?: string[];
  crew: Seat[];
}
/** A tower on the board. */
export interface TowerView {
  tower: Tower; root: THREE.Object3D; parts: Record<string, THREE.Object3D>;
  /** step: 0 = waiting, 1 = firing, 2 and more = what follows (Seat.then); firing = seconds left of it; pace = how much faster than usual */
  crew: { seat: Seat; rig: Rig; firing: number; wait: number; step: number; pace: number }[];
  /** 1 right after a shot, then fading to 0 */
  recoil: number; yaw: number;
  /** x = power: 1 in use, near 0 while paralysed */
  fx: THREE.Vector4;
  /** world position of a muzzle; without a number the one whose turn it is */
  muzzle(i?: number): THREE.Vector3;
  /** for whatever a tower wants to remember between frames */
  memo: Record<string, number>;
}
export interface TowerLook {
  /** main colour: banners, magic and light */
  accent: number;
  assemble(w: Workshop, level: number, branch: Branch | null): Model;
  /** how far the turret jumps back when firing, and how quickly recoil fades (per second) */
  kick?: number; settle?: number;
  /** every frame while the tower works: sparks, smoke, beams, own movements. dt is 0 while the game is paused. */
  live?(show: Show, v: TowerView, dt: number, now: number): void;
  /** the attacks that have no projectile */
  chain?(show: Show, v: TowerView, points: { x: number; z: number; id: number }[]): void;
  smite?(show: Show, v: TowerView, at: { x: number; z: number; r: number }): void;
  aura?(show: Show, v: TowerView): void;
  beam?(show: Show, v: TowerView): void;
  /** what this tower did to somebody passes from him to others when he falls */
  spread?(show: Show, from: { x: number; z: number; r: number }, to: readonly { x: number; z: number }[]): void;
}

export interface Ribbon { color: THREE.Color; width: number; life?: number; strength?: number; tips?: number }
/** A projectile in flight. */
export interface Flight { p: Projectile; mesh: THREE.Object3D; from: THREE.Vector3; at: THREE.Vector3; last: THREE.Vector3 }
export interface ShotLook {
  /** model of the projectile, pointing along +z; it is copied for every shot */
  model(w: Workshop): THREE.Object3D;
  /** the same kind of shot from another level or branch: shows and hides parts of the copy that is about to fly */
  dress?(mesh: THREE.Object3D, p: Projectile): void;
  /** seconds by which it leaves later than in the rules, so that a volley is not one single bang; it still arrives in time */
  delay?(p: Projectile): number;
  /** height of the arc (0 = straight) */
  arc?: number;
  /** height at which it arrives (1.15) */
  endY?: number;
  /** turns while flying, radians per second about x, y, z; left out = points where it goes */
  tumble?: [number, number, number];
  /** leaves the straight line: offset to the side and upwards at k = 0..1 of the way. Must be 0 at both ends. */
  drift?(p: Projectile, k: number): [side: number, up: number];
  /** moves parts of the model while it flies; the model itself points where it goes or tumbles */
  pose?(mesh: THREE.Object3D, p: Projectile): void;
  /** trail particles per second, and how to make one of them */
  rate?: number;
  trail?(show: Show, x: number, y: number, z: number, p: Projectile): void;
  /** glowing ribbon behind it (life in seconds); with tips, one behind each end of something that wide on both sides of the middle (its x axis): spinning blades */
  ribbon?: Ribbon | ((p: Projectile) => Ribbon);
  /** light it carries */
  light?: { color: THREE.Color; peak: number; range: number };
  /** sound and flash when it leaves the muzzle; for a volley this is called for every shot */
  fire(show: Show, v: TowerView, p: Projectile, muzzle: THREE.Vector3): void;
  /** it has arrived (p.miss: in the dirt) */
  land?(show: Show, p: Projectile, x: number, z: number): void;
  /** line attacks only: it cuts through somebody and flies on */
  strike?(show: Show, p: Projectile, e: Enemy, at: THREE.Vector3): void;
}
