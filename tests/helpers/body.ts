import z from "zod";

// Supertest types a response body as `any`, so tests parse what they read.
// The objects are loose: assertions on the whole body still see every key.
type Response = { body: unknown };

const withId = z.looseObject({ id: z.string() });
const withToken = z.looseObject({ token: z.string() });

export const idOf = ({ body }: Response) => withId.parse(body).id;
export const tokenBody = ({ body }: Response) => withToken.parse(body);
