import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Mic,
  Square,
} from 'lucide-react';
import { Button, Card, Input } from '../components/ui';
import { BackendConnectionTest } from '../components/ui/BackendConnectionTest';
import { useAuth } from '../context/AuthContext';
import {
  DIFFICULTY_LEVELS,
  INTERVIEW_MODES,
  QUESTION_COUNTS,
  STREAMS,
} from '../data/practiceData';
import { loadSettings, saveSettings } from '../services/localPreferences';

const TEST_BAR_COUNT = 20;
const IDLE_BARS = Array.from({ length: TEST_BAR_COUNT }, () => 0.08);

/**
 * Settings page with account settings, interview defaults, and live microphone test.
 */
export function SettingsPage() {
  const { user } = useAuth();
  const [form, setForm] = useState(() => loadSettings());
  const [errors, setErrors] = useState({});
  const [savedNotice, setSavedNotice] = useState(false);

  // Audio device & live microphone test state
  const [audioDevices, setAudioDevices] = useState([]);
  const [micTestStatus, setMicTestStatus] = useState('idle'); // 'idle' | 'testing' | 'error'
  const [micTestError, setMicTestError] = useState('');
  const [micLevels, setMicLevels] = useState(IDLE_BARS);

  const streamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);

  const stopMicTest = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setMicLevels(IDLE_BARS);
    setMicTestStatus('idle');
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter((d) => d.kind === 'audioinput');
      setAudioDevices(inputs);
    } catch {
      // Ignore device enumeration errors
    }
  }, []);

  useEffect(() => {
    refreshDevices();
    return () => {
      stopMicTest();
    };
  }, [refreshDevices, stopMicTest]);

  const startMicTest = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicTestStatus('error');
      setMicTestError('Microphone testing is not supported in this browser.');
      return;
    }

    stopMicTest();
    setMicTestError('');

    try {
      const constraints =
        form.audioDeviceId && form.audioDeviceId !== 'default'
          ? { audio: { deviceId: { exact: form.audioDeviceId } } }
          : { audio: true };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      refreshDevices();

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.75;
        source.connect(analyser);
        audioCtxRef.current = ctx;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(dataArray);
          const next = Array.from({ length: TEST_BAR_COUNT }, (_, idx) => {
            const bin = Math.min(
              dataArray.length - 1,
              Math.floor((idx / TEST_BAR_COUNT) * dataArray.length)
            );
            return Math.max(0.08, dataArray[bin] / 255);
          });
          setMicLevels(next);
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }

      setMicTestStatus('testing');
    } catch (err) {
      setMicTestStatus('error');
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setMicTestError(
          'Microphone permission denied. Allow microphone access in your browser settings.'
        );
      } else if (err?.name === 'NotFoundError') {
        setMicTestError('No microphone found on this device.');
      } else {
        setMicTestError(err?.message || 'Unable to access microphone.');
      }
      stopMicTest();
      setMicTestStatus('error');
    }
  };

  const handleSaveSettings = (event) => {
    event.preventDefault();
    saveSettings(form);
    setErrors({});
    setSavedNotice(true);
  };

  return (
    <form onSubmit={handleSaveSettings} className="mx-auto max-w-3xl space-y-6" noValidate>
      <div className="space-y-1">
        <h2 className="text-xl font-semibold text-[#252525] tracking-[-0.02em]">
          Settings
        </h2>
        <p className="text-sm text-[#737373]">
          Manage your account email, default interview setup, and microphone hardware.
        </p>
      </div>

      {savedNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[8px] border border-[#D3E3DC] bg-[#E8F0EC] px-4 py-2.5 text-sm text-[#47796D]"
        >
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Preferences saved locally.</span>
        </div>
      )}

      {/* Account Settings */}
      <Card padding="lg" className="space-y-4">
        <div className="space-y-0.5 border-b border-[#E7E7E2] pb-3">
          <h3 className="text-[15px] font-semibold text-[#252525]">
            Account settings
          </h3>
          <p className="text-xs text-[#737373]">
            Primary contact address associated with this workspace
          </p>
        </div>

        <div className="max-w-md">
          <Input
            label="Account email"
            type="email"
            value={user?.email || ''}
            disabled
            hint="Signed-in account email address."
          />
        </div>
      </Card>

      {/* Interview Preferences */}
      <Card padding="lg" className="space-y-5">
        <div className="space-y-0.5 border-b border-[#E7E7E2] pb-3">
          <h3 className="text-[15px] font-semibold text-[#252525]">
            Interview preferences
          </h3>
          <p className="text-xs text-[#737373]">
            Pre-filled automatically when you open Practice Interview
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="default-stream"
              className="block text-[13px] font-medium text-[#252525]"
            >
              Default stream
            </label>
            <div className="relative">
              <select
                id="default-stream"
                value={form.defaultStream}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, defaultStream: e.target.value }));
                  setSavedNotice(false);
                }}
                className="h-9 w-full appearance-none rounded-[8px] border border-[#E7E7E2] bg-white pl-3 pr-9 text-sm text-[#252525] transition-colors hover:border-[#D5D5CE] focus:border-[#47796D] focus:outline-none focus:ring-2 focus:ring-[#47796D]/20 cursor-pointer"
              >
                {STREAMS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]"
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="default-mode"
              className="block text-[13px] font-medium text-[#252525]"
            >
              Default interview mode
            </label>
            <div className="relative">
              <select
                id="default-mode"
                value={form.defaultMode}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, defaultMode: e.target.value }));
                  setSavedNotice(false);
                }}
                className="h-9 w-full appearance-none rounded-[8px] border border-[#E7E7E2] bg-white pl-3 pr-9 text-sm text-[#252525] transition-colors hover:border-[#D5D5CE] focus:border-[#47796D] focus:outline-none focus:ring-2 focus:ring-[#47796D]/20 cursor-pointer"
              >
                {INTERVIEW_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]"
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[13px] font-medium text-[#252525]">
              Default difficulty
            </span>
            <div className="grid grid-cols-3 gap-2">
              {DIFFICULTY_LEVELS.map((level) => {
                const isSelected = form.defaultDifficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, defaultDifficulty: level }));
                      setSavedNotice(false);
                    }}
                    className={[
                      'h-9 rounded-[6px] border text-[13px] transition-colors cursor-pointer',
                      isSelected
                        ? 'border-[#47796D] bg-[#E8F0EC] text-[#47796D] font-medium'
                        : 'border-[#E7E7E2] bg-white text-[#252525] hover:bg-[#F7F7F4]',
                    ].join(' ')}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[13px] font-medium text-[#252525]">
              Default question count
            </span>
            <div className="grid grid-cols-3 gap-2">
              {QUESTION_COUNTS.map((count) => {
                const isSelected = form.defaultQuestionCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({
                        ...prev,
                        defaultQuestionCount: count,
                      }));
                      setSavedNotice(false);
                    }}
                    className={[
                      'h-9 rounded-[6px] border text-[13px] tabular-nums transition-colors cursor-pointer',
                      isSelected
                        ? 'border-[#47796D] bg-[#E8F0EC] text-[#47796D] font-medium'
                        : 'border-[#E7E7E2] bg-white text-[#252525] hover:bg-[#F7F7F4]',
                    ].join(' ')}
                  >
                    {count}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      {/* Audio Settings & Microphone Test */}
      <Card padding="lg" className="space-y-5">
        <div className="space-y-0.5 border-b border-[#E7E7E2] pb-3">
          <h3 className="text-[15px] font-semibold text-[#252525]">
            Audio settings & microphone test
          </h3>
          <p className="text-xs text-[#737373]">
            Select your input device and verify live audio levels before a voice interview
          </p>
        </div>

        <div className="space-y-1.5 max-w-md">
          <label
            htmlFor="audio-device-select"
            className="block text-[13px] font-medium text-[#252525]"
          >
            Microphone input
          </label>
          <div className="relative">
            <select
              id="audio-device-select"
              value={form.audioDeviceId}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, audioDeviceId: e.target.value }));
                setSavedNotice(false);
              }}
              className="h-9 w-full appearance-none rounded-[8px] border border-[#E7E7E2] bg-white pl-3 pr-9 text-sm text-[#252525] transition-colors hover:border-[#D5D5CE] focus:border-[#47796D] focus:outline-none focus:ring-2 focus:ring-[#47796D]/20 cursor-pointer"
            >
              <option value="default">Default system microphone</option>
              {audioDevices
                .filter((d) => d.deviceId && d.deviceId !== 'default')
                .map((device, idx) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `Microphone ${idx + 1}`}
                  </option>
                ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]"
              aria-hidden="true"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div
            aria-label="Live microphone level meter"
            className="flex h-14 items-center justify-center gap-1.5 rounded-[8px] border border-[#E7E7E2] bg-[#F7F7F4] px-4"
          >
            {micLevels.map((level, index) => (
              <span
                key={index}
                className={[
                  'w-1.5 rounded-[2px] transition-all duration-75',
                  micTestStatus === 'testing' ? 'bg-[#47796D]' : 'bg-[#D5D5CE]',
                ].join(' ')}
                style={{ height: `${Math.round(level * 100)}%` }}
              />
            ))}
          </div>

          {micTestError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[8px] border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-2.5 text-xs text-[#B42318]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{micTestError}</span>
            </div>
          )}

          <div className="flex items-center gap-3">
            {micTestStatus === 'testing' ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                icon={Square}
                onClick={stopMicTest}
              >
                Stop Mic Test
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={Mic}
                onClick={startMicTest}
              >
                Test Microphone
              </Button>
            )}
            <span className="text-xs text-[#737373]">
              {micTestStatus === 'testing'
                ? 'Speak normally to check input levels.'
                : 'Uses your browser microphone locally without recording.'}
            </span>
          </div>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" variant="primary" size="md">
          Save Preferences
        </Button>
      </div>

      <BackendConnectionTest />
    </form>
  );
}
