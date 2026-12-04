import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  MessageSquareText,
  Mic,
  RefreshCw,
} from 'lucide-react';
import { Badge, Button, Card } from '../components/ui';
import {
  DIFFICULTY_LEVELS,
  getEstimatedDuration,
  INTERVIEW_CATEGORIES,
  INTERVIEW_MODES,
  QUESTION_COUNTS,
  STREAMS,
  SUBJECTS_BY_STREAM,
} from '../data/practiceData';
import { createSession, fetchQuestions } from '../services/api';
import { loadSettings } from '../services/localPreferences';

/**
 * Practice Interview setup page with dynamic stream subjects, summary panel, and validation.
 */
export function PracticeSetupPage() {
  const navigate = useNavigate();
  const [savedDefaults] = useState(() => loadSettings());

  const [category, setCategory] = useState('Technical');
  const [stream, setStream] = useState(savedDefaults.defaultStream || 'Computer Science');
  const [selectedSubjects, setSelectedSubjects] = useState(() => {
    const initialSubjects = SUBJECTS_BY_STREAM[savedDefaults.defaultStream] || [];
    return initialSubjects.slice(0, 2);
  });
  const [difficulty, setDifficulty] = useState(savedDefaults.defaultDifficulty || 'Medium');
  const [questionCount, setQuestionCount] = useState(savedDefaults.defaultQuestionCount || 5);
  const [mode, setMode] = useState(savedDefaults.defaultMode || 'Voice interview');
  const [validationError, setValidationError] = useState('');

  const [fetchedQuestions, setFetchedQuestions] = useState([]);
  const [questionsStatus, setQuestionsStatus] = useState('idle'); // 'idle' | 'loading' | 'success' | 'error'
  const [questionsError, setQuestionsError] = useState('');
  const [fetchTrigger, setFetchTrigger] = useState(0);
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState('');

  const availableSubjects = SUBJECTS_BY_STREAM[stream] || [];
  const estimatedMinutes = getEstimatedDuration(questionCount, difficulty);

  const subjectParam = selectedSubjects.join(',');

  useEffect(() => {
    if (category !== 'HR' && selectedSubjects.length === 0) {
      setFetchedQuestions([]);
      setQuestionsStatus('idle');
      setQuestionsError('');
      return;
    }

    const controller = new AbortController();
    setQuestionsStatus('loading');
    setQuestionsError('');

    fetchQuestions({
      stream,
      subject: subjectParam || undefined,
      difficulty,
      limit: questionCount,
      signal: controller.signal,
    })
      .then((data) => {
        const list = Array.isArray(data?.questions) ? data.questions : [];
        setFetchedQuestions(list);
        setQuestionsStatus('success');
      })
      .catch((error) => {
        if (error?.isNetworkError && error?.message?.includes('timed out')) {
          setQuestionsError(error.message);
          setQuestionsStatus('error');
          return;
        }
        if (controller.signal.aborted) return;
        setFetchedQuestions([]);
        setQuestionsError(
          error?.message || 'Unable to load questions from backend.'
        );
        setQuestionsStatus('error');
      });

    return () => {
      controller.abort();
    };
  }, [category, stream, subjectParam, selectedSubjects.length, difficulty, questionCount, fetchTrigger]);

  const handleRetryFetch = useCallback(() => {
    setFetchTrigger((prev) => prev + 1);
  }, []);

  const handleStreamChange = (event) => {
    const nextStream = event.target.value;
    setStream(nextStream);
    setSelectedSubjects([]);
    setValidationError('');
  };

  const toggleSubject = (subject) => {
    setValidationError('');
    setSelectedSubjects((prev) =>
      prev.includes(subject)
        ? prev.filter((item) => item !== subject)
        : [...prev, subject]
    );
  };

  const handleStartInterview = async (event) => {
    event.preventDefault();

    if (category !== 'HR' && selectedSubjects.length === 0) {
      setValidationError('Select at least one subject to continue.');
      return;
    }

    if (
      questionsStatus === 'loading' ||
      questionsStatus === 'error' ||
      fetchedQuestions.length === 0 ||
      isStarting
    ) {
      return;
    }

    const config = {
      category,
      stream,
      subjects: selectedSubjects,
      difficulty,
      questionCount: fetchedQuestions.length,
      estimatedMinutes: getEstimatedDuration(fetchedQuestions.length, difficulty),
      mode,
    };

    setStartError('');
    setIsStarting(true);

    try {
      const session = await createSession({
        category,
        stream,
        subjects: selectedSubjects,
        difficulty,
        mode,
        total_questions: fetchedQuestions.length,
      });

      navigate('/interview', {
        state: {
          config,
          questions: fetchedQuestions,
          sessionId: session.id,
        },
      });
    } catch (err) {
      setStartError(
        err?.message || 'Unable to start interview session. Please try again.'
      );
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <form onSubmit={handleStartInterview} className="space-y-6" noValidate>
      <div className="space-y-1">
        <h2 className="text-xl font-semibold text-[#252525] tracking-[-0.02em]">
          Configure Practice Interview
        </h2>
        <p className="text-sm text-[#737373]">
          Select your stream, subjects, difficulty, and delivery mode. Questions load live from the backend bank.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:items-start">
        {/* Left configuration column */}
        <div className="space-y-5 lg:col-span-2">
          {/* Section 1: Category, Stream & Subjects */}
          <Card padding="lg" className="space-y-6">
            <div className="border-b border-[#E7E7E2] pb-3">
              <p className="text-xs font-medium uppercase tracking-wider text-[#47796D]">
                Step 1
              </p>
              <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                Domain & Subjects
              </h3>
            </div>
            <div className="space-y-2.5">
              <label className="block text-[13px] font-medium text-[#252525]">
                Interview category
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {INTERVIEW_CATEGORIES.map((item) => {
                  const isSelected = category === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCategory(item.id);
                        setValidationError('');
                      }}
                      className={[
                        'flex flex-col items-start rounded-[8px] border p-3 text-left transition-colors duration-150 cursor-pointer',
                        isSelected
                          ? 'border-[#47796D] bg-[#E8F0EC]/70'
                          : 'border-[#E7E7E2] bg-white hover:border-[#D5D5CE] hover:bg-[#F7F7F4]/60',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'text-sm font-medium',
                          isSelected ? 'text-[#47796D]' : 'text-[#252525]',
                        ].join(' ')}
                      >
                        {item.label}
                      </span>
                      <span className="mt-1 text-xs text-[#737373] leading-relaxed">
                        {item.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="stream-select"
                className="block text-[13px] font-medium text-[#252525]"
              >
                Academic stream
              </label>
              <div className="relative">
                <select
                  id="stream-select"
                  value={stream}
                  onChange={handleStreamChange}
                  className="h-9 w-full appearance-none rounded-[8px] border border-[#E7E7E2] bg-white pl-3 pr-9 text-sm text-[#252525] transition-colors hover:border-[#D5D5CE] focus:border-[#47796D] focus:outline-none focus:ring-2 focus:ring-[#47796D]/20 cursor-pointer"
                >
                  {STREAMS.map((streamOption) => (
                    <option key={streamOption} value={streamOption}>
                      {streamOption}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]"
                  aria-hidden="true"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="block text-[13px] font-medium text-[#252525]">
                    Subjects
                  </span>
                  <span className="text-xs text-[#737373]">
                    {category === 'HR'
                      ? 'Optional for HR interviews — choose any domain context if desired.'
                      : `Select one or more ${stream} topics to focus on.`}
                  </span>
                </div>
                {selectedSubjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSubjects([])}
                    className="text-xs font-medium text-[#737373] hover:text-[#252525] transition-colors cursor-pointer shrink-0"
                  >
                    Clear ({selectedSubjects.length})
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {availableSubjects.map((subject) => {
                  const isSelected = selectedSubjects.includes(subject);
                  return (
                    <button
                      key={subject}
                      type="button"
                      onClick={() => toggleSubject(subject)}
                      aria-pressed={isSelected}
                      className={[
                        'inline-flex items-center gap-1.5 rounded-[6px] border px-3 py-1.5 text-[13px] transition-colors duration-150 cursor-pointer',
                        isSelected
                          ? 'border-[#47796D] bg-[#E8F0EC] text-[#47796D] font-medium'
                          : 'border-[#E7E7E2] bg-white text-[#252525] hover:border-[#D5D5CE] hover:bg-[#F7F7F4]',
                      ].join(' ')}
                    >
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{subject}</span>
                    </button>
                  );
                })}
              </div>

              {validationError && (
                <p className="flex items-center gap-1.5 text-xs text-[#B42318]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{validationError}</span>
                </p>
              )}
            </div>
          </Card>

          {/* Section 2: Difficulty, Question Count & Mode */}
          <Card padding="lg" className="space-y-6">
            <div className="border-b border-[#E7E7E2] pb-3">
              <p className="text-xs font-medium uppercase tracking-wider text-[#47796D]">
                Step 2
              </p>
              <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                Difficulty, Length & Mode
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <span className="block text-[13px] font-medium text-[#252525]">
                  Difficulty
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {DIFFICULTY_LEVELS.map((level) => {
                    const isSelected = difficulty === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setDifficulty(level)}
                        className={[
                          'h-9 rounded-[6px] border text-[13px] transition-colors duration-150 cursor-pointer',
                          isSelected
                            ? 'border-[#47796D] bg-[#E8F0EC] text-[#47796D] font-medium'
                            : 'border-[#E7E7E2] bg-white text-[#252525] hover:border-[#D5D5CE] hover:bg-[#F7F7F4]',
                        ].join(' ')}
                      >
                        {level}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="block text-[13px] font-medium text-[#252525]">
                    Number of questions
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-[#737373]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    ~{estimatedMinutes} min
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {QUESTION_COUNTS.map((count) => {
                    const isSelected = questionCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setQuestionCount(count)}
                        className={[
                          'h-9 rounded-[6px] border text-[13px] tabular-nums transition-colors duration-150 cursor-pointer',
                          isSelected
                            ? 'border-[#47796D] bg-[#E8F0EC] text-[#47796D] font-medium'
                            : 'border-[#E7E7E2] bg-white text-[#252525] hover:border-[#D5D5CE] hover:bg-[#F7F7F4]',
                        ].join(' ')}
                      >
                        {count}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <span className="block text-[13px] font-medium text-[#252525]">
                Interview mode
              </span>
              <div
                role="radiogroup"
                aria-label="Interview mode"
                className="grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                {INTERVIEW_MODES.map((option) => {
                  const isSelected = mode === option.id;
                  const ModeIcon =
                    option.id === 'Voice interview' ? Mic : MessageSquareText;

                  return (
                    <label
                      key={option.id}
                      className={[
                        'flex items-start gap-3 rounded-[8px] border p-3.5 transition-colors duration-150 cursor-pointer',
                        isSelected
                          ? 'border-[#47796D] bg-[#E8F0EC]/70'
                          : 'border-[#E7E7E2] bg-white hover:border-[#D5D5CE] hover:bg-[#F7F7F4]/60',
                      ].join(' ')}
                    >
                      <input
                        type="radio"
                        name="interviewMode"
                        value={option.id}
                        checked={isSelected}
                        onChange={() => setMode(option.id)}
                        className="sr-only"
                      />
                      <span
                        className={[
                          'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border',
                          isSelected
                            ? 'border-[#47796D]/30 bg-white text-[#47796D]'
                            : 'border-[#E7E7E2] bg-[#F7F7F4] text-[#737373]',
                        ].join(' ')}
                      >
                        <ModeIcon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={[
                              'text-sm font-medium',
                              isSelected ? 'text-[#47796D]' : 'text-[#252525]',
                            ].join(' ')}
                          >
                            {option.label}
                          </span>
                          <span
                            aria-hidden="true"
                            className={[
                              'h-4 w-4 rounded-full border flex items-center justify-center',
                              isSelected
                                ? 'border-[#47796D]'
                                : 'border-[#D5D5CE]',
                            ].join(' ')}
                          >
                            {isSelected && (
                              <span className="h-2 w-2 rounded-full bg-[#47796D]" />
                            )}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#737373] leading-relaxed">
                          {option.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </Card>
        </div>

        {/* Right summary column */}
        <div className="lg:col-span-1 lg:sticky lg:top-20">
          <Card padding="none">
            <div className="border-b border-[#E7E7E2] px-5 py-4">
              <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                Session summary
              </h3>
              <p className="mt-0.5 text-xs text-[#737373]">
                Review your configuration before starting
              </p>
            </div>

            <dl className="divide-y divide-[#E7E7E2] px-5 text-sm">
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-[#737373]">Category</dt>
                <dd className="font-medium text-[#252525]">{category}</dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-[#737373]">Stream</dt>
                <dd className="font-medium text-[#252525] text-right">{stream}</dd>
              </div>

              <div className="flex flex-col gap-2 py-3">
                <dt className="text-[#737373]">Subjects</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {selectedSubjects.length > 0 ? (
                    selectedSubjects.map((subject) => (
                      <Badge key={subject} variant="accent">
                        {subject}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-[#737373]">
                      {category === 'HR' ? 'General behavioral' : 'None selected'}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-[#737373]">Difficulty</dt>
                <dd className="font-medium text-[#252525]">{difficulty}</dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-[#737373]">Questions</dt>
                <dd className="font-medium text-[#252525] tabular-nums">
                  {questionsStatus === 'loading'
                    ? 'Loading...'
                    : `${fetchedQuestions.length} of ${questionCount} available`}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-[#737373]">Estimated duration</dt>
                <dd className="font-medium text-[#252525] tabular-nums">
                  ~{estimatedMinutes} min
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-[#737373]">Mode</dt>
                <dd className="font-medium text-[#252525]">{mode}</dd>
              </div>
            </dl>

            <div className="border-t border-[#E7E7E2] p-5 space-y-3">
              {questionsStatus === 'error' && (
                <div
                  role="alert"
                  className="rounded-[8px] border border-[#FECDCA] bg-[#FEF3F2] p-3 text-xs text-[#B42318] space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{questionsError}</span>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={RefreshCw}
                    onClick={handleRetryFetch}
                    className="w-full"
                  >
                    Retry
                  </Button>
                </div>
              )}

              {questionsStatus === 'success' && fetchedQuestions.length === 0 && (
                <p className="rounded-[8px] border border-[#E7E7E2] bg-[#F7F7F4] p-3 text-xs text-[#737373] leading-relaxed">
                  No questions found for this combination. Try selecting additional subjects or changing difficulty.
                </p>
              )}

              {startError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[8px] border border-[#FECDCA] bg-[#FEF3F2] p-3 text-xs text-[#B42318]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{startError}</span>
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                loading={questionsStatus === 'loading' || isStarting}
                disabled={
                  questionsStatus === 'loading' ||
                  questionsStatus === 'error' ||
                  isStarting ||
                  (questionsStatus === 'success' && fetchedQuestions.length === 0)
                }
              >
                <span>{isStarting ? 'Starting Session...' : 'Start Interview'}</span>
                {!isStarting && <ArrowRight className="h-4 w-4 ml-1" aria-hidden="true" />}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </form>
  );
}
