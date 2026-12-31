import React, { useState, useRef, useEffect, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { useT } from '../../i18n';
import { COUNTRY_ALIASES } from '../../utils/countries';
import styles from './SearchableSelect.module.scss';

interface Option {
  value: string;
  label: string;
  icon?: string;
}

interface SearchableSelectProps {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Id of the trigger button, so a `<label htmlFor>` can point at it. */
  id?: string;
  /** Name of the field when there is no visible label. Read before the value. */
  ariaLabel?: string;
  /** Id of the visible label. Read before the value. */
  ariaLabelledBy?: string;
  /** Marks the field as wrong (`aria-invalid`, red edge). */
  invalid?: boolean;
}

/** Without case or accents, so that "cote d'ivoire" finds "Côte d’Ivoire". */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase();

const SearchableSelect: React.FC<SearchableSelectProps> = ({
  options,
  value,
  onChange,
  placeholder,
  disabled = false,
  id,
  ariaLabel,
  ariaLabelledBy,
  invalid = false,
}) => {
  const t = useT();
  const triggerPlaceholder = placeholder ?? t('select.placeholder', 'Select...');
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const valueId = `${uid}-value`;
  const listId = `${uid}-list`;

  const selected = options.find((o) => o.value === value);

  const filtered = search
    ? options.filter((o) => [o.label, ...(COUNTRY_ALIASES[o.value] ?? [])].some((name) => plain(name).includes(plain(search))))
    : options;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  /** Close the list and hand focus back to the trigger (keyboard users stay in place). */
  const close = () => {
    setIsOpen(false);
    setSearch('');
    triggerRef.current?.focus();
  };

  const handleSelect = (optionValue: string) => {
    onChange(optionValue);
    close();
  };

  const optionButtons = (): HTMLButtonElement[] =>
    Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      // Only this list closes, not a dialog it may sit in.
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = optionButtons();
    if (buttons.length === 0) return;
    e.preventDefault();
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      buttons[Math.min(at + 1, buttons.length - 1)].focus();
    } else if (at <= 0) {
      inputRef.current?.focus();
    } else {
      buttons[at - 1].focus();
    }
  };

  // With a label, the field reads as "label, value"; without one, as its value.
  const labelledBy = ariaLabelledBy ? `${ariaLabelledBy} ${valueId}` : undefined;
  const label =
    !ariaLabelledBy && ariaLabel
      ? `${ariaLabel}, ${selected ? selected.label : triggerPlaceholder}`
      : undefined;

  return (
    <div className={styles.container} ref={containerRef}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={styles.trigger}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        aria-label={label}
        aria-labelledby={labelledBy}
        aria-invalid={invalid || undefined}
      >
        {selected ? (
          <span id={valueId} className={styles.value}>
            {selected.icon && `${selected.icon} `}
            {selected.label}
          </span>
        ) : (
          <span id={valueId} className={`${styles.value} ${styles.placeholder}`}>
            {triggerPlaceholder}
          </span>
        )}
        <ChevronDown size={16} aria-hidden className={styles.chevron} />
      </button>

      {isOpen && (
        // The key handler serves the search box and the options inside.
        <div className={styles.dropdown} onKeyDown={handleKeyDown}>
          <input
            ref={inputRef}
            className={styles.searchInput}
            type="text"
            placeholder={t('select.search', 'Search...')}
            aria-label={t('select.search', 'Search...')}
            aria-controls={listId}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              // Enter in the search box takes the only match.
              if (e.key === 'Enter' && filtered.length === 1) {
                e.preventDefault();
                handleSelect(filtered[0].value);
              }
            }}
          />
          <div
            className={styles.optionsList}
            ref={listRef}
            id={listId}
            role="listbox"
            aria-labelledby={ariaLabelledBy}
            aria-label={ariaLabelledBy ? undefined : ariaLabel ?? t('select.search', 'Search...')}
          >
            {filtered.map((o) => (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={o.value === value}
                tabIndex={-1}
                className={styles.option}
                onClick={() => handleSelect(o.value)}
              >
                {o.icon && (
                  <span className={styles.optionIcon} aria-hidden>
                    {o.icon}
                  </span>
                )}
                {o.label}
              </button>
            ))}
          </div>
          {/* Always there while the list is open, so that the words are announced when they come. */}
          <div role="status" className={filtered.length === 0 ? styles.noResults : undefined}>
            {filtered.length === 0 && t('select.noMatches', 'No matches')}
          </div>
        </div>
      )}
    </div>
  );
};

export default SearchableSelect;
