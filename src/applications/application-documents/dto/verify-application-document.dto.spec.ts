import { verifyApplicationDocumentSchema } from './verify-application-document.dto.js';

describe('verifyApplicationDocumentSchema', () => {
  const parse = (body: unknown) => verifyApplicationDocumentSchema.safeParse(body);

  it('takes a verification with or without remarks', () => {
    expect(parse({ status: 'verified' }).success).toBe(true);
    expect(parse({ status: 'verified', remarks: 'Clear copy' }).success).toBe(true);
  });

  it('requires remarks on a rejection', () => {
    expect(parse({ status: 'rejected', remarks: 'Blurry, upload a clearer scan' }).success).toBe(true);
    for (const remarks of [undefined, null, '', '   ']) {
      const result = parse({ status: 'rejected', remarks });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(['remarks']);
    }
  });

  it('refuses any other status, and over-long remarks', () => {
    expect(parse({ status: 'pending' }).success).toBe(false);
    expect(parse({ status: 'rejected', remarks: 'x'.repeat(1001) }).success).toBe(false);
  });
});
