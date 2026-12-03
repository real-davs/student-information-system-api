import { registerAs } from '@nestjs/config';

/**
 * The grades a teacher may enter, and which of them pass, with two decimals each.
 * This is the common Philippine college scale; another school lists its own values,
 * up to 999.99. Every passing grade must also be allowed.
 */
export default registerAs('grades', () => ({
  allowed: ['1.00', '1.25', '1.50', '1.75', '2.00', '2.25', '2.50', '2.75', '3.00', '5.00'],
  passing: ['1.00', '1.25', '1.50', '1.75', '2.00', '2.25', '2.50', '2.75', '3.00'],
}));
