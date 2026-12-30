'use client';

import { ReactNode, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { getStoredAuthToken } from '@/lib/auth-session';

type AppLayoutProps = {
  children: ReactNode;
};

export default function ProtectedLayout({ children }: AppLayoutProps) {
  const router = useRouter();
  const [isAuthorized, setIsAuthorized] = useState(false);

  useEffect(() => {
    const token = getStoredAuthToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    setIsAuthorized(true);
  }, [router]);

  if (!isAuthorized) {
    return null;
  }

  return children;
}
