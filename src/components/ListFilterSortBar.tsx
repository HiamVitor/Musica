import { ArrowUpDown, Search, X } from 'lucide-react';
import { TRACK_LIST_SORT_OPTIONS, type TrackListSort } from '../utils/trackFilterSort.ts';

interface ListFilterSortBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  sortBy: TrackListSort;
  onSortChange: (value: TrackListSort) => void;
  placeholder?: string;
  totalCount?: number;
  visibleCount?: number;
  includeDefaultOption?: boolean;
  defaultLabel?: string;
  compact?: boolean;
}

export function ListFilterSortBar({
  query,
  onQueryChange,
  sortBy,
  onSortChange,
  placeholder = 'Pesquisar por música, artista ou gênero...',
  totalCount,
  visibleCount,
  includeDefaultOption = false,
  defaultLabel = 'Ordem original',
  compact = false,
}: ListFilterSortBarProps) {
  const showCounts =
    typeof totalCount === 'number' &&
    typeof visibleCount === 'number' &&
    query.trim().length > 0;

  return (
    <div className={`flex flex-col gap-2 sm:flex-row sm:items-center ${compact ? '' : 'w-full'}`}>
      <div className="relative flex-1 min-w-0">
        <Search
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-[#6B7280] ${
            compact ? 'left-2.5 h-3.5 w-3.5' : 'left-3 h-4 w-4'
          }`}
        />
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className={`w-full rounded-lg border border-white/[0.1] bg-[#050505] text-white placeholder-[#6B7280] transition-colors focus:border-[#3B82F6] focus:outline-none ${
            compact ? 'py-1.5 pr-7 pl-8 text-xs' : 'py-2 pr-8 pl-9 text-[15px] sm:text-sm'
          }`}
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            aria-label="Limpar pesquisa"
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#6B7280] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {showCounts && (
          <span className="font-mono text-[11px] text-[#9CA3AF] tabular-nums whitespace-nowrap">
            {visibleCount}/{totalCount}
          </span>
        )}
        <div className="relative flex items-center flex-1 sm:flex-initial">
          <ArrowUpDown
            className={`pointer-events-none absolute left-2.5 text-[#60A5FA] ${
              compact ? 'h-3 w-3' : 'h-3.5 w-3.5'
            }`}
          />
          <select
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as TrackListSort)}
            aria-label="Ordenar músicas"
            className={`w-full sm:w-auto rounded-lg border border-white/[0.1] bg-[#050505] font-medium text-white focus:border-[#3B82F6] focus:outline-none ${
              compact ? 'py-1.5 pr-2.5 pl-7 text-[11px]' : 'py-2 pr-3 pl-8 text-xs'
            }`}
          >
            {includeDefaultOption && <option value="default">{defaultLabel}</option>}
            {TRACK_LIST_SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
