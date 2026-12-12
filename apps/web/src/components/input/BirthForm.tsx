/** Shared intake for one person and each side of a compatibility comparison. */
import { useEffect, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { DEFAULT_CITY_ID } from '../../lib/cities';
import { loadCore, lunarToSolarDate, parseIsoDate, solarToLunarDate } from '../../lib/calendar';
import { formToInput, initialState, pickAccuracy, pickClock, pickSlot, type BirthFormState } from '../../model/birthInput';
import type { BirthInput, TimeAccuracy } from '../../model/types';
import { CityPicker, Field, Segmented, ShichenPicker, SHICHEN, TIME_ACCURACY_OPTIONS } from './fields';

export { formToInput, type BirthFormState } from '../../model/birthInput';

export const EXAMPLE_INPUT: BirthInput = {
  name: 'Wang Xiaoming', year: 1991, month: 10, day: 5, hour: 14, minute: 0,
  timeKnown: true, gender: 'female', calendarType: 'solar', cityId: DEFAULT_CITY_ID, timeAccuracy: 'approx1h',
};

const ACCURACY_HINTS: Record<TimeAccuracy, string> = {
  exact: '依出生紀錄上的時刻排盤。',
  approx15m: '以填寫時刻前後 15 分鐘檢查交界。',
  approx1h: '只知時辰：以時辰中點前後 1 小時檢查候選盤。',
  unknown: '時間未知，不推定出生時刻。',
};

/** Explicitly choosing clock accuracy requires entering a clock. Clearing one restores slot mode. */
export function submittedInput(state: BirthFormState): BirthInput {
  if (!state.clock && (state.accuracy === 'exact' || state.accuracy === 'approx15m')) {
    throw new Error('請填寫出生時刻，或改選「約1小時」或「不知道」。');
  }
  if (state.accuracy === 'approx1h' && !state.time.timeKnown) throw new Error('請選擇出生時辰。');
  return formToInput(state);
}

interface BirthFieldsProps {
  id: 'f' | 'c-a' | 'c-b';
  state: BirthFormState;
  update: Dispatch<SetStateAction<BirthFormState>>;
  setError: (message: string) => void;
}

export function BirthFields({ id, state, update, setError }: BirthFieldsProps) {
  const { name, gender, calendar, solarDate, lunar, time, clock, accuracy, cityId } = state;
  const compact = id !== 'f';
  const pending = accuracy !== 'unknown' && !time.timeKnown;
  const radioName = (group: string) => compact ? `${id}-${group}` : group;
  function set(patch: Partial<BirthFormState>) {
    setError('');
    update(previous => ({ ...previous, ...patch }));
  }

  // Some old queries recorded lunar mode but only the converted date.
  useEffect(() => {
    if (calendar !== 'lunar' || lunar) return;
    let cancelled = false;
    loadCore().then(() => {
      if (cancelled) return;
      const converted = solarToLunarDate(parseIsoDate(solarDate));
      update(previous => ({ ...previous, lunar: converted }));
    }).catch(caught => { if (!cancelled) setError((caught as Error).message); });
    return () => { cancelled = true; };
  }, [calendar, lunar, solarDate, setError, update]);

  async function switchCalendar(next: 'solar' | 'lunar') {
    if (next === calendar) return;
    try {
      await loadCore();
      if (next === 'lunar') set({ calendar: next, lunar: solarToLunarDate(parseIsoDate(solarDate)) });
      else if (lunar) set({ calendar: next, solarDate: lunarToSolarDate(lunar).iso });
    } catch (caught) {
      setError((caught as Error).message);
    }
  }

  const lunarField = (key: 'year' | 'month' | 'day', value: number) =>
    lunar && set({ lunar: { ...lunar, [key]: value } });

  return (
    <>
      <Field label={compact ? '姓名／暱稱' : '姓名'} htmlFor={`${id}-name`}
        hint={!compact && '選填。輸入英文拼音時會另外計算表達數、靈魂數與人格數。'}>
        <input id={`${id}-name`} className="input" value={name} onChange={event => set({ name: event.target.value })}
          placeholder={compact ? (id === 'c-a' ? '例如：自己' : '例如：對方') : '例如：王小明／Wang Xiaoming'}
          autoComplete={compact ? 'off' : 'name'} maxLength={120} />
      </Field>

      <Segmented legend="性別" name={radioName('gender')} value={gender} onChange={gender => set({ gender })}
        options={[{ value: 'male', label: '男' }, { value: 'female', label: '女' }]} />

      <div className="ledger__date">
        <Segmented legend="曆法" name={radioName('calendar')} value={calendar} onChange={switchCalendar}
          options={[{ value: 'solar', label: '國曆' }, { value: 'lunar', label: '農曆' }]} />
        {calendar === 'solar' || !lunar ? (
          <Field label="出生日期" htmlFor={`${id}-date`}>
            <input id={`${id}-date`} className="input input--date" type="date" min="1900-01-01" max="2100-12-31"
              value={solarDate} onChange={event => set({ solarDate: event.target.value })} required />
          </Field>
        ) : (
          <fieldset className="lunar">
            <legend className="field__label">農曆生日</legend>
            <div className="lunar__row">
              <label className="lunar__part">
                <input className="input" type="number" min={1900} max={2100} value={lunar.year}
                  onChange={event => lunarField('year', Number.parseInt(event.target.value, 10))} aria-label="農曆年" />
                <span>年</span>
              </label>
              <label className="lunar__part">
                <select className="input" value={lunar.month} onChange={event => lunarField('month', Number(event.target.value))} aria-label="農曆月">
                  {Array.from({ length: 12 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
                </select>
                <span>月</span>
              </label>
              <label className="lunar__part">
                <select className="input" value={lunar.day} onChange={event => lunarField('day', Number(event.target.value))} aria-label="農曆日">
                  {Array.from({ length: 30 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
                </select>
                <span>日</span>
              </label>
            </div>
            <label className="check">
              <input type="checkbox" checked={lunar.isLeap} onChange={event => set({ lunar: { ...lunar, isLeap: event.target.checked } })} />
              <span>閏月</span>
            </label>
          </fieldset>
        )}
      </div>

      {compact ? (
        <Field label="出生時辰" htmlFor={`${id}-hour`}>
          <select id={`${id}-hour`} className="input" value={time.timeKnown ? time.hour : ''}
            onChange={event => set(pickSlot({ hour: event.target.value ? Number(event.target.value) : time.hour, timeKnown: event.target.value !== '' }))}>
            {SHICHEN.map(item => <option key={item.hour} value={item.hour}>{item.name}時　{item.range}</option>)}
            <option value="">{pending ? '請選擇時辰' : '不確定出生時辰'}</option>
          </select>
        </Field>
      ) : (
        <ShichenPicker name="shichen" pending={pending} hour={time.hour} timeKnown={time.timeKnown} onChange={next => set(pickSlot(next))} />
      )}

      <div className="ledger__time">
        <Field label="出生時刻（選填）" htmlFor={`${id}-clock`}
          hint={!compact && '知道幾點幾分時填寫；只知道時辰可以留空。'}>
          <input id={`${id}-clock`} className="input input--date" type="time" value={clock}
            onChange={event => set(pickClock(state, event.target.value))} disabled={accuracy === 'unknown'} />
        </Field>
        <div className="field">
          <Segmented legend="時間精確度" name={radioName('time-accuracy')} value={accuracy}
            onChange={next => set(pickAccuracy(state, next))} options={TIME_ACCURACY_OPTIONS} />
          <p className="field__hint" aria-live="polite">{accuracy === 'approx1h' && !time.timeKnown
            ? '請選擇出生時辰，或直接填寫時刻。'
            : clock && accuracy === 'approx1h' ? '按原紀錄的時刻前後 1 小時檢查候選盤。' : ACCURACY_HINTS[accuracy]}</p>
        </div>
      </div>

      <CityPicker id={`${id}-city`} value={cityId} saved={state.birthplace}
        onChange={cityId => set({ cityId, birthplace: undefined })} />
    </>
  );
}

interface BirthFormProps {
  initial: BirthInput | null;
  onSubmit: (input: BirthInput) => void;
  onExample: () => void;
}

export function BirthForm({ initial, onSubmit, onExample }: BirthFormProps) {
  const [state, update] = useState(() => initialState(initial ?? { ...EXAMPLE_INPUT, name: '' }));
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      if (state.calendar === 'lunar') await loadCore();
      onSubmit(submittedInput(state));
    } catch (caught) {
      setError((caught as Error).message);
    }
  }

  return (
    <form className="ledger" onSubmit={submit} noValidate>
      <BirthFields id="f" state={state} update={update} setError={setError} />
      <p className="form-error" role="alert">{error}</p>

      <div className="ledger__actions">
        <button type="submit" className="button button--seal">排盤</button>
        <button type="button" className="button button--quiet" onClick={onExample}>填入範例</button>
      </div>
    </form>
  );
}
