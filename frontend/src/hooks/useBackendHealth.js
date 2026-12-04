import { useCallback, useEffect, useState } from 'react';
import { fetchBackendHealth } from '../services/api';

/**
 * Checks FastAPI /api/health and exposes Connected, Disconnected, and Loading states.
 */
export function useBackendHealth() {
  const [status, setStatus] = useState('loading'); // 'loading' | 'connected' | 'disconnected'
  const [serviceName, setServiceName] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const checkConnection = useCallback(async () => {
    setStatus('loading');
    setErrorMessage('');

    try {
      const data = await fetchBackendHealth();
      if (data?.status === 'ok') {
        setStatus('connected');
        setServiceName(data.service || 'VocalMerit Backend');
      } else {
        setStatus('disconnected');
        setErrorMessage('Backend returned an unexpected health payload.');
      }
    } catch (error) {
      setStatus('disconnected');
      setServiceName('');
      setErrorMessage(error?.message || 'Unable to connect to backend.');
    }
  }, []);

  useEffect(() => {
    checkConnection();
  }, [checkConnection]);

  return {
    status,
    serviceName,
    errorMessage,
    checkConnection,
  };
}
