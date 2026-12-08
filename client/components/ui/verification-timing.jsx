'use client';

import {useEffect, useState} from 'react';

export function useVerificationTiming(verification) {
  const [deadlines,setDeadlines] = useState(() => verification?.retryDeadlines || {});
  const [now,setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()),1000);
    return () => window.clearInterval(timer);
  },[]);

  function defer(action, seconds) {
    if (!Number.isSafeInteger(seconds) || seconds < 1) return;
    const time = Date.now();
    const next = {...deadlines, [action]:time + seconds * 1000};
    if (verification) verification.retryDeadlines = next;
    setDeadlines(next);
    setNow(time);
  }

  const remaining = deadline => Math.max(0, Math.ceil(((deadline || 0) - now) / 1000));
  return {now, defer, sendWait:remaining(deadlines.send), checkWait:remaining(deadlines.check)};
}

export function VerificationWait({seconds, checking = false}) {
  if (!seconds) return null;
  const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0');
  const label = checking ? 'Try your code again in {time}.' : 'Request another code in {time}.';
  return <p className="pin-verify-hint" role="timer">{window.CustomerLocale.text(label,{time})}</p>;
}
