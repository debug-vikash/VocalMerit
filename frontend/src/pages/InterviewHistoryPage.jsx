import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mic,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Card, Input } from '../components/ui';
import { fetchSessions } from '../services/api';

const PAGE_SIZE = 5;

const DIFFICULTY_OPTIONS = ['All', 'Easy', 'Medium', 'Hard'];

const SORT_OPTIONS = [
  { value: 'date-desc', label: 'Newest first' },
  { value: 'date-asc', label: 'Oldest first' },
  { value: 'score-desc', label: 'Score: High to low' },
  { value: 'score-asc', label: 'Score: Low to high' },
];

function getStatusLabel(status) {
  return status === 'completed' ? 'Completed' : 'In Progress';
}

function getStatusVariant(status) {
  return status === 'completed' ? 'accent' : 'neutral';
}

function formatDate(isoString) {
  if (!isoString) return '—';
  return new Date(isoString).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function SelectControl({ id, label, value, onChange, children }) {
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        aria-label={label}
        value={value}
        onChange={onChange}
        className="h-9 w-full appearance-none rounded-[8px] border border-[#E7E7E2] bg-white pl-3 pr-8 text-[13px] text-[#252525] transition-colors hover:border-[#D5D5CE] focus:border-[#47796D] focus:outline-none focus:ring-2 focus:ring-[#47796D]/20 cursor-pointer"
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]"
        aria-hidden="true"
      />
    </div>
  );
}

/**
 * Interview History page connected to GET /api/sessions with filters, sorting, and pagination.
 */
