import { useEffect, useState } from 'react';
import type { Api } from './types';

interface State<T> {
  path: string | null;
  refresh: number;
  data?: T;
  error?: unknown;
}

export function useRequest<T>(api: Api, path: string | null, refresh = 0) {
  const [state, setState] = useState<State<T>>({ path: null, refresh });

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ path, refresh, data });
    }, error => {
      if (!controller.signal.aborted) setState({ path, refresh, error });
    });
    return () => controller.abort();
  }, [api, path, refresh]);

  if (state.path !== path) return { loading: Boolean(path), data: undefined, error: undefined };
  return { ...state, loading: state.refresh !== refresh, ...(state.refresh !== refresh ? { error: undefined } : {}) };
}
