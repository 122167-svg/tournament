
import { Player, Match, TournamentType } from './types';
import { BRACKET_SIZE, ROUNDS_COUNT } from './constants';

export const createInitialMatches = (type: TournamentType): Match[] => {
  const matches: Match[] = [];
  const roundCounts = Array.from({ length: ROUNDS_COUNT }, (_, i) => Math.pow(2, ROUNDS_COUNT - 1 - i));
  
  for (let r = 1; r <= ROUNDS_COUNT; r++) {
    const count = roundCounts[r - 1];
    for (let i = 0; i < count; i++) {
      matches.push({
        id: `${type}-R${r}-M${i}`,
        round: r,
        index: i,
        player1Id: null,
        player2Id: null,
        winnerId: null,
        nextMatchId: r < ROUNDS_COUNT ? `${type}-R${r + 1}-M${Math.floor(i / 2)}` : null,
      });
    }
  }
  return matches;
};

/**
 * 初期配置: シード(BYE)枠を考慮してプレイヤーを配置
 */
export const populateFirstRound = (matches: Match[], drawnSlots: Record<number, string>): Match[] => {
  const newMatches = [...matches];
  const r1Matches = newMatches.filter(m => m.round === 1);

  r1Matches.forEach((match, idx) => {
    match.player1Id = drawnSlots[idx * 2] || 'BYE';
    match.player2Id = drawnSlots[idx * 2 + 1] || 'BYE';

    // シード(BYE)対決の自動解決
    if (match.player1Id === 'BYE' && match.player2Id !== 'BYE' && match.player2Id !== null) {
      match.winnerId = match.player2Id;
    } else if (match.player2Id === 'BYE' && match.player1Id !== 'BYE' && match.player1Id !== null) {
      match.winnerId = match.player1Id;
    } else if (match.player1Id === 'BYE' && match.player2Id === 'BYE') {
      match.winnerId = 'BYE';
    }
  });

  return propagateWinners(newMatches);
};

export const propagateWinners = (matches: Match[]): Match[] => {
  const updated = [...matches];
  for (let r = 1; r < ROUNDS_COUNT; r++) {
    const currentRoundMatches = updated.filter(m => m.round === r);
    currentRoundMatches.forEach(match => {
      if (match.winnerId && match.nextMatchId) {
        const nextMatch = updated.find(m => m.id === match.nextMatchId);
        if (nextMatch) {
          if (match.index % 2 === 0) {
            nextMatch.player1Id = match.winnerId;
          } else {
            nextMatch.player2Id = match.winnerId;
          }
          // シード枠へ進んだ場合の自動解決
          if (nextMatch.player1Id === 'BYE' && nextMatch.player2Id && nextMatch.player2Id !== 'BYE') {
            nextMatch.winnerId = nextMatch.player2Id;
          } else if (nextMatch.player2Id === 'BYE' && nextMatch.player1Id && nextMatch.player1Id !== 'BYE') {
            nextMatch.winnerId = nextMatch.player1Id;
          }
        }
      }
    });
  }
  return updated;
};

export const calculateFinalRankings = (
    players: Player[],
    mainMatches: Match[],
    consolationMatches: Match[]
): { rank: number; name: string }[] => {
  const rankings: { playerId: string; score: number }[] = [];
  players.forEach(p => {
    let lastRound = 0;
    const playerMatches = mainMatches.filter(m => m.player1Id === p.id || m.player2Id === p.id);
    playerMatches.forEach(m => {
        if (m.round > lastRound) lastRound = m.round;
        if (m.round === ROUNDS_COUNT && m.winnerId === p.id) lastRound = ROUNDS_COUNT + 1;
    });
    const consoMatches = consolationMatches.filter(m => m.player1Id === p.id || m.player2Id === p.id);
    let consoScore = 0;
    consoMatches.forEach(m => {
        if (m.winnerId === p.id) consoScore += 0.1;
    });
    rankings.push({ playerId: p.id, score: lastRound + consoScore });
  });
  rankings.sort((a, b) => b.score - a.score);
  return rankings.map((entry, idx) => ({
    rank: idx + 1,
    name: players.find(p => p.id === entry.playerId)?.name || 'Unknown'
  }));
};
