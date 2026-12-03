import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import SwitchUserModal from './SwitchUserModal';

interface POSLayoutProps {
  children: React.ReactNode;
  operatorName?: string;
  terminalCode?: string;
  sessionStatus?: 'OPEN' | 'CLOSED';
  onOpenCashRegister?: () => void;
}

const POSClock: React.FC = React.memo(() => {
  const [currentTime, setCurrentTime] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const formattedTime = currentTime.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const formattedDate = currentTime.toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });

  return (
    <div className="hidden sm:flex flex-col items-center">
      <span className="font-display text-xl font-bold tracking-wider text-gray-900 dark:text-white">
        {formattedTime}
      </span>
      <span className="text-xs font-medium text-gray-500 dark:text-gray-400 capitalize">
        {formattedDate}
      </span>
    </div>
  );
});

POSClock.displayName = 'POSClock';

const POSLayout: React.FC<POSLayoutProps> = ({
  children,
  operatorName,
  terminalCode = 'CAIXA-01',
  sessionStatus = 'OPEN',
  onOpenCashRegister,
}) => {
  const { user, hasRole, logout } = useAuth();
  const navigate = useNavigate();

  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const [showSwitchModal, setShowSwitchModal] = useState(false);

  const canAccessAdminPanel = hasRole(['Administrador', 'Gerente']);
  const displayOperatorName = operatorName || user?.name || 'Operador';

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background-light dark:bg-background-dark text-[#0d1b14] dark:text-[#e7f3ed] select-none">
      {/* Top Touch Status Bar */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-gray-200 dark:border-white/10 bg-white/80 dark:bg-surface-dark/80 px-4 md:px-6 backdrop-blur-md z-30">
        {/* Brand & Terminal Info */}
        <div className="flex items-center gap-3 md:gap-4">
          {canAccessAdminPanel && (
            <NavLink
              to="/dashboard"
              className="flex items-center gap-2 rounded-xl bg-primary/10 dark:bg-primary/20 p-2 text-primary hover:bg-primary/20 transition-colors"
              title="Voltar ao Painel Administrativo"
            >
              <span className="material-symbols-outlined text-2xl">arrow_back</span>
            </NavLink>
          )}
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display font-black tracking-tight text-lg text-gray-900 dark:text-white">
                Gelato Manager{' '}
                <span className="text-primary text-xs font-bold px-1.5 py-0.5 rounded bg-primary/10">
                  V2 PDV
                </span>
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-500 dark:text-gray-400">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-xs">point_of_sale</span>
                {terminalCode}
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <span
                  className={`inline-block size-2 rounded-full ${
                    sessionStatus === 'OPEN' ? 'bg-green-500 animate-pulse' : 'bg-red-500'
                  }`}
                ></span>
                Caixa {sessionStatus === 'OPEN' ? 'Aberto' : 'Fechado'}
              </span>
            </div>
          </div>
        </div>

        {/* Center Clock & Date */}
        <POSClock />

        {/* Operator & Quick Controls */}
        <div className="flex items-center gap-2 md:gap-3">
          {/* Fullscreen Touch Button */}
          <button
            onClick={toggleFullscreen}
            type="button"
            className="hidden sm:flex size-11 items-center justify-center rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/10 active:scale-95 transition-all"
            title={isFullscreen ? 'Sair da Tela Cheia' : 'Modo Tela Cheia (Kiosk)'}
          >
            <span className="material-symbols-outlined text-xl">
              {isFullscreen ? 'fullscreen_exit' : 'fullscreen'}
            </span>
          </button>

          {/* Caixa Status & Action Button */}
          <button
            onClick={onOpenCashRegister}
            type="button"
            className={`flex h-11 items-center gap-2 rounded-xl px-3 border transition-all cursor-pointer active:scale-95 ${
              sessionStatus === 'OPEN'
                ? 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300 border-green-300 dark:border-green-800 hover:bg-green-100'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800 hover:bg-amber-100 animate-pulse'
            }`}
            title="Abrir Painel de Caixa / Sangrias / Fechamento"
          >
            <span className="material-symbols-outlined text-lg">
              {sessionStatus === 'OPEN' ? 'lock_open' : 'lock'}
            </span>
            <div className="flex flex-col text-left">
              <span className="text-[10px] uppercase font-bold leading-none">
                {sessionStatus === 'OPEN' ? 'Caixa Aberto' : 'Caixa Fechado'}
              </span>
              <span className="text-xs font-black">
                {sessionStatus === 'OPEN' ? 'Gerenciar' : 'Abrir Caixa'}
              </span>
            </div>
          </button>

          {/* Operator Chip (Switch Operator via PIN) */}
          <button
            type="button"
            onClick={() => setShowSwitchModal(true)}
            title="Trocar operador via PIN"
            className="flex h-11 items-center gap-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 px-3 hover:border-primary/40 hover:bg-primary/5 transition-colors cursor-pointer active:scale-95"
          >
            <div className="flex size-7 items-center justify-center rounded-full bg-gradient-to-tr from-primary to-secondary text-white text-xs font-bold">
              {displayOperatorName.charAt(0).toUpperCase()}
            </div>
            <div className="flex flex-col text-left">
              <span className="text-xs font-bold leading-none text-gray-900 dark:text-white truncate max-w-[110px]">
                {displayOperatorName}
              </span>
              <span className="text-[10px] text-gray-500 dark:text-gray-400 flex items-center gap-0.5">
                Trocar PIN
                <span className="material-symbols-outlined text-[12px]">swap_horiz</span>
              </span>
            </div>
          </button>

          {/* Admin Return (Admins/Managers only) */}
          {canAccessAdminPanel && (
            <NavLink
              to="/dashboard"
              className="hidden lg:flex h-11 items-center gap-1.5 rounded-xl bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-gray-200 px-3 hover:bg-gray-200 dark:hover:bg-white/10 font-bold text-xs transition-colors"
            >
              <span className="material-symbols-outlined text-lg">dashboard</span>
              <span>Painel Admin</span>
            </NavLink>
          )}

          {/* Logout */}
          <button
            type="button"
            onClick={handleLogout}
            title="Encerrar sessão do operador"
            className="flex h-11 items-center gap-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 px-3 hover:bg-red-100 dark:hover:bg-red-900/50 font-bold text-xs transition-colors cursor-pointer active:scale-95"
          >
            <span className="material-symbols-outlined text-lg">logout</span>
            <span className="hidden md:inline">Sair</span>
          </button>
        </div>
      </header>

      {/* Main Touch Operation Area */}
      <main className="flex-1 flex overflow-hidden relative">{children}</main>

      <SwitchUserModal
        isOpen={showSwitchModal}
        onClose={() => setShowSwitchModal(false)}
      />
    </div>
  );
};

export { POSLayout };
export default POSLayout;
