import { useAuth } from '@/contexts/AuthContext';
import { setAccountOwner } from '@/lib/atoms-store';

/**
 * Resolves who owns data on this page: the signed-in account, or the guest
 * workspace of this browser. `ready` is false until the session check finishes.
 */
export function useOwner() {
  const { user, loading } = useAuth();
  setAccountOwner(user?.id ?? null);
  return { ready: !loading, user, guest: !loading && !user };
}
