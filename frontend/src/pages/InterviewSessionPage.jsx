import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Edit3,
  Loader2,
  Mic,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Square,
  Volume2,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Card, Modal } from '../components/ui';
import { useDisclosure } from '../hooks/useDisclosure';
import { formatDuration, useAudioRecorder } from '../hooks/useAudioRecorder';
import {
  completeSession,
  saveSessionAnswer,
  transcribeAudio,
} from '../services/api';

/**
 * Calm, distraction-free interview experience page with real MediaRecorder capture.
 */
export function InterviewSessionPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const sessionState = location.state;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [textAnswer, setTextAnswer] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState('');
  const [transcriptionResult, setTranscriptionResult] = useState(null);
  const [editedTranscript, setEditedTranscript] = useState('');
  const [isEditingTranscript, setIsEditingTranscript] = useState(false);
  const [isSavingAnswer, setIsSavingAnswer] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  const transcribeAbortRef = useRef(null);
  const endModal = useDisclosure(false);

  const {
    status: recStatus,
    error: recError,
    duration,
    audioUrl,
    audioBlob,
    levels,
    startRecording,
    stopRecording,
    resetRecording,
  } = useAudioRecorder();

  if (!sessionState?.config || !sessionState?.questions?.length) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card padding="lg" className="space-y-4">
          <h2 className="text-lg font-semibold text-[#252525]">
            No active interview configured
          </h2>
          <p className="text-sm text-[#737373]">
            Configure a practice interview first to start your session.
          </p>
          <div>
            <Button
              variant="secondary"
              icon={ArrowLeft}
              onClick={() => navigate('/practice')}
            >
              Back to Practice Setup
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const { config, questions, sessionId } = sessionState;
  const totalQuestions = questions.length;
  const currentQuestion = questions[currentIndex];
  const isVoiceMode = config.mode !== 'Text practice';
  const progressPercent = Math.round(((currentIndex + 1) / totalQuestions) * 100);
  const answeredCount = answers.filter((a) => a.status === 'answered').length;

  const clearTranscriptionState = () => {
    if (transcribeAbortRef.current) {
      transcribeAbortRef.current.abort();
      transcribeAbortRef.current = null;
    }
    setIsTranscribing(false);
    setTranscriptionError('');
    setTranscriptionResult(null);
    setEditedTranscript('');
    setIsEditingTranscript(false);
  };

  const advanceOrFinish = async (entry) => {
    const isLastQuestion = currentIndex + 1 >= totalQuestions;

    if (sessionId) {
      setIsSavingAnswer(true);
      setSubmitError('');
      try {
        const saved = await saveSessionAnswer({
          sessionId,
          questionId: entry.questionId,
          transcript: entry.transcript || entry.textAnswer || '',
          isSkipped: entry.status === 'skipped',
        });
        entry.answerId = saved.id;

        if (isLastQuestion) {
          await completeSession(sessionId);
        }
      } catch (err) {
        setSubmitError(
          err?.message || 'Unable to save your response. Please try again.'
        );
        setIsSavingAnswer(false);
        return;
      } finally {
        setIsSavingAnswer(false);
      }
    }

    setAnswers((prev) => [...prev, entry]);
    setSubmitError('');
    setTextAnswer('');
    clearTranscriptionState();
    resetRecording();

    if (isLastQuestion) {
      setIsCompleted(true);
    } else {
      setCurrentIndex((prev) => prev + 1);
    }
  };

  const handleTranscribeSubmit = async () => {
    if (recStatus === 'recording') {
      setSubmitError('Stop your recording before submitting your answer.');
      return;
    }
    if (!audioBlob) {
      setSubmitError('Record an answer before submitting, or choose Skip Question.');
      return;
    }

    if (transcribeAbortRef.current) {
      transcribeAbortRef.current.abort();
    }
    const controller = new AbortController();
    transcribeAbortRef.current = controller;

    setSubmitError('');
    setTranscriptionError('');
    setIsTranscribing(true);

    try {
      const result = await transcribeAudio({
        audioBlob,
        questionId: currentQuestion.id,
        signal: controller.signal,
      });

      setTranscriptionResult(result);
      setEditedTranscript(result.transcript || '');
      setIsEditingTranscript(false);
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      setTranscriptionError(
        err?.message || 'Failed to transcribe audio. Please retry.'
      );
    } finally {
      if (transcribeAbortRef.current === controller) {
        transcribeAbortRef.current = null;
      }
      setIsTranscribing(false);
    }
  };

  const handleProceedAfterTranscript = () => {
    if (!transcriptionResult) return;
    advanceOrFinish({
      questionId: currentQuestion.id,
      prompt: currentQuestion.question || currentQuestion.prompt,
      topic: currentQuestion.topic,
      status: 'answered',
      durationSeconds: duration || Math.round(transcriptionResult.duration || 0),
      transcript: editedTranscript.trim(),
      language: transcriptionResult.language || 'en',
      hasAudio: true,
    });
  };

  const handleSubmitAnswer = () => {
    if (isVoiceMode) {
      if (transcriptionResult) {
        handleProceedAfterTranscript();
        return;
      }
      handleTranscribeSubmit();
      return;
    }

    if (!textAnswer.trim()) {
      setSubmitError('Write an answer before submitting, or choose Skip Question.');
      return;
    }

    advanceOrFinish({
      questionId: currentQuestion.id,
      prompt: currentQuestion.question || currentQuestion.prompt,
      topic: currentQuestion.topic,
      status: 'answered',
      textAnswer: textAnswer.trim(),
      hasAudio: false,
    });
  };

  const handleSkipQuestion = () => {
    advanceOrFinish({
      questionId: currentQuestion.id,
      prompt: currentQuestion.question || currentQuestion.prompt,
      topic: currentQuestion.topic,
      status: 'skipped',
      durationSeconds: 0,
      hasAudio: false,
    });
  };

  const handleConfirmEndInterview = async () => {
    clearTranscriptionState();
    resetRecording();
    endModal.close();
    if (sessionId) {
      try {
        await completeSession(sessionId);
      } catch {
        // Session remains viewable even if completion call fails
      }
    }
    setIsCompleted(true);
  };

  if (isCompleted) {
    const skippedCount = answers.filter((a) => a.status === 'skipped').length;

    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Card padding="lg" className="space-y-5">
          <div className="space-y-1">
            <Badge variant="accent">Session Complete</Badge>
            <h2 className="pt-1 text-xl font-semibold text-[#252525] tracking-[-0.02em]">
              {config.category} Interview — {config.stream}
            </h2>
            <p className="text-sm text-[#737373]">
              Your responses have been saved for this session.
            </p>
          </div>

          <div className="grid grid-cols-3 divide-x divide-[#E7E7E2] rounded-[8px] border border-[#E7E7E2] bg-[#F7F7F4]/60">
            <div className="px-4 py-3">
              <p className="text-xs text-[#737373]">Questions</p>
              <p className="mt-0.5 text-lg font-semibold text-[#252525] tabular-nums">
                {totalQuestions}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-[#737373]">Answered</p>
              <p className="mt-0.5 text-lg font-semibold text-[#47796D] tabular-nums">
                {answeredCount}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-[#737373]">Skipped</p>
              <p className="mt-0.5 text-lg font-semibold text-[#252525] tabular-nums">
                {skippedCount}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end pt-2">
            <Button variant="secondary" onClick={() => navigate('/')}>
              Back to Dashboard
            </Button>
            <Button
              variant="primary"
              onClick={() =>
                navigate(sessionId ? `/results/${sessionId}` : '/results', {
                  state: { config, answers, sessionId },
                })
              }
            >
              View Report
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Top interview progress */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm font-semibold text-[#252525] tabular-nums">
              Question {currentIndex + 1} of {totalQuestions}
            </span>
            <Badge variant="neutral">
              {isVoiceMode ? 'Voice Mode' : 'Text Mode'}
            </Badge>
            <span className="text-xs text-[#737373] tabular-nums">
              {answeredCount} answered
            </span>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={endModal.open}
          >
            End Interview
          </Button>
        </div>

        <div
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Interview progress"
          className="h-1.5 w-full overflow-hidden rounded-[6px] bg-[#E7E7E2]"
        >
          <div
            className="h-full bg-[#47796D] transition-all duration-200"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Question Card */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="accent">
            {currentQuestion.subject || currentQuestion.type}
          </Badge>
          <Badge variant="neutral">{currentQuestion.topic}</Badge>
          <Badge variant="neutral">{currentQuestion.difficulty}</Badge>
        </div>

        <h2 className="text-lg sm:text-xl font-medium text-[#252525] leading-relaxed tracking-[-0.01em]">
          {currentQuestion.question || currentQuestion.prompt}
        </h2>
      </Card>

      {/* Answer Area */}
      <Card padding="lg" className="space-y-5">
        {isVoiceMode ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={[
                    'h-2 w-2 rounded-full',
                    recStatus === 'recording'
                      ? 'bg-[#D92D20]'
                      : recStatus === 'recorded'
                        ? 'bg-[#47796D]'
                        : 'bg-[#D5D5CE]',
                  ].join(' ')}
                />
                <span className="text-[13px] font-medium text-[#252525]">
                  {recStatus === 'requesting' && 'Requesting microphone...'}
                  {recStatus === 'recording' && 'Recording audio'}
                  {recStatus === 'recorded' &&
                    (isTranscribing
                      ? 'Transcribing answer...'
                      : transcriptionResult
                        ? 'Transcript ready'
                        : 'Recording saved')}
                  {(recStatus === 'idle' || recStatus === 'error') &&
                    'Ready to record'}
                </span>
              </div>

              <span className="font-mono text-sm font-medium text-[#252525] tabular-nums">
                {formatDuration(duration)}
              </span>
            </div>

            {/* Real-time Web Audio waveform/level bars (active only while recording) */}
            <div
              aria-label="Microphone audio level"
              className="flex h-16 items-center justify-center gap-1.5 rounded-[8px] border border-[#E7E7E2] bg-[#F7F7F4] px-4"
            >
              {levels.map((level, index) => (
                <span
                  key={index}
                  className={[
                    'w-1.5 rounded-[2px] transition-all duration-75',
                    recStatus === 'recording'
                      ? 'bg-[#47796D]'
                      : 'bg-[#D5D5CE]',
                  ].join(' ')}
                  style={{
                    height: `${Math.round(level * 100)}%`,
                  }}
                />
              ))}
            </div>

            {/* Permission / device error */}
            {recError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[8px] border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-3 text-xs text-[#B42318]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{recError}</span>
              </div>
            )}

            {/* Recording controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              {(recStatus === 'idle' || recStatus === 'error') && (
                <Button
                  variant="primary"
                  size="md"
                  icon={Mic}
                  onClick={() => {
                    setSubmitError('');
                    startRecording();
                  }}
                >
                  Start Recording
                </Button>
              )}

              {recStatus === 'requesting' && (
                <Button variant="primary" size="md" loading disabled>
                  Requesting Microphone...
                </Button>
              )}

              {recStatus === 'recording' && (
                <Button
                  variant="danger"
                  size="md"
                  icon={Square}
                  onClick={stopRecording}
                >
                  Stop Recording
                </Button>
              )}

              {recStatus === 'recorded' && (
                <Button
                  variant="secondary"
                  size="md"
                  icon={RotateCcw}
                  disabled={isTranscribing}
                  onClick={() => {
                    setSubmitError('');
                    clearTranscriptionState();
                    resetRecording();
                  }}
                >
                  Record Again
                </Button>
              )}
            </div>

            {/* Playback, transcribing state, errors, & Whisper transcript */}
            {recStatus === 'recorded' && audioUrl && (
              <div className="space-y-4 border-t border-[#E7E7E2] pt-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#737373]">
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Playback</span>
                  </div>
                  <audio
                    controls
                    src={audioUrl}
                    className="h-10 w-full"
                  />
                </div>

                {isTranscribing && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-2.5 rounded-[8px] border border-[#E7E7E2] bg-[#F7F7F4] px-3.5 py-3 text-sm text-[#252525]"
                  >
                    <Loader2 className="h-4 w-4 animate-spin text-[#47796D]" aria-hidden="true" />
                    <span>Uploading audio and transcribing with Whisper...</span>
                  </div>
                )}

                {transcriptionError && (
                  <div
                    role="alert"
                    className="flex flex-col gap-2.5 rounded-[8px] border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-3 text-xs text-[#B42318] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{transcriptionError}</span>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={RefreshCw}
                      onClick={handleTranscribeSubmit}
                      className="shrink-0 self-start sm:self-auto"
                    >
                      Retry
                    </Button>
                  </div>
                )}

                {transcriptionResult && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-[#737373]">
                          Transcript preview
                        </span>
                        {transcriptionResult.language && (
                          <Badge variant="neutral">
                            {transcriptionResult.language.toUpperCase()}
                          </Badge>
                        )}
                        {typeof transcriptionResult.duration === 'number' &&
                          transcriptionResult.duration > 0 && (
                            <span className="text-xs text-[#737373] tabular-nums">
                              {transcriptionResult.duration.toFixed(1)}s
                            </span>
                          )}
                      </div>

                      <Button
                        variant="ghost"
                        size="sm"
                        icon={isEditingTranscript ? Check : Edit3}
                        onClick={() => setIsEditingTranscript((prev) => !prev)}
                      >
                        {isEditingTranscript ? 'Done Editing' : 'Edit Transcript'}
                      </Button>
                    </div>

                    {isEditingTranscript ? (
                      <textarea
                        rows={4}
                        value={editedTranscript}
                        onChange={(e) => setEditedTranscript(e.target.value)}
                        aria-label="Edit transcript"
                        className="w-full rounded-[8px] border border-[#E7E7E2] bg-white p-3 text-sm text-[#252525] leading-relaxed focus:border-[#47796D] focus:outline-none focus:ring-2 focus:ring-[#47796D]/20"
                      />
                    ) : (
                      <div className="rounded-[8px] border border-[#E7E7E2] bg-[#F7F7F4]/70 px-3.5 py-2.5 text-sm text-[#252525] leading-relaxed">
                        {editedTranscript ? (
                          editedTranscript
                        ) : (
                          <span className="text-[#737373]">
                            No speech was detected in this recording. You can record again or edit the transcript manually.
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-2">
            <label
              htmlFor="text-answer"
              className="block text-[13px] font-medium text-[#252525]"
            >
              Your response
            </label>
            <textarea
              id="text-answer"
              rows={6}
              value={textAnswer}
              onChange={(e) => {
                setTextAnswer(e.target.value);
                setSubmitError('');
              }}
              placeholder="Write a clear, structured answer..."
              className="w-full rounded-[8px] border border-[#E7E7E2] bg-white p-3 text-sm text-[#252525] placeholder:text-[#737373]/75 focus:border-[#47796D] focus:outline-none focus:ring-2 focus:ring-[#47796D]/20"
            />
          </div>
        )}

        {submitError && (
          <p className="flex items-center gap-1.5 text-xs text-[#B42318]">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-[#E7E7E2] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <Button
            variant="ghost"
            size="md"
            icon={SkipForward}
            onClick={handleSkipQuestion}
            disabled={isTranscribing || isSavingAnswer}
          >
            Skip Question
          </Button>

          <Button
            variant="primary"
            size="md"
            icon={
              isVoiceMode && transcriptionResult
                ? ArrowRight
                : Check
            }
            loading={isTranscribing || isSavingAnswer}
            onClick={handleSubmitAnswer}
            disabled={
              recStatus === 'recording' ||
              recStatus === 'requesting' ||
              isTranscribing ||
              isSavingAnswer
            }
          >
            {isTranscribing
              ? 'Transcribing...'
              : isSavingAnswer
                ? 'Saving...'
                : isVoiceMode && transcriptionResult
                  ? currentIndex + 1 >= totalQuestions
                    ? 'Finish Interview'
                    : 'Next Question'
                  : 'Submit Answer'}
          </Button>
        </div>
      </Card>

      {/* Confirmation modal before ending interview */}
      <Modal
        open={endModal.isOpen}
        onClose={endModal.close}
        title="End interview early?"
        description={`You have answered ${answeredCount} of ${totalQuestions} questions so far.`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={endModal.close}>
              Continue Interview
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleConfirmEndInterview}
            >
              End Interview
            </Button>
          </>
        }
      >
        <p className="text-sm text-[#737373] leading-relaxed">
          Ending now will finish this session and discard any unsubmitted recording for the current question.
        </p>
      </Modal>
    </div>
  );
}
