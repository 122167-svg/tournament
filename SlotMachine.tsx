
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Player } from './types';
import { BRACKET_SIZE } from './constants';

interface SlotMachineProps {
  availablePlayers: Player[];
  onComplete: (drawnSlots: Record<number, string>) => void;
}

const SlotMachine: React.FC<SlotMachineProps> = ({ availablePlayers, onComplete }) => {
  const [currentSlotIdx, setCurrentSlotIdx] = useState(0);
  const [drawnSlots, setDrawnSlots] = useState<Record<number, string>>({});
  const [pool, setPool] = useState<Player[]>([...availablePlayers]);
  const [displayName, setDisplayName] = useState<string>("---");
  const [isSpinning, setIsSpinning] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const spinInterval = useRef<number | null>(null);

  // Seeding distribution: spread players across the 32 slots to minimize early congestion
  const [shuffledSlotPositions] = useState(() => {
    const slots = Array.from({ length: BRACKET_SIZE }, (_, i) => i);
    // Standard tournament seeding would be better, but we use a fixed shuffle for variety
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    return slots;
  });

  const startSpin = useCallback(() => {
    if (pool.length === 0) return;
    setIsSpinning(true);
    spinInterval.current = window.setInterval(() => {
      setDisplayName(pool[Math.floor(Math.random() * pool.length)].name);
    }, 40);
  }, [pool]);

  const stopSpin = useCallback(() => {
    if (!isSpinning || spinInterval.current === null) return;
    window.clearInterval(spinInterval.current);
    setIsSpinning(false);

    const randomIndex = Math.floor(Math.random() * pool.length);
    const chosenPlayer = pool[randomIndex];
    const targetSlot = shuffledSlotPositions[currentSlotIdx];

    const newDrawnSlots = { ...drawnSlots, [targetSlot]: chosenPlayer.id };
    setDrawnSlots(newDrawnSlots);
    setDisplayName(chosenPlayer.name);

    const newPool = pool.filter((_, idx) => idx !== randomIndex);
    setPool(newPool);

    if (currentSlotIdx + 1 >= availablePlayers.length) {
      setIsFinished(true);
      setTimeout(() => onComplete(newDrawnSlots), 1000);
    } else {
      setCurrentSlotIdx(prev => prev + 1);
    }
  }, [isSpinning, pool, currentSlotIdx, drawnSlots, shuffledSlotPositions, availablePlayers.length, onComplete]);

  return (
    <div className="flex flex-col items-center justify-center p-8 bg-white rounded-2xl shadow-xl border-4 border-indigo-500 max-w-lg mx-auto my-10 animate-fade-in">
      <h2 className="text-2xl font-bold mb-6 text-indigo-800">枠順抽選スロット</h2>
      <div className="mb-2 text-sm text-gray-500 font-bold uppercase tracking-widest">
        Slot {currentSlotIdx + 1} / {availablePlayers.length}
      </div>
      <div className="w-full h-36 flex items-center justify-center bg-slate-900 rounded-2xl mb-8 overflow-hidden relative shadow-2xl">
         <div className={`text-4xl font-black text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.5)] ${isSpinning ? 'animate-pulse' : ''}`}>
            {displayName}
         </div>
      </div>
      {!isFinished ? (
        <button
          onClick={isSpinning ? stopSpin : startSpin}
          className={`w-full py-5 px-10 rounded-2xl text-2xl font-black transition-all transform hover:scale-105 active:scale-95 shadow-lg ${
            isSpinning ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-white'
          }`}
        >
          {isSpinning ? 'STOP!' : 'START'}
        </button>
      ) : (
        <div className="text-indigo-600 font-black text-2xl animate-bounce">Complete!</div>
      )}
    </div>
  );
};

export default SlotMachine;
