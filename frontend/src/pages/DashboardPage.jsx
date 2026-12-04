import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  CheckCircle2,
  Loader2,
  Mic,
  RefreshCw,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Card } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { fetchDashboardAnalytics } from '../services/api';

function formatSessionDate(isoDate) {
  if (!isoDate) return '—';
  return new Date(isoDate).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getSubjectVariant(status) {
  if (status === 'Strong') return 'accent';
  if (status === 'Good') return 'neutral';
  return 'warning';
}

/**
 * Student interview preparation dashboard backed by real database analytics.
 */
export function DashboardPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const firstName = (user?.full_name || 'Student').split(' ')[0];

  const [analytics, setAnalytics] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryToken, setRetryToken] = useState(0);

  const loadDashboard = useCallback((signal) => {
    setIsLoading(true);
    setError('');

    fetchDashboardAnalytics({ signal })
      .then((data) => {
        if (signal?.aborted) return;
        setAnalytics(data);
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setError(err?.message || 'Unable to load dashboard analytics.');
      })
      .finally(() => {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard, location.key, retryToken]);

  const totalCompleted = analytics?.total_completed_interviews ?? 0;
  const totalInProgress = analytics?.total_in_progress_interviews ?? 0;
  const completedThisWeek = analytics?.completed_this_week ?? 0;
  const averageScore = analytics?.average_score;
  const bestScore = analytics?.best_score;
  const recentSessions = analytics?.recent_sessions || [];
  const subjectSummary = analytics?.subject_summary || [];

  const stats = [
    {
      id: 'total-interviews',
      label: 'Total interviews',
      value: String(totalCompleted),
      detail:
        totalInProgress > 0
          ? `${completedThisWeek} this week · ${totalInProgress} in progress`
          : `${completedThisWeek} completed this week`,
      icon: CheckCircle2,
    },
    {
      id: 'average-score',
      label: 'Average score',
      value:
        averageScore !== null && averageScore !== undefined
          ? `${Math.round(averageScore)}%`
          : '—',
      detail:
        averageScore !== null && averageScore !== undefined
          ? 'Across evaluated sessions'
          : 'No evaluated sessions yet',
      icon: BarChart3,
    },
    {
      id: 'best-score',
      label: 'Best score',
      value:
        bestScore !== null && bestScore !== undefined
          ? `${Math.round(bestScore)}%`
          : '—',
      detail:
        bestScore !== null && bestScore !== undefined
          ? 'Highest evaluated session'
          : 'Complete an interview to unlock',
      icon: Award,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome heading */}
      <section aria-label="Greeting" className="space-y-1">
        <h2 className="text-xl sm:text-2xl font-semibold text-[#252525] tracking-[-0.02em]">
          Welcome back, {firstName}
        </h2>
        <p className="text-sm text-[#737373]">
          Prepare with targeted technical questions, voice recording, and structured AI feedback.
        </p>
      </section>

      {/* Start Practice Interview CTA */}
      <Card
        padding="md"
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-[#D3E3DC] bg-white"
      >
        <div className="flex items-start gap-3.5">
          <div className="hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-[#E8F0EC] text-[#47796D]">
            <Mic className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
              Start a practice interview
            </h3>
            <p className="text-sm text-[#737373]">
              Choose your stream, subjects, and difficulty to begin a voice or text session.
            </p>
          </div>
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
      </Card>

      {isLoading && !analytics ? (
        <Card padding="lg">
          <div className="flex items-center gap-2.5 text-sm text-[#737373]">
            <Loader2 className="h-4 w-4 animate-spin text-[#47796D]" aria-hidden="true" />
            <span>Loading your interview analytics...</span>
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
      ) : (
        <>
          {/* 3 key statistics: Total Interviews, Average Score, Best Score */}
          <Card padding="none">
            <div className="grid grid-cols-1 divide-y divide-[#E7E7E2] sm:grid-cols-3 sm:divide-y-0 sm:divide-x">
              {stats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.id} className="px-5 py-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[13px] font-medium text-[#737373]">
                        {stat.label}
                      </p>
                      <span className="flex h-7 w-7 items-center justify-center rounded-[6px] bg-[#F7F7F4] text-[#47796D]">
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                    <div>
                      <p className="text-2xl font-semibold text-[#252525] tracking-[-0.02em] tabular-nums">
                        {stat.value}
                      </p>
                      <p className="mt-0.5 text-xs text-[#737373]">{stat.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Recent Interviews + Subject Preparation */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card padding="none" className="lg:col-span-2 flex flex-col">
              <div className="flex items-center justify-between border-b border-[#E7E7E2] px-5 py-4">
                <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                  Recent interviews
                </h3>
                <Link
                  to="/history"
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-[#47796D] hover:text-[#3B665C] transition-colors"
                >
                  <span>View all</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              {recentSessions.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
                  <p className="text-sm font-medium text-[#252525]">
                    No interviews recorded yet
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-[#737373] leading-relaxed">
                    Start your first practice interview to see your transcripts, scores, and feedback reports here.
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={Mic}
                    onClick={() => navigate('/practice')}
                    className="mt-4"
                  >
                    Start Practice Interview
                  </Button>
                </div>
              ) : (
                <ul className="divide-y divide-[#E7E7E2] flex-1">
                  {recentSessions.map((session) => {
                    const title =
                      session.subjects?.length > 0
                        ? `${session.category} — ${session.subjects.join(', ')}`
                        : `${session.category} — ${session.stream}`;
                    return (
                      <li
                        key={session.id}
                        className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-medium text-[#252525]">
                              {title}
                            </p>
                            {session.status !== 'completed' && (
                              <Badge variant="neutral">In Progress</Badge>
                            )}
                          </div>
                          <p className="text-xs text-[#737373]">
                            {formatSessionDate(session.completed_at || session.created_at)} ·{' '}
                            {session.answered_count}/{session.total_questions} answered ·{' '}
                            {session.difficulty}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-3 sm:justify-end shrink-0">
                          <span className="text-sm font-semibold text-[#252525] tabular-nums">
                            {session.average_score !== null &&
                            session.average_score !== undefined
                              ? `${Math.round(session.average_score)}%`
                              : 'Pending'}
                          </span>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => navigate(`/results/${session.id}`)}
                          >
                            View Report
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card padding="none" className="lg:col-span-1 flex flex-col">
              <div className="border-b border-[#E7E7E2] px-5 py-4">
                <h3 className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]">
                  Subject preparation
                </h3>
                <p className="mt-0.5 text-xs text-[#737373]">
                  Based on your evaluated responses
                </p>
              </div>

              {subjectSummary.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
                  <p className="text-sm font-medium text-[#252525]">
                    No evaluated subjects yet
                  </p>
                  <p className="mt-1 text-xs text-[#737373] leading-relaxed">
                    Subject strengths and improvement areas will appear here after you complete an evaluated session.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#E7E7E2] flex-1">
                  {subjectSummary.slice(0, 5).map((item) => (
                    <li key={item.subject} className="px-5 py-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[#252525]">
                          {item.subject}
                        </span>
                        <Badge variant={getSubjectVariant(item.status)}>
                          {item.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-[#737373] tabular-nums">
                        Average {Math.round(item.average_score)}% across{' '}
                        {item.evaluated_answers} evaluated answer
                        {item.evaluated_answers === 1 ? '' : 's'}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              <div className="border-t border-[#E7E7E2] px-5 py-3">
                <Link
                  to="/performance"
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-[#47796D] hover:text-[#3B665C] transition-colors"
                >
                  <span>View full performance</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
