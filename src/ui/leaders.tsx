import type { LeaderBy } from '../net';
import { deferred } from './deferred';

export const Leaderboard = deferred(() => import('./leaderboard').then(m => m.Leaderboard));

export const BOARDS: { by: LeaderBy | 'week'; label: string; what: string }[] = [
  { by: 'week', label: 'This week', what: 'Heaviest catch of each running fish' },
  { by: 'species', label: 'Species', what: 'Most species logged' },
  { by: 'records', label: 'Records', what: 'Most world records held' },
  { by: 'heaviest', label: 'Heaviest', what: 'Heaviest single fish' },
  { by: 'caught', label: 'Caught', what: 'Most fish caught' },
  { by: 'earned', label: 'Earned', what: 'Most coins earned' },
];
