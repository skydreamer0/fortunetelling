/** Report page: title block, sticky chapter index and the chapters. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { calendarLabel, conventionLabel, placeLabel, timeLabel } from '../../model/birthInput';
import { birthLabel, notices } from '../../model/selectors';
import { sourceEvidence } from '../../model/sourceEvidence';
import { ReportEvidenceContext } from '../ui/primitives';
import type { Report } from '../../model/types';
import { Annual } from './Annual';
import { AskAi } from './AskAi';
import { ChartCandidates } from './ChartCandidates';
import { Charts } from './Charts';
import { Domains } from './Domains';
import { Guidance } from './Guidance';
import { LifeEvents } from './LifeEvents';
import { Method } from './Method';
import { Overview } from './Overview';
import { Periods } from './Periods';
import { Scenarios } from './Scenarios';
import { Timeline } from './Timeline';

export const CHAPTERS = [
  { id: 'ch-overview', index: '壹', label: '命格' },
  { id: 'ch-year', index: '貳', label: '本年' },
  { id: 'ch-timeline', index: '參', label: '時序' },
  { id: 'ch-events', index: '驗', label: '事件' },
  { id: 'ch-ask', index: '問', label: 'AI' },
  { id: 'ch-domains', index: '肆', label: '領域' },
  { id: 'ch-charts', index: '伍', label: '命盤' },
  { id: 'ch-periods', index: '陸', label: '運程' },
  { id: 'ch-scenarios', index: '柒', label: '情境' },
  { id: 'ch-guidance', index: '捌', label: '建議' },
  { id: 'ch-method', index: '附', label: '方法' },
] as const;

/** A short final chapter cannot always reach the upper-third reading line. */
export function chapterAtReadingPosition(readingChapter: string, viewportBottom: number, documentBottom: number): string {
  return viewportBottom >= documentBottom - 1 ? CHAPTERS[CHAPTERS.length - 1].id : readingChapter;
}

export function chapterAtReadingLine(chapters: readonly { id: string; top: number }[], readingLine: number): string {
  let current: string = CHAPTERS[0].id;
  for (const chapter of chapters) if (chapter.top <= readingLine) current = chapter.id;
  return current;
}

/** Track the reading line, with an explicit page-end boundary for short final chapters. */
function useActiveChapter(): string {
  const [active, setActive] = useState<string>(CHAPTERS[0].id);
  useEffect(() => {
    let frame: number | undefined;
    const update = () => {
      frame = undefined;
      // Read current geometry rather than retaining an earlier observer entry:
      // leaving the final chapter must restore the chapter at the reading line.
      const chapters = Array.from(document.querySelectorAll<HTMLElement>('[data-chapter]'),
        node => ({ id: node.id, top: node.getBoundingClientRect().top }));
      setActive(chapterAtReadingPosition(
        chapterAtReadingLine(chapters, window.innerHeight * 0.3),
        window.scrollY + window.innerHeight, document.documentElement.scrollHeight,
      ));
    };
    const schedule = () => { frame ??= window.requestAnimationFrame(update); };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);
  return active;
}

export function ReportView({ report, onBack }: { report: Report; onBack: () => void }) {
  const active = useActiveChapter();
  const evidence = useMemo(() => sourceEvidence(report), [report]);
  const navRef = useRef<HTMLElement>(null);
  const { date, time } = birthLabel(report.input);
  const { unavailable, warnings, timeZone: historicalZone } = notices(report);
  const timeZone = [historicalZone, report.timeNotice].filter(Boolean).join('；');
  const { intake } = report;
  const place = placeLabel(intake ?? report.input);

  // Keep the active chapter visible in the horizontally scrolling mobile index.
  useEffect(() => {
    const link = navRef.current?.querySelector<HTMLElement>(`[href="#${active}"]`);
    const nav = navRef.current;
    if (link && nav && nav.scrollWidth > nav.clientWidth) {
      nav.scrollTo({ left: link.offsetLeft - nav.clientWidth / 2 + link.clientWidth / 2, behavior: 'smooth' });
    }
  }, [active]);

  return (
    <ReportEvidenceContext.Provider value={evidence}>
    <article className="report">
      <header className="report__head">
        <div className="report__actions">
          <button type="button" className="button button--quiet" onClick={onBack}>← 重新輸入</button>
          <button type="button" className="button button--quiet" onClick={() => window.print()}>列印／存成 PDF</button>
        </div>
        <p className="eyebrow">命書</p>
        <h1 className="report__title">{report.input.name || `${report.input.gender === 'female' ? '女' : '男'}命`}</h1>
        <p className="report__meta">
          <span>{intake ? calendarLabel(intake) : `國曆 ${date}`}</span>
          <span>{intake ? timeLabel(intake) : time}</span>
          <span>{report.input.gender === 'female' ? '女' : '男'}</span>
          {place && <span>{place}</span>}
          {intake?.timeKnown && <span>{conventionLabel(intake)}</span>}
          <span>基準日 {report.asOf}</span>
        </p>
      </header>

      <nav className="chapters" aria-label="報告章節" ref={navRef}>
        <ol>
          {CHAPTERS.map(chapter => (
            <li key={chapter.id}>
              <a href={`#${chapter.id}`} aria-current={active === chapter.id ? 'location' : undefined}>
                <span className="chapters__index">{chapter.index}</span>{chapter.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {(unavailable.length > 0 || warnings.length > 0 || timeZone) && (
        <aside className="notice" role="note">
          {unavailable.length > 0 && <p><strong>計算範圍</strong>{unavailable.join(' ')}</p>}
          {timeZone && <p><strong>出生時區</strong>{timeZone}</p>}
          {warnings.length > 0 && <p><strong>引擎提示</strong>{warnings.join('；')}</p>}
        </aside>
      )}

      <ChartCandidates key={report.calculation?.snapshotId ?? report.generatedAt} report={report} />
      <Overview report={report} />
      <Annual report={report} />
      <Timeline report={report} />
      <LifeEvents report={report} />
      <AskAi report={report} />
      <Domains report={report} />
      <Charts report={report} />
      <Periods report={report} />
      <Scenarios report={report} />
      <Guidance report={report} />
      <Method report={report} />
    </article>
    </ReportEvidenceContext.Provider>
  );
}
