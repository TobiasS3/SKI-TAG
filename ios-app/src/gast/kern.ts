// Tobis Logik aus src/kern/ für die Gast-Ansicht, mit einfachen Typen. Gerechnet wird dort, hier nur durchgereicht.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { config as kernConfig } from '../kern/config.js';
import { t as kernT, getLang as kernGetLang, setLang as kernSetLang } from '../kern/core/i18n.js';
import { load as kernLoad, save as kernSave, remove as kernRemove } from '../kern/core/storage.js';
import { on as kernOn } from '../kern/core/events.js';
import { api as kernApi } from '../kern/services/api.js';
import { loadSkimap as kernLoadSkimap, chipPlace as kernChipPlace, placeLabel as kernPlaceLabel, placeAt as kernPlaceAt, skimap as kernSkimap } from '../kern/services/slopes.js';
import { liftState as kernLiftState, isRunning as kernIsRunning, liftList as kernLiftList, pisteState as kernPisteState, pisteList as kernPisteList } from '../kern/services/lift-status.js';
import { now as kernNow, todayAt as kernTodayAt, isoDay as kernIsoDay, clock as kernClock } from '../kern/utils/time.js';
import { number as kernNumber, duration as kernDuration, distance as kernDistance, temp as kernTemp, speed as kernSpeed } from '../kern/utils/format.js';
import { distance as kernGeoDistance, bearing as kernBearing, compass as kernCompass } from '../kern/map/geo.js';
import { emptyDay as kernEmptyDay, addPoint as kernAddPoint, BADGES as kernBadges } from '../kern/gast/day-stats.js';
import { checkChallenges as kernCheck, CHALLENGES as kernChallenges, LANDMARKS as kernLandmarks, groupRuns as kernGroupRuns, FAMILY_GOAL as kernFamilyGoal } from '../kern/gast/day-challenges.js';
import { onToast as kernOnToast } from '../kern-stub.js';

export type Pos = [number, number];

export interface Lauf {
  startTime: number;
  endTime: number | null;
  dist: number;
  drop: number;
  top: number;
  pistes: string[];
  black?: boolean;
  minAlt?: number;
}

export interface Tag {
  status: 'idle' | 'running' | 'done';
  startedAt: number | null;
  endedAt: number | null;
  points: { lat: number; lng: number; alt?: number; time: number; speed: number; kind: string }[];
  km: number;
  lifts: number;
  top: number;
  elapsed: number;
  descent: number;
  ascent: number;
  maxAlt: number;
  kmByDiff: Record<string, number>;
  runs: Lauf[];
  liftsUsed: Record<string, number>;
  badges: string[];
  huts: string[];
  doneCh: string[];
  [k: string]: any;
}

export interface Signal {
  lat: number;
  lng: number;
  alt?: number;
  speed: number;
  kind: 'lift' | 'piste' | 'walk' | 'wait' | string;
  ref?: number | null;
  time: number;
  battery?: number;
}

export interface Challenge {
  id: string;
  icon: string;
  goal: number;
  value: (d: Tag) => number;
  unit?: string;
  single?: boolean;
}

export const config = kernConfig as any;
export const t = kernT as (key: string, vars?: Record<string, string | number>) => string;
export const getLang = kernGetLang as () => 'de' | 'en';
export const setLang = kernSetLang as (l: 'de' | 'en') => void;
export const load = kernLoad as <T = any>(key: string, fallback?: T) => T;
export const save = kernSave as (key: string, value: unknown) => void;
export const remove = kernRemove as (key: string) => void;
export const on = kernOn as (name: string, fn: (v: any) => void) => () => void;
export const api = kernApi as any;
export const loadSkimap = kernLoadSkimap as () => Promise<any>;
export const liftState = kernLiftState as (status: any, name: string, now?: Date) => { state: string; open: string; close: string; reason?: string; note?: string };
export const isRunning = kernIsRunning as (s: { state: string }) => boolean;
export const liftList = kernLiftList as (skimap: any) => { lift: any; area: number; node: number; pos: Pos }[];
export const pisteState = kernPisteState as (status: any, piste: any) => { open: boolean; reason?: string; groomed: boolean; note: string | null };
export const pisteList = kernPisteList as (skimap: any) => { piste: any; area: number; len: number; node: number; pos: Pos; refs: Set<number> }[];
export const jetzt = kernNow as () => Date;
export const heuteUm = kernTodayAt as (hhmm: string) => Date;
export const isoDay = kernIsoDay as (d?: Date) => string;
export const uhr = kernClock as (d?: Date) => string;
export const zahl = kernNumber as (n: number, digits?: number) => string;
export const dauer = kernDuration as (sekunden: number) => string;
export const strecke = kernDistance as (meter: number) => string;
export const grad = kernTemp as (c: number) => string;
export const abstand = kernGeoDistance as (a: Pos, b: Pos) => number;
export const richtung = kernBearing as (a: Pos, b: Pos) => number;
export const himmelsrichtung = kernCompass as (grad: number, lang: string) => string;
export const leererTag = kernEmptyDay as () => Tag;
export const punktDazu = kernAddPoint as (day: Tag, p: Signal, skimap: any) => string[];
export const ABZEICHEN = kernBadges as { id: string }[];
export const challengesPruefen = kernCheck as (day: Tag) => boolean;
export const CHALLENGES = kernChallenges as Challenge[];
export const VERGLEICHE = kernLandmarks as [string, number][];
export const gruppenAbfahrten = kernGroupRuns as (day: Tag) => number;
export const FAMILIEN_ZIEL = kernFamilyGoal as number;
export const aufMeldung = kernOnToast as (fn: (text: string, opts: { icon?: string }) => void) => () => void;

/** Wo ist ein Chip gerade? „Piste 36 Hahnenkamm“, „Hahnenkammbahn“ … oder null */
export const chipOrt = kernChipPlace as (p: any) => string | null;
export const placeLabel = kernPlaceLabel as (pos: Pos) => string | null;
export const ortBei = kernPlaceAt as (pos: Pos) => { ele: number } | null;
export const pistennetz = kernSkimap as () => any;
export const tempo = kernSpeed as (ms: number) => string;
