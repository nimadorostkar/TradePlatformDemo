import { ArrowLeft, BookOpen, Clock } from 'lucide-react';
import { LESSONS, LEVEL_LABEL, type Lesson, type LessonLevel } from '../content/education';
import { LESSONS_FA } from '../content/education.fa';
import { LESSONS_AR } from '../content/education.ar';
import { Card, Notice, PageHeader, Segmented } from '../components/ui';
import { navigate, useQueryState, useSearchParam } from '../router';
import { t, useLocale, type Locale } from '../i18n';

const LEVELS = ['all', 'beginner', 'intermediate', 'platform'] as const;
type LevelFilter = (typeof LEVELS)[number];

/** The lessons in each language: the same ids, levels and reading times. */
const LESSONS_BY_LOCALE: Record<Locale, readonly Lesson[]> = {
  en: LESSONS,
  fa: LESSONS_FA,
  ar: LESSONS_AR,
};

/** Short lessons on trading basics, risk and the platform. */
export default function EducationPage() {
  const lessons = LESSONS_BY_LOCALE[useLocale()];
  const lessonId = useSearchParam('lesson');
  const lesson = lessons.find((l) => l.id === lessonId);
  const [level, setLevel] = useQueryState<LevelFilter>('level', LEVELS, 'all');

  if (lesson) {
    return (
      <article className="mx-auto max-w-3xl">
        <button
          type="button"
          onClick={() => navigate(window.location.pathname)}
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
          {t('All lessons')}
        </button>
        <div className="mb-1 text-xs text-text-muted">
          {t(LEVEL_LABEL[lesson.level])} · {t('{n} min read', { n: lesson.minutes })}
        </div>
        <h1 className="mb-2 text-2xl font-semibold tracking-tight">{lesson.title}</h1>
        <p className="mb-6 text-text-secondary">{lesson.summary}</p>
        <div className="space-y-6">
          {lesson.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="mb-2 text-lg font-semibold">{section.heading}</h2>
              <div className="space-y-3 text-[15px] leading-relaxed">
                {section.paragraphs.map((p) => (
                  <p key={p.slice(0, 40)}>{p}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
        <Notice tone="info" className="mt-8">
          {t(
            'Educational material only, not investment advice. Trading leveraged products carries a high risk of losing money.',
          )}
        </Notice>
      </article>
    );
  }

  const shown = lessons.filter((l) => level === 'all' || l.level === level);
  return (
    <>
      <PageHeader
        title="Education"
        description="Short lessons on how trading works, managing risk and using the platform."
      />
      <div className="mb-5">
        <Segmented
          label="Level"
          value={level}
          onChange={setLevel}
          options={LEVELS.map((value) => ({
            value,
            label: value === 'all' ? 'All' : LEVEL_LABEL[value as LessonLevel],
          }))}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((l) => (
          <Card key={l.id} as="article" className="flex flex-col p-5">
            <div className="mb-2 flex items-center gap-2 text-xs text-text-muted">
              <BookOpen className="h-3.5 w-3.5" aria-hidden />
              {t(LEVEL_LABEL[l.level])}
              <span className="ms-auto inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden />
                {t('{n} min', { n: l.minutes })}
              </span>
            </div>
            <h2 className="mb-1 font-semibold">{l.title}</h2>
            <p className="mb-4 flex-1 text-sm text-text-secondary">{l.summary}</p>
            <a
              href={`?lesson=${l.id}`}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                event.preventDefault();
                navigate(window.location.pathname, { search: `?lesson=${l.id}` });
              }}
              className="text-sm font-medium text-[var(--brand-text)] hover:underline"
            >
              {t('Read lesson')}
            </a>
          </Card>
        ))}
      </div>
    </>
  );
}
