
export interface Player {
  id: string;
  name: string;
}

export interface Match {
  id: string;
  round: number;
  index: number;
  player1Id: string | null;
  player2Id: string | null;
  winnerId: string | null;
  nextMatchId: string | null;
}

export type TournamentType = 'MAIN' | 'CONSOLATION';

export interface TournamentState {
  mainMatches: Match[];
  consolationMatches: Match[];
  players: Player[];
  drawnSlots: Record<number, string>;
}

export interface RankingEntry {
  rank: number;
  name: string;
}
