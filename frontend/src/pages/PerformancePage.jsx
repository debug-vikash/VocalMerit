import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Layers,
  Loader2,
  Mic,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Card } from '../components/ui';
import { fetchPerformanceAnalytics } from '../services/api';

function formatShortDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function getTopicBadgeVariant(status) {
  if (status === 'Strong') return 'accent';
  if (status === 'Developing') return 'neutral';
  return 'warning';
}

function ScoreTrendsChart({ points }) {
  if (!points || points.length === 0) return null;

  const width = 640;
  const height = 210;
  const padLeft = 38;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 36;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (points.length - 1)) * plotW;
    const clamped = Math.max(0, Math.min(100, pt.average_score));
    const y = padTop + plotH - (clamped / 100) * plotH;
    return { ...pt, x, y, scoreRounded: Math.round(clamped) };
  });

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const gridTicks = [0, 25, 50, 75, 100];

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-56 w-full min-w-[360px]"
        role="img"
        aria-label="Score trends across evaluated interview sessions"
      >
        {gridTicks.map((tick) => {
          const y = padTop + plotH - (tick / 100) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#E7E7E2"
                strokeDasharray={tick === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#737373] text-[11px]"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke="#47796D"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}

        {coords.map((c, idx) => (
          <g key={c.session_id}>
            <circle
              cx={c.x}
              cy={c.y}
              r="4.5"
              fill="#FFFFFF"
              stroke="#47796D"
              strokeWidth="2.5"
            />
            <text
              x={c.x}
              y={c.y - 10}
              textAnchor="middle"
              className="fill-[#252525] text-[11px] font-semibold"
            >
              {c.scoreRounded}%
            </text>
            <text
              x={c.x}
              y={height - 10}
              textAnchor="middle"
              className="fill-[#737373] text-[10.5px]"
            >
              {formatShortDate(c.date) || `#${idx + 1}`}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Performance analytics page powered by GET /api/analytics/performance.
 */
export function PerformancePage() {
  const navigate = useNavigate();
  const location = useLocation();

  const [analytics, setAnalytics] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryToken, setRetryToken] = useState(0);

  const loadPerformance = useCallback((signal) => {
    setIsLoading(true);
    setError('');

    fetchPerformanceAnalytics({ signal })
      .then((data) => {
        if (signal?.aborted) return;
        setAnalytics(data);
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setError(err?.message || 'Unable to load performance analytics.');
      })
      .finally(() => {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadPerformance(controller.signal);
    return () => controller.abort();
  }, [loadPerformance, location.key, retryToken]);

  const totalCompleted = analytics?.total_completed_interviews ?? 0;
  const totalEvaluatedAnswers = analytics?.total_evaluated_answers ?? 0;
  const scoreTrends = analytics?.score_trends || [];
  const subjectPerformance = analytics?.subject_performance || [];
  const topicMastery = analytics?.topic_mastery || [];
  const rubricAverages = analytics?.rubric_averages || null;

  const weakTopics = topicMastery.filter((t) => t.average_score < 70);
  const strongTopics = topicMastery.filter((t) => t.average_score >= 80);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-[#252525] tracking-[-0.02em]">
            Performance Analytics
          </h2>
          <p className="mt-0.5 text-sm text-[#737373]">
            Score trends, subject proficiency, rubric averages, and topic mastery from your saved evaluations.
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          icon={Mic}
          onClick={() => navigate('/practice')}
          className="w-full sm:w-auto shrink-0"
        >
          Start Practice Interview
        </Button>
      </div>

      {isLoading && !analytics ? (
        <Card padding="lg">
          <div className="flex items-center gap-2.5 text-sm text-[#737373]">
            <Loader2 className="h-4 w-4 animate-spin text-[#47796D]" aria-hidden="true" />
            <span>Loading performance analytics...</span>
          </div>
        </Card>
      ) : error ? (
        <Card padding="lg" className="space-y-3">
          <div className="flex items-start gap-2.5 text-sm text-[#B42318]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <div>
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              onClick={() => setRetryToken((t) => t + 1)}
            >
              Retry
            </Button>
          </div>
        </Card>
      ) : totalEvaluatedAnswers === 0 ? (
        <Card padding="lg" className="flex flex-col items-center py-12 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-[8px] border border-[#E7E7E2] bg-[#F7F7F4] text-[#47796D]">
            <BarChart3 className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="text-base font-semibold text-[#252525]">
            Insufficient evaluated data yet
          </h3>
          <p className="mt-1 max-w-md text-xs text-[#737373] leading-relaxed">
            You currently have {totalCompleted} completed interview
            {totalCompleted === 1 ? '' : 's'} and {totalEvaluatedAnswers} evaluated answer
            {totalEvaluatedAnswers === 1 ? '' : 's'}. Complete and evaluate at least one practice answer to unlock score trends, subject performance, and topic mastery.
          </p>
          <Button
            variant="primary"
            size="sm"
            icon={Mic}
            onClick={() => navigate('/practice')}
            className="mt-4"
          >
            Start Practice Interview
          </Button>
        </Card>
      ) : (
        <>
          {/* Summary Bar */}
          <Card padding="none">
            <div className="grid grid-cols-1 divide-y divide-[#E7E7E2] sm:grid-cols-3 sm:divide-y-0 sm:divide-x">
              <div className="px-5 py-4">
                <p className="text-xs font-medium text-[#737373]">
                  Completed interviews
                </p>
                <p className="mt-1 text-2xl font-semibold text-[#252525] tabular-nums">
                  {totalCompleted}
                </p>
              </div>
              <div className="px-5 py-4">
                <p className="text-xs font-medium text-[#737373]">
                  Evaluated answers
                </p>
                <p className="mt-1 text-2xl font-semibold text-[#252525] tabular-nums">
                  {totalEvaluatedAnswers}
                </p>
              </div>
              <div className="px-5 py-4">
                <p className="text-xs font-medium text-[#737373]">
                  Topics practiced
                </p>
                <p className="mt-1 text-2xl font-semibold text-[#47796D] tabular-nums">
                  {topicMastery.length}
                </p>
              </div>
            </div>
          </Card>

          {/* Score Trends */}
          <Card padding="none">
            <div className="flex items-center justify-between gap-3 border-b border-[#E7E7E2] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-[#F7F7F4] text-[#47796D]">
                  <TrendingUp className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                    Score Trends
                  </h3>
                  <p className="text-xs text-[#737373]">
                    Chronological session averages across {scoreTrends.length} scored session
                    {scoreTrends.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
            </div>

            <div className="p-5">
              <ScoreTrendsChart points={scoreTrends} />
            </div>
          </Card>

          {/* Rubric Averages + Subject-wise Performance */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card padding="none">
              <div className="flex items-center gap-2.5 border-b border-[#E7E7E2] px-5 py-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-[#F7F7F4] text-[#47796D]">
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                    Rubric Averages
                  </h3>
                  <p className="text-xs text-[#737373]">
                    Mean scores across {totalEvaluatedAnswers} evaluated answer
                    {totalEvaluatedAnswers === 1 ? '' : 's'}
                  </p>
                </div>
              </div>

              {rubricAverages && (
                <div className="p-5 space-y-4">
                  {[
                    {
                      label: 'Technical Correctness',
                      value: rubricAverages.correctness,
                      max: 40,
                    },
                    {
                      label: 'Answer Completeness',
                      value: rubricAverages.completeness,
                      max: 30,
                    },
                    {
                      label: 'Conceptual Understanding',
                      value: rubricAverages.conceptual_understanding,
                      max: 20,
                    },
                    {
                      label: 'Answer Structure',
                      value: rubricAverages.answer_structure,
                      max: 10,
                    },
                  ].map((metric) => {
                    const percent = Math.round((metric.value / metric.max) * 100);
                    return (
                      <div key={metric.label} className="space-y-1.5">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-[#252525]">
                            {metric.label}
                          </span>
                          <span className="font-semibold text-[#252525] tabular-nums">
                            {metric.value.toFixed(1)} / {metric.max}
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
              )}
            </Card>

            <Card padding="none">
              <div className="flex items-center gap-2.5 border-b border-[#E7E7E2] px-5 py-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-[#F7F7F4] text-[#47796D]">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                    Subject-wise Performance
                  </h3>
                  <p className="text-xs text-[#737373]">
                    Average score grouped by subject
                  </p>
                </div>
              </div>

              <div className="p-5 space-y-4">
                {subjectPerformance.map((item) => {
                  const rounded = Math.round(item.average_score);
                  return (
                    <div key={item.subject} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <div>
                          <span className="font-medium text-[#252525]">
                            {item.subject}
                          </span>
                          <span className="ml-2 text-xs text-[#737373]">
                            ({item.evaluated_answers} answer
                            {item.evaluated_answers === 1 ? '' : 's'})
                          </span>
                        </div>
                        <span className="font-semibold text-[#252525] tabular-nums">
                          {rounded}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-[6px] bg-[#E7E7E2]">
                        <div
                          className="h-full rounded-[6px] bg-[#47796D]"
                          style={{ width: `${rounded}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          {/* Topic Mastery & Strong/Weak Indicators */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card padding="none" className="lg:col-span-2">
              <div className="flex items-center gap-2.5 border-b border-[#E7E7E2] px-5 py-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-[#F7F7F4] text-[#47796D]">
                  <Layers className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                    Topic Mastery
                  </h3>
                  <p className="text-xs text-[#737373]">
                    Scores grouped by question topic
                  </p>
                </div>
              </div>

              {topicMastery.length === 0 ? (
                <p className="p-5 text-xs text-[#737373]">
                  No topic-tagged answers evaluated yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#E7E7E2]">
                  {topicMastery.map((item) => (
                    <li
                      key={item.topic}
                      className="flex items-center justify-between gap-4 px-5 py-3.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#252525]">
                          {item.topic}
                        </p>
                        <p className="text-xs text-[#737373]">
                          {item.evaluated_answers} evaluated answer
                          {item.evaluated_answers === 1 ? '' : 's'}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <Badge variant={getTopicBadgeVariant(item.status)}>
                          {item.status}
                        </Badge>
                        <span className="w-10 text-right text-sm font-semibold text-[#252525] tabular-nums">
                          {Math.round(item.average_score)}%
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card padding="none" className="lg:col-span-1 flex flex-col">
              <div className="border-b border-[#E7E7E2] px-5 py-4">
                <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                  Strengths & Weak Topics
                </h3>
                <p className="mt-0.5 text-xs text-[#737373]">
                  Derived from your evaluated topic scores
                </p>
              </div>

              <div className="divide-y divide-[#E7E7E2] flex-1">
                <div className="p-5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#B54708]">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Needs Practice (&lt; 70%)</span>
                  </div>
                  {weakTopics.length === 0 ? (
                    <p className="text-xs text-[#737373]">
                      No weak topics identified yet.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-[#252525]">
                      {weakTopics.map((t) => (
                        <li key={t.topic} className="flex items-center justify-between">
                          <span>{t.topic}</span>
                          <span className="font-semibold text-[#B54708] tabular-nums">
                            {Math.round(t.average_score)}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#47796D]">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Strong Topics (&ge; 80%)</span>
                  </div>
                  {strongTopics.length === 0 ? (
                    <p className="text-xs text-[#737373]">
                      Score 80%+ on a topic to mark it as strong.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-[#252525]">
                      {strongTopics.map((t) => (
                        <li key={t.topic} className="flex items-center justify-between">
                          <span>{t.topic}</span>
                          <span className="font-semibold text-[#47796D] tabular-nums">
                            {Math.round(t.average_score)}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
