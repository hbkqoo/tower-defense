import type { ShotKind, TowerKind } from '../../sim/config';
import { arcane, orb } from './arcane';
import { axe, thrownAxe } from './axe';
import { barracks } from './barracks';
import { ballista, bolt, heavybolt, silverbolt } from './ballista';
import { ball, cannon, grape, siegeball } from './cannon';
import { catapult, meteor, rock, rubble } from './catapult';
import { frost, ice } from './frost';
import { holy } from './holy';
import type { ShotLook, TowerLook } from './look';
import { bullet, marksman, musket, shock } from './musket';
import { flask, poison } from './poison';
import { storm } from './storm';

/** One file per tower: its model, its projectiles, and how both look and sound in action. */
export const TOWER_LOOKS: Record<TowerKind, TowerLook> = { ballista, musket, cannon, axe, catapult, frost, poison, storm, arcane, holy, barracks };
export const SHOT_LOOKS: Record<ShotKind, ShotLook> = { bolt, heavybolt, silverbolt, rock, meteor, rubble, ice, bullet, marksman, shock, ball, siegeball, grape, axe: thrownAxe, flask, orb };
