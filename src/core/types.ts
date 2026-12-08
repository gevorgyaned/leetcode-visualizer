/** Thrown when input text can't be parsed. `index` is the character offset of the problem. */
export class ParseError extends Error {
  constructor(message: string, public index: number) {
    super(message);
    this.name = 'ParseError';
  }
}

export type Value = number | string | null | Value[];
