'use client';

import React, { Suspense } from 'react';
import './globals.css';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Sparkles, LogOut } from 'lucide-react';

function HeaderNav() {
  const pathname = usePathname();
  if (pathname === '/login' || pathname === '/inventory-demo' || pathname === '/onboarding-demo') return null;
  return <OperationalNav pathname={pathname} />;
}

function OperationalNav({ pathname }: { pathname: string }) {
  const router = useRouter();

  const handleLogout = async () => {
    await createClient().auth.signOut();
    router.push('/login');
    router.refresh();
  };

  const navItems = [
    { href: '/', label: '대시보드' },
    { href: '/products/new', label: '상품 등록' },
    { href: '/products/review', label: '연속 검수' },
    { href: '/products', label: '상품 관리' },
    { href: '/settings', label: '양식 설정' },
  ];

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2 font-bold text-slate-900 shrink-0">
          <span className="bg-indigo-600 text-white p-1.5 rounded-lg">
            <Sparkles className="w-4 h-4" />
          </span>
          <span>Re:List</span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2 overflow-x-auto">
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold shrink-0 transition ${
                  active
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <button
          onClick={handleLogout}
          className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-600 shrink-0"
          title="로그아웃"
        >
          <LogOut className="w-4 h-4" />
          <span className="hidden sm:inline">로그아웃</span>
        </button>
      </div>
    </header>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="bg-slate-50 text-slate-900 min-h-screen flex flex-col">
        <Suspense fallback={<div className="h-14 bg-white border-b border-slate-200" />}>
          <HeaderNav />
        </Suspense>
        <main className="flex-1">{children}</main>
      </body>
    </html>
  );
}