export function InterviewHistoryPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const [sessions, setSessions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryToken, setRetryToken] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [streamFilter, setStreamFilter] = useState('All');
  const [difficultyFilter, setDifficultyFilter] = useState('All');
  const [sortBy, setSortBy] = useState('date-desc');
  const [currentPage, setCurrentPage] = useState(1);

  const loadHistory = useCallback((signal) => {
    setIsLoading(true);
    setError('');

    fetchSessions({ limit: 100, offset: 0, signal })
      .then((data) => {
        if (signal?.aborted) return;
        setSessions(Array.isArray(data?.sessions) ? data.sessions : []);
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setError(err?.message || 'Unable to load interview history.');
      })
      .finally(() => {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadHistory(controller.signal);
    return () => controller.abort();
  }, [loadHistory, location.key, retryToken]);

  const normalizedSessions = useMemo(
    () =>
      sessions.map((s) => {
        const subjectText =
          s.subjects?.length > 0 ? s.subjects.join(', ') : s.stream;
        return {
          ...s,
          title: `${s.category} — ${subjectText}`,
          subjectText,
          dateLabel: formatDate(s.completed_at || s.created_at),
          dateSort: s.completed_at || s.created_at || '',
        };
      }),
    [sessions]
  );

  const streamOptions = useMemo(() => {
    const unique = Array.from(
      new Set(normalizedSessions.map((item) => item.stream).filter(Boolean))
    );
    return ['All', ...unique];
  }, [normalizedSessions]);

  const filteredSessions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = normalizedSessions.filter((session) => {
      const matchesQuery =
        !query ||
        session.title.toLowerCase().includes(query) ||
        session.stream.toLowerCase().includes(query) ||
        session.subjectText.toLowerCase().includes(query);

      const matchesStream =
        streamFilter === 'All' || session.stream === streamFilter;

      const matchesDifficulty =
        difficultyFilter === 'All' || session.difficulty === difficultyFilter;

      return matchesQuery && matchesStream && matchesDifficulty;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'date-asc') return a.dateSort.localeCompare(b.dateSort);
      if (sortBy === 'date-desc') return b.dateSort.localeCompare(a.dateSort);
      const scoreA = a.average_score ?? -1;
      const scoreB = b.average_score ?? -1;
      if (sortBy === 'score-desc') return scoreB - scoreA;
      if (sortBy === 'score-asc') return scoreA - scoreB;
      return 0;
    });
  }, [normalizedSessions, searchQuery, streamFilter, difficultyFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredSessions.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const paginatedSessions = filteredSessions.slice(
    startIndex,
    startIndex + PAGE_SIZE
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    streamFilter !== 'All' ||
    difficultyFilter !== 'All';

  const resetFilters = () => {
    setSearchQuery('');
    setStreamFilter('All');
    setDifficultyFilter('All');
    setSortBy('date-desc');
    setCurrentPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-[#252525] tracking-[-0.02em]">
            Interview History
          </h2>
          <p className="text-sm text-[#737373]">
            Review your saved practice sessions, scores, and detailed evaluation reports.
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          icon={Mic}
          onClick={() => navigate('/practice')}
          className="w-full sm:w-auto shrink-0"
        >
          Start Interview
        </Button>
      </div>

      {/* Filters & Search Bar */}
      <Card padding="sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="sm:col-span-2 lg:col-span-5">
            <Input
              icon={Search}
              placeholder="Search by category, stream, or subject..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Search interview history"
            />
          </div>

          <div className="lg:col-span-2">
            <SelectControl
              id="stream-filter"
              label="Filter by stream"
              value={streamFilter}
              onChange={(e) => {
                setStreamFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              {streamOptions.map((stream) => (
                <option key={stream} value={stream}>
                  {stream === 'All' ? 'All streams' : stream}
                </option>
              ))}
            </SelectControl>
          </div>

          <div className="lg:col-span-2">
            <SelectControl
              id="difficulty-filter"
              label="Filter by difficulty"
              value={difficultyFilter}
              onChange={(e) => {
                setDifficultyFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              {DIFFICULTY_OPTIONS.map((level) => (
                <option key={level} value={level}>
                  {level === 'All' ? 'All difficulties' : level}
                </option>
              ))}
            </SelectControl>
          </div>

          <div className="lg:col-span-3">
            <SelectControl
              id="sort-history"
              label="Sort sessions"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setCurrentPage(1);
              }}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </SelectControl>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <Card padding="lg">
          <div className="flex items-center gap-2.5 text-sm text-[#737373]">
            <Loader2 className="h-4 w-4 animate-spin text-[#47796D]" aria-hidden="true" />
            <span>Loading your interview sessions...</span>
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
      ) : normalizedSessions.length === 0 ? (
        <Card padding="lg" className="flex flex-col items-center py-12 text-center">
          <p className="text-sm font-medium text-[#252525]">
            No interview sessions yet
          </p>
          <p className="mt-1 max-w-sm text-xs text-[#737373]">
            Complete a practice interview to save your transcripts and AI evaluations here.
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
      ) : filteredSessions.length === 0 ? (
        <Card padding="lg" className="flex flex-col items-center py-12 text-center">
          <p className="text-sm font-medium text-[#252525]">
            No matching interview sessions
          </p>
          <p className="mt-1 max-w-sm text-xs text-[#737373]">
            No sessions match your current search or filter criteria.
          </p>
          {hasActiveFilters && (
            <Button
              variant="secondary"
              size="sm"
              onClick={resetFilters}
              className="mt-4"
            >
              Reset filters
            </Button>
          )}
        </Card>
      ) : (
        <Card padding="none">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E7E7E2] text-xs font-medium text-[#737373]">
                  <th className="px-5 py-3 font-medium">Session & Subject</th>
                  <th className="px-3 py-3 font-medium">Date</th>
                  <th className="px-3 py-3 font-medium">Difficulty</th>
                  <th className="px-3 py-3 font-medium">Answered</th>
                  <th className="px-3 py-3 font-medium">Score</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E7E2]">
                {paginatedSessions.map((session) => (
                  <tr
                    key={session.id}
                    className="hover:bg-[#F7F7F4]/60 transition-colors"
                  >
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-[#252525]">
                        {session.title}
                      </p>
                      <p className="text-xs text-[#737373] mt-0.5">
                        {session.stream} · {session.mode}
                      </p>
                    </td>
                    <td className="px-3 py-3.5 text-[13px] text-[#737373] whitespace-nowrap">
                      {session.dateLabel}
                    </td>
                    <td className="px-3 py-3.5">
                      <Badge variant="neutral">{session.difficulty}</Badge>
                    </td>
                    <td className="px-3 py-3.5 text-[13px] text-[#737373] tabular-nums whitespace-nowrap">
                      {session.answered_count} / {session.total_questions}
                    </td>
                    <td className="px-3 py-3.5 font-semibold text-[#252525] tabular-nums whitespace-nowrap">
                      {session.average_score !== null &&
                      session.average_score !== undefined
                        ? `${Math.round(session.average_score)}%`
                        : '—'}
                    </td>
                    <td className="px-3 py-3.5 whitespace-nowrap">
                      <Badge variant={getStatusVariant(session.status)}>
                        {getStatusLabel(session.status)}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => navigate(`/results/${session.id}`)}
                      >
                        View Report
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <ul className="divide-y divide-[#E7E7E2] md:hidden">
            {paginatedSessions.map((session) => (
              <li key={session.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-sm text-[#252525] leading-snug">
                      {session.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#737373]">
                      {session.stream} · {session.dateLabel}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-[#252525] tabular-nums shrink-0">
                    {session.average_score !== null &&
                    session.average_score !== undefined
                      ? `${Math.round(session.average_score)}%`
                      : '—'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="neutral">{session.difficulty}</Badge>
                    <Badge variant={getStatusVariant(session.status)}>
                      {getStatusLabel(session.status)}
                    </Badge>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate(`/results/${session.id}`)}
                  >
                    View Report
                  </Button>
                </div>
              </li>
            ))}
          </ul>

          {/* Pagination Footer */}
          {filteredSessions.length > PAGE_SIZE && (
            <div className="flex flex-col gap-3 border-t border-[#E7E7E2] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between text-xs text-[#737373]">
              <span>
                Showing{' '}
                <span className="font-medium text-[#252525]">
                  {startIndex + 1}–
                  {Math.min(startIndex + PAGE_SIZE, filteredSessions.length)}
                </span>{' '}
                of{' '}
                <span className="font-medium text-[#252525]">
                  {filteredSessions.length}
                </span>{' '}
                sessions
              </span>

              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={ChevronLeft}
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  Previous
                </Button>
                <span className="px-2 font-medium text-[#252525] tabular-nums">
                  {safePage} / {totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  aria-label="Next page"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4 ml-1" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
