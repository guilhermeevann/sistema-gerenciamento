"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Tarefas e Marcha viraram uma lista só: a Rotina.
export default function Tarefas() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/marcha');
  }, [router]);

  return <div className="page-loading">As tarefas agora ficam na Rotina...</div>;
}
