// State is independent of map geometry and the DOM.
export class Game {
  constructor(countries, includeMicrostates = true, random = Math.random) {
    this.countries = countries.filter(country => includeMicrostates || !country.microstate);
    if (!this.countries.length) throw new Error('No playable countries');
    this.queue = [...this.countries];
    for (let i = this.queue.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
    }
    this.ids = new Set(this.countries.map(country => country.code));
    this.completed = new Map();
    this.correct = 0;
    this.incorrect = 0;
    this.reveals = 0;
  }
  get current() { return this.queue[this.completed.size] ?? null; }
  get total() { return this.countries.length; }
  get done() { return this.completed.size === this.total; }
  snapshot() {
    return {
      version: 1,
      queue: this.queue.map(country => country.code),
      completed: [...this.completed],
      correct: this.correct,
      incorrect: this.incorrect,
      reveals: this.reveals,
    };
  }
  restore(state) {
    // Validate everything before applying a save. Changed maps and damaged or
    // older saves should leave the new game playable, never partially restored.
    if (!state || state.version !== 1 || !Array.isArray(state.queue) ||
        state.queue.length !== this.total || new Set(state.queue).size !== this.total ||
        state.queue.some(code => !this.ids.has(code)) ||
        !Array.isArray(state.completed) || state.completed.length > this.total ||
        ['correct', 'incorrect', 'reveals'].some(key => !Number.isSafeInteger(state[key]) || state[key] < 0)) return false;
    let correct = 0, reveals = 0;
    for (const [index, entry] of state.completed.entries()) {
      if (!Array.isArray(entry) || entry.length !== 2 || entry[0] !== state.queue[index]) return false;
      if (entry[1] === 'correct') correct++;
      else if (entry[1] === 'revealed') reveals++;
      else return false;
    }
    if (state.correct !== correct || state.reveals !== reveals) return false;
    const countries = new Map(this.countries.map(country => [country.code, country]));
    this.queue = state.queue.map(code => countries.get(code));
    this.completed = new Map(state.completed);
    this.correct = correct;
    this.incorrect = state.incorrect;
    this.reveals = reveals;
    return true;
  }
  guess(code) {
    if (this.done || !this.ids.has(code)) return 'ignored';
    if (code !== this.current.code) {
      this.incorrect++;
      return 'incorrect';
    }
    this.completed.set(code, 'correct');
    this.correct++;
    return 'correct';
  }
  reveal() {
    if (this.done) return null;
    const code = this.current.code;
    this.completed.set(code, 'revealed');
    this.reveals++;
    return code;
  }
  revealAll() {
    const codes = [];
    while (!this.done) codes.push(this.reveal());
    return codes;
  }
}
