import { useEffect, useRef, useState } from 'react';
import { PortalError } from '../application/portal';
import type { Learner, ParentPortal, Session } from '../application/portal';

export function describeError(error: unknown) {
  if (!(error instanceof PortalError)) return 'The request could not be completed.';
  switch (error.kind) {
    case 'address': return 'Enter an HTTPS address for a private IPv4 address or .local server.';
    case 'connection': return 'Cannot reach the trusted local server. Check Wi-Fi, Local Network permission, and certificate trust.';
    case 'unauthorised': return 'Sign-in was rejected or the session has expired.';
    case 'invalid': return 'The server rejected the request or returned an unexpected response.';
    case 'conflict': return 'Another change needs review.';
    case 'storage': return 'The device could not use secure credential storage.';
    case 'input': return 'Check the details and try again.';
  }
}

export function usePortal(portal: ParentPortal) {
  const [origin, setOrigin] = useState<string>();
  const [session, setSession] = useState<Session>();
  const [learners, setLearners] = useState<Learner[]>([]);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState<string>();
  const pending = useRef(true);

  useEffect(() => {
    let cancelled = false;
    void portal.restore().then((restored) => {
      if (cancelled || !restored) return;
      if (restored.session) {
        setOrigin(restored.session.origin);
        setSession(restored.session);
        setLearners(restored.learners);
      } else {
        setOrigin(restored.origin);
      }
    }).catch((error: unknown) => {
      if (!cancelled) setMessage(describeError(error));
    }).finally(() => {
      if (!cancelled) {
        pending.current = false;
        setBusy(false);
      }
    });
    return () => { cancelled = true; };
  }, [portal]);

  async function run(work: () => Promise<void>) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setMessage(undefined);
    try { await work(); return true; }
    catch (error) {
      if (error instanceof PortalError && error.kind === 'unauthorised' && session) {
        setSession(undefined);
        setLearners([]);
        if(session.development)setOrigin(undefined);
        try { if(!session.development)await portal.expire(); }
        catch (storageError) { setMessage(describeError(storageError)); return false; }
      }
      setMessage(describeError(error));
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return {
    origin, session, learners, busy, message,
    pair: () => run(async()=>{
      try {
        const result=await portal.pair();
        setOrigin(result.session.origin);setSession(result.session);setLearners(result.learners);
      } catch {setMessage('Pairing unavailable. Scan a fresh Mac code within two minutes or use manual sign-in.');}
    }),
    connect: (address: string) => run(async () => { const result=await portal.open(address);
      setOrigin(result.origin);setSession(result.session);setLearners(result.learners); }),
    signIn: (username: string, password: string) => run(async () => {
      if (!origin) return;
      const result = await portal.signIn(origin, username, password);
      setSession(result.session);
      setLearners(result.learners);
    }),
    refresh: () => run(async () => { if (session) setLearners(await portal.learners(session)); }),
    add: (name: string) => run(async () => {
      if (!session) return;
      await portal.addLearner(session, name);
      try { setLearners(await portal.learners(session)); }
      catch { setMessage('Learner saved. Refresh the list to see the new profile.'); }
    }),
    signOut: () => run(async () => {
      if (!session) return;
      const revoked = await portal.signOut(session);
      if(session.development)setOrigin(undefined);
      setSession(undefined);
      setLearners([]);
      if (!revoked) setMessage('Signed out on this device. The server session will expire on its own.');
    }),
    changeServer: () => { setOrigin(undefined); setMessage(undefined); },
  };
}
