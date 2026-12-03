import z from 'zod';

export const ownScheduleQuerySchema = z.object({ termId: z.uuid().optional() }).strict();

export type OwnScheduleQueryDto = z.infer<typeof ownScheduleQuerySchema>;
