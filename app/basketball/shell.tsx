import {ArrowLeft} from "lucide-react";
import type {ReactNode} from "react";

export function BasketballShell({onExit,children}:{onExit:()=>void;children:ReactNode}) {
  return <main className="main basketball-shell">
    <header className="topbar">
      <button type="button" className="button secondary basketball-return" onClick={onExit}>
        <ArrowLeft size={16} aria-hidden="true"/> Ana panele dön
      </button>
      <strong className="basketball-brand">MatchAnaliz AI</strong>
    </header>
    <div className="main-inner">
      <div className="page-heading">
        <div>
          <h1>Basketbol Tahmini</h1>
          <p>NBA maç takvimi, sonuçlar ve deneysel maç önü tahminleri.</p>
        </div>
      </div>
      {children}
    </div>
  </main>;
}
