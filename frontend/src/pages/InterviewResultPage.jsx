import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Lightbulb,
  Loader2,
  RefreshCw,
  RotateCcw,
  Target,
} from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Badge, Button, Card } from '../components/ui';
import {
  evaluateAnswer,
  evaluateSessionAnswer,
  fetchSessionDetail,
} from '../services/api';

function ScoreCircle({ score }) {
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex h-32 w-32 items-center justify-center shrink-0">
      <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="#E7E7E2"
          strokeWidth="8"
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="#47796D"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold text-[#252525] tabular-nums tracking-[-0.02em]">
          {clamped}
        </span>
        <span className="text-xs text-[#737373]">out of 100</span>
      </div>
    </div>
  );
}

function dedupeStrings(items) {
  const seen = new Set();
  const result = [];
  for (const raw of items) {
    const text = String(raw || '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(text);
    }
  }
  return result;
}

function buildReportFromSessionDetail(sessionDetail) {
  const answers = sessionDetail.answers || [];
  const evaluatedAnswers = answers.filter((a) => !a.is_skipped && a.evaluation);

  const count = evaluatedAnswers.length || 1;
  const sum = evaluatedAnswers.reduce(
    (acc, a) => {
      const ev = a.evaluation;
      acc.total += ev.total_score || 0;
      acc.correctness += ev.correctness || 0;
      acc.completeness += ev.completeness || 0;
      acc.conceptual += ev.conceptual_understanding || 0;
      acc.structure += ev.answer_structure || 0;
      return acc;
    },
    { total: 0, correctness: 0, completeness: 0, conceptual: 0, structure: 0 }
  );

  const overallScore = Math.round(sum.total / count);
  const avgCorrectness = Math.round(sum.correctness / count);
  const avgCompleteness = Math.round(sum.completeness / count);
  const avgConceptual = Math.round(sum.conceptual / count);
  const avgStructure = Math.round(sum.structure / count);

  const strengths = dedupeStrings(
    evaluatedAnswers.flatMap((a) => a.evaluation.strengths || [])
  );
  const missingConcepts = dedupeStrings(
    evaluatedAnswers.flatMap((a) => a.evaluation.missing_concepts || [])
  );
  const suggestions = dedupeStrings(
    evaluatedAnswers.map((a) => a.evaluation.suggestions)
  );

  const questionReviews = answers.map((item) => {
    const ev = item.evaluation;
    if (item.is_skipped || !ev) {
      return {
        id: item.question_id,
        topic: item.topic || 'General',
        question: item.question_text,
        score: 0,
        status: 'skipped',
        studentTranscript: 'Question was skipped.',
        referenceAnswer: 'Not evaluated because this question was skipped.',
        feedback: 'No answer was submitted for this question.',
        improvementSuggestion: '',
        criteriaScores: null,
      };
    }

    return {
      id: item.question_id,
      topic: item.topic || 'General',
      question: item.question_text,
      score: ev.total_score,
      status: 'answered',
      studentTranscript: item.transcript || '',
      referenceAnswer: ev.reference_answer || 'Reference answer not available.',
      feedback: ev.evaluation_feedback,
      improvementSuggestion: ev.suggestions,
      strengths: ev.strengths || [],
      missingConcepts: ev.missing_concepts || [],
      criteriaScores: {
        correctness: ev.correctness,
        completeness: ev.completeness,
        conceptual_understanding: ev.conceptual_understanding,
        answer_structure: ev.answer_structure,
      },
    };
  });

  const singleFeedback =
    evaluatedAnswers.length === 1
      ? evaluatedAnswers[0].evaluation.evaluation_feedback
      : `Evaluated ${evaluatedAnswers.length} answered question${evaluatedAnswers.length === 1 ? '' : 's'} against trusted reference concepts.`;

  return {
    status: sessionDetail.status === 'completed' ? 'Completed' : 'Evaluated',
    date: new Date(sessionDetail.completed_at || sessionDetail.created_at).toLocaleDateString(
      undefined,
      {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }
    ),
    interviewType: sessionDetail.category || 'Technical',
    subject:
      sessionDetail.subjects?.length > 0
        ? sessionDetail.subjects.join(', ')
        : sessionDetail.stream || 'Practice Session',
    overallScore,
    summary: singleFeedback,
    breakdown: [
      { label: 'Technical Correctness', score: avgCorrectness, max: 40 },
      { label: 'Answer Completeness', score: avgCompleteness, max: 30 },
      { label: 'Conceptual Understanding', score: avgConceptual, max: 20 },
      { label: 'Answer Structure', score: avgStructure, max: 10 },
    ],
    feedback: {
      strengths,
      missingConcepts,
      suggestions,
    },
    questionReviews,
  };
}

