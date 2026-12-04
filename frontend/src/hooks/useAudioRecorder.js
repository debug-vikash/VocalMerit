import { useCallback, useEffect, useRef, useState } from 'react';

const BAR_COUNT = 24;
const EMPTY_LEVELS = Array.from({ length: BAR_COUNT }, () => 0.08);
const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
  'audio/mp4',
];

function getSupportedMimeType() {
  if (
    typeof MediaRecorder === 'undefined' ||
    typeof MediaRecorder.isTypeSupported !== 'function'
  ) {
    return '';
  }
  return PREFERRED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

function mapMediaError(error) {
  if (!error) return 'Unable to access microphone.';
  if (
    error.name === 'NotAllowedError' ||
    error.name === 'PermissionDeniedError' ||
    error.name === 'SecurityError'
  ) {
    return 'Microphone permission was denied. Allow microphone access in your browser settings and try again.';
  }
  if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
    return 'No microphone was detected on this device.';
  }
  if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
    return 'Your microphone is currently in use by another application.';
  }
  return error.message || 'Could not start audio recording.';
}

/**
 * Formats seconds as MM:SS.
 */
export function formatDuration(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Hook wrapping browser MediaRecorder, real-time AudioContext level metering,
 * recording timer, and playback URL lifecycle.
 */
export function useAudioRecorder() {
  const [status, setStatus] = useState('idle'); // 'idle' | 'requesting' | 'recording' | 'recorded' | 'error'
  const [error, setError] = useState('');
  const [duration, setDuration] = useState(0);
  const [audioUrl, setAudioUrl] = useState('');
  const [audioBlob, setAudioBlob] = useState(null);
  const [mimeType, setMimeType] = useState('');
  const [levels, setLevels] = useState(EMPTY_LEVELS);

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(null);
  const audioUrlRef = useRef('');

  const cleanupMedia = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
      analyserRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setLevels(EMPTY_LEVELS);
  }, []);

  const revokeAudioUrl = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = '';
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupMedia();
      revokeAudioUrl();
    };
  }, [cleanupMedia, revokeAudioUrl]);

  const startLevelMeter = useCallback((stream) => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);

      audioContextRef.current = ctx;
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);

        const nextLevels = Array.from({ length: BAR_COUNT }, (_, idx) => {
          const binIndex = Math.min(
            dataArray.length - 1,
            Math.floor((idx / BAR_COUNT) * dataArray.length)
          );
          const normalized = dataArray[binIndex] / 255;
          return Math.max(0.08, normalized);
        });

        setLevels(nextLevels);
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // AudioContext metering is optional; recording still proceeds
    }
  }, []);

  const startRecording = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatus('error');
      setError('Audio recording is not supported in this browser.');
      return;
    }

    cleanupMedia();
    revokeAudioUrl();
    setAudioUrl('');
    setAudioBlob(null);
    setMimeType('');
    setDuration(0);
    setError('');
    setStatus('requesting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const supportedMimeType = getSupportedMimeType();
      const recorder = supportedMimeType
        ? new MediaRecorder(stream, { mimeType: supportedMimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const resolvedMimeType = recorder.mimeType || supportedMimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: resolvedMimeType });
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        setAudioBlob(blob);
        setAudioUrl(url);
        setMimeType(resolvedMimeType);
        setStatus('recorded');
        cleanupMedia();
      };

      recorder.onerror = () => {
        setError('An error occurred while recording audio.');
        setStatus('error');
        cleanupMedia();
      };

      recorder.start();
      setStatus('recording');

      startLevelMeter(stream);

      timerRef.current = setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      setStatus('error');
      setError(mapMediaError(err));
      cleanupMedia();
    }
  }, [cleanupMedia, revokeAudioUrl, startLevelMeter]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupMedia();
    }
  }, [cleanupMedia]);

  const resetRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      recorder.stop();
    }
    cleanupMedia();
    revokeAudioUrl();
    setAudioUrl('');
    setAudioBlob(null);
    setMimeType('');
    setDuration(0);
    setError('');
    setStatus('idle');
  }, [cleanupMedia, revokeAudioUrl]);

  return {
    status,
    error,
    duration,
    audioUrl,
    audioBlob,
    mimeType,
    levels,
    startRecording,
    stopRecording,
    resetRecording,
  };
}
