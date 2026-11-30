import { z } from 'zod';

import { PanelResponseError } from './response-class';

// Whole GET order commission response; no caller-selected response type.
const orderCommissionResponse = z.object({
  commission: z.object({
    commission_value: z.object({
      amount: z.string().regex(/^-?\d+(?:\.\d+)?$/),
      currency_code: z.string().min(1)
    })
  })
});

export type OrderCommissionResponse = z.infer<typeof orderCommissionResponse>;

export function parseOrderCommissionResponse(payload: unknown): OrderCommissionResponse {
  const result = orderCommissionResponse.safeParse(payload);
  if (!result.success) {
    throw new PanelResponseError({
      status: 200,
      responseClass: 'bad_format',
      message: 'GET order commission: niepoprawna struktura odpowiedzi backendu'
    });
  }
  return result.data;
}
