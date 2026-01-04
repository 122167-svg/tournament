
import React, { useState, useMemo, useRef } from 'react';
import { GoogleGenAI, Modality } from "@google/genai";
import { Player, Match, TournamentState } from './types';
import { INITIAL_PLAYERS, ROUNDS_COUNT } from './constants';
import { createInitialMatches, populateFirstRound, propagateWinners, calculateFinalRankings } from './tournamentLogic';
import SlotMachine from './SlotMachine';
import BracketNode from './BracketNode';

const App: React.FC = () => {
  const [step, setStep] = useState<'SETUP' | 'DRAW' | 'TOURNAMENT' | 'FINISHED'>('SETUP');
  const [zoom, setZoom] = useState(0.8);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [pendingWinnerId, setPendingWinnerId] = useState<string | null>(null);
  const [announcingMatch, setAnnouncingMatch] = useState<Match | null>(null);
  const [isTtsLoading, setIsTtsLoading] = useState(false);

  const [players] = useState<Player[]>(
    INITIAL_PLAYERS.map((name, i) => ({ id: `p-${i}`, name }))
  );
  
  const [state, setState] = useState<TournamentState>({
    mainMatches: createInitialMatches('MAIN'),
    consolationMatches: createInitialMatches('CONSOLATION'),
    players: [],
    drawnSlots: {}
  });

  const handleStartDraw = () => setStep('DRAW');

  const handleDrawComplete = (drawnSlots: Record<number, string>) => {
    const initializedMain = populateFirstRound(state.mainMatches, drawnSlots);
    setState(prev => ({ ...prev, players, drawnSlots, mainMatches: initializedMain }));
    setStep('TOURNAMENT');
  };

  const handlePendingSelect = (matchId: string, winnerId: string) => {
    setSelectedMatchId(matchId);
    setPendingWinnerId(winnerId);
  };

  const confirmResult = () => {
    if (!selectedMatchId || !pendingWinnerId) return;

    const isMain = selectedMatchId.startsWith('MAIN');
    const targetMatches = isMain ? state.mainMatches : state.consolationMatches;
    
    const updatedMatches = targetMatches.map(m => 
      m.id === selectedMatchId ? { ...m, winnerId: pendingWinnerId } : m
    );

    let updatedConso = state.consolationMatches;
    if (isMain) {
      const match = state.mainMatches.find(m => m.id === selectedMatchId);
      if (match) {
        const loserId = match.player1Id === pendingWinnerId ? match.player2Id : match.player1Id;
        if (loserId && loserId !== 'BYE') {
           const firstAvailableConso = updatedConso.find(cm => cm.round === 1 && (!cm.player1Id || !cm.player2Id));
           if (firstAvailableConso) {
             updatedConso = updatedConso.map(cm => {
               if (cm.id === firstAvailableConso.id) {
                 if (!cm.player1Id) return { ...cm, player1Id: loserId };
                 return { ...cm, player2Id: loserId };
               }
               return cm;
             });
           }
        }
      }
    }

    const finalMain = isMain ? propagateWinners(updatedMatches) : state.mainMatches;
    const finalConso = isMain ? propagateWinners(updatedConso) : propagateWinners(updatedMatches);

    setState(prev => ({ 
      ...prev, 
      mainMatches: finalMain, 
      consolationMatches: finalConso 
    }));

    setSelectedMatchId(null);
    setPendingWinnerId(null);
  };

  // チャイム再生
  const playChime = async (ctx: AudioContext) => {
    const playNote = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.2, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    const now = ctx.currentTime;
    playNote(440, now, 0.5);     // A4
    playNote(554.37, now + 0.3, 0.5); // C#5
    playNote(659.25, now + 0.6, 0.5); // E5
    playNote(880, now + 0.9, 1.0);     // A5
    return new Promise(resolve => setTimeout(resolve, 1500));
  };

  // TTS生成と再生
  const announceMatch = async () => {
    if (!selectedMatchId) return;
    const match = state.mainMatches.find(m => m.id === selectedMatchId) || state.consolationMatches.find(m => m.id === selectedMatchId);
    if (!match || !match.player1Id || !match.player2Id) return;

    const p1 = players.find(p => p.id === match.player1Id)?.name || '';
    const p2 = players.find(p => p.id === match.player2Id)?.name || '';
    const text = `${p1}さんと、${p2}さんは、対局を始めてください。`;

    setAnnouncingMatch(match);
    setIsTtsLoading(true);

    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      await playChime(audioCtx);

      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: `落ち着いた丁寧なアナウンスで読み上げてください: ${text}` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        const audioData = atob(base64Audio);
        const bytes = new Uint8Array(audioData.length);
        for (let i = 0; i < audioData.length; i++) bytes[i] = audioData.charCodeAt(i);
        
        const dataInt16 = new Int16Array(bytes.buffer);
        const buffer = audioCtx.createBuffer(1, dataInt16.length, 24000);
        const channelData = buffer.getChannelData(0);
        for (let i = 0; i < dataInt16.length; i++) channelData[i] = dataInt16[i] / 32768.0;

        const source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.connect(audioCtx.destination);
        source.onended = () => {
          setTimeout(() => setAnnouncingMatch(null), 1000);
        };
        source.start();
      } else {
        setAnnouncingMatch(null);
      }
    } catch (error) {
      console.error(error);
      setAnnouncingMatch(null);
    } finally {
      setIsTtsLoading(false);
    }
  };

  const rankings = useMemo(() => {
    if (step !== 'FINISHED') return [];
    return calculateFinalRankings(players, state.mainMatches, state.consolationMatches);
  }, [state, step, players]);

  const downloadRankings = () => {
    const text = rankings.map(r => `${r.rank}位：${r.name}`).join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ランキング.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col select-none">
      <header className="bg-slate-900 text-white py-3 px-6 shadow-2xl sticky top-0 z-[60] flex justify-between items-center border-b border-slate-700">
        <h1 className="text-xl font-black tracking-tighter flex items-center gap-2">
          <span className="bg-indigo-600 p-1 rounded">🏆</span> 究極トーナメント
        </h1>
        <div className="flex gap-4 items-center">
          {step === 'TOURNAMENT' && (
            <>
              <div className="flex bg-slate-800 rounded-lg p-1 border border-slate-700">
                <button onClick={() => setZoom(z => Math.max(0.4, z - 0.1))} className="px-3 py-1 hover:bg-slate-700 rounded transition-colors text-lg">-</button>
                <span className="px-3 py-1 text-xs font-bold border-x border-slate-700 flex items-center">{Math.round(zoom * 100)}%</span>
                <button onClick={() => setZoom(z => Math.min(1.5, z + 0.1))} className="px-3 py-1 hover:bg-slate-700 rounded transition-colors text-lg">+</button>
              </div>
              <button 
                onClick={() => setStep('FINISHED')}
                className="bg-red-500 hover:bg-red-600 text-xs font-black py-2 px-4 rounded-lg transition-all shadow-lg"
              >
                大会終了
              </button>
            </>
          )}
        </div>
      </header>

      <main className="flex-1 overflow-hidden relative">
        {step === 'SETUP' && (
          <div className="max-w-xl mx-auto mt-20 bg-white p-10 rounded-3xl shadow-2xl border border-slate-200 animate-slide-up">
            <h2 className="text-3xl font-black mb-6 text-slate-800">参加者確認 ({players.length}名)</h2>
            <div className="grid grid-cols-2 gap-2 mb-10 max-h-60 overflow-y-auto pr-2 custom-scrollbar">
              {players.map(p => (
                <div key={p.id} className="bg-slate-50 p-3 rounded-xl text-sm font-bold border border-slate-100 flex items-center gap-2">
                   <div className="w-2 h-2 rounded-full bg-indigo-400"></div>
                   {p.name}
                </div>
              ))}
            </div>
            <button onClick={handleStartDraw} className="w-full bg-slate-900 text-white font-black py-5 rounded-2xl text-xl shadow-xl hover:bg-indigo-600 transform transition-all hover:-translate-y-1 active:translate-y-0">枠順抽選へ進む</button>
          </div>
        )}

        {step === 'DRAW' && <SlotMachine availablePlayers={players} onComplete={handleDrawComplete} />}

        {(step === 'TOURNAMENT' || step === 'FINISHED') && (
          <div className="h-full w-full overflow-auto p-12 bg-slate-100 custom-scrollbar">
            <div 
              className="origin-top-left transition-transform duration-300 ease-out"
              style={{ transform: `scale(${zoom})` }}
            >
              <section className="mb-32">
                <h2 className="text-5xl font-black mb-12 text-slate-800 flex items-center gap-4">
                  <span className="w-3 h-12 bg-indigo-600 rounded-full"></span>本戦トーナメント
                </h2>
                <div className="flex gap-20 min-w-max">
                  {Array.from({ length: ROUNDS_COUNT }).map((_, rIdx) => (
                    <div key={rIdx} className="flex flex-col gap-10">
                      <div className="text-xs font-black text-slate-400 uppercase tracking-widest text-center py-2 border-b-2 border-slate-200">Round {rIdx+1}</div>
                      <div className="flex flex-col gap-12 justify-around h-full">
                        {state.mainMatches.filter(m => m.round === rIdx + 1).map(match => (
                          <BracketNode 
                            key={match.id} match={match} players={players} 
                            onPendingSelect={handlePendingSelect}
                            selectedMatchId={selectedMatchId}
                            pendingWinnerId={pendingWinnerId}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <h2 className="text-5xl font-black mb-12 text-slate-800 flex items-center gap-4">
                  <span className="w-3 h-12 bg-orange-500 rounded-full"></span>敗者復活トーナメント
                </h2>
                <div className="flex gap-20 min-w-max">
                  {Array.from({ length: ROUNDS_COUNT }).map((_, rIdx) => (
                    <div key={rIdx} className="flex flex-col gap-10">
                      <div className="text-xs font-black text-slate-400 uppercase tracking-widest text-center py-2 border-b-2 border-slate-200">Conso Round {rIdx+1}</div>
                      <div className="flex flex-col gap-12 justify-around h-full">
                        {state.consolationMatches.filter(m => m.round === rIdx + 1).map(match => (
                          <BracketNode 
                            key={match.id} match={match} players={players} isConsolation
                            onPendingSelect={handlePendingSelect}
                            selectedMatchId={selectedMatchId}
                            pendingWinnerId={pendingWinnerId}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Confirmation & Announce Bar */}
      {selectedMatchId && !announcingMatch && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-xl p-6 rounded-[2.5rem] shadow-[0_30px_60px_-15px_rgba(0,0,0,0.3)] border-2 border-slate-200 z-[100] flex items-center gap-10 animate-slide-up ring-4 ring-indigo-500/10">
          <div className="text-slate-800">
            <p className="text-[10px] font-black uppercase tracking-widest text-indigo-500 mb-1">マッチアクション</p>
            <p className="text-xl font-black">
              <span className="text-indigo-600">
                {players.find(p => p.id === pendingWinnerId)?.name || '未選択'}
              </span> を選択中
            </p>
          </div>
          <div className="flex gap-4">
             <button 
               onClick={announceMatch} 
               disabled={isTtsLoading}
               className="px-6 py-4 rounded-2xl font-black bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-all flex items-center gap-2 border border-indigo-200"
             >
               {isTtsLoading ? '生成中...' : '📢 対局開始アナウンス'}
             </button>
            <button onClick={() => {setSelectedMatchId(null); setPendingWinnerId(null);}} className="px-6 py-4 rounded-2xl font-bold bg-slate-100 hover:bg-slate-200 transition-colors">キャンセル</button>
            <button onClick={confirmResult} className="px-10 py-4 rounded-2xl font-black bg-indigo-600 text-white shadow-xl hover:bg-indigo-700 transform transition-all hover:scale-105 active:scale-95">勝者確定</button>
          </div>
        </div>
      )}

      {/* Announcing Overlay */}
      {announcingMatch && (
        <div className="fixed inset-0 z-[150] bg-indigo-900/40 backdrop-blur-sm flex items-center justify-center p-6 animate-fade-in">
           <div className="bg-white p-12 rounded-[3rem] shadow-2xl text-center max-w-2xl w-full border-b-8 border-indigo-600 animate-slide-up">
              <div className="text-6xl mb-6">📢</div>
              <h3 className="text-2xl font-black text-slate-500 uppercase tracking-tighter mb-8">Match Announcement</h3>
              <div className="flex items-center justify-center gap-8 mb-10">
                 <div className="text-4xl font-black text-indigo-900">{players.find(p => p.id === announcingMatch.player1Id)?.name}</div>
                 <div className="text-2xl font-black text-slate-300 italic">VS</div>
                 <div className="text-4xl font-black text-indigo-900">{players.find(p => p.id === announcingMatch.player2Id)?.name}</div>
              </div>
              <p className="text-xl font-bold text-slate-600 animate-pulse">対局を開始してください</p>
           </div>
        </div>
      )}

      {step === 'FINISHED' && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-lg z-[200] flex items-center justify-center p-6 overflow-auto animate-fade-in">
          <div className="bg-white w-full max-w-xl rounded-[3rem] shadow-2xl p-10 relative border-t-8 border-yellow-400">
            <button onClick={() => setStep('TOURNAMENT')} className="absolute top-8 right-8 text-slate-400 hover:text-slate-900 text-2xl font-black">✕</button>
            <div className="flex justify-between items-center mb-10">
              <h2 className="text-4xl font-black text-slate-900 tracking-tight">最終結果</h2>
              <button onClick={downloadRankings} className="bg-emerald-500 text-white font-black py-3 px-8 rounded-2xl hover:bg-emerald-600 shadow-xl transition-all transform hover:scale-105">TXT保存</button>
            </div>
            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-4 custom-scrollbar">
              {rankings.map(r => (
                <div key={r.rank} className={`flex justify-between items-center p-5 rounded-3xl border-2 transition-all ${r.rank === 1 ? 'bg-yellow-50 border-yellow-400 scale-105 shadow-md' : 'bg-slate-50 border-slate-100'}`}>
                  <div className="flex items-center gap-4">
                    <span className={`text-xl font-black w-12 h-12 flex items-center justify-center rounded-full ${r.rank <= 3 ? 'bg-yellow-400 text-white shadow-inner' : 'bg-slate-200 text-slate-500'}`}>
                      {r.rank}
                    </span>
                    <span className="font-black text-xl text-slate-900">{r.name}</span>
                  </div>
                  {r.rank === 1 && <span className="text-2xl">🏆</span>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
