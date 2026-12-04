import { RefreshCw } from 'lucide-react';
import { useBackendHealth } from '../../hooks/useBackendHealth';
import { Badge } from './Badge';
import { Button } from './Button';
import { Card } from './Card';

/**
 * Temporary backend connectivity status panel for verifying FastAPI integration.
 */
export function BackendConnectionTest() {
  const { status, serviceName, errorMessage, checkConnection } = useBackendHealth();

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h3 className="text-[15px] font-semibold text-[#252525]">
              Backend connection
            </h3>
            {status === 'loading' && <Badge variant="neutral">Loading</Badge>}
            {status === 'connected' && <Badge variant="accent">Connected</Badge>}
            {status === 'disconnected' && (
              <Badge variant="danger">Disconnected</Badge>
            )}
          </div>
          <p className="text-xs text-[#737373]">
            {status === 'loading' && 'Checking FastAPI health endpoint...'}
            {status === 'connected' &&
              `Connected to ${serviceName} (/api/health)`}
            {status === 'disconnected' &&
              (errorMessage || 'Backend is currently unreachable.')}
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={RefreshCw}
          loading={status === 'loading'}
          onClick={checkConnection}
          className="w-full sm:w-auto shrink-0"
        >
          Test Connection
        </Button>
      </div>
    </Card>
  );
}
