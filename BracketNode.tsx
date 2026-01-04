
import React from 'react';
import { Match, Player } from './types';

interface BracketNodeProps {
  match: Match;
  players: Player[];
  onPendingSelect: (matchId: string, winnerId: string) => void;
  selectedMatchId: string | null;
  pendingWinnerId: string | null;
  isConsolation?: boolean;
}

const BracketNode: React.FC<BracketNodeProps> = ({ 
  match, 
  players, 
  onPendingSelect, 
  selectedMatchId,
  pendingWinnerId,
  isConsolation 
}) => {
  const getPlayerName = (id: string | null) => {
    if (id === 'BYE') return <span className="text-slate-300 font-bold text-[10px] tracking-widest">--- SEED ---</span>;
    if (!id) return <span className="text-slate-200 text-xs">Waiting...</span>;
    return players.find(p => p.id === id)?.name || '???';
  };

  const isWinner = (playerId: string | null) => match.winnerId === playerId && playerId !== null && playerId !== 'BYE';
  const isLoser = (playerId: string | null) => match.winnerId !== null && match.winnerId !== playerId && playerId !== 'BYE';
  const isPending = (playerId: string | null) => selectedMatchId === match.id && pendingWinnerId === playerId;
  
  // 両方のプレイヤーが決定しており、まだ勝者が決まっていない場合は「対局可能」
  const isReadyToPlay = match.player1Id && match.player2Id && match.player1Id !== 'BYE' && match.player2Id !== 'BYE' && !match.winnerId;

  const handlePlayerClick = (playerId: string | null) => {
    if (playerId && playerId !== 'BYE' && !match.winnerId && match.player1Id && match.player2Id) {
      onPendingSelect(match.id, playerId);
    }
  };

  // シード同士のダミー対戦（R1）などは非表示にしてスッキリさせる
  if (match.player1Id === 'BYE' && match.player2Id === 'BYE' && match.round === 1) return <div className="w-52 h-20 opacity-0 pointer-events-none"></div>;

  const isSeedMatch = match.player1Id === 'BYE' || match.player2Id === 'BYE';

  return (
    <div className={`w-52 flex flex-col shadow-sm rounded-2xl border-2 overflow-hidden transition-all duration-300 relative
      ${selectedMatchId === match.id ? 'border-indigo-500 ring-4 ring-indigo-200 z-10 scale-110 shadow-2xl' : 
        isReadyToPlay ? 'border-indigo-400 shadow-indigo-100 shadow-lg animate-pulse-slow' : 
        isSeedMatch ? 'border-slate-100 opacity-60' :
        isConsolation ? 'border-orange-100' : 'border-indigo-100'}`}>
      
      <div className={`px-3 py-1.5 text-[10px] font-black flex justify-between items-center ${
        isReadyToPlay ? 'bg-indigo-600 text-white' :
        isConsolation ? 'bg-orange-100 text-orange-600' : 'bg-indigo-50 text-indigo-500'}`}>
        <span>{isConsolation ? '敗者復活' : '本戦'} NO.{match.index + 1}</span>
        {isReadyToPlay && <span className="animate-ping w-2 h-2 rounded-full bg-white"></span>}
      </div>
      
      {[match.player1Id, match.player2Id].map((pId, i) => (
        <button
          key={i}
          disabled={!!match.winnerId || pId === 'BYE' || !pId}
          onClick={() => handlePlayerClick(pId)}
          className={`px-4 py-4 text-sm text-left transition-all flex items-center justify-between border-b last:border-b-0 relative
            ${isWinner(pId) ? 'bg-indigo-600 text-white font-black z-[1]' : ''}
            ${isLoser(pId) ? 'bg-slate-50 text-slate-200 line-through' : ''}
            ${isPending(pId) ? 'bg-yellow-300 text-yellow-900 font-black' : ''}
            ${!match.winnerId && pId && pId !== 'BYE' ? 'hover:bg-indigo-50 cursor-pointer text-slate-800' : 'cursor-default'}
            ${pId === 'BYE' ? 'bg-slate-50 text-center justify-center py-2' : ''}
          `}
        >
          <span className="truncate flex-1">{getPlayerName(pId)}</span>
          {isWinner(pId) && <span className="absolute right-2 text-lg">👑</span>}
        </button>
      ))}

      {isReadyToPlay && !selectedMatchId && (
         <div className="absolute inset-0 bg-indigo-600/5 pointer-events-none ring-inset ring-2 ring-indigo-400 rounded-2xl"></div>
      )}
    </div>
  );
};

export default BracketNode;
