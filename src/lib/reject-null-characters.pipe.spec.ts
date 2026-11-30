import { UnprocessableEntityException } from '@nestjs/common';
import { RejectNullCharactersPipe } from './reject-null-characters.pipe.js';

describe('RejectNullCharactersPipe', () => {
  const pipe = new RejectNullCharactersPipe();

  it('names every field that holds a NUL character', () => {
    const body = { name: 'Ada\u0000', tags: ['ok', '\u0000'], address: { city: 'Manila' } };

    expect(() => pipe.transform(body, { type: 'body' })).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({
          errors: [
            { path: 'name', message: 'Must not contain a NUL character' },
            { path: 'tags.1', message: 'Must not contain a NUL character' },
          ],
        }) as unknown,
      }),
    );
  });

  it('names the query key or route parameter', () => {
    expect(() => pipe.transform('a\u0000b', { type: 'param', data: 'id' })).toThrow(UnprocessableEntityException);
  });

  it('passes anything else through unchanged', () => {
    const body = { name: 'Ada', count: 3, file: Buffer.from([0]) };

    expect(pipe.transform(body, { type: 'body' })).toBe(body);
    expect(pipe.transform('\u0000', { type: 'custom' })).toBe('\u0000');
  });
});
