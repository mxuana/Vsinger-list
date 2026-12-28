// Synchronous seed data for bootstrap and tests only. The viewer loads songs via loadFallback.
import type { SingerProfile } from '../types';
import { PROFILES } from './profiles';
import { MOXY_SONGS } from './moxySongs';
import { KOI_SONGS } from './koiSongs';
import { LINSUYUE_SONGS } from './linsuyueSongs';
import { TANGYU_SONGS } from './tangyuSongs';

export const SINGERS: SingerProfile[] = [
  { ...PROFILES.moxy, songs: MOXY_SONGS },
  { ...PROFILES.koi, songs: KOI_SONGS },
  { ...PROFILES.linsuyue, songs: LINSUYUE_SONGS },
  { ...PROFILES.tangyu, songs: TANGYU_SONGS },
];