function buildReportFromStatelessEvaluations(config, answers, evaluationsByQuestionId) {
  const sessionDetail = {
    status: 'completed',
    created_at: new Date().toISOString(),
    category: config?.category || 'Technical',
    stream: config?.stream || 'Practice Session',
    subjects: config?.subjects || [],
    answers: answers.map((a) => {
      const ev = evaluationsByQuestionId[a.questionId];
      return {
        question_id: a.questionId,
        topic: a.topic,
        question_text: a.prompt,
        transcript: a.transcript || a.textAnswer || '',
        is_skipped: a.status !== 'answered',
        evaluation: ev
          ? {
              ...ev,
              suggestions: ev.improvement_suggestion,
              evaluation_feedback: ev.overall_feedback,
            }
          : null,
      };
    }),
  };
  return buildReportFromSessionDetail(sessionDetail);
}

/**
 * Detailed, content-focused interview evaluation report page powered by persisted backend sessions & Groq AI.
 */
export function InterviewResultPage() {
  const { sessionId: paramSessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const sessionId = paramSessionId
    ? Number(paramSessionId)
    : location.state?.sessionId || null;
  const passedConfig = location.state?.config;
  const passedAnswers = location.state?.answers;

  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('Loading interview report...');
  const [evalError, setEvalError] = useState('');
  const [sessionDetail, setSessionDetail] = useState(null);
  const [statelessEvaluations, setStatelessEvaluations] = useState({});
  const [expandedId, setExpandedId] = useState(null);
  const [retryToken, setRetryToken] = useState(0);

  const loadPersistedSessionReport = useCallback(
    async (signal) => {
      if (!sessionId) return;

      setIsLoading(true);
      setLoadingMessage('Loading interview session...');
      setEvalError('');

      try {
        let detail = await fetchSessionDetail(sessionId, { signal });
        if (signal?.aborted) return;

        const pendingAnswers = (detail.answers || []).filter(
          (ans) => !ans.is_skipped && !ans.evaluation
        );

        if (pendingAnswers.length > 0) {
          setLoadingMessage(
            `Evaluating ${pendingAnswers.length} response${pendingAnswers.length === 1 ? '' : 's'} with Groq AI...`
          );
          await Promise.all(
            pendingAnswers.map((ans) =>
              evaluateSessionAnswer({
                sessionId,
                answerId: ans.id,
                signal,
              })
            )
          );
          if (signal?.aborted) return;
          detail = await fetchSessionDetail(sessionId, { signal });
          if (signal?.aborted) return;
        }

        setSessionDetail(detail);
        const firstAnswered = (detail.answers || []).find((a) => !a.is_skipped);
        setExpandedId(firstAnswered?.question_id || detail.answers?.[0]?.question_id || null);
      } catch (err) {
        if (signal?.aborted) return;
        setEvalError(
          err?.message || 'Unable to load or evaluate this interview session.'
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [sessionId]
  );

  const answeredStatelessItems = Array.isArray(passedAnswers)
    ? passedAnswers.filter((item) => item.status === 'answered')
    : [];

  const runStatelessEvaluation = useCallback(
    async (signal) => {
      if (sessionId || answeredStatelessItems.length === 0) return;

      setIsLoading(true);
      setLoadingMessage(
        `Evaluating ${answeredStatelessItems.length} response${answeredStatelessItems.length === 1 ? '' : 's'} with Groq AI...`
      );
      setEvalError('');

      try {
        const results = await Promise.all(
          answeredStatelessItems.map((item) =>
            evaluateAnswer({
              questionId: item.questionId,
              transcript: item.transcript ?? item.textAnswer ?? '',
              signal,
            })
          )
        );

        if (signal?.aborted) return;

        const mapped = {};
        for (const res of results) {
          mapped[res.question_id] = res;
        }
        setStatelessEvaluations(mapped);
        setExpandedId(answeredStatelessItems[0]?.questionId || null);
      } catch (err) {
        if (signal?.aborted) return;
        setEvalError(
          err?.message || 'Unable to evaluate your answers right now. Please retry.'
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [sessionId, passedAnswers] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    const controller = new AbortController();

    if (sessionId) {
      loadPersistedSessionReport(controller.signal);
    } else if (answeredStatelessItems.length > 0) {
      runStatelessEvaluation(controller.signal);
    }

    return () => controller.abort();
  }, [
    sessionId,
    answeredStatelessItems.length,
    retryToken,
    loadPersistedSessionReport,
    runStatelessEvaluation,
  ]);

  if (!sessionId && (!Array.isArray(passedAnswers) || passedAnswers.length === 0)) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card padding="lg" className="space-y-4">
          <h2 className="text-lg font-semibold text-[#252525]">
            No interview results to evaluate
          </h2>
          <p className="text-sm text-[#737373]">
            Complete a practice interview session first to receive AI-powered content evaluation.
          </p>
          <div>
            <Button variant="primary" onClick={() => navigate('/practice')}>
              Start Practice Interview
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card padding="lg" className="space-y-4">
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-[#47796D]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-[#252525]">
                {loadingMessage}
              </h2>
              <p className="text-sm text-[#737373]">
                Scoring responses against trusted reference concepts and saving your report.
              </p>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  if (evalError) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card padding="lg" className="space-y-4">
          <div className="flex items-start gap-2.5 text-[#B42318]">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#252525]">
                Evaluation failed
              </h2>
              <p className="text-sm text-[#B42318]">{evalError}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              variant="primary"
              icon={RefreshCw}
              onClick={() => setRetryToken((t) => t + 1)}
            >
              Retry Evaluation
            </Button>
            <Button variant="secondary" onClick={() => navigate('/practice')}>
              Back to Practice Setup
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (sessionId) {
    if (!sessionDetail) return null;
    const hasAnswered = (sessionDetail.answers || []).some((a) => !a.is_skipped);
    if (!hasAnswered) {
      return (
        <div className="mx-auto max-w-2xl">
          <Card padding="lg" className="space-y-4">
            <h2 className="text-lg font-semibold text-[#252525]">
              No answers submitted for evaluation
            </h2>
            <p className="text-sm text-[#737373]">
              All questions in this session were skipped. Record or write at least one answer to generate an evaluation report.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => navigate('/')}>
                Back to Dashboard
              </Button>
              <Button variant="primary" onClick={() => navigate('/practice')}>
                Retry Interview
              </Button>
            </div>
          </Card>
        </div>
      );
    }
  } else {
    if (answeredStatelessItems.length === 0) {
      return (
        <div className="mx-auto max-w-2xl">
          <Card padding="lg" className="space-y-4">
            <h2 className="text-lg font-semibold text-[#252525]">
              No answers submitted for evaluation
            </h2>
            <p className="text-sm text-[#737373]">
              All questions in this session were skipped.
            </p>
            <Button variant="primary" onClick={() => navigate('/practice')}>
              Retry Interview
            </Button>
          </Card>
        </div>
      );
    }
    const hasAll = answeredStatelessItems.every((i) =>
      Boolean(statelessEvaluations[i.questionId])
    );
    if (!hasAll) return null;
  }

  const report = sessionId
    ? buildReportFromSessionDetail(sessionDetail)
    : buildReportFromStatelessEvaluations(
        passedConfig,
        passedAnswers,
        statelessEvaluations
      );

  const toggleQuestion = (id) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="space-y-6">
      {/* Report Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">{report.status}</Badge>
            <span className="text-xs text-[#737373]">{report.date}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-semibold text-[#252525] tracking-[-0.02em]">
            {report.interviewType} Interview Report
          </h2>
          <p className="text-sm text-[#737373]">
            Subjects: <span className="text-[#252525] font-medium">{report.subject}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            icon={RotateCcw}
            onClick={() => navigate('/practice')}
          >
            Retry Interview
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={Target}
            onClick={() => navigate('/practice')}
          >
            Practice Weak Topics
          </Button>
        </div>
      </div>

      {/* Overall Score + Evaluation Breakdown */}
      <Card padding="none">
        <div className="grid grid-cols-1 divide-y divide-[#E7E7E2] lg:grid-cols-3 lg:divide-y-0 lg:divide-x">
          <div className="flex flex-col items-center justify-center gap-4 p-6 text-center lg:col-span-1">
            <ScoreCircle score={report.overallScore} />
            <div className="space-y-1.5">
              <div className="flex items-center justify-center gap-2">
                <p className="text-sm font-semibold text-[#252525]">
                  Overall Content Score
                </p>
                <Badge
                  variant={
                    report.overallScore >= 80
                      ? 'accent'
                      : report.overallScore >= 60
                        ? 'neutral'
                        : 'warning'
                  }
                >
                  {report.overallScore >= 80
                    ? 'Strong'
                    : report.overallScore >= 60
                      ? 'Good'
                      : 'Needs Review'}
                </Badge>
              </div>
              <p className="text-xs text-[#737373] leading-relaxed max-w-xs">
                {report.summary}
              </p>
            </div>
          </div>

          <div className="p-6 lg:col-span-2 space-y-4">
            <div className="space-y-0.5">
              <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                Evaluation breakdown
              </h3>
              <p className="text-xs text-[#737373]">
                Scored strictly on technical content, completeness, conceptual depth, and structure
              </p>
            </div>

            <div className="space-y-3.5 pt-1">
              {report.breakdown.map((metric) => {
                const percent = Math.round((metric.score / metric.max) * 100);
                return (
                  <div key={metric.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-[#252525] font-medium">
                        {metric.label}
                      </span>
                      <span className="font-semibold text-[#252525] tabular-nums">
                        {metric.score} / {metric.max}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-[6px] bg-[#E7E7E2]">
                      <div
                        className="h-full rounded-[6px] bg-[#47796D]"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      {/* Feedback Sections: Strengths, Missing Concepts, Suggestions */}
      <Card padding="none">
        <div className="grid grid-cols-1 divide-y divide-[#E7E7E2] md:grid-cols-3 md:divide-y-0 md:divide-x">
          <div className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#47796D] shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[#252525]">Strengths</h3>
            </div>
            {report.feedback.strengths.length > 0 ? (
              <ul className="space-y-2 text-[13px] text-[#737373] leading-relaxed">
                {report.feedback.strengths.map((item, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="text-[#47796D] select-none">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-[#737373]">
                No specific strengths highlighted for this response.
              </p>
            )}
          </div>

          <div className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-[#B54708] shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[#252525]">
                Missing Concepts
              </h3>
            </div>
            {report.feedback.missingConcepts.length > 0 ? (
              <ul className="space-y-2 text-[13px] text-[#737373] leading-relaxed">
                {report.feedback.missingConcepts.map((item, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="text-[#B54708] select-none">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-[#737373]">
                All key concepts were covered.
              </p>
            )}
          </div>

          <div className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-[#737373] shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[#252525]">
                Suggestions for Improvement
              </h3>
            </div>
            <ul className="space-y-2 text-[13px] text-[#737373] leading-relaxed">
              {report.feedback.suggestions.map((item, idx) => (
                <li key={idx} className="flex gap-2">
                  <span className="text-[#737373] select-none">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      {/* Expandable Per-Question Review */}
      <Card padding="none">
        <div className="border-b border-[#E7E7E2] px-5 py-4">
          <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
            Per-question review
          </h3>
          <p className="mt-0.5 text-xs text-[#737373]">
            Expand a question to compare your transcript with the reference answer
          </p>
        </div>

        <ul className="divide-y divide-[#E7E7E2]">
          {report.questionReviews.map((item, index) => {
            const isExpanded = expandedId === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => toggleQuestion(item.id)}
                  aria-expanded={isExpanded}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-[#F7F7F4]/60 transition-colors cursor-pointer"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {isExpanded ? (
                      <ChevronDown
                        className="h-4 w-4 mt-0.5 text-[#737373] shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="h-4 w-4 mt-0.5 text-[#737373] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-[#737373]">
                          Question {index + 1}
                        </span>
                        <Badge variant="neutral">{item.topic}</Badge>
                        {item.status === 'skipped' && (
                          <Badge variant="neutral">Skipped</Badge>
                        )}
                      </div>
                      <p className="text-sm font-medium text-[#252525] leading-snug">
                        {item.question}
                      </p>
                    </div>
                  </div>

                  <span className="shrink-0 text-sm font-semibold text-[#252525] tabular-nums">
                    {item.score} / 100
                  </span>
                </button>

                {isExpanded && (
                  <div className="border-t border-[#E7E7E2] bg-[#F7F7F4]/50 px-5 py-4 space-y-4">
                    {item.criteriaScores && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div className="rounded-[8px] border border-[#E7E7E2] bg-white px-3 py-2">
                          <p className="text-[11px] text-[#737373]">Correctness</p>
                          <p className="text-sm font-semibold text-[#252525] tabular-nums">
                            {item.criteriaScores.correctness} / 40
                          </p>
                        </div>
                        <div className="rounded-[8px] border border-[#E7E7E2] bg-white px-3 py-2">
                          <p className="text-[11px] text-[#737373]">Completeness</p>
                          <p className="text-sm font-semibold text-[#252525] tabular-nums">
                            {item.criteriaScores.completeness} / 30
                          </p>
                        </div>
                        <div className="rounded-[8px] border border-[#E7E7E2] bg-white px-3 py-2">
                          <p className="text-[11px] text-[#737373]">Conceptual</p>
                          <p className="text-sm font-semibold text-[#252525] tabular-nums">
                            {item.criteriaScores.conceptual_understanding} / 20
                          </p>
                        </div>
                        <div className="rounded-[8px] border border-[#E7E7E2] bg-white px-3 py-2">
                          <p className="text-[11px] text-[#737373]">Structure</p>
                          <p className="text-sm font-semibold text-[#252525] tabular-nums">
                            {item.criteriaScores.answer_structure} / 10
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      <div className="space-y-1.5">
                        <span className="block text-xs font-medium text-[#737373]">
                          Your transcript
                        </span>
                        <div className="rounded-[8px] border border-[#E7E7E2] bg-white p-3.5 text-[13px] text-[#252525] leading-relaxed">
                          {item.studentTranscript}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <span className="block text-xs font-medium text-[#47796D]">
                          Reference answer
                        </span>
                        <div className="rounded-[8px] border border-[#D3E3DC] bg-[#E8F0EC]/40 p-3.5 text-[13px] text-[#252525] leading-relaxed">
                          {item.referenceAnswer}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-[8px] border border-[#E7E7E2] bg-white px-3.5 py-2.5 text-[13px] text-[#737373] leading-relaxed space-y-1">
                      <p>
                        <span className="font-medium text-[#252525]">Feedback: </span>
                        {item.feedback}
                      </p>
                      {item.improvementSuggestion && (
                        <p>
                          <span className="font-medium text-[#252525]">Suggestion: </span>
                          {item.improvementSuggestion}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      {/* Bottom Navigation Actions */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between pt-2">
        <Button
          variant="ghost"
          size="md"
          icon={ArrowLeft}
          onClick={() => navigate('/')}
        >
          Back to Dashboard
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            icon={RotateCcw}
            onClick={() => navigate('/practice')}
          >
            Retry Interview
          </Button>
          <Button
            variant="primary"
            size="md"
            icon={Target}
            onClick={() => navigate('/practice')}
          >
            Practice Weak Topics
          </Button>
        </div>
      </div>
    </div>
  );
}
