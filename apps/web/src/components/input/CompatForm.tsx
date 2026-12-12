/** Two independent intake states using the same calendar, location and time contract as single charts. */
import { useState, type FormEvent } from 'react';
import { loadCore } from '../../lib/calendar';
import { initialState } from '../../model/birthInput';
import type { BirthInput } from '../../model/types';
import { BirthFields, EXAMPLE_INPUT, submittedInput } from './BirthForm';

export function CompatForm({ initial, onSubmit }: {
  initial: { first: BirthInput; second: BirthInput } | null;
  onSubmit: (first: BirthInput, second: BirthInput) => void;
}) {
  const [first, setFirst] = useState(() => initialState(initial?.first ?? { ...EXAMPLE_INPUT, name: '', hour: 12 }));
  const [second, setSecond] = useState(() => initialState(initial?.second ?? {
    ...EXAMPLE_INPUT, name: '', year: 1986, month: 5, day: 29, gender: 'male', hour: 12,
  }));
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    let person = '第一位';
    try {
      if (first.calendar === 'lunar' || second.calendar === 'lunar') await loadCore();
      const a = submittedInput(first);
      person = '第二位';
      const b = submittedInput(second);
      onSubmit(a, b);
    } catch (caught) {
      setError(person + '：' + (caught as Error).message);
    }
  }

  return (
    <form className="ledger" onSubmit={submit} noValidate>
      <div className="pair">
        <fieldset className="pair__person">
          <legend className="pair__legend"><span className="pair__seal">甲</span>第一位</legend>
          <BirthFields id="c-a" state={first} update={setFirst} setError={setError} />
        </fieldset>
        <div className="pair__join" aria-hidden="true">合</div>
        <fieldset className="pair__person">
          <legend className="pair__legend"><span className="pair__seal">乙</span>第二位</legend>
          <BirthFields id="c-b" state={second} update={setSecond} setError={setError} />
        </fieldset>
      </div>
      <p className="form-error" role="alert">{error}</p>
      <div className="ledger__actions">
        <button type="submit" className="button button--seal">比較兩張命盤</button>
      </div>
    </form>
  );
}
