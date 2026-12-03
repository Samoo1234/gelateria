import React, { useState } from 'react';
import Sidebar from './Sidebar';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-background-light dark:bg-background-dark text-gray-900 dark:text-gray-100 relative overflow-x-clip">
      {/* Decorative Background Elements (Glass effect base) */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden -z-10 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full opacity-20 dark:opacity-10 bg-gradient-to-br from-primary to-secondary blur-[100px]"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full opacity-20 dark:opacity-10 bg-gradient-to-tl from-cta to-coffee-brown blur-[100px]"></div>
      </div>

      <Sidebar
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Barra Superior Mobile */}
        <header className="md:hidden sticky top-0 z-20 flex items-center justify-between px-4 py-3 bg-white/90 dark:bg-surface-dark/90 backdrop-blur-md border-b border-gray-200/70 dark:border-white/10">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label="Abrir menu de navegação"
            className="size-10 rounded-xl border border-gray-200 dark:border-white/10 flex items-center justify-center text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/5 cursor-pointer"
          >
            <span className="material-symbols-outlined">menu</span>
          </button>

          <div className="flex items-center gap-2">
            <img src="/favicon.svg" alt="Gelato Manager V2" className="size-7 rounded-lg" />
            <span className="font-display font-bold text-sm text-gray-900 dark:text-white">
              Gelato Manager V2
            </span>
          </div>

          <div className="size-10" aria-hidden="true" />
        </header>

        <main className="flex-1 overflow-x-hidden relative z-10 p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
};

export default Layout;
